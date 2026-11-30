import { beforeAll, describe, expect, test } from "vitest";
import type { Kernel, Solid } from "../src/cadfly/geometry/kernel";
import { overlapVolume } from "../src/cadfly/geometry/clearance";
import { createManifoldKernel } from "../src/cadfly/geometry/manifold";
import { type RunResult, runProgram } from "../src/cadfly/language/run";
import { BUILD, type Program } from "../src/cadfly/language/types";
import { readExample } from "../src/cadfly/examples/read";
import { chainLinks, fourBarLinkage, genevaDrive, livingHinge, universalJoint } from "../src/cadfly/examples/linkages";
import type { ExampleSpec } from "../src/cadfly/examples/types";

/**
 * The linkage examples: the living hinge is one body, and each print-in-place
 * example is made of separate bodies that never touch, at every pose the
 * example allows. The tests also build designs that are deliberately wrong
 * (no clearance, a pose beyond the range) to show that the checks can fail.
 */

let k: Kernel;
beforeAll(async () => {
  k = await createManifoldKernel();
});

/** How many separate bodies a solid is made of: its triangles, joined where they share a corner, make this many groups */
function bodies(solid: Solid): number {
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

/** A copy of an example's program, with some of the variables of `build` given other values (as text) */
function withVariables(spec: ExampleSpec, values: Record<string, string | number>): Program {
  const program = structuredClone(readExample(spec).program);
  const build = program.find((s) => s.name === BUILD)!;
  for (const [name, value] of Object.entries(values)) {
    const found = build.blocks.find((b) => b.kind === "set" && b.args.name === name);
    if (!found) throw new Error(`no variable ${name}`);
    found.args.value = String(value);
  }
  return program;
}

/** Run an example with the overlap check on, with some variables changed */
function build(spec: ExampleSpec, values: Record<string, string | number> = {}): RunResult {
  return runProgram(k, withVariables(spec, values), {}, false, true);
}

/** The parts that overlap an earlier part, as "later overlaps earlier" */
const clashes = (r: RunResult) => r.shapes.filter((s) => s.clash !== undefined).map((s) => `${s.name} overlaps ${s.clash}`);

/** The names of the parts */
const names = (r: RunResult) => r.shapes.map((s) => s.name);

/** The bounds of a solid, as [minx, miny, minz, maxx, maxy, maxz] */
function box6(s: Solid): number[] {
  const { min, max } = s.bounds();
  return [...min, ...max];
}

/** The angles (or lengths) from `from` to `to`, `step` apart, without the rounding of repeated adding */
function range(from: number, to: number, step: number): number[] {
  return Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
}

/**
 * Check one pose of a print-in-place example: it builds, it is valid, it has
 * exactly `parts` parts, no two of them overlap, and they are `parts` separate
 * bodies when merged.
 */
function expectFree(spec: ExampleSpec, parts: number, values: Record<string, string | number> = {}) {
  const r = build(spec, values);
  expect(r.problem, JSON.stringify(values)).toBeUndefined();
  expect(r.combined!.isValid()).toBe(true);
  expect(r.shapes.length).toBe(parts);
  expect(clashes(r), JSON.stringify(values)).toEqual([]);
  expect(bodies(r.combined!), JSON.stringify(values)).toBe(parts);
}

describe("living hinge", () => {
  let r: RunResult;
  beforeAll(() => {
    r = build(livingHinge);
  });

  test("is one body that builds", () => {
    expect(r.problem).toBeUndefined();
    expect(r.combined!.isValid()).toBe(true);
    expect(bodies(r.combined!)).toBe(1);
  });

  test("is two panels and the gap between them wide, and as tall as a panel", () => {
    // 30 mm panels either side of a 2 mm strip, 40 mm along the hinge, 3 mm thick
    const [x0, y0, z0, x1, y1, z1] = box6(r.combined!);
    expect([x1 - x0, y1 - y0, z1 - z0].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([62, 40, 3]);
    expect(z0).toBeCloseTo(0, 6);
  });

  test("holds two panels and a strip that is only as thick as it says", () => {
    // two 30 x 40 x 3 panels, and the strip's 0.6 mm across the 2 mm between them (its laps are inside the panels)
    const expected = 2 * 30 * 40 * 3 + 2 * 40 * 0.6;
    expect(r.combined!.volume()).toBeGreaterThan(expected * 0.99);
    expect(r.combined!.volume()).toBeLessThan(expected * 1.01);
  });

  test("a thicker strip makes a heavier hinge, and a longer one a wider hinge", () => {
    const thicker = build(livingHinge, { thick: 1.2 }).combined!.volume();
    expect(thicker - r.combined!.volume()).toBeCloseTo(2 * 40 * 0.6, 0);
    const longer = box6(build(livingHinge, { strip: 4 }).combined!);
    expect(longer[3] - longer[0]).toBeCloseTo(64, 6);
  });

  test("a strip that does not reach the panels is a separate body, so the test can fail", () => {
    expect(bodies(build(livingHinge, { lap: -0.5 }).combined!)).toBe(3);
  });
});

describe("chain links", () => {
  /** The stretch (mm) from close to taut that the links allow, with 0.5 mm of margin from where they touch */
  const STRETCHES = range(-1.5, 1.5, 0.5);

  test("is five separate bodies of the right size", () => {
    const r = build(chainLinks);
    expectFree(chainLinks, 5);
    expect(names(r)).toEqual(Array(5).fill("chain_link"));
    // five links 22 mm long, 12.96 mm apart (middle to middle), and 9.8 mm wide (a 3.8 mm hole and two 3 mm bars) and as high
    const [x0, y0, z0, x1, y1, z1] = box6(r.combined!);
    expect(x1 - x0).toBeCloseTo(4 * 12.96 + 22, 3);
    expect(y1 - y0).toBeCloseTo(9.8, 3);
    expect(z0).toBeCloseTo(0, 3);
    expect(z1 - z0).toBeCloseTo(9.8, 3);
  });

  test("each link is a ring of the right volume", () => {
    // a 22 x 9.8 ring with round ends, a 16 x 3.8 hole with round ends, 3 mm thick
    const rounded = (w: number, h: number) => w * h - (4 - Math.PI) * (h / 2) ** 2;
    const link = (rounded(22, 9.8) - rounded(16, 3.8)) * 3;
    const r = build(chainLinks);
    for (const shape of r.shapes) {
      expect(shape.solid.volume()).toBeGreaterThan(link * 0.98);
      expect(shape.solid.volume()).toBeLessThan(link * 1.02);
    }
  });

  test.each(STRETCHES)("the links are free at a stretch of %s mm", (stretch) => {
    expectFree(chainLinks, 5, { stretch });
  });

  test("the links are not free when pulled too tight or too far", () => {
    expect(clashes(build(chainLinks, { stretch: -3 })).length).toBeGreaterThan(0);
    expect(clashes(build(chainLinks, { stretch: 3 })).length).toBeGreaterThan(0);
  });

  test("a hole no wider than the link is thick, or a negative clearance, is found", () => {
    expect(clashes(build(chainLinks, { hole_w: 2.4 })).length).toBeGreaterThan(0);
    expect(clashes(build(chainLinks, { gap: -0.3 })).length).toBeGreaterThan(0);
  });
});

describe("universal joint", () => {
  /** The angles (degrees) each yoke swings through from the straight joint, both ways */
  const ANGLES = range(-25, 25, 5);

  test("is a yoke, a cross and a yoke, separate", () => {
    const r = build(universalJoint);
    expectFree(universalJoint, 3);
    expect(names(r)).toEqual(["yoke A", "cross", "yoke B"]);
  });

  test("is as long as two shafts, two bases and a ball, and as wide as the arms", () => {
    // each side: 3 mm to the base, 5 mm of base, 15 mm of shaft, past the 5 mm ball; the arms end 5.4 + 3 mm out
    const [x0, y0, z0, x1, y1, z1] = box6(build(universalJoint).combined!);
    expect([x0, x1]).toEqual([expect.closeTo(-28, 3), expect.closeTo(28, 3)]);
    expect([y0, y1]).toEqual([expect.closeTo(-8.4, 3), expect.closeTo(8.4, 3)]);
    expect([z0, z1]).toEqual([expect.closeTo(-8.4, 3), expect.closeTo(8.4, 3)]);
  });

  test("the cross is a ball with two pins through it", () => {
    // a 5 mm ball, and two 2 mm pins 16 mm long that stick out of it by 3 mm each way (2 x 2 x 3 mm of pin is 2 x pi x 4 x 3)
    const ball = (4 / 3) * Math.PI * 125;
    const outside = 4 * Math.PI * 4 * 3;
    const cross = build(universalJoint).shapes[1].solid.volume();
    expect(cross).toBeGreaterThan((ball + outside) * 0.97);
    expect(cross).toBeLessThan((ball + outside) * 1.03);
  });

  test.each(ANGLES)("is free with the second yoke bent %s degrees", (bend) => {
    expectFree(universalJoint, 3, { bend });
  });

  test.each(ANGLES)("is free with the first yoke tilted %s degrees", (tilt) => {
    expectFree(universalJoint, 3, { tilt });
  });

  test.each([[20, 20], [20, -20], [-20, 20], [-20, -20]])("is free at the corner of both swings: bend %s, tilt %s", (bend, tilt) => {
    expectFree(universalJoint, 3, { bend, tilt });
  });

  test("a bend far beyond the range, or no clearance, is found", () => {
    expect(clashes(build(universalJoint, { bend: 45 })).length).toBeGreaterThan(0);
    expect(clashes(build(universalJoint, { tilt: 45 })).length).toBeGreaterThan(0);
    expect(clashes(build(universalJoint, { gap: -0.3 })).length).toBeGreaterThan(0);
  });
});

describe("four-bar linkage", () => {
  /** Every 15 degrees all the way round: the crank is the shortest link, so every angle is a pose */
  const CRANKS = range(0, 360, 15);

  test("is a ground, a crank, a coupler and a rocker, separate", () => {
    const r = build(fourBarLinkage);
    expectFree(fourBarLinkage, 4);
    expect(names(r)).toEqual(["ground", "crank", "coupler", "rocker"]);
  });

  test("the ground is as long as the pins are apart plus an end each side, and as tall as the pin heads", () => {
    // pins 40 apart, ends of radius 5; the heads end at 3 (ground) + 0.4 + 3 + 0.4 + 1.2 mm
    const [x0, y0, z0, x1, y1, z1] = box6(build(fourBarLinkage).shapes[0].solid);
    expect([x0, x1]).toEqual([expect.closeTo(-5, 3), expect.closeTo(45, 3)]);
    expect([y0, y1]).toEqual([expect.closeTo(-5, 3), expect.closeTo(5, 3)]);
    expect([z0, z1]).toEqual([expect.closeTo(0, 3), expect.closeTo(8, 3)]);
  });

  test("the coupler is the same bar at every angle, with a hole at each end", () => {
    // a 45 mm bar with ends of radius 5 is 45 x 10 and a circle of radius 5, less two holes of radius 2.4, 3 mm thick
    const bar = (45 * 10 + Math.PI * 25 - 2 * Math.PI * 2.4 ** 2) * 3;
    for (const crank of [0, 90, 200]) {
      const coupler = build(fourBarLinkage, { crank }).shapes[2].solid.volume();
      expect(coupler).toBeGreaterThan(bar * 0.98);
      expect(coupler).toBeLessThan(bar * 1.02);
    }
  });

  test("the pins are as far apart as the links are long, at any angle", () => {
    // the coupler's pin heads stand over the crank's end and the rocker's end: the crank's pin is on the crank,
    // 15 mm from the ground pin, so the crank's bounds reach 15 + 5 mm from it at angle 0 and 90
    const at0 = box6(build(fourBarLinkage, { crank: 0 }).shapes[1].solid);
    expect(at0[3]).toBeCloseTo(15 + 5, 1);
    const at90 = box6(build(fourBarLinkage, { crank: 90 }).shapes[1].solid);
    expect(at90[4]).toBeCloseTo(15 + 5, 1);
  });

  test.each(CRANKS)("is free with the crank at %s degrees", (crank) => {
    expectFree(fourBarLinkage, 4, { crank });
  });

  test("the rocker rocks: it does not turn all the way round", () => {
    const tops = CRANKS.map((crank) => box6(build(fourBarLinkage, { crank }).shapes[3].solid)[4]);
    // its far end moves a long way across, and stays above the ground's line (so the top of the rocker is more than its end's radius above it)
    const across = CRANKS.map((crank) => box6(build(fourBarLinkage, { crank }).shapes[3].solid)[3]);
    expect(Math.max(...across) - Math.min(...across)).toBeGreaterThan(5);
    expect(Math.min(...tops)).toBeGreaterThan(5 + 1);
  });

  test("no clearance is found at some angle, and so is a crank too long for the links", () => {
    expect(clashes(build(fourBarLinkage, { gap: -0.3 })).length).toBeGreaterThan(0);
    // a coupler that cannot reach is a problem, not a pose
    expect(build(fourBarLinkage, { coupler_len: 5 }).problem).toBeDefined();
  });
});

describe("geneva drive", () => {
  /** Half a turn each way in 7.5 degree steps (the pin is in a slot for the middle 90 of every 360) */
  const TURNS = range(-180, 180, 7.5);

  test("is a base, a driver and a slotted wheel, separate", () => {
    const r = build(genevaDrive);
    expectFree(genevaDrive, 3);
    expect(names(r)).toEqual(["geneva_base", "geneva_driver", "geneva_wheel"]);
  });

  test("the slotted wheel is round with a slot at each quarter", () => {
    // outer radius 28.28 + 4.5 = 32.78; four slots 6.8 wide, cut through its rim, and the curved edges between them
    const wheel = build(genevaDrive).shapes[2].solid;
    const [x0, y0, , x1, y1] = box6(wheel);
    expect(x1 - x0).toBeLessThan(2 * 32.78);
    expect(y1 - y0).toBeLessThan(2 * 32.78);
    const disc = Math.PI * 32.78 ** 2 * 4;
    expect(wheel.volume()).toBeLessThan(disc);
    // the slots alone take at least four slots' worth of the rim to the hole: 4 x 6.8 x (32.78 - 8.3) x 4 mm
    expect(wheel.volume()).toBeLessThan(disc - 4 * 6.8 * (32.78 - 8.3) * 4 * 0.99);
  });

  test.each(TURNS)("is free with the driver at %s degrees", (turn) => {
    expectFree(genevaDrive, 3, { turn });
  });

  test("the slotted wheel is held still while the pin is out of its slot", () => {
    const wheel = (turn: number) => build(genevaDrive, { turn }).shapes[2].solid;
    const held = wheel(60);
    // at every driver angle from 90 to 300 degrees the wheel is the same shape in the same place (a quarter turn of it is the same shape)
    for (const turn of [90, 135, 180, 225, 300]) {
      expect(overlapVolume(k, wheel(turn), held)).toBeGreaterThan(held.volume() * 0.999);
    }
  });

  test("the driver's rim stops the wheel being turned while the pin is out of its slot", () => {
    // held, a quarter turn from the pin's last push: -45 degrees. Turned a little either way, the wheel meets the rim.
    expect(clashes(build(genevaDrive, { turn: 180, wheel_turn: -45 }))).toEqual([]);
    expect(clashes(build(genevaDrive, { turn: 180, wheel_turn: -35 })).length).toBeGreaterThan(0);
    expect(clashes(build(genevaDrive, { turn: 180, wheel_turn: -55 })).length).toBeGreaterThan(0);
  });

  test("the slotted wheel's angle is the true angle of the pin, not an approximation", () => {
    // the angle from the line of centres, worked out with the arctangent: pin at 28.28 mm round a driver 40 mm away
    const reach = 40 * Math.sin(Math.PI / 4);
    for (const turn of [-40, -20, 10, 30, 44]) {
      const a = (turn * Math.PI) / 180;
      const truth = (Math.atan2(-reach * Math.sin(a), 40 - reach * Math.cos(a)) * 180) / Math.PI;
      const exact = build(genevaDrive, { turn, wheel_turn: truth }).shapes[2].solid;
      const posed = build(genevaDrive, { turn }).shapes[2].solid;
      expect(overlapVolume(k, exact, posed)).toBeGreaterThan(posed.volume() * 0.9995);
    }
  });

  test("a slotted wheel that is 8 degrees out of step with the pin is found", () => {
    const program = withVariables(genevaDrive, { turn: 20 });
    const found = program.find((sc) => sc.name === BUILD)!.blocks.find((b) => b.kind === "set" && b.args.name === "wheel_turn")!;
    found.args.value = `(${found.args.value}) + 8`;
    const r = runProgram(k, program, {}, false, true);
    expect(r.problem).toBeUndefined();
    expect(clashes(r).length).toBeGreaterThan(0);
  });

  test("a driver with no clearance is found", () => {
    expect(clashes(build(genevaDrive, { gap: -0.3 })).length).toBeGreaterThan(0);
  });
});
