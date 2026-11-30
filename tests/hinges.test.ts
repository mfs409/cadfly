import { beforeAll, describe, expect, test } from "vitest";
import * as hinges from "../src/cadfly/examples/hinges";
import { readExample } from "../src/cadfly/examples/read";
import type { ExampleSpec } from "../src/cadfly/examples/types";
import { OVERLAP_VOLUME, overlapVolume, sweepOverlap, TurnAxis } from "../src/cadfly/geometry/clearance";
import type { Kernel, Solid, Vec3 } from "../src/cadfly/geometry/kernel";
import { createManifoldKernel } from "../src/cadfly/geometry/manifold";
import { type RunResult, runProgram } from "../src/cadfly/language/run";
import { BUILD, type Program } from "../src/cadfly/language/types";

/**
 * The hinge examples: each builds, its moving parts are separate bodies with
 * the clearance the example says it has (found by pushing one part against the
 * other until they touch, not by working the formula out again), and turning
 * its `open` variable never makes two parts overlap within the range the
 * example allows. The stops of the hinge with a stop and of the figure's
 * elbow are found by sweeping in the kernel, and compared with angles worked
 * out here from the corners of the built meshes. Each example has a design
 * that is deliberately wrong, to show that the checks can fail.
 */

let k: Kernel;
beforeAll(async () => {
  k = await createManifoldKernel();
});

/** The examples of the file, as they are written */
const SPECS: ExampleSpec[] = Object.values(hinges);

/** The example with this id, as a program to change, with some variables of `build` given other values */
function programOf(id: string, variables: Record<string, number> = {}): Program {
  const spec = SPECS.find((s) => s.id === id);
  if (!spec) throw new Error(`no example ${id}`);
  const program = structuredClone(readExample(spec).program);
  const build = program.find((s) => s.name === BUILD)!;
  for (const [name, value] of Object.entries(variables)) {
    const found = build.blocks.find((b) => b.kind === "set" && b.args.name === name);
    if (!found) throw new Error(`no variable ${name}`);
    found.args.value = String(value);
  }
  return program;
}

/**
 * Build an example with the overlap check on. The kernel lets go of what the
 * last build made first, so a solid from an earlier build is only good if it
 * was kept.
 */
function run(id: string, variables: Record<string, number> = {}): RunResult {
  k.release();
  return runProgram(k, programOf(id, variables), {}, false, true);
}

/** Build an example, with nothing wrong with it */
function built(id: string, variables: Record<string, number> = {}): RunResult {
  const r = run(id, variables);
  expect(r.problem, `${id} ${JSON.stringify(variables)}`).toBeUndefined();
  expect(r.combined!.isValid()).toBe(true);
  return r;
}

/** The parts that overlap an earlier part, as "later overlaps earlier" */
const clashes = (r: RunResult) => r.shapes.filter((s) => s.clash !== undefined).map((s) => `${s.name} overlaps ${s.clash}`);

/** The solid of the part with this name, kept past the next build */
function kept(r: RunResult, name: string): Solid {
  const found = r.shapes.find((s) => s.name === name);
  if (!found) throw new Error(`no part ${name} in ${r.shapes.map((s) => s.name).join(", ")}`);
  return k.keep(found.solid);
}

/** The corners of a solid's mesh */
function corners(s: Solid): Vec3[] {
  const { positions } = s.mesh();
  return Array.from({ length: positions.length / 3 }, (_, i) => [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]]);
}

/** How many separate bodies a solid is made of: triangles that share a corner (to a thousandth of a mm) are one body */
function bodies(solid: Solid): number {
  const { positions, indices } = solid.mesh();
  const parent: number[] = [];
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const corner = new Map<string, number>();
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

/** A solid moved by this much */
const moved = (s: Solid, by: Vec3) => k.place(s, { position: by });

/** The bounds of a solid as [minx, miny, minz, maxx, maxy, maxz] */
function box6(s: Solid): number[] {
  const { min, max } = s.bounds();
  return [...min, ...max];
}

/** The part of a solid inside a box (given by its two opposite corners), as a solid */
function slice(s: Solid, from: Vec3, to: Vec3): Solid {
  // the kernel's box is centered on the origin in all three directions
  const probe = moved(k.box(to[0] - from[0], to[1] - from[1], to[2] - from[2]), [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]);
  return k.intersect(s, probe);
}

/** The numbers from `from` up to `to` (both included), `step` apart */
const range = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step + 1e-9) + 1 }, (_, i) => from + i * step);

/** How far (mm) `part` can be pushed along a direction before it overlaps `other`: found by trying 0.02 mm further each time */
function room(other: Solid, part: Solid, direction: Vec3, most = 2): number {
  for (let s = 0.02; s <= most; s += 0.02) {
    if (overlapVolume(k, other, moved(part, direction.map((d) => d * s) as Vec3)) > OVERLAP_VOLUME) return s;
  }
  return most;
}

/** The smallest room `part` has against the others, pushed along any of these directions */
function tightest(others: Solid[], part: Solid, directions: Vec3[]): number {
  return Math.min(...others.flatMap((o) => directions.map((d) => room(o, part, d))));
}

/** The six directions along the axes */
const DIRECTIONS: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** The angles at which a swing of `moving` about the x axis through (0, 0, height) overlaps `stills` */
function sweepAngles(stills: Solid[], moving: Solid, height: number, from: number, to: number): number[] {
  return sweepOverlap(k, stills, moving, { axis: TurnAxis.X, through: [0, 0, height] }, from, to)
    .filter((step) => step.overlap > 0)
    .map((step) => step.angle);
}

/** The degrees in a radian */
const deg = (radians: number) => (radians * 180) / Math.PI;

describe("piano hinge", () => {
  let fixed: Solid;
  let moving: Solid;
  beforeAll(() => {
    const r = built("piano-hinge", { open: 0 });
    [fixed, moving] = [kept(r, "fixed leaf"), kept(r, "moving leaf")];
  });

  test("is two bodies, each leaf in one piece, with no overlap", () => {
    const r = built("piano-hinge");
    expect(r.shapes.map((s) => s.name)).toEqual(["fixed leaf", "moving leaf"]);
    expect(clashes(r)).toEqual([]);
    expect(bodies(r.shapes[0].solid)).toBe(1);
    expect(bodies(r.shapes[1].solid)).toBe(1);
    expect(bodies(r.combined!)).toBe(2);
  });

  test("has nine knuckles: five on the fixed leaf and four on the moving one, found by cutting a thin slice through their tops", () => {
    // knuckles 3.5 mm wide stand 7 mm tall on the bed: a 1 mm slab at the top, through y = 0, cuts each one
    const top: [Vec3, Vec3] = [[-5, -0.2, 6.5], [60, 0.2, 7.5]];
    expect(bodies(slice(fixed, ...top))).toBe(5);
    expect(bodies(slice(moving, ...top))).toBe(4);
  });

  test("is as long as the knuckles and the gaps between them, and as wide as the two leaves", () => {
    // 9 knuckles 5 mm long and 8 gaps of 0.4 mm; each leaf reaches 14 mm from the pin's line
    const [x0, y0, z0, x1, y1, z1] = box6(built("piano-hinge", { open: 0 }).combined!);
    expect(x1 - x0).toBeCloseTo(45 + 3.2, 3);
    expect(y1 - y0).toBeCloseTo(28, 3);
    expect([z0, z1]).toEqual([expect.closeTo(0, 3), expect.closeTo(7, 3)]);
  });

  test("a knuckle count makes a hinge of that many knuckles", () => {
    const r = built("piano-hinge", { knuckles: 5, open: 0 });
    expect(bodies(slice(r.combined!, [-5, -0.2, 6.5], [60, 0.2, 7.5]))).toBe(5);
    const b = box6(r.combined!);
    expect(b[3] - b[0]).toBeCloseTo(25 + 1.6, 3);
  });

  test("the pin is as wide as it says, where it shows between the knuckles", () => {
    // the gap between the first two knuckles is at x = 5 to 5.4: a 0.2 mm slice of the pin there is a disc of radius 1.2 mm
    const pin = slice(fixed, [5.1, -2, 0], [5.3, 2, 7]);
    expect(pin.volume()).toBeGreaterThan(Math.PI * 1.2 ** 2 * 0.2 * 0.99);
    expect(pin.volume()).toBeLessThan(Math.PI * 1.2 ** 2 * 0.2 * 1.01);
  });

  test("the leaves are 0.4 mm apart, whichever way the moving one is pushed", () => {
    const spaces = DIRECTIONS.map((d) => room(fixed, moving, d));
    // pushed along the pin, up or down on the pin, or toward the other leaf's knuckles: all are the gap
    for (const d of [0, 1, 4, 5]) expect(spaces[d]).toBeCloseTo(0.4, 1);
    expect(Math.min(...spaces)).toBeGreaterThan(0.36);
    expect(Math.min(...spaces)).toBeLessThan(0.44);
  });

  test("swings free from flat through 180 degrees, folded flat against the other leaf", () => {
    expect(sweepAngles([fixed], moving, 3.5, 0, 180)).toEqual([]);
  });

  test.each([0, 90, 180])("is free when built open %s degrees", (open) => {
    expect(clashes(built("piano-hinge", { open }))).toEqual([]);
  });

  test("a gap that is negative is found to overlap, and so is a swing past the fold", () => {
    expect(clashes(built("piano-hinge", { gap: -0.3, open: 0 })).length).toBeGreaterThan(0);
    expect(sweepAngles([fixed], moving, 3.5, 150, 200).length).toBeGreaterThan(0);
  });
});

describe("hinged box", () => {
  let box: Solid;
  let lid: Solid;
  beforeAll(() => {
    const r = built("hinged-box", { open: 0 });
    [box, lid] = [kept(r, "box"), kept(r, "lid")];
  });

  test("is a box and a lid, separate bodies that do not overlap", () => {
    const r = built("hinged-box");
    expect(r.shapes.map((s) => s.name)).toEqual(["box", "lid"]);
    expect(clashes(r)).toEqual([]);
    expect(bodies(r.combined!)).toBe(2);
    expect(bodies(r.shapes[0].solid)).toBe(1);
    expect(bodies(r.shapes[1].solid)).toBe(1);
  });

  test("the box is a shell of the size it says, with its hinge on the back", () => {
    // 50 x 36 x 20 outside with 2 mm walls and floor: the shell weighs this much, and the five knuckles and the pin add
    // at most as much as a round bar 4 mm in radius that is as long as the box
    const shell = 50 * 36 * 20 - 46 * 32 * 18;
    expect(box.volume()).toBeGreaterThan(shell);
    expect(box.volume()).toBeLessThan(shell + Math.PI * 16 * 50);
    // the walls start 4.4 mm in front of the hinge line, and the box stands on the bed, with the knuckles a radius above its top
    const [x0, y0, z0, x1, y1, z1] = box6(box);
    expect([x0, x1]).toEqual([expect.closeTo(0, 3), expect.closeTo(50, 3)]);
    expect([y0, y1]).toEqual([expect.closeTo(-4, 3), expect.closeTo(40.4, 3)]);
    expect([z0, z1]).toEqual([expect.closeTo(0, 3), expect.closeTo(24, 3)]);
  });

  test("the lid is a plate of the size it says and a little more: its two knuckles", () => {
    const plate = 50 * 36 * 2.4;
    expect(lid.volume()).toBeGreaterThan(plate);
    expect(lid.volume()).toBeLessThan(plate + Math.PI * 16 * 50);
    // lying 0.4 mm over the top of the box, 2.4 mm thick
    expect(slice(lid, [20, 20, 20], [30, 30, 30]).bounds().min[2]).toBeCloseTo(20.4, 3);
    expect(slice(lid, [20, 20, 20], [30, 30, 30]).bounds().max[2]).toBeCloseTo(22.8, 3);
  });

  test("has five knuckles, three on the box and two on the lid", () => {
    // the knuckles' tops are 24 mm up, a radius above the box's top
    const top: [Vec3, Vec3] = [[-5, -0.2, 23.5], [60, 0.2, 24.5]];
    expect(bodies(slice(box, ...top))).toBe(3);
    expect(bodies(slice(lid, ...top))).toBe(2);
  });

  test("the lid is 0.4 mm from the box, and from its knuckles, closed", () => {
    // down onto the box's rim, along the pin to a neighbor, and back toward the hinge
    for (const d of [[0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, -1, 0]] as Vec3[]) expect(room(box, lid, d)).toBeCloseTo(0.4, 1);
  });

  test("the lid swings from closed to 120 degrees without touching the box", () => {
    expect(sweepAngles([box], lid, 20, 0, 120)).toEqual([]);
  });

  test.each([0, 45, 110, 130])("is free when built open %s degrees", (open) => {
    expect(clashes(built("hinged-box", { open }))).toEqual([]);
  });

  test("a hinge line that is too low would be found, and so would a gap that is negative", () => {
    // turning the lid about a line 6 mm below the top of the box swings its back edge into the back wall
    expect(sweepAngles([box], lid, 14, 0, 60).length).toBeGreaterThan(0);
    expect(clashes(built("hinged-box", { gap: -0.3, open: 0 })).length).toBeGreaterThan(0);
  });
});

describe("hinge with a stop", () => {
  /**
   * Where the leaves stop, worked out from the built leaf: the tallest corner
   * of the fixed leaf is the outer top corner of its wedge, and its
   * slanted face is a plane through the pin's line (4 mm above the bed), so
   * that corner's angle above the leaf's side is how far the wedge leans.
   * The two wedges are alike, so the faces meet when the leaves have turned
   * through all that the two lean angles leave out of a half turn.
   */
  function derivedStop(fixed: Solid): number {
    const top = corners(fixed).reduce((best, c) => (c[2] > best[2] ? c : best));
    const lean = deg(Math.atan2(top[2] - 4, -top[1]));
    return 180 - 2 * lean;
  }

  /** The angles at which a leaf has hit the stop, for a hinge built to open this far */
  function stops(maxOpen: number) {
    const r = built("hinge-with-stop", { max_open: maxOpen, open: 0 });
    const fixed = kept(r, "fixed leaf");
    const moving = kept(r, "moving leaf");
    const derived = derivedStop(fixed);
    const hits = sweepAngles([fixed], moving, 4, Math.max(0, derived - 30), Math.min(175, derived + 10));
    return { derived, hits, fixed, moving };
  }

  test("is two bodies, one in each leaf, that do not overlap in the middle of the swing", () => {
    const r = built("hinge-with-stop");
    expect(r.shapes.map((s) => s.name)).toEqual(["fixed leaf", "moving leaf"]);
    expect(clashes(r)).toEqual([]);
    expect(bodies(r.combined!)).toBe(2);
  });

  test("the leaves are 0.4 mm apart", () => {
    const { fixed, moving } = stops(90);
    // not up or sideways: a wedge on each leaf stands over the other's
    const spaces = [[1, 0, 0], [-1, 0, 0], [0, 0, -1]].map((d) => room(fixed, moving, d as Vec3));
    expect(Math.min(...spaces)).toBeGreaterThan(0.36);
    expect(Math.min(...spaces)).toBeLessThan(0.44);
  });

  test.each([[90], [60], [120]])("with max_open %s the leaves are free up to it and collide just past it", (maxOpen) => {
    const { derived, hits } = stops(maxOpen);
    // the corner of the built wedge says the faces meet at the angle that was asked for
    expect(Math.abs(derived - maxOpen)).toBeLessThan(1);
    // the first angle at which the kernel finds an overlap is within 3 degrees of it, and none are found below it
    expect(hits.length).toBeGreaterThan(0);
    expect(Math.abs(Math.min(...hits) - derived)).toBeLessThanOrEqual(3);
    expect(Math.min(...hits)).toBeGreaterThanOrEqual(derived - 0.5);
    // and everything past it collides too
    expect(hits.some((a) => Math.abs(a - (derived + 10)) < 0.6)).toBe(true);
  });

  test.each([[90, 80], [90, 88], [60, 55], [120, 110]])("built with max_open %s the leaves are free open %s", (maxOpen, open) => {
    expect(clashes(built("hinge-with-stop", { max_open: maxOpen, open }))).toEqual([]);
  });

  test.each([[90, 98], [90, 110], [60, 70], [120, 130]])("built with max_open %s the leaves collide open %s", (maxOpen, open) => {
    expect(clashes(built("hinge-with-stop", { max_open: maxOpen, open })).length).toBeGreaterThan(0);
  });

  test("a negative gap is found to overlap", () => {
    expect(clashes(built("hinge-with-stop", { gap: -0.3, open: 0 })).length).toBeGreaterThan(0);
  });
});

describe("snap-in pin hinge", () => {
  let fixed: Solid;
  let moving: Solid;
  let pin: Solid;
  beforeAll(() => {
    const r = built("snap-in-pin-hinge", { open: 0 });
    [fixed, moving, pin] = [kept(r, "fixed leaf"), kept(r, "moving leaf"), kept(r, "pin")];
  });

  test("is two leaves and a pin, three separate bodies that do not overlap", () => {
    const r = built("snap-in-pin-hinge");
    expect(r.shapes.map((s) => s.name)).toEqual(["fixed leaf", "moving leaf", "pin"]);
    expect(clashes(r)).toEqual([]);
    expect(bodies(r.combined!)).toBe(3);
  });

  test("has five knuckles that are a leaf each in turn, with a hole all the way through", () => {
    // knuckles 9 mm in radius stand 9 mm tall on the bed: a slab through their tops cuts each one
    const top: [Vec3, Vec3] = [[-5, -0.2, 8.5], [60, 0.2, 9.5]];
    expect(bodies(slice(fixed, ...top))).toBe(3);
    expect(bodies(slice(moving, ...top))).toBe(2);
  });

  test("the pin has a head, a shaft of the radius it says, and a barb wider than the hole", () => {
    // in the middle of the shaft, a slice is as tall as the pin is wide
    const shaft = slice(pin, [10, -10, 0], [11, 10, 20]);
    expect(box6(shaft)[5] - box6(shaft)[2]).toBeCloseTo(4, 2);
    // the hole is the shaft and the room round it, found by how far the pin can move up
    const hole = 2 + room(fixed, pin, [0, 0, 1], 1);
    // just past the last knuckle (which ends at 31.6 mm) the barb is at its widest
    const barb = slice(pin, [31.9, -10, 0], [32, 10, 20]);
    const barbWidth = box6(barb)[5] - box6(barb)[2];
    expect(barbWidth / 2).toBeGreaterThan(hole + 0.5);
    // the head is wider than the hole too, at the other end
    const head = slice(pin, [-2, -10, 0], [-1.5, 10, 20]);
    expect((box6(head)[5] - box6(head)[2]) / 2).toBeGreaterThan(hole + 1);
  });

  test("the pin has 0.15 mm of room in the holes, and its head and barb are 0.2 mm from the ends", () => {
    for (const d of [[0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]] as Vec3[]) {
      expect(room(fixed, pin, d, 1)).toBeCloseTo(0.15, 1);
      expect(room(moving, pin, d, 1)).toBeGreaterThan(0.1);
    }
    expect(room(fixed, pin, [1, 0, 0], 1)).toBeCloseTo(0.2, 1);
    expect(room(fixed, pin, [-1, 0, 0], 1)).toBeCloseTo(0.2, 1);
  });

  test("the leaves are 0.4 mm apart along the pin", () => {
    expect(room(fixed, moving, [1, 0, 0])).toBeCloseTo(0.4, 1);
    expect(room(fixed, moving, [-1, 0, 0])).toBeCloseTo(0.4, 1);
  });

  test("the leaves swing from flat through 180 degrees round the pin without touching it or each other", () => {
    expect(sweepAngles([fixed, pin], moving, 4.5, 0, 180)).toEqual([]);
  });

  test("the pin cannot be pulled out without cutting into the knuckles: it catches all the way", () => {
    // pulled out by 0.5 mm the barb is against the last knuckle, and while the barb is passing the knuckles the pin catches
    for (const apart of range(0.5, 32, 1.5)) {
      const r = built("snap-in-pin-hinge", { apart, open: 0 });
      const parts = [kept(r, "fixed leaf"), kept(r, "moving leaf")];
      const stuck = overlapVolume(k, parts[0], kept(r, "pin")) + overlapVolume(k, parts[1], kept(r, "pin"));
      expect(stuck, `apart ${apart}`).toBeGreaterThan(OVERLAP_VOLUME);
    }
  });

  test.each([36, 50])("pulled out %s mm the pin is clear of the leaves", (apart) => {
    const r = built("snap-in-pin-hinge", { apart, open: 0 });
    expect(clashes(r)).toEqual([]);
    expect(overlapVolume(k, kept(r, "fixed leaf"), kept(r, "pin"))).toBe(0);
    expect(overlapVolume(k, kept(r, "moving leaf"), kept(r, "pin"))).toBe(0);
    // the pin is wholly outside the first knuckle, which starts at x = 0
    expect(box6(kept(r, "pin"))[3]).toBeLessThan(0);
  });

  test("a hole smaller than the pin is found to overlap, and so is a negative gap", () => {
    expect(clashes(built("snap-in-pin-hinge", { fit: -0.2, open: 0 })).length).toBeGreaterThan(0);
    expect(clashes(built("snap-in-pin-hinge", { gap: -0.3, open: 0 })).length).toBeGreaterThan(0);
  });
});

describe("flat-printing folding hinge", () => {
  let fixed: Solid;
  let moving: Solid;
  beforeAll(() => {
    const r = built("folding-flat-hinge", { open: 0 });
    [fixed, moving] = [kept(r, "fixed panel"), kept(r, "moving panel")];
  });

  test("is two panels, separate bodies that do not overlap", () => {
    const r = built("folding-flat-hinge");
    expect(r.shapes.map((s) => s.name)).toEqual(["fixed panel", "moving panel"]);
    expect(clashes(r)).toEqual([]);
    expect(bodies(r.combined!)).toBe(2);
    expect(bodies(r.shapes[0].solid)).toBe(1);
    expect(bodies(r.shapes[1].solid)).toBe(1);
  });

  test("is flat on the bed and as thick as a panel except at the knuckles, which are a little taller", () => {
    const flat = built("folding-flat-hinge", { open: 0 }).combined!;
    expect(box6(flat)[2]).toBeCloseTo(0, 3);
    // far from the hinge only a panel is there: 3 mm thick on the bed
    const far = slice(flat, [-5, 20, 0], [60, 24, 20]);
    expect(box6(far)[2]).toBeCloseTo(0, 3);
    expect(box6(far)[5]).toBeCloseTo(3, 3);
    // the pin's line is 3.4 mm up and the knuckles 2.6 mm in radius: their tops are at 6 mm
    expect(box6(flat)[5]).toBeCloseTo(6, 3);
  });

  test("has five knuckles, three on the fixed panel and two on the moving one", () => {
    const top: [Vec3, Vec3] = [[-5, -0.2, 5.5], [60, 0.2, 6.5]];
    expect(bodies(slice(fixed, ...top))).toBe(3);
    expect(bodies(slice(moving, ...top))).toBe(2);
  });

  test("the panels are 0.4 mm from each other's knuckles", () => {
    expect(room(fixed, moving, [1, 0, 0])).toBeCloseTo(0.4, 1);
    expect(room(fixed, moving, [-1, 0, 0])).toBeCloseTo(0.4, 1);
    expect(room(fixed, moving, [0, 0, -1])).toBeGreaterThan(0.36);
    expect(room(fixed, moving, [0, 0, -1])).toBeLessThan(0.44);
  });

  test("folds from flat through 180 degrees without touching", () => {
    expect(sweepAngles([fixed], moving, 3.4, 0, 180)).toEqual([]);
  });

  test.each([0, 90, 180])("is free when built open %s degrees", (open) => {
    expect(clashes(built("folding-flat-hinge", { open }))).toEqual([]);
  });

  test("folded flat the panels are two gaps apart, face to face", () => {
    const r = built("folding-flat-hinge", { open: 180 });
    // far from the knuckles, where only the panels are: the moving one is above the other (the panels lie
    // at y < -8 now) and can be lowered by this much before it lands
    const far = (name: string) => slice(kept(r, name), [-5, -30, -5], [60, -8, 20]);
    const [low, high] = [far("fixed panel"), far("moving panel")];
    expect(room(low, high, [0, 0, -1])).toBeGreaterThan(0.76);
    expect(room(low, high, [0, 0, -1])).toBeLessThan(0.84);
  });

  test("a fold past flat, and a negative gap, are found to overlap", () => {
    expect(sweepAngles([fixed], moving, 3.4, 180, 215).length).toBeGreaterThan(0);
    expect(clashes(built("folding-flat-hinge", { gap: -0.3, open: 0 })).length).toBeGreaterThan(0);
  });
});

describe("action figure elbow or knee", () => {
  /** The height of the pin above the bed (mm): the lower limb stands this tall below it */
  const PIVOT = 22;
  let upper: Solid;
  let lower: Solid;
  beforeAll(() => {
    const r = built("figure-elbow", { open: 0 });
    [upper, lower] = [kept(r, "upper limb"), kept(r, "lower limb")];
  });

  test("is two limbs, separate bodies that do not overlap, with the pin part of the upper one", () => {
    const r = built("figure-elbow");
    expect(r.shapes.map((s) => s.name)).toEqual(["upper limb", "lower limb"]);
    expect(clashes(r)).toEqual([]);
    expect(bodies(r.combined!)).toBe(2);
    expect(bodies(r.shapes[0].solid)).toBe(1);
    expect(bodies(r.shapes[1].solid)).toBe(1);
  });

  test("both limbs are round, 5 mm in radius, and stand one above the other", () => {
    // a slice a millimeter thick through each limb, away from the joint, is a disc of that radius
    // the circle is a 48-sided outline, a little less than a true disc
    const disc = 0.5 * 48 * 25 * Math.sin((2 * Math.PI) / 48);
    const up = slice(upper, [-10, -10, 42], [10, 10, 43]);
    const low = slice(lower, [-10, -10, 1], [10, 10, 2]);
    for (const s of [up, low]) {
      expect(s.volume()).toBeGreaterThan(disc * 0.99);
      expect(s.volume()).toBeLessThan(disc * 1.001);
      expect(box6(s)[3] - box6(s)[0]).toBeCloseTo(10, 1);
    }
    // the lower limb stands on the bed, and the upper limb ends in a dome 22 + 5 mm above the pin
    expect(box6(lower)[2]).toBeCloseTo(0, 3);
    expect(box6(upper)[5]).toBeCloseTo(PIVOT + 27, 2);
    // the joint is round about the pin: the lower limb's tongue is a disc 3 mm in radius, above the line where its body starts
    expect(box6(lower)[5]).toBeCloseTo(PIVOT + 3, 1);
  });

  test("the limbs have room: 0.4 mm of it about the pin, between the cheeks and the tongue, and between the shoulders", () => {
    const spaces = DIRECTIONS.map((d) => room(upper, lower, d));
    // up, along the pin each way, and toward the front and back
    for (const d of [0, 1, 4]) expect(spaces[d]).toBeGreaterThan(0.36);
    for (const d of [0, 1, 4]) expect(spaces[d]).toBeLessThan(0.44);
    expect(Math.min(...spaces)).toBeGreaterThan(0.36);
  });

  test("bends freely from straight to 145 degrees", () => {
    expect(sweepAngles([upper], lower, PIVOT, 0, 145)).toEqual([]);
    for (const open of [30, 90, 145]) expect(clashes(built("figure-elbow", { open }))).toEqual([]);
  });

  test("the front stop: the slanted faces meet where the meshes' corners say they do", () => {
    // The limbs' corners that are far from the pin, on the front of the bend: the lowest of the upper
    // limb's, and the highest of the lower limb's, lie on the slanted faces, which are planes through the pin's
    // line. The faces meet when the lower limb has turned through both of their slopes.
    const slope = (c: Vec3) => deg(Math.atan2(c[2] - PIVOT, c[1]));
    const far = (c: Vec3) => Math.hypot(c[1], c[2] - PIVOT) > 7 && c[1] > 1;
    const upperSlope = Math.min(...corners(upper).filter(far).map(slope));
    const lowerSlope = Math.max(...corners(lower).filter(far).map(slope));
    const derived = upperSlope - lowerSlope;
    expect(derived).toBeCloseTo(150, 0);
    const hits = sweepAngles([upper], lower, PIVOT, 120, 170);
    expect(hits.length).toBeGreaterThan(0);
    expect(Math.abs(Math.min(...hits) - derived)).toBeLessThanOrEqual(3);
    expect(Math.min(...hits)).toBeGreaterThanOrEqual(derived - 0.5);
    // every angle past the first hit collides too
    expect(hits).toEqual(range(Math.min(...hits), 170, 1).filter((a) => a <= 170));
    for (const open of [154, 160, 170]) expect(clashes(built("figure-elbow", { open })).length).toBeGreaterThan(0);
  });

  test("the back stop: bending backwards collides almost at once, where the shoulders' gap says it will", () => {
    // the shoulders are flat faces, the gap apart, and reach out to the limb's radius from the pin: turning back, a
    // shoulder's edge rises by radius x sin(angle), and the shoulders meet when that is the gap
    const gap = room(upper, lower, [0, 0, 1]);
    const radius = (box6(lower)[3] - box6(lower)[0]) / 2;
    const derived = deg(Math.asin(gap / radius));
    expect(derived).toBeGreaterThan(3);
    expect(derived).toBeLessThan(6);
    const hits = sweepAngles([upper], lower, PIVOT, -20, 0);
    expect(hits.length).toBeGreaterThan(0);
    expect(Math.abs(Math.max(...hits) + derived)).toBeLessThanOrEqual(3);
    for (const open of [-10, -20]) expect(clashes(built("figure-elbow", { open })).length).toBeGreaterThan(0);
    for (const open of [0, -2]) expect(clashes(built("figure-elbow", { open }))).toEqual([]);
  });

  test("max_bend moves the front stop, and limb_r the limbs' width", () => {
    const r = built("figure-elbow", { max_bend: 120, open: 0 });
    const [up, low] = [kept(r, "upper limb"), kept(r, "lower limb")];
    const hits = sweepAngles([up], low, PIVOT, 100, 140);
    expect(Math.abs(Math.min(...hits) - 120)).toBeLessThanOrEqual(3);
    expect(clashes(built("figure-elbow", { max_bend: 120, open: 110 }))).toEqual([]);
    expect(clashes(built("figure-elbow", { max_bend: 120, open: 130 })).length).toBeGreaterThan(0);
    const wide = built("figure-elbow", { limb_r: 6, open: 0 });
    expect(box6(wide.shapes[1].solid)[3] - box6(wide.shapes[1].solid)[0]).toBeCloseTo(12, 1);
  });

  test("a negative gap is found to overlap", () => {
    expect(clashes(built("figure-elbow", { gap: -0.3, open: 0 })).length).toBeGreaterThan(0);
  });
});
