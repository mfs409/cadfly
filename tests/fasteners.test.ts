import { describe, expect, test } from "vitest";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import * as fasteners from "../src/cadfly/examples/fasteners";
import { readExample } from "../src/cadfly/examples/read";
import type { ExampleSpec } from "../src/cadfly/examples/types";
import { OVERLAP_VOLUME, overlapVolume, sweepOverlap, TurnAxis } from "../src/cadfly/geometry/clearance";
import type { Kernel, MeshData, Solid } from "../src/cadfly/geometry/kernel";
import { sharedKernel } from "./helpers/kernel";
import { setVariables } from "./helpers/variables";
import { validateProgram } from "blockspression/src/language/format";
import { type RunResult } from "../src/cadfly/cad/run";
import { runProgram } from "../src/cadfly/cad/run";
import type { Program } from "blockspression/src/language/types";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The fastener examples: each builds, the parts that must stay apart do
 * not overlap wherever their pose variable is set, and the sizes that matter
 * (the coupon's gaps, the nut's pocket, the countersink, the insert's hole, the
 * thread's pitch, the spring's turns) are measured on the built shapes with
 * probes, not worked out again from the formulas of the examples.
 */

const k = await sharedKernel();

/** The examples of the file, as they are written */
const SPECS: ExampleSpec[] = Object.values(fasteners);

/** The example with this id, as a program to change */
function programOf(id: string, variables: Record<string, number> = {}): Program {
  const spec = SPECS.find((s) => s.id === id);
  if (!spec) throw new Error(`no example ${id}`);
  const program = structuredClone(readExample(spec).program);
  setVariables(program, variables);
  return program;
}

/** Build an example with its variables set, checking for overlaps, and with nothing wrong */
function built(id: string, variables: Record<string, number> = {}): RunResult {
  const r = runProgram(k, programOf(id, variables), {}, false, true);
  expect(r.problem, `${id} ${JSON.stringify(variables)}`).toBeUndefined();
  expect(r.combined!.isValid()).toBe(true);
  return r;
}

/** The shape at the top of the program with this name */
function part(r: RunResult, name: string): Solid {
  const found = r.shapes.find((s) => s.name === name);
  if (!found) throw new Error(`no part ${name} in ${r.shapes.map((s) => s.name).join(", ")}`);
  return found.solid;
}

/** The parts that were marked as overlapping an earlier one, as "name overlaps other" */
const clashes = (r: RunResult) => r.shapes.filter((s) => s.clash !== undefined).map((s) => `${s.name} overlaps ${s.clash}`);

/** How many separate bodies a mesh holds: triangles that share a corner (the same place, to a thousandth of a mm) are one body */
function bodies(mesh: MeshData): number {
  const parent: number[] = [];
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const corner = new Map<string, number>();
  const idOf = (p: number) => {
    const key = [0, 1, 2].map((d) => mesh.positions[3 * p + d].toFixed(3)).join(",");
    if (!corner.has(key)) {
      corner.set(key, parent.length);
      parent.push(parent.length);
    }
    return corner.get(key)!;
  };
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = [idOf(mesh.indices[i]), idOf(mesh.indices[i + 1]), idOf(mesh.indices[i + 2])];
    parent[find(a)] = find(b);
    parent[find(b)] = find(c);
  }
  return new Set(parent.map((_, i) => find(i))).size;
}

/** The numbers from `from` up to `to` (both included), `step` apart */
const range = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step + 1e-9) + 1 }, (_, i) => from + i * step);

/** The bounds of a solid as [minx, miny, minz, maxx, maxy, maxz] */
function box6(s: Solid): number[] {
  const { min, max } = s.bounds();
  return [...min, ...max];
}

/** Move a solid by this much */
const moved = (s: Solid, by: [number, number, number]) => k.place(s, { position: by });

/** A solid moved so that the middle of its footprint is at x, y and its bottom is at z */
function seatedAt(s: Solid, x: number, y: number, z: number): Solid {
  const { min, max } = s.bounds();
  return moved(s, [x - (min[0] + max[0]) / 2, y - (min[1] + max[1]) / 2, z - min[2]]);
}

/** A round probe of this radius and height with its bottom at z, over x, y; its curve has 48 sides, like the examples' */
const roundProbe = (r: number, h: number, x: number, y: number, z: number) => seatedAt(k.cylinder(r, r, h, 48), x, y, z);

/** A box of probe, from low to high on each axis */
const slab = (low: [number, number, number], high: [number, number, number]) => seatedAt(k.box(high[0] - low[0], high[1] - low[1], high[2] - low[2]), (low[0] + high[0]) / 2, (low[1] + high[1]) / 2, low[2]);

/**
 * The hole through a part as a solid: what is left of a probe box once the
 * part is taken out of it. The box must be inside the part's outline, and sit
 * where the part is solid all round the hole.
 */
const voidIn = (part: Solid, low: [number, number, number], high: [number, number, number]) => k.subtract(slab(low, high), part);

/** How far a solid reaches along x or y from the middle of its bounds, taken as half its width */
const halfWidth = (s: Solid, axis: 0 | 1) => (s.bounds().max[axis] - s.bounds().min[axis]) / 2;

/** A hexagonal nut that is `across` across the flats and `thick` thick, with its corners on the x axis, sitting at z over the middle of x, y */
function nut(across: number, thick: number, x: number, y: number, z: number): Solid {
  const corner = across / 2 / Math.cos(Math.PI / 6);
  let hex = k.cylinder(corner, corner, thick, 6);
  // the kernel's first corner may be on either axis: turn the hexagon if it is not on x
  const { min, max } = hex.bounds();
  if (max[0] - min[0] < max[1] - min[1]) hex = k.place(hex, { rotation: [0, 0, 30] });
  return seatedAt(hex, x, y, z);
}

/** The biggest solid, scaled about its middle in x and y, that does not overlap the other part: found by halving the range */
function largestScale(solid: Solid, container: Solid, low: number, high: number): number {
  const { min, max } = solid.bounds();
  const [cx, cy] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];
  const at = (s: number) => {
    const scaled = k.scale(solid, [s, s, 1]);
    const b = scaled.bounds();
    return moved(scaled, [cx - (b.min[0] + b.max[0]) / 2, cy - (b.min[1] + b.max[1]) / 2, 0]);
  };
  let [lo, hi] = [low, high];
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (overlapVolume(k, at(mid), container) > OVERLAP_VOLUME) hi = mid;
    else lo = mid;
  }
  return lo;
}

describe("the fastener examples", () => {
  test("each is written as a valid example with the id it is listed under", () => {
    expect(SPECS.map((s) => s.id).sort()).toEqual(["ball-detent", "bolt-head-pocket", "cantilever-snap-fit", "clearance-test-coupon", "coil-spring", "countersunk-hole", "heat-set-insert-hole", "jar-and-lid", "leaf-spring", "nut-pocket", "snap-in-roller", "standoff"]);
    for (const spec of SPECS) {
      expect(spec.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(spec.name.length).toBeGreaterThan(0);
      expect(spec.description.length).toBeGreaterThan(20);
      expect(spec.description.length).toBeLessThanOrEqual(140);
      validateProgram(CAD_BLOCKS, structuredClone(readExample(spec).program));
    }
  });

  test("each builds with nothing wrong, as a valid solid, with no part overlapping another", () => {
    for (const spec of SPECS) {
      const r = built(spec.id);
      expect(r.shapes.length, spec.id).toBeGreaterThanOrEqual(1);
      expect(clashes(r), spec.id).toEqual([]);
    }
  });
});

describe("clearance test coupon", () => {
  const WANTED = [0.1, 0.2, 0.3, 0.4, 0.5];
  const centers = [-28, -14, 0, 14, 28];

  /** The measured gaps: the width of each hole minus the width of the pin through it, half each, in the middle of the plate's thickness */
  function gaps(r: RunResult): number[] {
    return centers.map((x) => {
      const hole = halfWidth(voidIn(part(r, "plate"), [x - 3.5, -3.5, 2.2], [x + 3.5, 3.5, 2.6]), 0);
      const pin = halfWidth(k.intersect(part(r, "pins"), slab([x - 3.5, -3.5, 2.2], [x + 3.5, 3.5, 2.6])), 0);
      return hole - pin;
    });
  }

  test("the plate and the five pins are six separate bodies", () => {
    const r = built("clearance-test-coupon");
    expect(r.shapes.map((s) => s.name)).toEqual(["plate", "pins"]);
    expect(bodies(part(r, "plate").mesh())).toBe(1);
    expect(bodies(part(r, "pins").mesh())).toBe(5);
    expect(bodies(r.combined!.mesh())).toBe(6);
  });

  test("the gaps between each pin and its hole are 0.1 to 0.5 mm, measured", () => {
    gaps(built("clearance-test-coupon")).forEach((g, i) => expect(g, `pair ${i}`).toBeCloseTo(WANTED[i], 2));
  });

  test("a different start and step give the gaps that were set", () => {
    gaps(built("clearance-test-coupon", { first_gap: 0.25, gap_step: 0.05 })).forEach((g, i) => expect(g, `pair ${i}`).toBeCloseTo(0.25 + i * 0.05, 2));
  });

  test("each pin is held in: its foot and head are wider than its hole, and a layer gap from the plate", () => {
    const r = built("clearance-test-coupon");
    const pins = part(r, "pins");
    const plate = part(r, "plate");
    // the pins can move about a layer gap up or down and no more
    expect(overlapVolume(k, moved(pins, [0, 0, 0.3]), plate)).toBeLessThan(OVERLAP_VOLUME);
    expect(overlapVolume(k, moved(pins, [0, 0, -0.3]), plate)).toBeLessThan(OVERLAP_VOLUME);
    expect(overlapVolume(k, moved(pins, [0, 0, 1]), plate)).toBeGreaterThan(OVERLAP_VOLUME);
    expect(overlapVolume(k, moved(pins, [0, 0, -1]), plate)).toBeGreaterThan(OVERLAP_VOLUME);
  });

  test("the plate is 70 by 14 and the pins stand above it", () => {
    const r = built("clearance-test-coupon");
    expect(box6(part(r, "plate"))).toEqual([-35, -7, 1.2, 35, 7, 4.2].map((v) => expect.closeTo(v, 3)));
    // the heads are 1 thick, a layer gap above the plate
    expect(part(r, "pins").bounds().max[2]).toBeCloseTo(5.6, 3);
    expect(part(r, "pins").bounds().min[2]).toBeCloseTo(0, 3);
  });

  test("every pin turns freely in its hole: a full turn about its own axis never overlaps the plate", () => {
    const r = built("clearance-test-coupon");
    for (const x of centers) {
      const pin = k.intersect(part(r, "pins"), slab([x - 5, -5, -1], [x + 5, 5, 10]));
      const steps = sweepOverlap(k, [part(r, "plate")], pin, { axis: TurnAxis.Z, through: [x, 0, 0] }, 0, 360);
      expect(steps.filter((s) => s.overlap > 0), `pin at ${x}`).toEqual([]);
    }
  });

  test("a negative first gap, which makes pins that do not fit, is caught", () => {
    expect(clashes(built("clearance-test-coupon", { first_gap: -0.2 }))).toEqual(["pins overlaps plate"]);
  });
});

/** The usual screw sizes: number, across the flats of a nut and a hex head, thickness of a nut, height of a head, radius of an insert's hole, length of an insert */
const SCREW_SIZES: [number, number, number, number, number, number][] = [
  [2, 4, 1.6, 1.4, 1.6, 4],
  [2.5, 5, 2, 1.7, 1.8, 4],
  [3, 5.5, 2.4, 2, 2, 5.7],
  [4, 7, 3.2, 2.8, 2.8, 8.1],
  [5, 8, 4, 3.5, 3.2, 9.5],
];

/** How much of a solid is inside a box: its volume, which is 0 where it has been cut away */
const solidIn = (p: Solid, x: [number, number], y: [number, number], z: [number, number]) => k.intersect(p, slab([x[0], y[0], z[0]], [x[1], y[1], z[1]])).volume();

/** A solid turned about the vertical line through x, y, as a hexagon pocket would stop it from doing */
const turnedAbout = (s: Solid, x: number, degrees: number) => k.place(k.place(s, { position: [-x, 0, 0] }), { rotation: [0, 0, degrees], position: [x, 0, 0] });

describe("nut pocket", () => {
  /** The example's parts, with its variables set */
  const parts = (v: Record<string, number> = {}) => built("nut-pocket", v);
  const plate = (v: Record<string, number> = {}) => part(parts(v), "plate");

  test("the plate is one body, 40 by 24 by 14, with a nut outside the slot that is not touching it", () => {
    const r = parts();
    expect(r.shapes.map((s) => s.name)).toEqual(["plate", "nut"]);
    expect(clashes(r)).toEqual([]);
    expect(bodies(part(r, "plate").mesh())).toBe(1);
    expect(box6(part(r, "plate"))).toEqual([-20, -12, 0, 20, 12, 14].map((v) => expect.closeTo(v, 3)));
  });

  for (const [size, flats, nut] of SCREW_SIZES) {
    test(`M${size}: the pocket is ${flats + 0.4} across the flats and ${nut + 0.2} high, the slot runs out of the plate, and the screw's hole goes through`, () => {
      const p = plate({ screw_size: size });
      const half = flats / 2 + 0.2;
      // the pocket is at x = -8 and stands 4 up; its flats face y, and it is empty up to them and solid just beyond
      expect(solidIn(p, [-8.3, -7.7], [half - 0.1, half - 0.02], [4.05, 4 + nut + 0.1])).toBeLessThan(0.001);
      expect(solidIn(p, [-8.3, -7.7], [half + 0.02, half + 0.1], [4.05, 4 + nut + 0.1])).toBeGreaterThan(0.001);
      // it is empty up to its height, and solid above and below
      expect(solidIn(p, [-8.3, -7.7], [half - 0.3, half - 0.02], [4.05, 4 + nut + 0.15])).toBeLessThan(0.001);
      expect(solidIn(p, [-8.3, -7.7], [half - 0.3, half - 0.02], [4 + nut + 0.25, 4 + nut + 0.4])).toBeGreaterThan(0.001);
      expect(solidIn(p, [-8.3, -7.7], [half - 0.3, half - 0.02], [3.6, 3.95])).toBeGreaterThan(0.001);
      // the slot is as wide as the pocket, and runs out through the edge of the plate
      expect(solidIn(p, [10, 12], [-half + 0.1, half - 0.1], [4.05, 4 + nut + 0.1])).toBeLessThan(0.001);
      expect(solidIn(p, [19, 19.9], [-half + 0.1, half - 0.1], [4.05, 4 + nut + 0.1])).toBeLessThan(0.001);
      // the hole for the screw is size + 0.4 across and goes right through
      const r = size / 2 + 0.2;
      expect(solidIn(p, [-8 + r - 0.1, -8 + r - 0.02], [-0.05, 0.05], [0.5, 2])).toBeLessThan(0.0001);
      expect(solidIn(p, [-8 + r + 0.02, -8 + r + 0.1], [-0.05, 0.05], [0.5, 2])).toBeGreaterThan(0.0001);
      expect(solidIn(p, [-8.1, -7.9], [-0.1, 0.1], [10, 13.9])).toBeLessThan(0.001);
    });

    test(`M${size}: the nut is ${flats} across the flats and ${nut} thick, sits in the pocket, and slides out along the slot without touching`, () => {
      const r = parts({ screw_size: size, slide: 0 });
      const nutSolid = part(r, "nut");
      const b = nutSolid.bounds();
      expect(b.max[1]).toBeCloseTo(flats / 2, 2);
      expect(b.max[2] - b.min[2]).toBeCloseTo(nut, 2);
      expect(b.min[2]).toBeCloseTo(4.1, 2);
      expect(clashes(r)).toEqual([]);
      for (const slide of [5, 10, 20, 30, 40]) expect(clashes(parts({ screw_size: size, slide })), `slide ${slide}`).toEqual([]);
      // and it is clear of the plate by the time it is out of the edge
      expect(part(parts({ screw_size: size, slide: 40 }), "nut").bounds().min[0]).toBeGreaterThan(20);
    });
  }

  test("seated, the nut cannot be turned, as its corners meet the sides of the pocket", () => {
    const r = parts({ slide: 0 });
    expect(overlapVolume(k, turnedAbout(part(r, "nut"), -8, 30), part(r, "plate"))).toBeGreaterThan(OVERLAP_VOLUME);
  });

  test("a size that is not in the table still makes a pocket, a little bigger than the screw", () => {
    const p = plate({ screw_size: 6 });
    expect(solidIn(p, [-8.3, -7.7], [-0.2, 0.2], [0.5, 2])).toBeLessThan(0.001);
    expect(solidIn(p, [-8.3, -7.7], [4.5, 5.2], [4.1, 4.5])).toBeLessThan(0.001);
  });

  test("a bigger slack makes the pocket bigger by that much on each side", () => {
    const p = plate({ slack: 0.5 });
    expect(solidIn(p, [-8.3, -7.7], [2.9, 3.2], [4.05, 6.4])).toBeLessThan(0.001);
    expect(solidIn(p, [-8.3, -7.7], [3.27, 3.4], [4.05, 6.4])).toBeGreaterThan(0.001);
  });
});

describe("bolt head pocket", () => {
  const parts = (v: Record<string, number> = {}) => built("bolt-head-pocket", v);
  const plate = (v: Record<string, number> = {}) => part(parts(v), "plate");

  test("the plate is one body, 30 by 24 by 14, with a bolt hovering over it", () => {
    const r = parts();
    expect(r.shapes.map((s) => s.name)).toEqual(["plate", "bolt"]);
    expect(clashes(r)).toEqual([]);
    expect(bodies(part(r, "plate").mesh())).toBe(1);
    expect(box6(part(r, "plate"))).toEqual([-15, -12, 0, 15, 12, 14].map((v) => expect.closeTo(v, 3)));
  });

  for (const [size, flats, , head] of SCREW_SIZES) {
    test(`M${size}: the pocket is ${flats + 0.4} across the flats and open at the top, ${head + 0.2} deep, and the shank's hole goes through`, () => {
      const p = plate({ screw_size: size });
      const half = flats / 2 + 0.2;
      const floor = 14 - head - 0.2;
      expect(solidIn(p, [-0.3, 0.3], [half - 0.1, half - 0.02], [floor + 0.05, 13.95])).toBeLessThan(0.001);
      expect(solidIn(p, [-0.3, 0.3], [half + 0.02, half + 0.1], [floor + 0.05, 13.95])).toBeGreaterThan(0.001);
      expect(solidIn(p, [-0.3, 0.3], [half - 0.3, half - 0.02], [floor - 0.2, floor - 0.05])).toBeGreaterThan(0.001);
      // the hole is size + 0.4 across, and goes through the bottom of the plate
      const r = size / 2 + 0.2;
      expect(solidIn(p, [r - 0.1, r - 0.02], [-0.05, 0.05], [0.5, 2])).toBeLessThan(0.0001);
      expect(solidIn(p, [r + 0.02, r + 0.1], [-0.05, 0.05], [0.5, 2])).toBeGreaterThan(0.0001);
      expect(solidIn(p, [-0.1, 0.1], [-0.1, 0.1], [0, 1])).toBeLessThan(0.001);
    });

    test(`M${size}: the bolt's head is ${flats} across the flats and ${head} tall, and it lifts out of the pocket without touching`, () => {
      const r = parts({ screw_size: size, lift: 0 });
      const bolt = part(r, "bolt");
      expect(bolt.bounds().max[1]).toBeCloseTo(flats / 2, 2);
      // the head's top is half the slack below the top face, and the shank is 18 under the head
      expect(bolt.bounds().max[2]).toBeCloseTo(13.9, 2);
      expect(bolt.bounds().min[2]).toBeCloseTo(14 - head - 0.1 - 18, 2);
      expect(clashes(r)).toEqual([]);
      for (const lift of [2, 5, 10, 20, 30]) expect(clashes(parts({ screw_size: size, lift })), `lift ${lift}`).toEqual([]);
    });
  }

  test("seated, the bolt cannot be turned, as the corners of its head meet the sides of the pocket", () => {
    const r = parts({ lift: 0 });
    expect(overlapVolume(k, turnedAbout(part(r, "bolt"), 0, 30), part(r, "plate"))).toBeGreaterThan(OVERLAP_VOLUME);
  });

  test("a size that is not in the table still makes a pocket and a bolt, a little bigger than the screw", () => {
    const r = parts({ screw_size: 6 });
    expect(clashes(r)).toEqual([]);
    expect(solidIn(part(r, "plate"), [-0.3, 0.3], [-0.2, 0.2], [0.5, 2])).toBeLessThan(0.001);
  });
});

describe("heat-set insert hole", () => {
  const parts = (v: Record<string, number> = {}) => built("heat-set-insert-hole", v);
  const plate = (v: Record<string, number> = {}) => part(parts(v), "plate");

  test("the plate is one body, 30 by 24 by 14, with an insert above it that is not touching", () => {
    const r = parts();
    expect(r.shapes.map((s) => s.name)).toEqual(["plate", "insert"]);
    expect(clashes(r)).toEqual([]);
    expect(bodies(part(r, "plate").mesh())).toBe(1);
    expect(box6(part(r, "plate"))).toEqual([-15, -12, 0, 15, 12, 14].map((v) => expect.closeTo(v, 3)));
  });

  for (const [size, , , , radius, length] of SCREW_SIZES) {
    test(`M${size}: the hole is ${radius * 2} across and ${length + 1} deep from the top, wider at the mouth and with a narrow pocket at its foot`, () => {
      const p = plate({ screw_size: size });
      // the floor of the hole is length + 1 below the top face, which is 14 up
      const floor = 14 - length - 1;
      const mid = [0 - 0.1, 0.1] as [number, number];
      // the wall of the hole, away from the mouth: empty inside the radius and solid beyond
      expect(solidIn(p, [radius - 0.1, radius - 0.02], [-0.05, 0.05], [floor + 2, floor + 3])).toBeLessThan(0.0001);
      expect(solidIn(p, [radius + 0.02, radius + 0.1], [-0.05, 0.05], [floor + 2, floor + 3])).toBeGreaterThan(0.0001);
      // the pocket below the floor is narrower than the hole and 1.5 deep
      expect(solidIn(p, mid, [-0.1, 0.1], [floor + 0.05, floor + 0.5])).toBeLessThan(0.001);
      expect(solidIn(p, [radius * 0.7 + 0.1, radius * 0.7 + 0.3], [-0.05, 0.05], [floor - 1.4, floor - 0.1])).toBeGreaterThan(0.0001);
      expect(solidIn(p, mid, [-0.1, 0.1], [floor - 1.4, floor - 0.1])).toBeLessThan(0.001);
      expect(solidIn(p, mid, [-0.1, 0.1], [floor - 1.9, floor - 1.6])).toBeGreaterThan(0.001);
      // at the mouth the funnel is wider than the hole
      expect(solidIn(p, [radius + 0.1, radius + 0.2], [-0.05, 0.05], [13.9, 13.99])).toBeLessThan(0.0001);
    });

    test(`M${size}: the insert is a tube ${radius * 2 - 0.1} across and ${length} long, with a hole for the screw, and it goes into the hole without touching`, () => {
      const r = parts({ screw_size: size });
      const insert = part(r, "insert");
      expect(insert.bounds().max[0]).toBeCloseTo(radius - 0.05, 2);
      expect(insert.bounds().max[2] - insert.bounds().min[2]).toBeCloseTo(length, 2);
      // the bore is the screw's size
      const bore = size / 2;
      expect(solidIn(insert, [bore - 0.1, bore - 0.02], [-0.05, 0.05], [insert.bounds().min[2] + 1, insert.bounds().min[2] + 2])).toBeLessThan(0.0001);
      expect(solidIn(insert, [bore + 0.02, bore + 0.1], [-0.05, 0.05], [insert.bounds().min[2] + 1, insert.bounds().min[2] + 2])).toBeGreaterThan(0.0001);
      for (const lift of [0, 0.5, 2, 5, 10, 20]) expect(clashes(parts({ screw_size: size, lift })), `lift ${lift}`).toEqual([]);
      // seated, the insert's bottom is half a mm above the floor of its hole, and its top is half a mm below the top face
      const seated = part(parts({ screw_size: size, lift: 0 }), "insert").bounds();
      expect(seated.min[2]).toBeCloseTo(14 - length - 0.5, 2);
      expect(seated.max[2]).toBeCloseTo(13.5, 2);
    });
  }

  test("adjust makes the hole wider or narrower by that much", () => {
    expect(solidIn(plate({ adjust: 0.3 }), [2.1, 2.2], [-0.05, 0.05], [9, 10])).toBeLessThan(0.0001);
    expect(solidIn(plate({ adjust: 0.3 }), [2.35, 2.5], [-0.05, 0.05], [9, 10])).toBeGreaterThan(0.0001);
    expect(solidIn(plate({ adjust: -0.3 }), [1.55, 1.68], [-0.05, 0.05], [9, 10])).toBeLessThan(0.0001);
    expect(solidIn(plate({ adjust: -0.3 }), [1.72, 1.9], [-0.05, 0.05], [9, 10])).toBeGreaterThan(0.0001);
  });

  test("a size that is not in the table still makes a hole and an insert", () => {
    const r = parts({ screw_size: 6 });
    expect(clashes(r)).toEqual([]);
    expect(solidIn(part(r, "plate"), [-0.1, 0.1], [-0.1, 0.1], [9, 13])).toBeLessThan(0.001);
  });
});

describe("countersunk hole", () => {
  const SCREW_LOW = 4.5;

  test("the plate and the screw are two bodies that do not overlap, and the screw head is flush", () => {
    const r = built("countersunk-hole");
    expect(r.shapes.map((s) => s.name)).toEqual(["plate", "screw"]);
    expect(clashes(r)).toEqual([]);
    expect(bodies(r.combined!.mesh())).toBe(2);
    // the head's top is at the plate's top face
    expect(part(r, "screw").bounds().max[2]).toBeCloseTo(6, 3);
    expect(part(r, "plate").bounds().max[2]).toBeCloseTo(6, 3);
  });

  test("the screw can be raised without overlapping the plate", () => {
    for (const lift of range(0, 10, 0.5)) expect(clashes(built("countersunk-hole", { lift })), `lift ${lift}`).toEqual([]);
  });

  test("the screw is held at a gap: moved down or aside by more than the slack, it overlaps", () => {
    const r = built("countersunk-hole");
    const screw = part(r, "screw");
    const plate = part(r, "plate");
    expect(overlapVolume(k, moved(screw, [0, 0, -0.1]), plate)).toBeLessThan(OVERLAP_VOLUME);
    expect(overlapVolume(k, moved(screw, [0.1, 0, 0]), plate)).toBeLessThan(OVERLAP_VOLUME);
    expect(overlapVolume(k, moved(screw, [0, 0, -0.5]), plate)).toBeGreaterThan(OVERLAP_VOLUME);
    expect(overlapVolume(k, moved(screw, [0.5, 0, 0]), plate)).toBeGreaterThan(OVERLAP_VOLUME);
  });

  test("the cone's walls slope at 45 degrees and the mouth is as wide as the head plus slack", () => {
    const plate = part(built("countersunk-hole"), "plate");
    // a head 6 across, a hole 0.2 wider all round: 3.2 at the top face, and each mm lower is a mm narrower
    const mouth = halfWidth(voidIn(plate, [-5, -5, 5.98], [5, 5, 5.99]), 0);
    expect(mouth).toBeGreaterThan(3.17);
    expect(mouth).toBeLessThan(3.2);
    const lower = halfWidth(voidIn(plate, [-5, -5, 4.98], [5, 5, 4.99]), 0);
    expect(mouth - lower).toBeCloseTo(1, 1);
    // below the cone, the shank's hole is 1.7 wide
    expect(halfWidth(voidIn(plate, [-5, -5, 2], [5, 5, 3]), 0)).toBeCloseTo(1.7, 1);
    expect(SCREW_LOW).toBeLessThan(5);
  });

  test("a bigger head makes a bigger countersink and the screw still fits", () => {
    const r = built("countersunk-hole", { head_radius: 4.5 });
    expect(clashes(r)).toEqual([]);
    expect(halfWidth(voidIn(part(r, "plate"), [-8, -8, 5.98], [8, 8, 5.99]), 0)).toBeGreaterThan(4.6);
    expect(part(r, "screw").bounds().max[2]).toBeCloseTo(6, 3);
  });

  test("the screw turned about its own axis never overlaps the plate", () => {
    const r = built("countersunk-hole");
    const steps = sweepOverlap(k, [part(r, "plate")], part(r, "screw"), { axis: TurnAxis.Z, through: [0, 0, 0] }, 0, 360);
    expect(steps.filter((s) => s.overlap > 0)).toEqual([]);
  });

  test("a negative slack, which makes a hole that is too small for the screw, is caught", () => {
    expect(clashes(built("countersunk-hole", { slack: -0.2 }))).toEqual(["screw overlaps plate"]);
  });
});

describe("standoff", () => {
  test("the standoff and the two of the stacked pair are three separate shapes, each one body", () => {
    const r = built("standoff");
    expect(r.shapes.map((s) => s.name)).toEqual(["standoff", "lower standoff", "upper standoff"]);
    for (const s of r.shapes) expect(bodies(s.solid.mesh()), s.name).toBe(1);
  });

  test("a standoff is 8 across the flats and 10 tall, the pair stacks to 20", () => {
    const r = built("standoff");
    const lone = part(r, "standoff");
    expect(halfWidth(lone, 1) * 2).toBeCloseTo(8, 3);
    expect(halfWidth(lone, 0) * 2).toBeCloseTo(8 / Math.cos(Math.PI / 6), 2);
    expect(lone.bounds().max[2]).toBeCloseTo(10, 3);
    // the pair: the spigot rises 2 above the lower one, and the upper one covers it
    expect(part(r, "lower standoff").bounds().max[2]).toBeCloseTo(12, 3);
    expect(part(r, "upper standoff").bounds().max[2]).toBeCloseTo(20, 3);
    expect(part(r, "upper standoff").bounds().min[2]).toBeCloseTo(10, 3);
  });

  test("an M3 screw (3 wide) goes through both of a stacked pair, and a 3.5 wide one does not", () => {
    const r = built("standoff");
    const pair = k.union(part(r, "lower standoff"), part(r, "upper standoff"));
    expect(overlapVolume(k, roundProbe(1.5, 24, 12, 0, -2), pair)).toBeLessThan(OVERLAP_VOLUME);
    expect(overlapVolume(k, roundProbe(1.75, 24, 12, 0, -2), pair)).toBeGreaterThan(OVERLAP_VOLUME);
    expect(overlapVolume(k, roundProbe(1.5, 24, -12, 0, -2), part(r, "standoff"))).toBeLessThan(OVERLAP_VOLUME);
  });

  test("lifted by any amount, the upper standoff never overlaps the lower one", () => {
    for (const lift of range(0, 8, 0.5)) expect(clashes(built("standoff", { lift })), `lift ${lift}`).toEqual([]);
  });

  test("the spigot locates the upper standoff: moved aside by more than 0.2 it overlaps, by 0.1 it does not", () => {
    const r = built("standoff");
    const upper = part(r, "upper standoff");
    const lower = part(r, "lower standoff");
    expect(overlapVolume(k, moved(upper, [0.1, 0, 0]), lower)).toBeLessThan(OVERLAP_VOLUME);
    expect(overlapVolume(k, moved(upper, [0.5, 0, 0]), lower)).toBeGreaterThan(OVERLAP_VOLUME);
    // and with it lifted by 2.2 it is clear of the spigot, so it can then slide
    expect(overlapVolume(k, moved(upper, [0.5, 0, 2.2]), lower)).toBeLessThan(OVERLAP_VOLUME);
  });

  test("the upper standoff turned a full turn about the screw's axis, on the spigot, never overlaps the lower one", () => {
    const r = built("standoff");
    const steps = sweepOverlap(k, [part(r, "lower standoff")], part(r, "upper standoff"), { axis: TurnAxis.Z, through: [12, 0, 0] }, 0, 360);
    expect(steps.length).toBeGreaterThan(30);
    expect(steps.filter((s) => s.overlap > 0)).toEqual([]);
  });

  test("a negative gap, which makes a recess too small for its spigot, is caught", () => {
    expect(clashes(built("standoff", { gap: -0.2 }))).toEqual(["upper standoff overlaps lower standoff"]);
  });
});

describe("jar and lid", () => {
  const LEAD = 6;

  test("the jar and the lid are two bodies, sized as set", () => {
    const r = built("jar-and-lid");
    expect(r.shapes.map((s) => s.name)).toEqual(["jar", "lid"]);
    expect(bodies(r.combined!.mesh())).toBe(2);
    expect(box6(part(r, "jar"))).toEqual([-18, -18, 0, 18, 18, 37].map((v) => expect.closeTo(v, 2)));
    // the lid is a gap above the shoulder of the jar, and 10 tall
    expect(part(r, "lid").bounds().min[2]).toBeCloseTo(30.4, 3);
    expect(part(r, "lid").bounds().max[2]).toBeCloseTo(40.4, 3);
  });

  test("the thread is a ridge that rises above the neck's core, spiralling: its crest direction turns as it climbs", () => {
    const jar = part(built("jar-and-lid"), "jar");
    // the neck at 14 core and a crest of 15.4: a slice reaches 15.4 along the crest and 14 across it
    const around = (z: number) => {
      const s = k.intersect(jar, slab([-20, -20, z], [20, 20, z + 0.05]));
      return [halfWidth(s, 0), halfWidth(s, 1)];
    };
    const [bottomX, bottomY] = around(31);
    expect(Math.max(bottomX, bottomY)).toBeGreaterThan(15);
    expect(Math.max(bottomX, bottomY)).toBeLessThan(15.45);
    expect(Math.min(bottomX, bottomY)).toBeLessThan(14.8);
    // a quarter of the lead higher (1.5 mm, which is a quarter of a turn) the crest has turned a quarter turn
    const [quarterX, quarterY] = around(31 + LEAD / 4);
    expect(quarterX - quarterY).toBeCloseTo(-(bottomX - bottomY), 1);
  });

  // Every angle is its own test, so that one slow build cannot time out the rest.
  const TURNS = [...range(0, 360, 15), ...range(375, 720, 45)];
  test.each(TURNS)("turned off the jar by %i degrees, the lid never overlaps it", { timeout: 180_000 }, (turn) => {
    expect(clashes(built("jar-and-lid", { turn })), `turn ${turn}`).toEqual([]);
  });

  test("lifted straight up, the lid clears the thread once its bottom is above the neck's top", () => {
    // the neck's top is at 37
    for (const lift of [7, 12, 20]) expect(clashes(built("jar-and-lid", { turn: 100, lift })), `lift ${lift}`).toEqual([]);
    expect(clashes(built("jar-and-lid", { lift: 1 }))).toEqual(["lid overlaps jar"]);
  });

  test("a turn raises the lid by the lead: 3 mm for a half turn, 6 for a full turn", () => {
    for (const [turn, rise] of [[0, 0], [90, 1.5], [180, 3], [360, 6], [540, 9]]) {
      expect(part(built("jar-and-lid", { turn }), "lid").bounds().min[2], `turn ${turn}`).toBeCloseTo(30.4 + rise, 3);
    }
  });

  test("the thread holds the lid: turning it without raising it, or raising it without turning it, overlaps the jar", () => {
    const r = built("jar-and-lid");
    const jar = part(r, "jar");
    const lid = part(r, "lid");
    // 45 degrees turned about the axle with no rise
    expect(overlapVolume(k, k.place(lid, { rotation: [0, 0, 45] }), jar)).toBeGreaterThan(OVERLAP_VOLUME);
    // raised by 1.5 with no turn
    expect(overlapVolume(k, moved(lid, [0, 0, 1.5]), jar)).toBeGreaterThan(OVERLAP_VOLUME);
    // and sideways
    expect(overlapVolume(k, moved(lid, [1, 0, 0]), jar)).toBeGreaterThan(OVERLAP_VOLUME);
    // but the right turn and rise together is a clear screw motion: 45 degrees and 0.75
    const screwed = moved(k.place(lid, { rotation: [0, 0, 45] }), [0, 0, LEAD / 8]);
    expect(overlapVolume(k, screwed, jar)).toBeLessThan(OVERLAP_VOLUME);
  });

  test("the lid stops at the shoulder: screwed on a little further, it runs into the jar", () => {
    expect(clashes(built("jar-and-lid", { turn: -10 }))).toEqual([]);
    expect(clashes(built("jar-and-lid", { turn: -30 }))).toEqual(["lid overlaps jar"]);
  });

  test("a negative gap, which makes a lid too tight for the thread, is caught", () => {
    expect(clashes(built("jar-and-lid", { gap: -0.3 }))).toEqual(["lid overlaps jar"]);
  });
});

describe("cantilever snap fit", () => {
  const HOOK = { x: 2.8 };

  /** How far from the beam's hook the lid, lifted by drop, is: the overlap of the two as a volume */
  const hooked = (v: Record<string, number>) => clashes(built("cantilever-snap-fit", v));

  test("the base (with its beam) and the lid are two bodies", () => {
    const r = built("cantilever-snap-fit");
    expect(r.shapes.map((s) => s.name)).toEqual(["base", "lid"]);
    expect(bodies(r.combined!.mesh())).toBe(2);
    // the beam is 12 long on a 3 thick base
    expect(part(r, "base").bounds().max[2]).toBeCloseTo(15, 3);
  });

  test("the beam is 1.6 thick and 8 wide, with a hook that sticks out 1.2 beyond it", () => {
    const base = part(built("cantilever-snap-fit"), "base");
    const beam = k.intersect(base, slab([-5, -5, 9], [5, 5, 9.5]));
    expect(box6(beam)).toEqual([0, -4, 9, 1.6, 4, 9.5].map((v) => expect.closeTo(v, 2)));
    const hook = k.intersect(base, slab([-5, -5, 12.6], [5, 5, 12.7]));
    expect(hook.bounds().max[0]).toBeCloseTo(HOOK.x, 1);
    // the hook's top slopes back to the beam's face
    expect(k.intersect(base, slab([-5, -5, 14.9], [5, 5, 15])).bounds().max[0]).toBeLessThan(1.7);
  });

  test("seated, the lid is held a gap below the hook, and free to move a little up", () => {
    const r = built("cantilever-snap-fit");
    expect(clashes(r)).toEqual([]);
    const lid = part(r, "lid");
    const base = part(r, "base");
    // 0.3 up and 0.3 down are free, 0.5 up runs into the hook's underside, and a lid that went down 0.5 is into the rails
    expect(overlapVolume(k, moved(lid, [0, 0, 0.3]), base)).toBeLessThan(OVERLAP_VOLUME);
    expect(overlapVolume(k, moved(lid, [0, 0, 0.5]), base)).toBeGreaterThan(OVERLAP_VOLUME);
    expect(overlapVolume(k, moved(lid, [0, 0, -0.5]), base)).toBeGreaterThan(OVERLAP_VOLUME);
  });

  test("with the beam straight, a lid lifted past the seat is stopped by the hook until it is clear above it", () => {
    for (const drop of [1, 2, 3, 4, 5]) expect(hooked({ drop }), `drop ${drop}`).toEqual(["lid overlaps base"]);
    for (const drop of [6.5, 8, 12]) expect(hooked({ drop }), `drop ${drop}`).toEqual([]);
  });

  test("with the beam bent aside by 1.1 to 1.4, the lid passes the hook at any height", () => {
    for (const flex of [1.1, 1.2, 1.4]) {
      for (const drop of range(0, 10, 0.5)) expect(hooked({ flex, drop }), `flex ${flex} drop ${drop}`).toEqual([]);
    }
  });

  test("bending the beam by too little leaves the hook in the lid's way", () => {
    expect(hooked({ flex: 0.5, drop: 3 })).toEqual(["lid overlaps base"]);
  });

  test("a longer, thicker beam still works with the same rules", () => {
    expect(hooked({ beam_length: 16, beam_thickness: 2 })).toEqual([]);
    expect(hooked({ beam_length: 16, beam_thickness: 2, drop: 3 })).toEqual(["lid overlaps base"]);
    expect(part(built("cantilever-snap-fit", { beam_length: 16 }), "base").bounds().max[2]).toBeCloseTo(19, 3);
  });

  test("a hook with no overhang beyond the lid's window holds nothing: it lets the lid straight off", () => {
    // the window's edge is 0.4 past the beam, so a hook that sticks out less than that cannot catch
    expect(hooked({ overhang: 0.2, drop: 3 })).toEqual([]);
  });
});

describe("ball detent", () => {
  /** How high the ball's top is, as measured on the base: the highest point of the base near the ball's track */
  function ballTop(turn: number): number {
    const base = part(built("ball-detent", { turn }), "base");
    return k.intersect(base, slab([10, -2, 3], [18, 2, 20])).bounds().max[2];
  }

  test("the base (floor, axle, arm and ball) and the disc are two bodies", () => {
    const r = built("ball-detent");
    expect(r.shapes.map((s) => s.name)).toEqual(["base", "disc"]);
    expect(bodies(r.combined!.mesh())).toBe(2);
    // the disc is 40 across with a hub down to the floor's gap, and its flat plate is 4 thick
    expect(box6(part(r, "disc"))).toEqual([-20, -20, 2.4, 20, 20, 11.387].map((v) => expect.closeTo(v, 2)));
  });

  test("turned through two clicks and more, in small steps, the disc never overlaps the base", () => {
    for (const turn of [...range(0, 130, 1), -7, -33, -61, 200, 333]) expect(clashes(built("ball-detent", { turn })), `turn ${turn}`).toEqual([]);
  });

  test("the ball is up in a dimple at every notch, and pushed down between them", () => {
    // at rest the ball's top is 1.5 above its center, which is 0.5 above the arm's top at 6.6
    const up = 6.6 + 0.5 + 1.5;
    for (const turn of [0, 60, 120, 240, 300, -60]) expect(ballTop(turn), `turn ${turn}`).toBeCloseTo(up, 1);
    // half way between the notches the disc's flat underside holds it down by about 1.6
    for (const turn of [30, 90, 150]) {
      expect(ballTop(turn), `turn ${turn}`).toBeGreaterThan(up - 1.8);
      expect(ballTop(turn), `turn ${turn}`).toBeLessThan(up - 1.4);
    }
    // and it comes up gradually into the dimple
    expect(ballTop(5)).toBeLessThan(ballTop(3));
    expect(ballTop(3)).toBeLessThanOrEqual(up + 0.01);
  });

  test("the disc is the detent: turned off a notch without bending the arm, it runs into the ball", () => {
    const base = part(built("ball-detent", { turn: 0 }), "base");
    expect(overlapVolume(k, part(built("ball-detent", { turn: 0 }), "disc"), base)).toBeLessThan(OVERLAP_VOLUME);
    expect(overlapVolume(k, part(built("ball-detent", { turn: 20 }), "disc"), base)).toBeGreaterThan(OVERLAP_VOLUME);
  });

  test("the ball sits in the dimple at a distance from the disc, not touching it", () => {
    // the ball's top is in the dimple (above the disc's underside, which is at about 7.39), by more than 1
    const r = built("ball-detent");
    const underside = k.intersect(part(r, "disc"), slab([17, -1, 0], [19, 1, 30])).bounds().min[2];
    expect(underside).toBeCloseTo(7.387, 2);
    expect(ballTop(0) - underside).toBeGreaterThan(1);
  });

  test("a different number of notches is clicked into in the same way", () => {
    const r = built("ball-detent", { notches: 4, turn: 90 });
    expect(clashes(r)).toEqual([]);
    const ballUp = k.intersect(part(r, "base"), slab([10, -2, 3], [18, 2, 20])).bounds().max[2];
    expect(ballUp).toBeCloseTo(8.6, 1);
    // 45 degrees is half way between 4 notches
    expect(clashes(built("ball-detent", { notches: 4, turn: 45 }))).toEqual([]);
  });

  test("a negative gap, which puts the ball into the cone's wall, is caught", () => {
    expect(clashes(built("ball-detent", { gap: -0.2 }))).toEqual(["disc overlaps base"]);
  });
});

describe("coil spring", () => {
  /** The spring, built with the variables set */
  const spring = (v: Record<string, number> = {}) => part(built("coil-spring", v), "spring");

  /** How many bodies the spring leaves in a thin column at the wire's start angle: one for each pass of the wire, unless coils have merged */
  const crossings = (s: Solid) => bodies(k.intersect(s, slab([5.85, -0.15, 0], [6.15, 0.15, 40])).mesh());

  test("it is one body, as tall as 6 turns of 4 plus the wire's thickness, and as wide as the coil plus the wire", () => {
    const s = spring();
    expect(bodies(s.mesh())).toBe(1);
    const b = box6(s);
    expect(b[2]).toBeCloseTo(0, 3);
    expect(b[5]).toBeCloseTo(26.4, 2);
    expect(b[3]).toBeCloseTo(7.2, 1);
    expect(b[0]).toBeCloseTo(-7.2, 1);
  });

  test("its volume is the wire's, about pi r squared times the length of the helix, plus the rings", () => {
    const wire = Math.PI * 1.2 * 1.2 * 6 * Math.hypot(2 * Math.PI * 6, 4);
    const rings = 2 * Math.PI * (7.2 * 7.2 - 4.8 * 4.8) * 1;
    expect(spring().volume() / (wire + rings)).toBeGreaterThan(0.96);
    expect(spring().volume() / (wire + rings)).toBeLessThan(1.02);
  });

  test("there is a pass of wire for each turn, plus one, and a gap of pitch minus the wire's thickness between them", () => {
    const s = spring();
    expect(crossings(s)).toBe(7);
    // an interior pass is centered at 1.2 + 4k: the wire is 2.4 thick, so a gap of 1.6 lies above it
    for (const k2 of [1, 2, 3, 4, 5]) {
      const center = 1.2 + 4 * k2;
      expect(overlapVolume(k, s, slab([5.85, -0.15, center + 1.2 + 0.1], [6.15, 0.15, center + 4 - 1.2 - 0.1])), `gap above pass ${k2}`).toBeLessThan(OVERLAP_VOLUME);
      expect(overlapVolume(k, s, slab([5.85, -0.15, center - 1], [6.15, 0.15, center + 1])), `wire at pass ${k2}`).toBeGreaterThan(0.1);
    }
  });

  test("more turns and a different pitch and wire are as tall as they should be", () => {
    const s = spring({ turns: 4, pitch: 5, wire_radius: 1.5 });
    expect(s.bounds().max[2]).toBeCloseTo(3 + 20, 2);
    expect(crossings(s)).toBe(5);
    expect(bodies(s.mesh())).toBe(1);
  });

  test("squeezed up to the point where the coils nearly touch, it is one body that is shorter by the squeeze", () => {
    for (const squeeze of range(0, 7.2, 1.2)) {
      const s = spring({ squeeze });
      expect(bodies(s.mesh()), `squeeze ${squeeze}`).toBe(1);
      expect(s.bounds().max[2], `squeeze ${squeeze}`).toBeCloseTo(26.4 - squeeze, 2);
      expect(crossings(s), `squeeze ${squeeze}`).toBe(7);
    }
  });

  test("squeezed so that the wire is pushed into itself, the coils merge and it is caught", () => {
    // a pitch of 2 is less than the wire's thickness of 2.4, so half way between two passes (1 above the center of one) is wire
    const midway = (s: Solid, center: number, pitch: number) => overlapVolume(k, s, slab([5.85, -0.15, center + pitch / 2 - 0.1], [6.15, 0.15, center + pitch / 2 + 0.1]));
    expect(midway(spring(), 1.2 + 2 * 4, 4)).toBeLessThan(OVERLAP_VOLUME);
    expect(midway(spring({ squeeze: 12 }), 1.2 + 2 * 2, 2)).toBeGreaterThan(0.001);
  });
});

describe("leaf spring", () => {
  const spring = (v: Record<string, number> = {}) => part(built("leaf-spring", v), "spring");

  /** How many separate pieces a thin strip along x through the middle of the spring cuts: the block, the bars, and the platform */
  const alongPieces = (s: Solid) => bodies(k.intersect(s, slab([-10, -0.1, 0], [40, 0.1, 6])).mesh());

  test("the spring (block, strip and platform) is one body, and the stop is another", () => {
    const r = built("leaf-spring");
    expect(r.shapes.map((s) => s.name)).toEqual(["spring", "stop"]);
    expect(bodies(part(r, "spring").mesh())).toBe(1);
    expect(bodies(r.combined!.mesh())).toBe(2);
  });

  test("it is anchored at the left: the block's face is at 0 and the platform is at the far end", () => {
    const b = box6(spring());
    // the block is 6 thick behind its face at 0, and the platform ends at 6 pitches of 3 less a bar, plus 8
    expect(b[0]).toBeCloseTo(-6, 3);
    expect(b[3]).toBeCloseTo(24.8, 3);
    expect(b[2]).toBeCloseTo(0, 3);
    expect(b[5]).toBeCloseTo(6, 3);
  });

  test("a line through the middle cuts the block, the five bars and the platform, with gaps of 1.8 between", () => {
    const s = spring();
    expect(alongPieces(s)).toBe(7);
    // the line is cut by the 5 bars of 1.2, the block of 6 and the platform of 8
    const cut = k.intersect(s, slab([-10, -0.1, 0], [40, 0.1, 6])).volume();
    expect(cut).toBeCloseTo(0.2 * 6 * (6 + 5 * 1.2 + 8), 1);
    // the first bar is across 1.8 to 3, then one every 3 mm; the gaps are 1.8 wide, from the block's face at 0 and between each pair
    for (const left of [0, 3, 6, 9, 12]) {
      expect(overlapVolume(k, s, slab([left + 0.05, -0.1, 0], [left + 1.75, 0.1, 6])), `gap at ${left}`).toBeLessThan(OVERLAP_VOLUME);
      expect(overlapVolume(k, s, slab([left + 1.85, -0.1, 0], [left + 2.95, 0.1, 6])), `bar at ${left}`).toBeGreaterThan(0.1);
    }
  });

  test("it is a strip that goes back and forth: the links alternate between the two ends of the bars", () => {
    const s = spring();
    // the bars reach 6 from the middle along y, so the links are at y = -5.4 and +5.4 alternately, and cross all the gaps
    for (const [x, y] of [[3.9, 5.4], [6.9, -5.4], [9.9, 5.4], [12.9, -5.4]]) {
      expect(overlapVolume(k, s, slab([x - 0.1, y - 0.1, 0], [x + 0.1, y + 0.1, 6])), `link at ${x}, ${y}`).toBeGreaterThan(0.05);
      expect(overlapVolume(k, s, slab([x - 0.1, -y - 0.1, 0], [x + 0.1, -y + 0.1, 6])), `no link at ${x}, ${-y}`).toBeLessThan(OVERLAP_VOLUME);
    }
  });

  test("pulled or pushed through the whole of its range, it stays one body that keeps its gaps and never reaches the stop", () => {
    for (const pull of range(-8, 4, 1)) {
      const r = built("leaf-spring", { pull });
      expect(clashes(r), `pull ${pull}`).toEqual([]);
      expect(bodies(part(r, "spring").mesh()), `pull ${pull}`).toBe(1);
      expect(alongPieces(part(r, "spring")), `pull ${pull}`).toBe(7);
      // the platform moves by the pull
      expect(part(r, "spring").bounds().max[0], `pull ${pull}`).toBeCloseTo(24.8 + pull, 2);
    }
  });

  test("the stop is a gap of 0.4 past the platform's full travel", () => {
    const r = built("leaf-spring", { pull: 4 });
    expect(part(r, "stop").bounds().min[0] - part(r, "spring").bounds().max[0]).toBeCloseTo(0.4, 3);
    // so the platform, moved on by 0.5, would hit it
    expect(overlapVolume(k, moved(part(r, "spring"), [0.5, 0, 0]), part(r, "stop"))).toBeGreaterThan(OVERLAP_VOLUME);
  });

  test("the platform is not taken past the stop: it is caught when it is", () => {
    expect(clashes(built("leaf-spring", { pull: 4.6 }))).toEqual(["stop overlaps spring"]);
  });

  test("pushed together so far that the bars touch, the strip fuses and the line through it is cut in fewer pieces", () => {
    // a pitch of 1 is less than a bar's 1.2
    expect(alongPieces(spring({ pull: -12 }))).toBeLessThan(7);
  });
});

describe("snap-in roller", () => {
  /** The example's parts, with its variables set */
  const parts = (v: Record<string, number> = {}) => built("snap-in-roller", v);

  /** The shapes that overlap another, with the far end of the roller swung down by tilt and the far upright bent by flex */
  const swung = (tilt: number, flex: number, more: Record<string, number> = {}) => clashes(parts({ tilt, flex, ...more }));

  test("the roller and the frame are two separate bodies that do not touch", () => {
    const r = parts();
    expect(r.shapes.map((s) => s.name)).toEqual(["roller", "frame"]);
    expect(clashes(r)).toEqual([]);
    expect(bodies(r.combined!.mesh())).toBe(2);
  });

  test("the roller is 12 across and 30 long, with a bump of radius 2.5 in the middle of each end, standing on the ground", () => {
    const roller = part(parts(), "roller");
    expect(box6(roller)).toEqual([-6, -16.7, 0, 6, 16.7, 12].map((v) => expect.closeTo(v, 3)));
    expect(k.intersect(roller, slab([-10, -1, 5.9], [10, 1, 6.1])).bounds().max[0]).toBeCloseTo(6, 2);
    // past the body's end at 15 there is only the bump, and it is narrower than its full radius there
    const bump = k.intersect(roller, slab([-10, 15.4, 5.9], [10, 15.6, 6.1])).bounds();
    expect(bump.max[0]).toBeGreaterThan(1.8);
    expect(bump.max[0]).toBeLessThan(2.3);
  });

  test("the frame is a bridge over the roller with a thin upright hanging at each end, and the roller sticks out under it", () => {
    const r = parts();
    const frame = part(r, "frame");
    expect(box6(frame)).toEqual([-8, -19, 0.5, 8, 19, 16].map((v) => expect.closeTo(v, 3)));
    // the roller reaches the ground, and the frame stops half a mm above it
    expect(part(r, "roller").bounds().min[2]).toBeCloseTo(0, 3);
    const solid = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => k.intersect(frame, slab([x0, y0, z0], [x1, y1, z1])).volume();
    // away from the dimple an upright is the plate alone, from 16 to 17.5, and has nothing outside it
    expect(solid(6.5, 7.5, 16.1, 17.4, 2, 12)).toBeGreaterThan(1);
    expect(solid(6.5, 7.5, 17.6, 18.9, 2, 12)).toBeLessThan(0.001);
    // round the dimple the pad takes it out to 19
    expect(solid(2.5, 3.5, 17.6, 18.9, 5.5, 6.5)).toBeGreaterThan(1);
    // between the uprights there is the bridge, from 13 to 16, and nothing below it
    expect(solid(-8, 8, -15.9, 15.9, 13.1, 15.9)).toBeGreaterThan(100);
    expect(solid(-8, 8, -15.9, 15.9, 0, 12.9)).toBeLessThan(0.001);
  });

  test("each dimple is a round pocket in the inside face, a little wider than its bump, and not through the plate", () => {
    const frame = part(parts(), "frame");
    const solid = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => k.intersect(frame, slab([x0, y0, z0], [x1, y1, z1])).volume();
    // its middle is 1.8 before the face, and it is 2.9 in radius: 1.1 deep, and 2.27 across at the face
    expect(solid(-2, 2, 16.01, 16.1, 5.9, 6.1)).toBeLessThan(0.001);
    expect(solid(-0.1, 0.1, 16.5, 17.0, 5.9, 6.1)).toBeLessThan(0.001);
    expect(solid(-0.1, 0.1, 17.2, 17.4, 5.9, 6.1)).toBeGreaterThan(0.001);
    expect(solid(2.4, 2.6, 16.01, 16.1, 5.9, 6.1)).toBeGreaterThan(0.001);
    // and the same at the other end
    expect(solid(-0.1, 0.1, -17.0, -16.5, 5.9, 6.1)).toBeLessThan(0.001);
    expect(solid(-0.1, 0.1, -17.4, -17.2, 5.9, 6.1)).toBeGreaterThan(0.001);
  });

  test("the bumps stick out 0.7 past the faces, and seated the roller has 0.3 of play any way, and 0.5 along its length is too much", () => {
    const r = parts();
    const roller = part(r, "roller");
    const frame = part(r, "frame");
    expect(roller.bounds().max[1] - 16).toBeCloseTo(0.7, 3);
    for (const by of [[0, 0.3, 0], [0.3, 0, 0], [0, 0, 0.3], [0, -0.3, 0], [0, 0, -0.3]] as [number, number, number][]) {
      expect(overlapVolume(k, moved(roller, by), frame), `by ${by}`).toBeLessThan(OVERLAP_VOLUME);
    }
    // along its axis the bump has 0.4 before the bottom of the dimple, and sideways it has more, as the mouth is wider
    for (const by of [[0, 0.5, 0], [0, -0.5, 0], [0.9, 0, 0], [0, 0, 0.9], [0, 0, -0.9]] as [number, number, number][]) {
      expect(overlapVolume(k, moved(roller, by), frame), `by ${by}`).toBeGreaterThan(OVERLAP_VOLUME);
    }
  });

  test("swung in from below about its first bump, the roller is stopped by the face of the far upright until that bends away by 0.5", () => {
    expect(swung(1, 0)).toEqual([]);
    for (const tilt of [2, 3, 4, 5, 6, 7, 8, 9, 10]) expect(swung(tilt, 0), `tilt ${tilt}`).toEqual(["frame overlaps roller"]);
    expect(swung(4, 0.3)).toEqual(["frame overlaps roller"]);
    expect(swung(5, 0.4)).toEqual(["frame overlaps roller"]);
  });

  test("with the far upright bent away by 0.6, the roller swings all the way in", () => {
    for (const tilt of range(0, 10, 1)) expect(swung(tilt, 0.6), `tilt ${tilt}`).toEqual([]);
  });

  test("swung more than about 11 degrees, the end of the roller meets the first upright however far the other bends", () => {
    for (const tilt of [12, 15, 20, 30]) expect(swung(tilt, 1.5), `tilt ${tilt}`).toEqual(["frame overlaps roller"]);
  });

  test("bending the far upright moves only that upright, and its bottom away from the middle", () => {
    const frame = part(parts({ flex: 0.8 }), "frame");
    expect(frame.bounds().min[1]).toBeCloseTo(-19, 3);
    expect(frame.bounds().max[1]).toBeGreaterThan(19.8);
    expect(frame.bounds().max[1]).toBeLessThan(21);
  });

  test("a bigger bump takes more bending to get past, and a smaller one less", () => {
    expect(swung(4, 0.6, { bump: 1.3 })).toEqual(["frame overlaps roller"]);
    expect(swung(4, 0.4, { bump: 0.4 })).toEqual([]);
  });
});
