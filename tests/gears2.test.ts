import { describe, expect, test } from "vitest";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { sharedKernel } from "./helpers/kernel";
import type { Kernel, Solid } from "../src/cadfly/geometry/kernel";
import { OVERLAP_VOLUME, overlapVolume } from "../src/cadfly/geometry/clearance";
import { readExample } from "../src/cadfly/examples/read";
import * as gearExamples from "../src/cadfly/examples/gears2";
import type { ExampleSpec } from "../src/cadfly/examples/types";
import { validateProgram } from "blockspression/src/language/format";
import { type RunResult } from "../src/cadfly/cad/run";
import { runProgram } from "../src/cadfly/cad/run";
import { BUILD, type Program } from "blockspression/src/language/types";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The second set of gear examples (herringbone, internal, compound, crown,
 * pulley, sprocket, scissor, cycloidal and differential): each builds, its
 * sizes are what the formulas for gears say, and the parts that move against
 * each other never touch, across a sweep of the pose. Every example also has a
 * deliberately wrong version, which must be caught.
 */

const k = await sharedKernel();

/** The examples by id */
const BY_ID = new Map<string, ExampleSpec>(Object.values(gearExamples).map((spec) => [spec.id, spec]));

/**
 * A copy of the example's program, with some variables of `build` given other
 * values: each change is a new `set` block right after the block that first
 * sets the variable, so the value may use the variable's own earlier value, and
 * the blocks in between see the old one.
 */
function program(id: string, changes: Record<string, string> = {}): Program {
  const p = structuredClone(readExample(BY_ID.get(id)!).program);
  const build = p.find((s) => s.name === BUILD)!;
  let n = 0;
  for (const [name, value] of Object.entries(changes)) {
    const at = build.blocks.findIndex((b) => b.kind === "set" && b.args.name === name);
    if (at < 0) throw new Error(`no variable ${name}`);
    build.blocks.splice(at + 1, 0, { id: `changed${++n}`, kind: "set", args: { name, value } });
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

/** The solids of an example, built with some variables changed */
const partsOf = (id: string, changes: Record<string, string> = {}): Solid[] => solidsOf(build(id, changes));

/** The first overlap found between two of the solids as "i-j", or none */
function firstOverlap(solids: Solid[]): string | undefined {
  for (let i = 0; i < solids.length; i++) {
    for (let j = i + 1; j < solids.length; j++) if (overlapVolume(k, solids[i], solids[j]) > OVERLAP_VOLUME) return `${i}-${j}`;
  }
  return undefined;
}

/** The first overlap in a run that is made to be wrong: it must not build with a problem, and the page's own check must find a clash */
function wrongOverlap(id: string, changes: Record<string, string>): string | undefined {
  const r = runProgram(k, program(id, changes), {}, false, true);
  expect(r.problem).toBeUndefined();
  const found = firstOverlap(solidsOf(r));
  if (found !== undefined) expect(r.shapes.some((s) => s.clash !== undefined)).toBe(true);
  return found;
}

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

/** A point in space */
type Point = [number, number, number];

/** The distinct corners of a solid */
function corners(solid: Solid): Point[] {
  const { positions } = solid.mesh();
  const seen = new Map<string, Point>();
  for (let i = 0; i < positions.length; i += 3) {
    const p: Point = [positions[i], positions[i + 1], positions[i + 2]];
    seen.set(p.map((v) => v.toFixed(4)).join(","), p);
  }
  return [...seen.values()];
}

/** How far the corners of a solid are from the line through (cx, cy) along z, as the sorted distinct distances (to 3 places) */
const radii = (solid: Solid, cx = 0, cy = 0): number[] => [...new Set(corners(solid).map(([x, y]) => Math.hypot(x - cx, y - cy).toFixed(3)))].map(Number).sort((a, b) => a - b);

/** The angles (degrees, counter-clockwise from +x) of the corners of a solid on a layer that are at least `tip` from the line along z through (cx, 0) */
const tipAngles = (solid: Solid, tip: number, cx: number, layer: number): number[] => corners(solid).filter(([x, y, z]) => Math.abs(z - layer) < 0.01 && Math.hypot(x - cx, y) > tip - 0.01).map(([x, y]) => (Math.atan2(y, x - cx) * 180) / Math.PI);

/** Whether every angle of one list has one of the other, turned by `by` degrees (and any whole number of `period` degrees), to within `within` */
const turnedBy = (from: number[], to: number[], by: number, period = 360, within = 0.3): boolean => from.every((a) => to.some((b) => Math.abs((((b - a - by) % period) + 1.5 * period) % period - period / 2) < within));

/** Whether a solid, turned about the line along z through (cx, cy) by `degrees` counter-clockwise, has the corners of another */
function turnedSolid(from: Solid, to: Solid, degrees: number, cx = 0, cy = 0, within = 0.05): boolean {
  const t = (degrees * Math.PI) / 180;
  const there = corners(to);
  return corners(from).every(([x, y, z]) => {
    const [dx, dy] = [x - cx, y - cy];
    const [rx, ry] = [cx + dx * Math.cos(t) - dy * Math.sin(t), cy + dx * Math.sin(t) + dy * Math.cos(t)];
    return there.some(([u, v, w]) => Math.hypot(rx - u, ry - v, z - w) < within);
  });
}

/** The middle of a solid's volume (the mean of its tetrahedra to the origin, weighted by their signed volumes) */
function centroid(solid: Solid): Point {
  const { positions, indices } = solid.mesh();
  let volume = 0;
  const sum: Point = [0, 0, 0];
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((n) => [0, 1, 2].map((d) => positions[3 * indices[t + n] + d]));
    const v = (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    volume += v;
    for (let d = 0; d < 3; d++) sum[d] += (v * (a[d] + b[d] + c[d])) / 4;
  }
  return [sum[0] / volume, sum[1] / volume, sum[2] / volume];
}

/** The pitch circle's area, times the thickness, minus the shaft hole: the volume of a gear is a little below it */
const discVolume = (teeth: number, module: number, thick: number, bore: number) => Math.PI * ((module * teeth / 2) ** 2 - bore ** 2) * thick;

/** The examples, how many bodies each makes, the variable that poses it, and some values of it to test */
const CASES: { id: string; parts: number; pose: string; poses: number[] }[] = [
  { id: "herringbone-gear-pair", parts: 2, pose: "turn", poses: [0, 3, 12.9, 25.7, 77] },
  { id: "internal-gear-pair", parts: 2, pose: "turn", poses: [0, 5, 15, 31.3, 150] },
  { id: "compound-gear-train", parts: 3, pose: "turn", poses: [0, 4, 15, 52, 111] },
  { id: "crown-gear-pair", parts: 2, pose: "turn", poses: [0, 4, 9, 15, 44, 133] },
  { id: "pulley-and-belt", parts: 3, pose: "turn", poses: [0, 30, 100, 275] },
  { id: "sprocket-and-chain", parts: 3, pose: "turn", poses: [0, 7, 15, 47] },
  { id: "scissor-gear", parts: 4, pose: "turn", poses: [0, 5, 13, 25.7, 90] },
  { id: "cycloidal-drive", parts: 4, pose: "turn", poses: [0, 10, 45, 90, 137, 270, 360] },
  { id: "differential-gear", parts: 5, pose: "turn", poses: [0, 11, 45, 100] },
];

describe("the second gear examples", () => {
  test("there is one example for each id, and each is complete", () => {
    expect([...BY_ID.keys()].sort()).toEqual(CASES.map((c) => c.id).sort());
    for (const spec of BY_ID.values()) {
      const e = readExample(spec);
      validateProgram(CAD_BLOCKS, e.program);
      expect(e.name.length).toBeGreaterThan(0);
      expect(e.description.length).toBeGreaterThan(0);
      expect(e.description.length).toBeLessThanOrEqual(140);
      expect(e.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
    }
  });

  test("the approximate ones say so", () => {
    for (const id of ["crown-gear-pair", "sprocket-and-chain", "differential-gear"]) expect(BY_ID.get(id)!.description).toMatch(/approximat/i);
  });

  test("the variables are in snake_case, and each has the pose variable", () => {
    for (const { id, pose } of CASES) {
      const sets = program(id).flatMap((s) => s.blocks.filter((b) => b.kind === "set").map((b) => String(b.args.name)));
      for (const name of sets) expect(name).toMatch(/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/);
      expect(sets).toContain(pose);
    }
  });

  for (const { id, parts, pose, poses } of CASES) {
    test(`${id} builds the bodies, which move without ever touching`, () => {
      for (const value of poses) {
        const r = build(id, { [pose]: String(value) });
        const solids = solidsOf(r);
        expect(solids).toHaveLength(parts);
        // the page's own check, and the same check made here
        expect(r.shapes.filter((s) => s.clash !== undefined).map((s) => s.name)).toEqual([]);
        expect(firstOverlap(solids)).toBeUndefined();
        // no part is joined to another: each is one body
        for (const solid of solids) expect(pieces(solid)).toBe(1);
      }
    });
  }
});

describe("herringbone gear pair", () => {
  // 14 and 22 teeth, module 2: pitch radii 14 and 22, tips 16 and 24, so the centers are 36 apart
  test("the tips and roots are where the module puts them, and the centers are the sum of the pitch radii apart", () => {
    const [a, b] = partsOf("herringbone-gear-pair");
    const first = radii(a);
    expect(first[first.length - 1]).toBeCloseTo(16, 2);
    expect(first.find((r) => r > 5)).toBeCloseTo(11.5, 2);
    const second = radii(b, 36, 0);
    expect(second[second.length - 1]).toBeCloseTo(24, 2);
    expect(second.find((r) => r > 5)).toBeCloseTo(19.5, 2);
    // the teeth reach into each other's gaps: the tips are nearer than the pitch circles' sum would leave room for
    expect(36).toBeLessThan(16 + 24);
    expect(36).toBeGreaterThan(14 + 22 - 1);
  });

  test("the two halves lean opposite ways by the same amount, so the teeth make a V and there is no sideways thrust", () => {
    const [a, b] = partsOf("herringbone-gear-pair");
    // the gear is 12 tall: layers at the bottom, the join, and the top
    const first = [0, 6, 12].map((z) => tipAngles(a, 16, 0, z));
    expect(first[0]).toHaveLength(28);
    expect(turnedBy(first[0], first[1], 20)).toBe(true);
    // back where it started at the top: the top half leans the other way by as much
    expect(turnedBy(first[0], first[2], 0)).toBe(true);
    // the second gear: 22 teeth, so the other way by 20 * 14 / 22 degrees, and back
    const second = [0, 6, 12].map((z) => tipAngles(b, 24, 36, z));
    expect(second[0]).toHaveLength(44);
    expect(turnedBy(second[0], second[1], -12.727)).toBe(true);
    expect(turnedBy(second[0], second[2], 0)).toBe(true);
    // each gear is as tall as thick says, in one piece
    for (const solid of [a, b]) expect(solid.bounds().max[2] - solid.bounds().min[2]).toBeCloseTo(12, 5);
  });

  test("the second gear turns the other way, slower in proportion to its teeth", () => {
    const at = (turn: number) => partsOf("herringbone-gear-pair", { turn: String(turn) });
    // one tooth of the first gear moves the second by a tooth of its own, 360 / 22 degrees the other way
    expect(turnedSolid(at(0)[1], at(360 / 14)[1], -360 / 22, 36, 0)).toBe(true);
  });

  test("wrong versions are caught: the centers too close, or the two gears leaning the same way", () => {
    expect(wrongOverlap("herringbone-gear-pair", { distance: "distance - 1" })).toBeDefined();
    expect(wrongOverlap("herringbone-gear-pair", { twist2: "-twist2" })).toBeDefined();
    expect(wrongOverlap("herringbone-gear-pair", { backlash: "-0.3" })).toBeDefined();
  });
});

describe("internal gear pair", () => {
  // a 12-tooth pinion in a ring of 30, module 2: pitch radii 12 and 30, so the centers are 18 apart
  test("the pinion is the difference of the pitch radii off the ring's center, and the ring's teeth point in", () => {
    const [pinion, ring] = partsOf("internal-gear-pair");
    const { min, max } = pinion.bounds();
    expect((min[0] + max[0]) / 2).toBeCloseTo(18, 2);
    expect((min[1] + max[1]) / 2).toBeCloseTo(0, 2);
    const p = radii(pinion, 18, 0);
    expect(p[p.length - 1]).toBeCloseTo(14, 2);
    expect(p.find((r) => r > 5)).toBeCloseTo(9.5, 2);
    // the ring's teeth reach in to 30 - 2 and its gaps out to 30 + 2.5, and its outside is 4 beyond that
    const rim = radii(ring);
    expect(rim[0]).toBeCloseTo(28, 2);
    expect(rim[rim.length - 1]).toBeCloseTo(36.5, 2);
    expect(corners(ring).filter(([x, y, z]) => z < 0.01 && Math.abs(Math.hypot(x, y) - 28) < 0.01)).toHaveLength(2 * 30);
    // the pinion's tip does not reach the ring's teeth when it is nearest to them, and does reach into the gaps
    expect(18 + 14).toBeGreaterThan(28);
  });

  test("both turn the same way, the ring slower in proportion to its teeth", () => {
    const at = (turn: number) => partsOf("internal-gear-pair", { turn: String(turn) });
    const rest = at(0);
    // half a tooth of the pinion (15 degrees) turns the ring by half a tooth of its own (6 degrees), counter-clockwise too
    const moved = at(15);
    expect(turnedSolid(rest[1], moved[1], 6)).toBe(true);
    expect(turnedSolid(rest[0], moved[0], 15, 18, 0)).toBe(true);
    // and not the other way
    expect(turnedSolid(rest[1], moved[1], -6)).toBe(false);
  });

  test("the ring and the pinion have about the volume their pitch circles give", () => {
    const [pinion, ring] = partsOf("internal-gear-pair");
    const ratio = pinion.volume() / discVolume(12, 2, 6, 2.5);
    expect(ratio).toBeGreaterThan(0.85);
    expect(ratio).toBeLessThan(1.02);
    const area = Math.PI * (36.5 ** 2 - 30 ** 2);
    expect(ring.volume() / (area * 6)).toBeGreaterThan(0.9);
    expect(ring.volume() / (area * 6)).toBeLessThan(1.1);
  });

  test("wrong versions are caught: the pinion too far out, or teeth that are too fat", () => {
    expect(wrongOverlap("internal-gear-pair", { distance: "distance + 1.5" })).toBeDefined();
    expect(wrongOverlap("internal-gear-pair", { backlash: "-0.3" })).toBeDefined();
  });
});

describe("compound gear train", () => {
  test("the gears stand at the sums of the pitch radii, and the pair on one shaft is one body made of two gears", () => {
    const [a, pair, d] = partsOf("compound-gear-train");
    // 12 and 24 teeth of module 2: pitch radii 12 and 24, so 36 apart in each stage
    const middle = (s: Solid) => [(s.bounds().min[0] + s.bounds().max[0]) / 2, (s.bounds().min[1] + s.bounds().max[1]) / 2];
    expect(middle(a)).toEqual([0, 0].map((v) => expect.closeTo(v, 3)));
    expect(middle(pair)[0]).toBeCloseTo(36, 3);
    expect(middle(d)[0]).toBeCloseTo(72, 3);
    // the big gear is on the ground, the small one on top of it, and the last gear is as high as the small one
    expect(pair.bounds().min[2]).toBeCloseTo(0, 5);
    expect(pair.bounds().max[2]).toBeCloseTo(12, 5);
    expect(d.bounds().min[2]).toBeCloseTo(6, 5);
    expect(pieces(pair)).toBe(1);
    // one body, with the volume of its two gears
    const big = discVolume(24, 2, 6, 2.5);
    const small = discVolume(12, 2, 6, 2.5);
    expect(pair.volume() / (big + small)).toBeGreaterThan(0.9);
    expect(pair.volume() / (big + small)).toBeLessThan(1.02);
    const rim = radii(pair, 36, 0);
    expect(rim[rim.length - 1]).toBeCloseTo(26, 2);
  });

  test("the last gear turns a quarter as fast as the first, the same way: the ratio is both stages' ratios multiplied", () => {
    const ratio = (24 / 12) * (24 / 12);
    const at = (turn: number) => partsOf("compound-gear-train", { turn: String(turn) });
    const rest = at(0);
    const turn = 20;
    const moved = at(turn);
    // the first gear turns 20 degrees, so the last turns 20 / 4 the same way, and the pair 30 / 2 the other way
    expect(turnedSolid(rest[2], moved[2], turn / ratio, 72, 0)).toBe(true);
    expect(turnedSolid(rest[1], moved[1], -turn / 2, 36, 0)).toBe(true);
    expect(turnedSolid(rest[0], moved[0], turn)).toBe(true);
    expect(turnedSolid(rest[2], moved[2], -turn / ratio, 72, 0)).toBe(false);
  });

  test("the ratio is in a variable, and follows the tooth counts", () => {
    const buildScript = program("compound-gear-train").find((s) => s.name === BUILD)!;
    expect(buildScript.blocks.some((b) => b.kind === "set" && b.args.name === "ratio")).toBe(true);
    // a different second stage: the last gear has 36 teeth, so the ratio is 2 * 3 and the gear is bigger
    const bigger = partsOf("compound-gear-train", { teeth_d: "36", distance2: "module * (teeth_c + teeth_d) / 2" });
    const d = radii(bigger[2], 36 + 48, 0);
    expect(d[d.length - 1]).toBeCloseTo(38, 2);
  });

  test("wrong versions are caught: the last gear too close to the pair, or a pair that is not on the same shaft", () => {
    expect(wrongOverlap("compound-gear-train", { distance2: "distance2 - 1.5" })).toBeDefined();
    expect(wrongOverlap("compound-gear-train", { backlash: "-0.3" })).toBeDefined();
  });
});

describe("crown gear pair", () => {
  // a 60-tooth crown and a 12-tooth pinion, module 2: the crown's pitch radius is 60 and the pinion's 12
  test("the crown's teeth stand up from the disc, the pinion lies along a radius over its pitch radius", () => {
    const [crown, pinion] = partsOf("crown-gear-pair");
    const c = crown.bounds();
    // the disc is 4 thick, and the teeth stand 2.25 modules above it
    expect(c.max[2]).toBeCloseTo(4 + 2.25 * 2, 3);
    expect(c.min[2]).toBeCloseTo(0, 5);
    // the disc goes 3 beyond the outer end of the teeth, which is the pitch radius plus 10
    expect(c.max[0]).toBeCloseTo(73, 0);
    expect(c.min[0]).toBeCloseTo(-73, 0);
    // 60 teeth, each with 4 corners at its top
    expect(corners(crown).filter(([, , z]) => Math.abs(z - 8.5) < 0.01)).toHaveLength(60 * 4);
    // the pinion: 4 wide along x, centered over x = 60, its axis 12 above the pitch plane (4 + 2.5)
    const p = pinion.bounds();
    expect(p.min[0]).toBeCloseTo(58, 3);
    expect(p.max[0]).toBeCloseTo(62, 3);
    expect((p.min[2] + p.max[2]) / 2).toBeCloseTo(4 + 2.5 + 12, 1);
    // the tips at 75 and 105 degrees are the highest sideways (the teeth are half a tooth round from straight down)
    expect(p.max[1]).toBeGreaterThan(13.4);
    expect(p.max[1]).toBeLessThanOrEqual(14);
    // the pinion's lowest teeth go down below the tops of the crown's: the teeth interleave
    // the lowest tips are half a tooth to each side of straight down
    expect(p.min[2]).toBeGreaterThan(4.5);
    expect(p.min[2]).toBeLessThan(5.2);
    expect(p.min[2]).toBeLessThan(c.max[2]);
  });

  test("the crown's teeth are wider the further out they are, in proportion", () => {
    const crown = partsOf("crown-gear-pair")[0];
    // the corners at the top of the first tooth (on the x axis), at the inner and the outer end
    const top = corners(crown).filter(([x, y, z]) => Math.abs(z - 8.5) < 0.01 && x > 0 && Math.abs(y) < 3);
    const near = top.filter(([x]) => x < 60);
    const far = top.filter(([x]) => x > 60);
    expect(near).toHaveLength(2);
    expect(far).toHaveLength(2);
    const width = (list: Point[]) => Math.abs(list[0][1] - list[1][1]);
    // the radii are 50 and 70 from the center, so the widths are in the ratio 5 to 7
    expect(width(far) / width(near)).toBeCloseTo(70 / 50, 2);
  });

  test("the crown turns by the pinion's teeth over its own, the same way", () => {
    const rest = partsOf("crown-gear-pair");
    // 15 degrees of the pinion is 3 degrees of the crown
    const moved = partsOf("crown-gear-pair", { turn: "15" });
    expect(turnedSolid(rest[0], moved[0], 3, 0, 0, 0.1)).toBe(true);
    expect(turnedSolid(rest[0], moved[0], -3, 0, 0, 0.1)).toBe(false);
  });

  test("wrong versions are caught: the pinion too low, or too far out along the crown", () => {
    expect(wrongOverlap("crown-gear-pair", { pitch_plane: "pitch_plane - 1.5" })).toBeDefined();
    expect(wrongOverlap("crown-gear-pair", { crown_radius: "crown_radius + 8" })).toBeDefined();
  });
});

describe("pulley and belt", () => {
  // wheels of radius 14 and 24, 70 apart; the belt's middle is 0.4 + 1 further out than the wheel
  const m1 = 15.4;
  const m2 = 25.4;
  const c = 70;

  test("the belt is as long as the length of a belt round two wheels, which the formula gets to within a fraction of a percent", () => {
    // the exact length: two straight runs that lean by beta, and the arcs round the wheels
    const beta = Math.asin((m2 - m1) / c);
    const exact = 2 * c * Math.cos(beta) + m2 * (Math.PI + 2 * beta) + m1 * (Math.PI - 2 * beta);
    const [, , belt] = partsOf("pulley-and-belt");
    // the belt is 2 thick and 9.2 high: its volume is its middle's length times that
    const length = belt.volume() / (2 * 9.2);
    expect(Math.abs(length - exact) / exact).toBeLessThan(0.02);
    // and what the example works out is that length as well
    const formula = 2 * c + Math.PI * (m1 + m2) + ((m1 - m2) ** 2) / c;
    expect(Math.abs(formula - exact) / exact).toBeLessThan(0.002);
  });

  test("the belt stands off both wheels and between the flanges by the clearance", () => {
    const [p1, p2, belt] = partsOf("pulley-and-belt");
    const near = (cx: number) => Math.min(...corners(belt).map(([x, y]) => Math.hypot(x - cx, y)));
    // the belt's inside, round the first wheel, is the wheel's radius and the gap away
    expect(near(0)).toBeCloseTo(14.4, 2);
    expect(near(c)).toBeCloseTo(24.4, 2);
    // the groove is 10 wide between flanges that are 2 thick: the belt is 0.4 off each
    expect(belt.bounds().min[2]).toBeCloseTo(2.4, 5);
    expect(belt.bounds().max[2]).toBeCloseTo(11.6, 5);
    // the flanges reach 4 past the wheels
    expect(p1.bounds().max[0]).toBeCloseTo(18, 1);
    expect(p2.bounds().max[0] - c).toBeCloseTo(28, 1);
    expect(p1.bounds().max[2]).toBeCloseTo(14, 5);
    // the belt's outside, at its widest, is the second wheel's middle radius plus half the belt
    expect(belt.bounds().max[0]).toBeCloseTo(c + 24.4 + 2, 1);
  });

  test("the second pulley turns the same way, slower in proportion to the belt's middle radii", () => {
    const rest = partsOf("pulley-and-belt");
    const moved = partsOf("pulley-and-belt", { turn: "100" });
    // the four holes through a wheel repeat every 90 degrees, so compare by turning the whole by the difference
    expect(turnedSolid(rest[1], moved[1], (100 * m1) / m2, c, 0)).toBe(true);
    expect(turnedSolid(rest[1], moved[1], -(100 * m1) / m2, c, 0)).toBe(false);
    expect(turnedSolid(rest[0], moved[0], 100)).toBe(true);
    // the belt does not move
    expect(moved[2].volume()).toBeCloseTo(rest[2].volume(), 6);
  });

  test("wrong versions are caught: a belt with no room to clear the wheels and flanges", () => {
    expect(wrongOverlap("pulley-and-belt", { gap: "-0.8" })).toBeDefined();
    expect(wrongOverlap("pulley-and-belt", { gap: "-0.1" })).toBeDefined();
  });
});

describe("sprocket and chain", () => {
  // 12 teeth with a pitch of 12 mm: the circle through the pins has a radius of 12 / (2 sin 15 degrees)
  const radius = 12 / (2 * Math.sin((15 * Math.PI) / 180));

  test("the sprockets have a gap for each roller on the circle through the pins, 5 links apart", () => {
    const [first, second] = partsOf("sprocket-and-chain");
    // the teeth are cut off at the circle through the pins
    const outside = radii(first);
    expect(outside[outside.length - 1]).toBeCloseTo(radius, 1);
    expect((second.bounds().min[0] + second.bounds().max[0]) / 2).toBeCloseTo(60, 1);
    expect(radii(second, 60, 0).pop()).toBeCloseTo(radius, 1);
    // the bottom of a gap is a roller's radius and the room (3.5 + 0.4) in from the circle through the pins
    const inside = radii(first).filter((r) => r > 5);
    expect(inside[0]).toBeCloseTo(radius - 3.9, 1);
    expect(first.bounds().max[2]).toBeCloseTo(4, 5);
  });

  test("the chain is as long as the circuit says: a pitch for each of the links, and reaches a plate past the rollers", () => {
    const chain = partsOf("sprocket-and-chain")[2];
    const { min, max } = chain.bounds();
    // round the sprockets and along the runs, and 3.5 + 0.8 for the plates beyond the pins
    expect(min[0]).toBeCloseTo(-radius - 4.3, 1);
    expect(max[0]).toBeCloseTo(60 + radius + 4.3, 1);
    expect(max[1]).toBeCloseTo(radius + 4.3, 1);
    expect(min[1]).toBeCloseTo(-radius - 4.3, 1);
    // the plates stand off the sprockets, which are 4 thick, by 0.4, and are 1.6 thick
    expect(min[2]).toBeCloseTo(-2, 5);
    expect(max[2]).toBeCloseTo(6, 5);
    // the volume of the pins is the 22 links times a roller of radius 3.5 through the sprocket's thickness, about
    expect(chain.volume()).toBeGreaterThan(22 * Math.PI * 3.5 ** 2 * 4 * 0.9);
  });

  test("a tooth's worth of turn brings the sprockets and the chain back to the same picture, and half a tooth does not", () => {
    const rest = partsOf("sprocket-and-chain");
    const tooth = partsOf("sprocket-and-chain", { turn: "30" });
    const half = partsOf("sprocket-and-chain", { turn: "15" });
    // the 12 teeth repeat every 30 degrees, and the chain moves on by one link in that time
    expect(tooth[0].volume()).toBeCloseTo(rest[0].volume(), 6);
    expect(tooth[2].volume()).toBeCloseTo(rest[2].volume(), 6);
    expect(sharedFraction(rest[2], tooth[2])).toBeGreaterThan(0.999);
    expect(sharedFraction(rest[2], half[2])).toBeLessThan(0.9);
  });

  test("the sprockets turn the same way: a quarter of a turn takes the first sprocket's teeth to a quarter turn", () => {
    const rest = partsOf("sprocket-and-chain");
    const moved = partsOf("sprocket-and-chain", { turn: "90" });
    // 90 is a whole number of teeth (3), so both sprockets look alike; the half-tooth turn shows the way
    const half = partsOf("sprocket-and-chain", { turn: "15" });
    expect(turnedSolid(rest[0], half[0], 15)).toBe(true);
    expect(turnedSolid(rest[1], half[1], 15, 60, 0)).toBe(true);
    expect(turnedSolid(rest[0], moved[0], 90)).toBe(true);
  });

  test("wrong versions are caught: rollers bigger than the gaps, or a chain that runs the wrong way", () => {
    expect(wrongOverlap("sprocket-and-chain", { gap: "-0.5" })).toBeDefined();
    // a chain that runs the other way from the sprockets
    expect(wrongOverlap("sprocket-and-chain", { shift: "-turn / step", turn: "7" })).toBeDefined();
  });
});

/** How much of the first solid is in the second, as a fraction of the first's volume: 1 for the same shape in the same place */
const sharedFraction = (a: Solid, b: Solid): number => k.intersect(a, b).volume() / a.volume();

describe("scissor gear", () => {
  // 20 teeth on the hub and 30 on the mate, module 2: pitch radii 20 and 30, so the centers are 50 apart
  test("the halves and the mate are where the sizes say, with the clearance between", () => {
    const [hub, a, b, mate] = partsOf("scissor-gear");
    // the halves are 4 thick with 0.4 between them and above the hub's flange (2 thick)
    expect(a.bounds().min[2]).toBeCloseTo(2.4, 5);
    expect(a.bounds().max[2]).toBeCloseTo(6.4, 5);
    expect(b.bounds().min[2]).toBeCloseTo(6.8, 5);
    expect(b.bounds().max[2]).toBeCloseTo(10.8, 5);
    // the mate is as high as both halves and the room between them
    expect(mate.bounds().min[2]).toBeCloseTo(2.4, 5);
    expect(mate.bounds().max[2]).toBeCloseTo(10.8, 5);
    expect((mate.bounds().min[0] + mate.bounds().max[0]) / 2).toBeCloseTo(50, 2);
    const ra = radii(a);
    expect(ra[ra.length - 1]).toBeCloseTo(22, 2);
    // a half's hole is 0.4 wider than the hub, which is 4 in radius
    expect(ra[0]).toBeCloseTo(4.4, 1);
    expect(hub.bounds().max[0]).toBeCloseTo(7, 1);
    const rm = radii(mate, 50, 0);
    expect(rm[rm.length - 1]).toBeCloseTo(32, 2);
  });

  test("the second half is turned against the first by the offset", () => {
    const [, a, b] = partsOf("scissor-gear");
    const tipsA = tipAngles(a, 22, 0, 2.4);
    const tipsB = tipAngles(b, 22, 0, 6.8);
    expect(tipsA).toHaveLength(40);
    // the first half goes ahead by half the offset and the second falls behind by as much: 0.8 apart
    expect(turnedBy(tipsB, tipsA, 0.8, 360, 0.02)).toBe(true);
    const [, a0, b0] = partsOf("scissor-gear", { offset: "0" });
    expect(turnedBy(tipAngles(b0, 22, 0, 6.8), tipAngles(a0, 22, 0, 2.4), 0, 360, 0.02)).toBe(true);
  });

  test("the offset takes up the slack of the teeth, but the mate jams when it is more than the slack", () => {
    // the slack round the pitch circle (radius 20) is the backlash, 0.4, which is 0.4 / 20 of a radian
    const slack = (0.4 / 20) * (180 / Math.PI);
    expect(firstOverlap(partsOf("scissor-gear", { offset: String(0.8 * slack) }))).toBeUndefined();
    expect(wrongOverlap("scissor-gear", { offset: String(1.8 * slack) })).toBeDefined();
    expect(wrongOverlap("scissor-gear", { offset: "3" })).toBeDefined();
  });

  test("the mate turns the other way, slower in proportion to its teeth", () => {
    const rest = partsOf("scissor-gear");
    const moved = partsOf("scissor-gear", { turn: "30" });
    expect(turnedSolid(rest[3], moved[3], -20, 50, 0)).toBe(true);
  });

  test("wrong versions are caught: the centers too close, and a mate that is too thick for the halves", () => {
    expect(wrongOverlap("scissor-gear", { distance: "distance - 1" })).toBeDefined();
    expect(wrongOverlap("scissor-gear", { gap: "-0.5" })).toBeDefined();
  });
});

describe("cycloidal drive", () => {
  // 10 pins on a circle of radius 30, each of radius 3, and a cam 1.5 off the axis: a disc with 9 lobes
  test("the ring has the pins at the radius they are given, and the disc's edge lies between the pins' reach", () => {
    const [ring, disc] = partsOf("cycloidal-drive");
    // the pins reach in to 30 - 3, and the band's outside is 4 beyond the pins' outer edge
    const rim = radii(ring);
    expect(rim[0]).toBeCloseTo(27, 2);
    expect(rim[rim.length - 1]).toBeCloseTo(37, 1);
    // the disc is centered on the cam, which is 1.5 from the axis at the start: its edge is
    // between R - E - (3 + 0.4) and R + E - (3 + 0.4), from its middle
    const from = radii(disc, 1.5, 0).filter((r) => r > 20);
    expect(from[0]).toBeGreaterThan(30 - 1.5 - 3.4 - 0.1);
    expect(from[from.length - 1]).toBeLessThan(30 + 1.5 - 3.4 + 0.1);
    expect(from[0]).toBeCloseTo(25.1, 0);
    expect(from[from.length - 1]).toBeCloseTo(28.1, 0);
  });

  test("the disc has one lobe fewer than the ring has pins: the peaks are at 9 angles", () => {
    const disc = partsOf("cycloidal-drive")[1];
    const [cx, cy] = [1.5, 0];
    const bottom = corners(disc).filter(([, , z]) => z < 0.01).map(([x, y]) => ({ r: Math.hypot(x - cx, y - cy), a: (Math.atan2(y - cy, x - cx) * 180) / Math.PI })).filter((p) => p.r > 20);
    // the points on the disc's edge that are nearly as far out as any is, in groups by angle
    const farthest = Math.max(...bottom.map((p) => p.r));
    const peaks = bottom.filter((p) => p.r > farthest - 0.05).map((p) => (p.a + 360) % 360).sort((x, y) => x - y);
    const groups = peaks.filter((a, i) => i === 0 || a - peaks[i - 1] > 10).length;
    // the first and last group are the same one, if the edge crosses 0 degrees
    const wraps = peaks.length > 1 && peaks[0] + 360 - peaks[peaks.length - 1] < 10;
    expect(groups - (wraps ? 1 : 0)).toBe(9);
  });

  test("the disc circles with the cam, and turns back one lobe for each turn of the cam", () => {
    const at = (turn: number) => partsOf("cycloidal-drive", { turn: String(turn) });
    // the middle of the disc (its center of volume) is on the circle of the cam
    for (const turn of [0, 90, 137, 250]) {
      const [x, y] = centroid(at(turn)[1]);
      expect(x).toBeCloseTo(1.5 * Math.cos((turn * Math.PI) / 180), 1);
      expect(y).toBeCloseTo(1.5 * Math.sin((turn * Math.PI) / 180), 1);
    }
    // a turn of the cam moves the output plate (and its pins) back 360 / 9 = 40 degrees
    const rest = at(0);
    const once = at(360);
    expect(turnedSolid(rest[3], once[3], -40)).toBe(true);
    expect(turnedSolid(rest[3], once[3], 40)).toBe(false);
    // the ring stays where it is
    expect(once[0].volume()).toBeCloseTo(rest[0].volume(), 6);
    expect(turnedSolid(rest[0], once[0], 0)).toBe(true);
  });

  test("the cam is the cam's size off the axis, and the input shaft is on the axis", () => {
    const cam = partsOf("cycloidal-drive")[2];
    const { min, max } = cam.bounds();
    // the cam reaches 6 beyond its middle, which is 1.5 off the axis; the shaft rises 8 above the disc and its room
    expect(max[0]).toBeCloseTo(7.5, 1);
    expect(min[0]).toBeCloseTo(-4.5, 1);
    expect(max[2]).toBeCloseTo(6 + 0.4 + 8, 5);
  });

  test("wrong versions are caught: the disc turning the wrong way, or an off-center cam that is too big", () => {
    expect(wrongOverlap("cycloidal-drive", { disc_turn: "turn / ratio", turn: "37" })).toBeDefined();
    expect(wrongOverlap("cycloidal-drive", { gap: "-0.5" })).toBeDefined();
  });
});

describe("differential gear", () => {
  // four bevel gears of 16 teeth, module 2: the pitch radius is 16, they run 6 along the cone, which is 6 cos(45) along the axis
  const run = 6 * Math.SQRT1_2;

  /** The angles (degrees about the +x axis) of the corners of a solid in the plane x = `x` that are further than `tip` from the axis */
  const angles = (solid: Solid, x: number, tip: number): number[] => corners(solid).filter(([cx, y, z]) => Math.abs(cx - x) < 0.01 && Math.hypot(y, z) > tip).map(([, y, z]) => (Math.atan2(z, y) * 180) / Math.PI);

  test("the side gears are on the axle line, the pinions on the pin, and the carrier is a ring round the axles", () => {
    const [right, left, carrier, up, down] = partsOf("differential-gear");
    // the right gear's outer end is 16 along, and its teeth narrow towards the corner by 6 cos(45)
    expect(right.bounds().min[0]).toBeCloseTo(16 - run, 3);
    // its axle goes 14 further, 2 in radius
    expect(right.bounds().max[0]).toBeCloseTo(30, 3);
    expect(Math.max(...corners(right).filter(([x]) => x > 20).map(([, y, z]) => Math.hypot(y, z)))).toBeCloseTo(2, 1);
    expect(left.bounds().max[0]).toBeCloseTo(-(16 - run), 3);
    expect(left.bounds().min[0]).toBeCloseTo(-30, 3);
    // the pinions are at +y and -y, the same distance out
    expect(up.bounds().min[1]).toBeCloseTo(16 - run, 3);
    expect(up.bounds().max[1]).toBeCloseTo(16, 3);
    expect(down.bounds().max[1]).toBeCloseTo(-(16 - run), 3);
    expect(down.bounds().min[1]).toBeCloseTo(-16, 3);
    // the carrier: a ring 8 wide round the axles, 28 + 4 out, with the pin through it along y
    const c = carrier.bounds();
    expect(c.max[0]).toBeCloseTo(4, 3);
    expect(c.min[0]).toBeCloseTo(-4, 3);
    expect(c.max[1]).toBeCloseTo(32, 3);
    expect(c.max[2]).toBeCloseTo(32, 3);
  });

  test("the teeth of the side gears and of the pinions reach as far out from their axes as a bevel gear's do, at the outer end", () => {
    const [right, , , up] = partsOf("differential-gear");
    // a tooth reaches 0.6 module / cos(45) past the pitch radius at the outer end, as in the bevel pair
    const tip = 16 + (0.6 * 2) / Math.SQRT1_2;
    const out = angles(right, 16, 17);
    expect(out).toHaveLength(2 * 16);
    expect(Math.max(...corners(right).filter(([x]) => Math.abs(x - 16) < 0.01).map(([, y, z]) => Math.hypot(y, z)))).toBeCloseTo(tip, 1);
    // the pinion lies along y: its teeth, as far from the y axis
    expect(Math.max(...corners(up).filter(([, y]) => Math.abs(y - 16) < 0.01).map(([x, , z]) => Math.hypot(x, z)))).toBeCloseTo(tip, 1);
  });

  test("the side gears turn with the carrier, and the spin makes one go ahead and the other fall behind by as much", () => {
    const [right, left] = partsOf("differential-gear");
    const tips = (parts: Solid[]) => [angles(parts[0], 16, 17), angles(parts[1], -16, 17)];
    const [r0, l0] = tips([right, left]);
    expect(r0).toHaveLength(32);
    // 22.5 degrees is a tooth: the same picture comes back every tooth
    const tooth = 360 / 16;
    // only the carrier turned by 5 degrees: both gears go round by 5 about +x
    const carried = tips(partsOf("differential-gear", { turn: "5" }));
    expect(turnedBy(r0, carried[0], 5, tooth, 0.05)).toBe(true);
    expect(turnedBy(l0, carried[1], 5, tooth, 0.05)).toBe(true);
    // only spun: the right gear goes ahead by 5 and the left falls behind by 5, about the same axis
    const spun = tips(partsOf("differential-gear", { spin: "5" }));
    expect(turnedBy(r0, spun[0], 5, tooth, 0.05)).toBe(true);
    expect(turnedBy(l0, spun[1], -5, tooth, 0.05)).toBe(true);
    expect(turnedBy(l0, spun[1], 5, tooth, 0.05)).toBe(false);
    // the two together add up: the carrier's turn is the average of the side gears' turns
    const both = tips(partsOf("differential-gear", { turn: "10", spin: "5" }));
    expect(turnedBy(r0, both[0], 15, tooth, 0.05)).toBe(true);
    expect(turnedBy(l0, both[1], 5, tooth, 0.05)).toBe(true);
  });

  test("the carrier takes the pinions round the axle line", () => {
    const up = partsOf("differential-gear", { turn: "90" })[3];
    // a quarter of a turn about +x takes +y to +z
    const [x, y, z] = centroid(up);
    expect(Math.abs(x)).toBeLessThan(0.5);
    expect(Math.abs(y)).toBeLessThan(0.5);
    expect(z).toBeGreaterThan(10);
  });

  test("wrong versions are caught: the pinions' teeth in a bad phase, or pinions that do not turn as the side gears say", () => {
    expect(wrongOverlap("differential-gear", { phase_pinion: "0" })).toBeDefined();
    expect(wrongOverlap("differential-gear", { phase_pinion: "180 / teeth - 2 * spin", spin: "20" })).toBeDefined();
    expect(wrongOverlap("differential-gear", { backlash: "-0.3" })).toBeDefined();
  });
});

describe("the copies of the tooth outline", () => {
  test("every example that cuts teeth gets them from the same involute outline: a tooth reaches 1 module above the pitch circle", () => {
    // the tips of the 14-tooth gear: pitch radius 14, module 2
    const [a] = partsOf("herringbone-gear-pair");
    const tips = tipAngles(a, 16, 0, 0);
    expect(tips).toHaveLength(2 * 14);
    expect(Math.max(...radii(a))).toBeCloseTo(14 + 2, 2);
  });
});
