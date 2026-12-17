import { describe, expect, test } from "vitest";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { sharedKernel } from "./helpers/kernel";
import type { Kernel, Solid } from "../src/cadfly/geometry/kernel";
import { OVERLAP_VOLUME, overlapVolume } from "../src/cadfly/geometry/clearance";
import { readExample } from "../src/cadfly/examples/read";
import * as gearExamples from "../src/cadfly/examples/gears";
import type { ExampleSpec } from "../src/cadfly/examples/types";
import { validateProgram } from "blockspression/src/language/format";
import { type RunResult } from "../src/cadfly/cad/run";
import { runProgram } from "../src/cadfly/cad/run";
import { BUILD, type Program } from "blockspression/src/language/types";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The gear examples: each builds, its teeth and sizes are what the formulas
 * for gears say, and the parts mesh without touching at every turn: no two
 * overlap, and the whole is as many separate bodies as there are parts.
 */

const k = await sharedKernel();

/** The gear examples by id */
const BY_ID = new Map<string, ExampleSpec>(Object.values(gearExamples).map((spec) => [spec.id, spec]));

/** A copy of the example's program, with some of the variables of `build` given other values */
function program(id: string, changes: Record<string, string> = {}): Program {
  const p = structuredClone(readExample(BY_ID.get(id)!).program);
  const build = p.find((s) => s.name === BUILD)!;
  for (const [name, value] of Object.entries(changes)) {
    const found = build.blocks.find((b) => b.kind === "set" && b.args.name === name);
    if (!found) throw new Error(`no variable ${name}`);
    found.args.value = value;
  }
  return p;
}

/** Run an example (checking for overlaps, as the page does), which must build without a problem */
function build(id: string, changes: Record<string, string> = {}): RunResult {
  const r = runProgram(k, program(id, changes), {}, false, true);
  expect(r.problem).toBeUndefined();
  expect(r.combined!.isValid()).toBe(true);
  return r;
}

/** The solids of the parts of a run, one for each block of `build` that makes one */
const solidsOf = (r: RunResult): Solid[] => r.shapes.filter((s) => !s.piece && !s.flat).map((s) => s.solid);

/** How many separate pieces a solid is made of: its triangles, joined where they share a corner, make this many groups */
function pieces(solid: Solid): number {
  const { positions, indices } = solid.mesh();
  const corner = new Map<string, number>();
  const parent: number[] = [];
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const idOf = (p: number) => {
    const key = [0, 1, 2].map((d) => positions[3 * p + d].toFixed(3)).join(",");
    if (!corner.has(key)) {
      corner.set(key, parent.length);
      parent.push(parent.length);
    }
    return corner.get(key)!;
  };
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [idOf(indices[t]), idOf(indices[t + 1]), idOf(indices[t + 2])];
    parent[find(a)] = find(b);
    parent[find(b)] = find(c);
  }
  return new Set(parent.map((_, i) => find(i))).size;
}

/** The distinct corners of a solid, as [x, y, z] */
function corners(solid: Solid): [number, number, number][] {
  const { positions } = solid.mesh();
  const seen = new Map<string, [number, number, number]>();
  for (let i = 0; i < positions.length; i += 3) {
    const p: [number, number, number] = [positions[i], positions[i + 1], positions[i + 2]];
    seen.set(p.map((v) => v.toFixed(4)).join(","), p);
  }
  return [...seen.values()];
}

/** How far the corners of a solid are from the line through (cx, cy) along z, as the sorted distinct distances (to 3 places) */
const radii = (solid: Solid, cx = 0, cy = 0): number[] => [...new Set(corners(solid).map(([x, y]) => Math.hypot(x - cx, y - cy).toFixed(3)))].map(Number).sort((a, b) => a - b);

/** The pitch circle's area, times the thickness, minus the shaft hole: the volume of a gear is a little below it */
const discVolume = (teeth: number, module: number, thick: number, bore: number) => Math.PI * ((module * teeth / 2) ** 2 - bore ** 2) * thick;

/** The first overlap found between two of the solids as "i-j", or none */
function firstOverlap(solids: Solid[]): string | undefined {
  for (let i = 0; i < solids.length; i++) {
    for (let j = i + 1; j < solids.length; j++) if (overlapVolume(k, solids[i], solids[j]) > OVERLAP_VOLUME) return `${i}-${j}`;
  }
  return undefined;
}

/** The examples, how many parts each makes, and the turn of the driving part that is one tooth of it */
const CASES: { id: string; parts: number; tooth: number }[] = [
  { id: "spur-gear-pair", parts: 2, tooth: 360 / 14 },
  { id: "rack-and-pinion", parts: 2, tooth: 360 / 12 },
  { id: "helical-gear-pair", parts: 2, tooth: 360 / 14 },
  { id: "bevel-gear-pair", parts: 2, tooth: 360 / 12 },
  { id: "planetary-gear", parts: 5, tooth: 360 / 12 },
  { id: "worm-gear", parts: 2, tooth: 360 / 2 },
];

describe("the gear examples", () => {
  test("there is one example for each id, and each is complete", () => {
    expect([...BY_ID.keys()].sort()).toEqual(CASES.map((c) => c.id).sort());
    for (const spec of BY_ID.values()) {
      const e = readExample(spec);
      validateProgram(CAD_BLOCKS, e.program);
      expect(e.name.length).toBeGreaterThan(0);
      expect(e.description.length).toBeGreaterThan(0);
      expect(e.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
    }
  });

  test("the approximate ones say so", () => {
    for (const id of ["bevel-gear-pair", "worm-gear"]) expect(BY_ID.get(id)!.description).toMatch(/approximat/i);
  });

  for (const { id, parts, tooth } of CASES) {
    describe(id, () => {
      test("builds the parts, which turn without ever touching", () => {
        // not turned, a bit of a tooth, half a tooth, a whole tooth, and an odd amount
        for (const turn of [0, 0.2 * tooth, 0.5 * tooth, tooth, 2.7 * tooth + 3]) {
          const r = build(id, { turn: String(turn) });
          const solids = solidsOf(r);
          expect(solids).toHaveLength(parts);
          // the page's own check, and the same check made here
          expect(r.shapes.filter((s) => s.clash !== undefined).map((s) => s.name)).toEqual([]);
          expect(firstOverlap(solids)).toBeUndefined();
          // no part touches another, either: they stay as many bodies
          expect(pieces(r.combined!)).toBe(parts);
        }
      });

      test("is made to mesh: with negative backlash the teeth run into each other", () => {
        const r = runProgram(k, program(id, { backlash: "-0.3" }), {}, false, true);
        expect(r.problem).toBeUndefined();
        expect(firstOverlap(solidsOf(r))).toBeDefined();
      });
    });
  }
});

describe("spur gear pair", () => {
  // 14 and 21 teeth, module 2: pitch radii 14 and 21, so the centers are 35 apart
  test("the teeth reach 1 module above the pitch circle and 1.25 below it, and there are 2 corners at the tip of each", () => {
    const [a, b] = solidsOf(build("spur-gear-pair"));
    const first = radii(a);
    expect(first[first.length - 1]).toBeCloseTo(16, 2);
    // the smallest radius that is not the shaft hole is where the teeth root
    expect(first.find((r) => r > 5)).toBeCloseTo(11.5, 2);
    const tips = corners(a).filter(([x, y, z]) => z < 0.01 && Math.hypot(x, y) > 15.99);
    expect(tips).toHaveLength(2 * 14);
    // the second gear, measured from where it should be: its radii are right only if its center is
    const second = radii(b, 35, 0);
    expect(second[second.length - 1]).toBeCloseTo(23, 2);
    expect(second.find((r) => r > 5)).toBeCloseTo(18.5, 2);
    expect(corners(b).filter(([x, y, z]) => z < 0.01 && Math.hypot(x - 35, y) > 22.99)).toHaveLength(2 * 21);
  });

  test("the gears are as tall as thick says, and have the volume of about their pitch circle", () => {
    const [a, b] = solidsOf(build("spur-gear-pair"));
    for (const [solid, teeth] of [[a, 14], [b, 21]] as const) {
      const { min, max } = solid.bounds();
      expect(min[2]).toBeCloseTo(0, 5);
      expect(max[2]).toBeCloseTo(6, 5);
      const ratio = solid.volume() / discVolume(teeth, 2, 6, 2.5);
      expect(ratio).toBeGreaterThan(0.9);
      expect(ratio).toBeLessThan(1.02);
    }
  });

  test("the second gear turns the other way, slower in proportion to its teeth", () => {
    // turning the first gear 21 times round brings the second round 14 times: the same picture again
    const a = solidsOf(build("spur-gear-pair", { turn: "0" }));
    const b = solidsOf(build("spur-gear-pair", { turn: String(360 * 21) }));
    expect(b[1].volume()).toBeCloseTo(a[1].volume(), 3);
    const sameCorners = (p: Solid, q: Solid) => corners(p).every(([x, y, z]) => corners(q).some(([u, v, w]) => Math.hypot(x - u, y - v, z - w) < 0.01));
    expect(sameCorners(a[1], b[1])).toBe(true);
    // one tooth of the first gear moves the second by one tooth of its own, 360 / 21 degrees the other way
    const half = solidsOf(build("spur-gear-pair", { turn: String(360 / 14) }));
    const shifted = corners(half[1]).every(([x, y, z]) => {
      // rotate the second gear back by one of its teeth, about its center
      const t = (360 / 21) * (Math.PI / 180);
      const [dx, dy] = [x - 35, y];
      const [rx, ry] = [dx * Math.cos(t) - dy * Math.sin(t) + 35, dx * Math.sin(t) + dy * Math.cos(t)];
      return corners(a[1]).some(([u, v, w]) => Math.hypot(rx - u, ry - v, z - w) < 0.05);
    });
    expect(shifted).toBe(true);
  });
});

describe("rack and pinion", () => {
  test("the rack is as long as its teeth, its pitch line touches the pinion's pitch circle, and its tips sit above it", () => {
    const [pinion, rack] = solidsOf(build("rack-and-pinion"));
    // 12 teeth of module 2: the pitch radius is 12, and the pinion's tips reach 14
    const p = pinion.bounds();
    expect(p.max[0]).toBeCloseTo(14, 1);
    expect(p.min[1]).toBeCloseTo(-14, 1);
    const { min, max } = rack.bounds();
    // 14 teeth, each 2 * pi long
    expect(max[0] - min[0]).toBeCloseTo(14 * 2 * Math.PI, 3);
    // the teeth stand 1 module above the pitch line, which is 12 below the pinion's center
    expect(max[1]).toBeCloseTo(-12 + 2, 5);
    // and the bar is 5 thick below the roots, which are 1.25 modules down
    expect(min[1]).toBeCloseTo(-12 - 2.5 - 5, 5);
    expect(max[2] - min[2]).toBeCloseTo(6, 5);
  });

  test("a turn of the pinion slides the rack by the arc of the pitch circle", () => {
    const at = (turn: number) => solidsOf(build("rack-and-pinion", { turn: String(turn) }))[1].bounds();
    // 90 degrees of a pitch circle of radius 12 is 6 * pi
    expect(at(90).min[0] - at(0).min[0]).toBeCloseTo(6 * Math.PI, 3);
    expect(at(-30).min[0] - at(0).min[0]).toBeCloseTo((-30 * Math.PI * 12) / 180, 3);
  });

  test("the pinion has the volume of about its pitch circle", () => {
    const [pinion] = solidsOf(build("rack-and-pinion"));
    const ratio = pinion.volume() / discVolume(12, 2, 6, 2.5);
    expect(ratio).toBeGreaterThan(0.85);
    expect(ratio).toBeLessThan(1.02);
  });
});

describe("helical gear pair", () => {
  /** The angles, in degrees, of the corners at the tip of the gear on a layer */
  const tipAngles = (solid: Solid, tip: number, cx: number, layer: number) => corners(solid).filter(([x, y, z]) => Math.abs(z - layer) < 0.01 && Math.hypot(x - cx, y) > tip - 0.01).map(([x, y]) => (Math.atan2(y, x - cx) * 180) / Math.PI);

  /** Whether every angle of one list has one of the other, turned by `by` degrees, to within a little */
  const turnedBy = (from: number[], to: number[], by: number) => from.every((a) => to.some((b) => Math.abs((((b - a - by) % 360) + 540) % 360 - 180) < 0.3));

  test("the top of each gear is turned from its bottom, the two the opposite way, in proportion to the radii", () => {
    const [a, b] = solidsOf(build("helical-gear-pair"));
    const first = [tipAngles(a, 16, 0, 0), tipAngles(a, 16, 0, 10)];
    expect(first[0]).toHaveLength(28);
    expect(turnedBy(first[0], first[1], 20)).toBe(true);
    // the second gear: 22 teeth, so 20 * 14 / 22 degrees the other way
    const second = [tipAngles(b, 24, 36, 0), tipAngles(b, 24, 36, 10)];
    expect(second[0]).toHaveLength(44);
    expect(turnedBy(second[0], second[1], (-20 * 14) / 22)).toBe(true);
  });

  test("gears that lean the same way do not mesh", () => {
    const r = runProgram(k, program("helical-gear-pair", { twist2: "twist1 * teeth1 / teeth2" }), {}, false, true);
    expect(r.problem).toBeUndefined();
    expect(firstOverlap(solidsOf(r))).toBeDefined();
  });

  test("the gears are as tall as thick says", () => {
    for (const solid of solidsOf(build("helical-gear-pair"))) {
      const { min, max } = solid.bounds();
      expect(max[2] - min[2]).toBeCloseTo(10, 5);
    }
  });
});

describe("bevel gear pair", () => {
  // 12 and 18 teeth, module 2: the pitch radii are 12 and 18, and the corner where the axes meet is 6 * sqrt(13) from each outer rim, along the cone
  const cone = Math.sqrt(12 * 12 + 18 * 18);

  test("the outer ends are in the planes the pitch radii give, and the teeth narrow towards the corner", () => {
    const [a, b] = solidsOf(build("bevel-gear-pair"));
    // the first gear's axis is z, with its outer end 18 up (the second gear's pitch radius)
    const first = a.bounds();
    expect(first.max[2]).toBeCloseTo(18, 5);
    // 7 along the cone, which is 7 * cos(half angle) along the axis, and cos is 18 / cone
    expect(first.max[2] - first.min[2]).toBeCloseTo((7 * 18) / cone, 4);
    const ends = radii(a).filter((r) => r > 3);
    // the teeth reach 0.6 of a module square to the cone: 0.6 * 2 / cos(half angle) square to the axis
    expect(ends[ends.length - 1]).toBeCloseTo(12 + (0.6 * 2 * cone) / 18, 1);
    // the second gear's axis is x, with its outer end 12 along
    const second = b.bounds();
    expect(second.max[0]).toBeCloseTo(12, 5);
    expect(second.max[0] - second.min[0]).toBeCloseTo((7 * 12) / cone, 4);
    // the small end of a gear is smaller in the same ratio as it is closer to the corner
    const small = corners(a).filter(([, , z]) => z < first.min[2] + 0.01).map(([x, y]) => Math.hypot(x, y));
    const big = corners(a).filter(([, , z]) => z > first.max[2] - 0.01).map(([x, y]) => Math.hypot(x, y));
    expect(Math.max(...small) / Math.max(...big)).toBeCloseTo((cone - 7) / cone, 3);
  });
});

describe("planetary gear", () => {
  /** The middle of a part's box in x and y: the middle of the part, for a gear with an even number of teeth */
  const middle = (solid: Solid): [number, number] => {
    const { min, max } = solid.bounds();
    return [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];
  };

  test("the ring has the sun's teeth and two planets', and the planets stand on a circle that touches both pitch circles", () => {
    const [sun, p1, p2, p3, ring] = solidsOf(build("planetary-gear"));
    // 12-tooth sun, 12-tooth planets and a ring of 12 + 2 * 12 = 36 teeth, module 2: the pitch radii are 12, 12 and 36
    for (const [i, planet] of [p1, p2, p3].entries()) {
      const [x, y] = middle(planet);
      expect(Math.hypot(x, y)).toBeCloseTo(24, 3);
      expect(Math.atan2(y, x) * 180 / Math.PI).toBeCloseTo(i * 120 > 180 ? i * 120 - 360 : i * 120, 3);
    }
    expect(middle(sun)[0]).toBeCloseTo(0, 3);
    const rim = radii(ring);
    // the ring's teeth reach in to 36 - 2, and its gaps reach out to 36 + 2.5, and its outside is 4 beyond that
    expect(rim[0]).toBeCloseTo(34, 2);
    expect(rim[rim.length - 1]).toBeCloseTo(42.5, 2);
    expect(corners(ring).filter(([x, y, z]) => z < 0.01 && Math.abs(Math.hypot(x, y) - 34) < 0.01)).toHaveLength(2 * 36);
    expect(Math.max(...radii(sun))).toBeCloseTo(14, 2);
  });

  test("the carrier turns by the sun's teeth over the sun's and the ring's, and the ring stays still", () => {
    const before = solidsOf(build("planetary-gear", { turn: "0" }));
    const after = solidsOf(build("planetary-gear", { turn: "96" }));
    // 12 / (12 + 36) of 96 degrees is 24
    const [x, y] = middle(after[1]);
    expect((Math.atan2(y, x) * 180) / Math.PI).toBeCloseTo(24, 3);
    expect(after[4].volume()).toBeCloseTo(before[4].volume(), 6);
    expect(middle(after[4])[0]).toBeCloseTo(middle(before[4])[0], 6);
  });

  test("the ring and the gears have about the volume their pitch circles give", () => {
    const [sun, , , , ring] = solidsOf(build("planetary-gear"));
    const ratio = sun.volume() / discVolume(12, 2, 6, 2.5);
    expect(ratio).toBeGreaterThan(0.85);
    expect(ratio).toBeLessThan(1.02);
    // the ring: the disc out to the middle of its teeth, less the disc inside its pitch circle, gives about the ring's volume
    const area = Math.PI * (42.5 ** 2 - 36 ** 2);
    expect(ring.volume() / (area * 6)).toBeGreaterThan(0.9);
    expect(ring.volume() / (area * 6)).toBeLessThan(1.1);
  });
});

describe("worm gear", () => {
  test("the worm lies along y, as long as it is said, with its axis at the wheel's pitch radius and the worm's, and the thread reaches 1 module out", () => {
    const [wheel, worm] = solidsOf(build("worm-gear"));
    const { min, max } = worm.bounds();
    // 20 teeth of module 2 make a wheel of pitch radius 20; the worm's is 7
    expect((min[0] + max[0]) / 2).toBeCloseTo(27, 1);
    expect(max[0] - min[0]).toBeCloseTo(2 * (7 + 2), 1);
    expect(min[1]).toBeCloseTo(-11, 5);
    expect(max[1]).toBeCloseTo(11, 5);
    // the axis is level with the middle of the wheel, which is 8 thick
    expect((min[2] + max[2]) / 2).toBeCloseTo(4, 1);
    // the wheel: tips at 22, roots at 17.5
    const rim = radii(wheel);
    expect(rim[rim.length - 1]).toBeCloseTo(22, 2);
    expect(rim.find((r) => r > 5)).toBeCloseTo(17.5, 2);
  });

  test("the thread winds like a right-handed screw: the top of the worm is turned from its bottom by a whole turn for each lead", () => {
    // 2 threads of module 2 make a lead of 2 * 2 * pi, so over 22 mm the thread turns 360 * 22 / lead degrees
    const worm = solidsOf(build("worm-gear"))[1];
    // the angle about the worm's axis (at x = 27, z = 4), counter-clockwise looking from the end that is at +y
    const tips = (layer: number) => corners(worm).filter(([x, y, z]) => Math.abs(y - layer) < 0.01 && Math.hypot(x - 27, z - 4) > 8.99).map(([x, , z]) => (Math.atan2(-(z - 4), x - 27) * 180) / Math.PI);
    const bottom = tips(-11);
    const top = tips(11);
    expect(bottom.length).toBeGreaterThan(4);
    const twist = (360 * 22) / (2 * 2 * Math.PI);
    // the 2 threads are alike, so a half turn gives the same picture
    const modHalf = (angle: number) => ((angle % 180) + 270) % 180 - 90;
    for (const a of bottom) expect(top.some((b) => Math.abs(modHalf(b - a - twist)) < 0.2)).toBe(true);
    // and it is not the other hand, which is turned by the same amount the other way
    expect(bottom.every((a) => top.some((b) => Math.abs(modHalf(b - a + twist)) < 0.2))).toBe(false);
  });

  test("the wheel creeps by one tooth for each turn of the worm's threads", () => {
    // a quarter turn of a worm with 2 threads moves the 20-tooth wheel by half a tooth, which is 9 degrees, clockwise
    const a = solidsOf(build("worm-gear", { turn: "0" }))[0];
    const b = solidsOf(build("worm-gear", { turn: "90" }))[0];
    // the wheel goes the way that makes the rotation by 9 degrees clockwise: turn it back to compare
    const t = (9 * Math.PI) / 180;
    const same = corners(b).every(([x, y, z]) => {
      const [rx, ry] = [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
      return corners(a).some(([u, v, w]) => Math.hypot(rx - u, ry - v, z - w) < 0.05);
    });
    expect(same).toBe(true);
  });

  test("the wheel has the volume of about its pitch circle", () => {
    const ratio = solidsOf(build("worm-gear"))[0].volume() / discVolume(20, 2, 8, 2.5);
    expect(ratio).toBeGreaterThan(0.9);
    expect(ratio).toBeLessThan(1.02);
  });
});
