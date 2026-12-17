import { describe, expect, test } from "vitest";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import * as motion from "../src/cadfly/examples/motion";
import { readExample } from "../src/cadfly/examples/read";
import type { ExampleSpec } from "../src/cadfly/examples/types";
import { OVERLAP_VOLUME, overlapVolume } from "../src/cadfly/geometry/clearance";
import type { Kernel, MeshData, Solid } from "../src/cadfly/geometry/kernel";
import { sharedKernel } from "./helpers/kernel";
import { validateProgram } from "blockspression/src/language/format";
import { allBlocks } from "blockspression/src/language/program";
import { type RunResult } from "../src/cadfly/cad/run";
import { runProgram } from "../src/cadfly/cad/run";
import { BUILD, type Block, type Program } from "blockspression/src/language/types";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The motion examples: each builds, its moving parts are separate bodies with
 * a clearance, and its pose variable moves them without any two parts
 * overlapping. The expected places of the moving parts are worked out here
 * from the textbook formulas (and from the shapes that were built), not by the
 * expressions the examples use. Everything is built with the real geometry
 * kernel, and each example has a design that is deliberately wrong to show that
 * the checks can fail.
 */

const k = await sharedKernel();

/** The examples of the file, as they are written */
const SPECS: ExampleSpec[] = Object.values(motion);

/** The degrees in a radian, and back */
const rad = (degrees: number) => (degrees * Math.PI) / 180;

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

/** The block of a program that has this name or caption (a variable's name, or a shape's) */
function blockNamed(program: Program, name: string): Block {
  const found = allBlocks(program).find((b) => b.args.name === name);
  if (!found) throw new Error(`no block named ${name}`);
  return found;
}

/**
 * Run a program with the overlap check on. The kernel keeps everything the last
 * run (and the checks made on it) made until it is told to let go, so it does
 * that first: a solid from an earlier run is only good if it was kept (`kept`).
 */
function run(program: Program): RunResult {
  k.release();
  return runProgram(k, program, {}, false, true);
}

/** A solid that is still good after the next run */
const kept = (s: Solid): Solid => k.keep(s);

/** Build an example with its variables set, checking for overlaps, and with nothing wrong */
function built(id: string, variables: Record<string, number> = {}): RunResult {
  const r = run(programOf(id, variables));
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

/** How many separate bodies a mesh holds: triangles that share a corner are one body */
function bodies(mesh: MeshData): number {
  const parent = new Map<number, number>();
  const find = (a: number): number => {
    if (!parent.has(a)) parent.set(a, a);
    let root = a;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(a, root);
    return root;
  };
  for (let i = 0; i < mesh.indices.length; i += 3) {
    parent.set(find(mesh.indices[i]), find(mesh.indices[i + 1]));
    parent.set(find(mesh.indices[i]), find(mesh.indices[i + 2]));
  }
  return new Set([...parent.keys()].map(find)).size;
}

/** The numbers from `from` up to `to` (both included), `step` apart */
const range = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step + 1e-9) + 1 }, (_, i) => from + i * step);

/** The area of a circle drawn as a polygon of this many sides, for volumes */
const polygonDisc = (r: number, sides: number) => 0.5 * sides * r * r * Math.sin((2 * Math.PI) / sides);

/** The bounds of a solid as [minx, miny, minz, maxx, maxy, maxz] */
function box6(s: Solid): number[] {
  const { min, max } = s.bounds();
  return [...min, ...max];
}

/** Check the bounds against what is wanted, to a tolerance */
function expectBounds(s: Solid, want: number[], tolerance: number) {
  box6(s).forEach((v, i) => expect(Math.abs(v - want[i]), `bound ${i} is ${v}, wanted ${want[i]}`).toBeLessThan(tolerance));
}

/** Check that the parts of a run are the separate bodies they are meant to be, and that none overlaps another */
function expectSeparateParts(r: RunResult, names: string[], bodiesWanted = names.length) {
  expect(r.shapes.map((s) => s.name)).toEqual(names);
  expect(clashes(r)).toEqual([]);
  expect(bodies(r.combined!.mesh())).toBe(bodiesWanted);
}

/** Move a solid by this much */
const moved = (s: Solid, by: [number, number, number]) => k.place(s, { position: by });

/** The part of a solid inside a box, given by its bounds */
function within(s: Solid, [x0, y0, z0]: number[], [x1, y1, z1]: number[]): Solid {
  return k.intersect(s, k.place(k.box(x1 - x0, y1 - y0, z1 - z0), { position: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] }));
}

/** The middle of the bounds of a solid, as [x, y, z] */
function center(s: Solid): number[] {
  const b = box6(s);
  return [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
}

describe("the motion examples", () => {
  test("each is written as a valid example with a short description", () => {
    expect(SPECS.map((s) => s.id).sort()).toEqual(["crank-slider", "drawer-slide", "flexure-box", "gimbal", "lead-screw", "one-way-clutch", "pantograph", "scissor-lift", "scotch-yoke", "sliding-lid-box"]);
    for (const spec of SPECS) {
      expect(spec.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(spec.name.length).toBeGreaterThan(0);
      expect(spec.description.length, spec.id).toBeGreaterThan(20);
      expect(spec.description.length, spec.id).toBeLessThanOrEqual(140);
      validateProgram(CAD_BLOCKS, structuredClone(readExample(spec).program));
    }
  });

  test("each builds with nothing wrong and no overlap, with its pose variable at the first value", () => {
    for (const spec of SPECS) {
      const r = built(spec.id);
      expect(r.shapes.length, spec.id).toBeGreaterThanOrEqual(1);
      expect(clashes(r), spec.id).toEqual([]);
    }
  });

  test("every variable of every build is in snake_case", () => {
    for (const spec of SPECS) {
      for (const script of structuredClone(readExample(spec).program)) {
        for (const b of allBlocks([script])) if (b.kind === "set") expect(b.args.name, spec.id).toMatch(/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/);
      }
    }
  });
});

describe("crank and slider", () => {
  const r = 15;
  const L = 45;
  /** The crank's angles: every 10 degrees all the way round, and a few off the grid */
  const CRANKS = [...range(0, 360, 10), 5, 95, 185, 275];

  /** Where the crank's pin is, from the crank itself: the part above the top of the crank is only its pin and head */
  function crankPin(res: RunResult): number[] {
    return center(within(part(res, "crank"), [-100, -100, 7.5], [100, 100, 30]));
  }

  test("the frame, the crank, the rod and the slider are four separate bodies that do not overlap", () => {
    expectSeparateParts(built("crank-slider"), ["frame", "crank", "rod", "slider"]);
  });

  test("the frame is the size its measurements give", () => {
    // 24 mm behind the axle and out to the end of the guide (74), 48 wide, as tall as the rails (7.4)
    expectBounds(part(built("crank-slider"), "frame"), [-24, -24, 0, 74, 24, 7.4], 0.01);
  });

  test("the rod is a bar of the right size: a stadium between the pins, with a hole at each end", () => {
    const rod = part(built("crank-slider", { crank: 0 }), "rod");
    // pins 45 apart (15 and 60), ends of radius 6, 4 thick
    expectBounds(rod, [9, -6, 7.8, 66, 6, 11.8], 0.01);
    const area = L * 12 + Math.PI * 36 - 2 * polygonDisc(2.9, 64);
    expect(rod.volume() / (area * 4)).toBeGreaterThan(0.99);
    expect(rod.volume() / (area * 4)).toBeLessThan(1.01);
  });

  test("the crank's pin is where the crank's angle puts it, at every angle", () => {
    for (const crank of CRANKS) {
      const pin = crankPin(built("crank-slider", { crank }));
      expect(pin[0], `crank ${crank}`).toBeCloseTo(r * Math.cos(rad(crank)), 2);
      expect(pin[1], `crank ${crank}`).toBeCloseTo(r * Math.sin(rad(crank)), 2);
    }
  });

  test("the slider is exactly where the rod puts it: its pin is a rod's length from the crank's pin, on the guide's line", () => {
    for (const crank of CRANKS) {
      const res = built("crank-slider", { crank });
      const pin = crankPin(res);
      const slider = center(part(res, "slider"));
      // the slider is on the line of the guide
      expect(slider[1], `crank ${crank}`).toBeCloseTo(0, 3);
      // and the distance between the two pins is the rod's length
      expect(Math.hypot(slider[0] - pin[0], slider[1] - pin[1]), `crank ${crank}`).toBeCloseTo(L, 2);
      // the far side of the axle from the crank, never the near one
      expect(slider[0], `crank ${crank}`).toBeGreaterThan(pin[0]);
    }
  });

  test("the slider's stroke is twice the crank, from the rod and crank in a line to folded back", () => {
    const x = (crank: number) => center(part(built("crank-slider", { crank }), "slider"))[0];
    expect(x(0)).toBeCloseTo(L + r, 3);
    expect(x(180)).toBeCloseTo(L - r, 3);
    expect(x(0) - x(180)).toBeCloseTo(2 * r, 3);
    // and it is back where it started a turn later
    expect(x(370)).toBeCloseTo(x(10), 3);
  });

  test("turned all the way round, no part overlaps another", () => {
    for (const crank of CRANKS) expect(clashes(built("crank-slider", { crank })), `crank ${crank}`).toEqual([]);
  });

  test("a clearance of nothing, or less, is caught", () => {
    expect(clashes(built("crank-slider", { gap: -0.3 })).length).toBeGreaterThan(0);
  });

  test("a rod shorter than the crank cannot be built, and a slider fixed in place is found to be the wrong distance away", () => {
    // at 90 degrees the crank would have to reach 15 mm across with a rod of 10
    expect(run(programOf("crank-slider", { rod_len: 10, crank: 90 })).problem).toBeDefined();
    const program = programOf("crank-slider", { crank: 90 });
    blockNamed(program, "sx").args.value = "60";
    const res = run(program);
    expect(res.problem).toBeUndefined();
    const pin = crankPin(res);
    const slider = center(part(res, "slider"));
    // at 90 degrees the pin is at (0, 15): the fixed slider is 61.8 mm from it, not 45
    expect(Math.abs(Math.hypot(slider[0] - pin[0], slider[1] - pin[1]) - L)).toBeGreaterThan(10);
  });
});

describe("scotch yoke", () => {
  const r = 12;
  /** The yoke's left edge is this far left of its slot (the pin's gap and the wall) */
  const leftEdge = 3 + 0.4 + 5;
  const CRANKS = [...range(0, 360, 10), 5, 95, 185, 275];

  /** Where the crank's pin is: the part of the crank above its arm (the top is 7.4) is only the pin */
  function crankPin(res: RunResult): number[] {
    return center(within(part(res, "crank"), [-100, -100, 7.5], [100, 100, 30]));
  }

  test("the frame, the crank and the yoke are three separate bodies that do not overlap", () => {
    expectSeparateParts(built("scotch-yoke"), ["frame", "crank", "yoke"]);
  });

  test("the yoke is where the crank's pin is across, at every angle: x = crank length times cos(crank)", () => {
    for (const crank of CRANKS) {
      const res = built("scotch-yoke", { crank });
      const yoke = box6(part(res, "yoke"));
      expect(yoke[0] + leftEdge, `crank ${crank}`).toBeCloseTo(r * Math.cos(rad(crank)), 3);
      // the yoke only moves along x
      expect(yoke[1]).toBeCloseTo(-20.4, 3);
      expect(yoke[4]).toBeCloseTo(20.4, 3);
      const pin = crankPin(res);
      expect(pin[0], `crank ${crank}`).toBeCloseTo(r * Math.cos(rad(crank)), 2);
      expect(pin[1], `crank ${crank}`).toBeCloseTo(r * Math.sin(rad(crank)), 2);
    }
  });

  test("the yoke's stroke is twice the crank", () => {
    const x = (crank: number) => box6(part(built("scotch-yoke", { crank }), "yoke"))[0];
    expect(x(0) - x(180)).toBeCloseTo(2 * r, 3);
    expect(x(90)).toBeCloseTo(x(270), 3);
  });

  test("the yoke has the volume of its plate less the three slots", () => {
    // 8.4 left and 45.4 right of the slot, 40.8 across, 4 thick, with rounded corners of radius 3
    const plate = (8.4 + 45.4) * 40.8 - (4 - Math.PI) * 9;
    const stadium = (long: number, wide: number) => long * wide - (4 - Math.PI) * (wide / 2) ** 2;
    // the pin's slot is 6.8 wide and 30.8 long, and each guide slot is 4.8 wide and 2 x (12 + 2.4) = 28.8 long
    const slots = stadium(30.8, 6.8) + 2 * stadium(28.8, 4.8);
    const volume = part(built("scotch-yoke"), "yoke").volume();
    expect(volume / ((plate - slots) * 4)).toBeGreaterThan(0.99);
    expect(volume / ((plate - slots) * 4)).toBeLessThan(1.01);
  });

  test("turned all the way round, no part overlaps another", () => {
    for (const crank of CRANKS) expect(clashes(built("scotch-yoke", { crank })), `crank ${crank}`).toEqual([]);
  });

  test("the pin has a gap each side in the slot, at every angle: moved along by more than that, the yoke overlaps it", () => {
    for (const crank of [0, 60, 150, 180, 250, 300]) {
      const res = built("scotch-yoke", { crank });
      expect(overlapVolume(k, moved(part(res, "yoke"), [0.8, 0, 0]), part(res, "crank")), `crank ${crank}`).toBeGreaterThan(OVERLAP_VOLUME);
      expect(overlapVolume(k, moved(part(res, "yoke"), [-0.8, 0, 0]), part(res, "crank")), `crank ${crank}`).toBeGreaterThan(OVERLAP_VOLUME);
    }
  });

  test("the guide pins hold the yoke straight: turned a few degrees it overlaps the frame", () => {
    const res = built("scotch-yoke", { crank: 90 });
    const turned = k.place(part(res, "yoke"), { rotation: [0, 0, 5], position: [0, 0, 0] });
    expect(overlapVolume(k, turned, part(res, "frame"))).toBeGreaterThan(OVERLAP_VOLUME);
  });

  test("a clearance of nothing, or less, is caught", () => {
    expect(clashes(built("scotch-yoke", { gap: -0.3 })).length).toBeGreaterThan(0);
  });

  test("a yoke that does not follow the pin is caught", () => {
    const program = programOf("scotch-yoke", { crank: 0 });
    const follow = allBlocks(program).find((b) => b.kind === "transform" && b.args.x === "bx")!;
    follow.args.x = "0";
    // at 0 degrees the pin is 12 mm along but the yoke's slot is still at 0
    expect(clashes(run(program)).length).toBeGreaterThan(0);
  });
});

describe("pantograph", () => {
  const half = 22;
  const OPENS = range(15, 75, 5);

  test("four bars, each a separate body, and none overlaps another", () => {
    expectSeparateParts(built("pantograph"), ["bar 1", "bar 2", "bar 3", "bar 4"]);
  });

  test.each(OPENS)("is free with the bars at %s degrees", (open) => {
    expectSeparateParts(built("pantograph", { open }), ["bar 1", "bar 2", "bar 3", "bar 4"]);
  });

  test("it is as long as four bars' halves lie along it, and as wide as the bars are far across", () => {
    for (const open of OPENS) {
      const b = box6(built("pantograph", { open }).combined!);
      // each cell is 2 * half * cos(open) wide, and the ends are round with radius 5
      expect(b[0], `open ${open}`).toBeCloseTo(-5, 3);
      expect(b[3], `open ${open}`).toBeCloseTo(4 * half * Math.cos(rad(open)) + 5, 3);
      expect(b[1], `open ${open}`).toBeCloseTo(-(half * Math.sin(rad(open)) + 5), 3);
      expect(b[4], `open ${open}`).toBeCloseTo(half * Math.sin(rad(open)) + 5, 3);
    }
  });

  test("every bar keeps its length: the pins on a bar are half apart, at every angle", () => {
    for (const open of [20, 45, 70]) {
      const res = built("pantograph", { open });
      // the pin heads are the part of a bar above the upper layer (7.4 is the top of it)
      const heads = within(part(res, "bar 1"), [-100, -100, 8], [100, 100, 20]);
      const middle = center(within(heads, [-100, -100, 0], [(2 * half * Math.cos(rad(open))) * 0.75, 100, 20]));
      const joint = center(within(heads, [(2 * half * Math.cos(rad(open))) * 0.75, -100, 0], [100, 100, 20]));
      expect(Math.hypot(joint[0] - middle[0], joint[1] - middle[1]), `open ${open}`).toBeCloseTo(half, 2);
      // the middle pin of bar 1 is a quarter of the way along the frame, on the center line
      expect(middle[0], `open ${open}`).toBeCloseTo(half * Math.cos(rad(open)), 2);
      expect(middle[1], `open ${open}`).toBeCloseTo(0, 2);
    }
  });

  test("a bar is a stadium of the right size with a pin in the middle", () => {
    const bar = part(built("pantograph", { open: 45 }), "bar 2");
    // 44 mm between its end pins, ends of radius 5, 3.5 thick, two holes of radius 2.4
    const area = 2 * half * 10 + Math.PI * 25 - 2 * polygonDisc(2.4, 64);
    expect(bar.volume() / (area * 3.5)).toBeGreaterThan(0.99);
    expect(bar.volume() / (area * 3.5)).toBeLessThan(1.01);
  });

  test("a clearance of nothing, or less, is caught", () => {
    expect(clashes(built("pantograph", { gap: -0.3 })).length).toBeGreaterThan(0);
  });

  test("folded nearly flat, the bars of one layer run into each other", () => {
    expect(clashes(built("pantograph", { open: 5 })).length).toBeGreaterThan(0);
    expect(clashes(built("pantograph", { open: 85 })).length).toBeGreaterThan(0);
  });
});

describe("scissor lift", () => {
  const half = 22;
  const LIFTS = range(20, 70, 5);
  const NAMES = ["base", "bar 1", "bar 2", "bar 3", "bar 4", "platform"];
  /** The bars' bottoms are this high when the floor is on the ground: 6 + 0.4 + 4 */
  const lifted = 10.4;

  test("a base, four bars and a platform are six separate bodies that do not overlap", () => {
    expectSeparateParts(built("scissor-lift"), NAMES);
  });

  test.each(LIFTS)("is free with the bars at %s degrees", (lift) => {
    expectSeparateParts(built("scissor-lift", { lift }), NAMES);
  });

  test("the platform is as high as the bars reach: 4 * half * sin(lift) over the feet, a gap above the top ends", () => {
    for (const lift of LIFTS) {
      const res = built("scissor-lift", { lift });
      // the plate, away from the lug that hangs below it (which is at the far end)
      const platformBottom = box6(within(part(res, "platform"), [-30, -100, -100], [4, 100, 300]))[2];
      expect(platformBottom, `lift ${lift}`).toBeCloseTo(lifted + 4 * half * Math.sin(rad(lift)) + 6 + 0.4, 3);
      // the top end of the upper bars is a gap under the platform at every height
      expect(platformBottom - box6(part(res, "bar 3"))[5], `lift ${lift}`).toBeCloseTo(0.4, 3);
    }
  });

  test("the platform goes up and down by the same height as the bars say", () => {
    const bottom = (lift: number) => box6(part(built("scissor-lift", { lift }), "platform"))[2];
    expect(bottom(60) - bottom(30)).toBeCloseTo(4 * half * (Math.sin(rad(60)) - Math.sin(rad(30))), 3);
    // and it does not slide sideways: its left edge stays where it is
    expect(box6(part(built("scissor-lift", { lift: 60 }), "platform"))[0]).toBeCloseTo(box6(part(built("scissor-lift", { lift: 30 }), "platform"))[0], 3);
  });

  test("a bar is as long as its pins are far apart, and its feet are where the cell width says", () => {
    for (const lift of [20, 45, 70]) {
      const res = built("scissor-lift", { lift });
      const bar1 = box6(part(res, "bar 1"));
      // from the foot at x = 0 to the joint at x = w, each end round with radius 6
      expect(bar1[0], `lift ${lift}`).toBeCloseTo(-6, 3);
      expect(bar1[3], `lift ${lift}`).toBeCloseTo(2 * half * Math.cos(rad(lift)) + 6, 3);
      // the bars are in a vertical plane: thin the way back (two layers' worth: 4 mm and the pin heads)
      expect(bar1[4] - bar1[1]).toBeLessThan(13);
    }
  });

  test("the floor is under both feet, the bars' feet a gap above it", () => {
    for (const lift of [20, 45, 70]) {
      const res = built("scissor-lift", { lift });
      const floorTop = 4;
      expect(box6(part(res, "bar 2"))[2] - floorTop, `lift ${lift}`).toBeGreaterThan(0.39);
      expect(box6(part(res, "bar 1"))[2] - floorTop, `lift ${lift}`).toBeCloseTo(0.4, 3);
    }
  });

  test("a clearance of nothing, or less, is caught", () => {
    expect(clashes(built("scissor-lift", { gap: -0.3 })).length).toBeGreaterThan(0);
  });

  test("bars that are nearly flat run into each other", () => {
    expect(clashes(built("scissor-lift", { lift: 5 })).length).toBeGreaterThan(0);
  });
});

describe("lead screw", () => {
  /** The nut's first mm of travel is the lead for each turn */
  const lead = 8;
  const TURNS = range(-360, 1260, 45);

  test("a base, a rod and a nut are three separate bodies that do not overlap", () => {
    expectSeparateParts(built("lead-screw"), ["base", "rod", "nut"]);
  });

  test("the rod has the length and the volume its measurements give", () => {
    const rod = part(built("lead-screw"), "rod");
    // collar at each end: from 3.4 left of the first bearing to 70.2, about the axis (height 10.4): the thread's crests (6.1) are wider than the collars (6)
    expectBounds(rod, [-3.4, -6.1, 4.3, 70.2, 6.1, 16.5], 0.05);
    // two journals of radius 3 (12.3 long, 0.5 of it in the thread), two collars' rims, and 50 mm of the two-lobe thread
    const thread = Math.PI * ((4.5 + 0.8) ** 2 + 0.8 ** 2 / 2);
    const volume = 2 * Math.PI * 9 * 11.8 + 2 * Math.PI * 27 * 3 + thread * 50;
    expect(rod.volume() / volume).toBeGreaterThan(0.985);
    expect(rod.volume() / volume).toBeLessThan(1.015);
  });

  test("the nut is a square block with a threaded hole, the same size at every turn", () => {
    const first = part(built("lead-screw"), "nut");
    const firstVolume = first.volume();
    // 14 mm square about the axis, 10 long, with a hole of the thread's shape a gap bigger
    const hole = Math.PI * ((4.9 + 0.8) ** 2 + 0.8 ** 2 / 2);
    expect(firstVolume / ((14 * 14 - hole) * 10)).toBeGreaterThan(0.98);
    expect(firstVolume / ((14 * 14 - hole) * 10)).toBeLessThan(1.02);
    for (const turn of [90, 300, 700]) {
      const nut = part(built("lead-screw", { turn }), "nut");
      expect(nut.volume()).toBeCloseTo(firstVolume, 0);
      expect(box6(nut)[1]).toBeCloseTo(-7, 3);
      expect(box6(nut)[5]).toBeCloseTo(17.4, 3);
    }
  });

  test.each(TURNS)("the nut is free on the thread with the rod turned %s degrees", (turn) => {
    expect(clashes(built("lead-screw", { turn })), `turn ${turn}`).toEqual([]);
  });

  test("the nut advances by the lead for each turn of the rod, along +x", () => {
    const start = (turn: number) => box6(part(built("lead-screw", { turn }), "nut"))[0];
    const zero = start(0);
    for (const turn of [45, 90, 180, 360, 720, -180]) expect(start(turn) - zero, `turn ${turn}`).toBeCloseTo((lead * turn) / 360, 3);
  });

  test("the rod really turns: a quarter turn is a different shape, and a half turn is the same (two lobes)", () => {
    const rod = (turn: number) => kept(part(built("lead-screw", { turn }), "rod"));
    const zero = rod(0);
    expect(overlapVolume(k, zero, rod(90))).toBeLessThan(zero.volume() * 0.99);
    expect(overlapVolume(k, zero, rod(180))).toBeGreaterThan(zero.volume() * 0.9995);
    expect(overlapVolume(k, zero, rod(360))).toBeGreaterThan(zero.volume() * 0.9995);
  });

  test("the nut is a gap from the thread: moved along a quarter lead out of step with it, it overlaps the rod", () => {
    for (const turn of [0, 100, 300]) {
      const res = built("lead-screw", { turn });
      expect(overlapVolume(k, moved(part(res, "nut"), [lead / 4, 0, 0]), part(res, "rod")), `turn ${turn}`).toBeGreaterThan(OVERLAP_VOLUME);
    }
  });

  test("the lead is the variable's: a bigger lead moves the nut further for the same turn", () => {
    const start = (lead2: number) => box6(part(built("lead-screw", { lead: lead2, turn: 360 }), "nut"))[0];
    // the nut starts a lead and a bit along, and goes a lead more for the turn: two leads for each mm of lead
    expect(start(10) - start(6)).toBeCloseTo(2 * (10 - 6), 3);
  });

  test("a clearance of nothing, or less, is caught", () => {
    expect(clashes(built("lead-screw", { gap: -0.3 })).length).toBeGreaterThan(0);
  });

  test("a nut that does not travel with the turn is caught", () => {
    const program = programOf("lead-screw", { turn: 90 });
    blockNamed(program, "hole_start").args.value = "thread_start + lead";
    expect(clashes(run(program)).length).toBeGreaterThan(0);
  });
});

describe("gimbal", () => {
  const NAMES = ["outer ring", "middle ring", "inner ring"];
  const ANGLES = [-60, -30, 0, 30, 60];

  test("three rings are three separate bodies that do not overlap", () => {
    expectSeparateParts(built("gimbal"), NAMES);
  });

  test("the rings are the size their radii give, lying flat on the ground", () => {
    const r = built("gimbal");
    // the outer ring is 28 + 4 out; the middle ring 27.2 out with its pins 2.9 further each way along x; the inner ring 22.4 with pins along y
    expectBounds(part(r, "outer ring"), [-32, -32, 0, 32, 32, 6], 0.01);
    expectBounds(part(r, "middle ring"), [-30.1, -27.2, 0, 30.1, 27.2, 6], 0.01);
    expectBounds(part(r, "inner ring"), [-22.4, -25.3, 0, 22.4, 25.3, 6], 0.01);
  });

  test("each ring is a flat annulus, less its holes and with its pins", () => {
    const r = built("gimbal");
    /** The area of a circle of 48 sides, as a cylinder is drawn */
    const cylinder = (radius: number) => polygonDisc(radius, 48);
    const ring = (outer: number, inner: number) => (polygonDisc(outer, 64) - polygonDisc(inner, 64)) * 6;
    // the outer ring: 32 out, 28 in, with two blind holes of radius 1.9 and 2.5 deep into the wall (the first mm of each is in the empty middle)
    const outer = ring(32, 28) - 2 * cylinder(1.9) * 2.5;
    expect(part(r, "outer ring").volume() / outer).toBeGreaterThan(0.999);
    expect(part(r, "outer ring").volume() / outer).toBeLessThan(1.001);
    // the inner ring has a pin of radius 1.5 sticking out 2.9 each way (the rest of its length is inside the ring)
    const inner = ring(22.4, 14) + 2 * cylinder(1.5) * 2.9;
    expect(part(r, "inner ring").volume() / inner).toBeGreaterThan(0.999);
    expect(part(r, "inner ring").volume() / inner).toBeLessThan(1.001);
  });

  test("the middle ring tips about the x pins: its pins stay where they are and its far edge rises", () => {
    for (const ring1 of [30, 60, -45]) {
      const middle = part(built("gimbal", { ring1 }), "middle ring");
      // the part of it outside the ring's own radius along x is only the two pins
      const pins = within(middle, [27.3, -10, -50], [40, 10, 50]);
      expect(center(pins)[1], `ring1 ${ring1}`).toBeCloseTo(0, 3);
      expect(center(pins)[2], `ring1 ${ring1}`).toBeCloseTo(3, 3);
      // the ring's section (27.2 across, 6 thick) turned: the top of it is 27.2 sin + 3 cos above the middle (3 up)
      const a = rad(Math.abs(ring1));
      expect(box6(middle)[5], `ring1 ${ring1}`).toBeCloseTo(3 + 27.2 * Math.sin(a) + 3 * Math.cos(a), 2);
    }
  });

  test("the inner ring tips about its y pins, with the middle ring flat", () => {
    for (const ring2 of [30, 60, -45]) {
      const inner = part(built("gimbal", { ring2 }), "inner ring");
      const a = rad(Math.abs(ring2));
      expect(box6(inner)[5], `ring2 ${ring2}`).toBeCloseTo(3 + 22.4 * Math.sin(a) + 3 * Math.cos(a), 2);
      // its pins stay on the y axis
      const pins = within(inner, [-10, 22.5, -50], [10, 40, 50]);
      expect(center(pins)[0], `ring2 ${ring2}`).toBeCloseTo(0, 3);
      expect(center(pins)[2], `ring2 ${ring2}`).toBeCloseTo(3, 3);
    }
  });

  test("the inner ring tips with the middle ring: its pins are turned about the x axis with it", () => {
    for (const ring1 of [20, 40, -40]) {
      const inner = box6(part(built("gimbal", { ring1 }), "inner ring"));
      const a = rad(Math.abs(ring1));
      // the pin's tip is 25.3 out along the turned y axis, and the pin is 1.5 in radius
      expect(inner[4], `ring1 ${ring1}`).toBeCloseTo(25.3 * Math.cos(a) + 1.5 * Math.sin(a), 1);
      // the highest point is a corner of the ring's section (22.4 out, 3 each side of the middle) or the pin's tip, whichever is higher
      expect(inner[5], `ring1 ${ring1}`).toBeCloseTo(3 + Math.max(22.4 * Math.sin(a) + 3 * Math.cos(a), 25.3 * Math.sin(a) + 1.5 * Math.cos(a)), 1);
    }
  });

  test("is free over the whole range of both tilts", () => {
    for (const ring1 of ANGLES) {
      for (const ring2 of ANGLES) expect(clashes(built("gimbal", { ring1, ring2 })), `ring1 ${ring1} ring2 ${ring2}`).toEqual([]);
    }
    for (const [ring1, ring2] of [[90, 0], [0, 90], [-90, 90], [90, -90]]) expect(clashes(built("gimbal", { ring1, ring2 })), `${ring1} ${ring2}`).toEqual([]);
  });

  test("a clearance of nothing, or less, is caught", () => {
    expect(clashes(built("gimbal", { gap: -0.3 })).length).toBeGreaterThan(0);
  });

  test("rings that are too close together touch when they are tipped", () => {
    // flat they are a tenth of a mm apart, but a tipped ring is wider than a flat one
    expect(clashes(built("gimbal", { ring_gap: 0.1 }))).toEqual([]);
    expect(clashes(built("gimbal", { ring_gap: 0.1, ring1: 45 })).length).toBeGreaterThan(0);
  });
});

describe("drawer slide", () => {
  const travel = 25;
  const PULLS = range(0, travel, 2.5);

  test("a housing and a drawer are two separate bodies that do not overlap", () => {
    expectSeparateParts(built("drawer-slide"), ["housing", "drawer"]);
  });

  test("the housing is the size its walls give, open at the front", () => {
    // 40 + 2 x 5 across, 50 + 4 deep, 4 + 24 + 4 tall
    const housing = part(built("drawer-slide"), "housing");
    expectBounds(housing, [-25, 0, 0, 25, 54, 32], 0.01);
    // the shell less the cavity (40 x 50 x 24, from the front to the back wall) and the two grooves: each is a trapezoid 7 tall at the wall
    // and 11 tall 3 mm into it, 27 mm2 in section, and 46 mm long (from the stop to the back wall)
    expect(housing.volume() / (50 * 54 * 32 - 40 * 50 * 24 - 2 * 27 * 46)).toBeCloseTo(1, 3);
  });

  test("the drawer's front is where the pull puts it: its front face is the pull in front of the housing, at every pull", () => {
    for (const pull of PULLS) {
      const drawer = box6(part(built("drawer-slide", { pull }), "drawer"));
      // the front is 3 thick and a gap off the housing; its back is a gap from the back wall
      expect(drawer[1], `pull ${pull}`).toBeCloseTo(-3.4 - pull, 3);
      expect(drawer[4], `pull ${pull}`).toBeCloseTo(49.6 - pull, 3);
      // and it does not move sideways or up
      expect(drawer[0]).toBeCloseTo(-25, 3);
      expect(drawer[3]).toBeCloseTo(25, 3);
    }
  });

  test.each(PULLS)("the drawer is free when it is pulled %s mm", (pull) => {
    expect(clashes(built("drawer-slide", { pull })), `pull ${pull}`).toEqual([]);
  });

  test("the tongues have the dovetail's shape: wider at the tip than at the mouth of the groove", () => {
    const drawer = part(built("drawer-slide"), "drawer");
    // the tongue's tip, where it is furthest from the drawer: a slab outside the groove's mouth, 2 mm wide
    const tip = within(drawer, [20.5, 0, 0], [30, 100, 32]);
    const [, , z0, , , z1] = box6(tip);
    // the tip's height is 2 x (3.5 + 2/3 x 2.6 - 0.4806), the groove's mouth is only 2 x 3.5
    expect(z1 - z0).toBeGreaterThan(2 * 3.5);
    expect(z1 - z0).toBeCloseTo(2 * (3.5 + (2 / 3) * 2.6 - 0.4 * Math.sqrt(1 + 4 / 9)), 2);
  });

  test("the drawer cannot be lifted out, or moved sideways: either overlaps the housing", () => {
    for (const by of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]] as [number, number, number][]) {
      const r = built("drawer-slide", { pull: 10 });
      expect(overlapVolume(k, moved(part(r, "drawer"), by), part(r, "housing")), `moved ${by}`).toBeGreaterThan(OVERLAP_VOLUME);
    }
  });

  test("the stop stops it: pulled further than the travel, the tongues overlap the stop", () => {
    expect(clashes(built("drawer-slide", { pull: travel + 0.2 }))).toEqual([]);
    expect(clashes(built("drawer-slide", { pull: travel + 1 }))).toEqual(["drawer overlaps housing"]);
    // with a longer travel, it goes further
    expect(clashes(built("drawer-slide", { travel: 30, pull: 30 }))).toEqual([]);
  });

  test("pushed back past closed, the drawer runs into the back wall", () => {
    expect(clashes(built("drawer-slide", { pull: -0.2 }))).toEqual([]);
    expect(clashes(built("drawer-slide", { pull: -1 }))).toEqual(["drawer overlaps housing"]);
  });

  test("a clearance of nothing, or less, is caught", () => {
    expect(clashes(built("drawer-slide", { gap: -0.3 })).length).toBeGreaterThan(0);
  });
});

describe("sliding lid box", () => {
  const SLIDES = range(0, 30, 5);

  test("a box and a lid are two separate bodies that do not overlap", () => {
    expectSeparateParts(built("sliding-lid-box"), ["box", "lid"]);
  });

  test("the box is the size its measurements give, with its front wall cut down to the grooves", () => {
    const box = part(built("sliding-lid-box"), "box");
    expectBounds(box, [-30, 0, 0, 30, 44, 28], 0.01);
    // the front wall stops at the bottom of the grooves, 28 - 1.2 - 3.2 = 23.6, in the middle; the back wall is full height
    const front = within(box, [-20, 0, 0], [20, 3.9, 40]);
    const back = within(box, [-20, 40.1, 0], [20, 44, 40]);
    expect(box6(front)[5]).toBeCloseTo(23.6, 3);
    expect(box6(back)[5]).toBeCloseTo(28, 3);
  });

  test("the lid is a plate in the grooves with a knob, and has the volume its measurements give", () => {
    const lid = part(built("sliding-lid-box"), "lid");
    // 28.1 each side of the middle, from 6 in front to a gap off the back wall (39.6), 2.4 thick, and a knob of radius 3, 1.5 tall
    expectBounds(lid, [-28.1, -6, 24, 28.1, 39.6, 27.9], 0.01);
    const volume = 56.2 * 45.6 * 2.4 + polygonDisc(3, 64) * 1.5;
    expect(lid.volume() / volume).toBeGreaterThan(0.995);
    expect(lid.volume() / volume).toBeLessThan(1.005);
  });

  test("the lid is where the slide puts it: the knob end is the slide in front of where it was", () => {
    for (const slide of SLIDES) {
      const lid = box6(part(built("sliding-lid-box", { slide }), "lid"));
      expect(lid[1], `slide ${slide}`).toBeCloseTo(-6 - slide, 3);
      expect(lid[4], `slide ${slide}`).toBeCloseTo(39.6 - slide, 3);
      // it stays at the height of the grooves
      expect(lid[2]).toBeCloseTo(24, 3);
    }
  });

  test.each(SLIDES)("the lid is free when it is slid %s mm", (slide) => {
    expect(clashes(built("sliding-lid-box", { slide })), `slide ${slide}`).toEqual([]);
  });

  test("the lid cannot be lifted out or moved sideways, and it stops at the back wall", () => {
    const r = built("sliding-lid-box", { slide: 10 });
    for (const by of [[0, 0, 1], [0.8, 0, 0], [-0.8, 0, 0]] as [number, number, number][]) {
      expect(overlapVolume(k, moved(part(r, "lid"), by), part(r, "box")), `moved ${by}`).toBeGreaterThan(OVERLAP_VOLUME);
    }
    expect(clashes(built("sliding-lid-box", { slide: -0.2 }))).toEqual([]);
    expect(clashes(built("sliding-lid-box", { slide: -1 }))).toEqual(["lid overlaps box"]);
  });

  test("a clearance of nothing, or less, is caught", () => {
    expect(clashes(built("sliding-lid-box", { gap: -0.3 })).length).toBeGreaterThan(0);
  });
});

describe("one-way clutch", () => {
  const pitch = 360 / 12;

  test("the housing, the hub and three pawls: five bodies, none overlapping", () => {
    expectSeparateParts(built("one-way-clutch"), ["housing", "hub", "pawls"], 5);
    for (const pawls of [1, 2, 4, 6]) expectSeparateParts(built("one-way-clutch", { pawls }), ["housing", "hub", "pawls"], 2 + pawls);
  });

  test("the hub is a sawtooth: its size and its volume match the teeth", () => {
    const hub = part(built("one-way-clutch"), "hub");
    // a tooth is a triangle of the polygon: tip at 20, root at 16, one pitch apart; the area is half N * 20 * 16 * sin(pitch)
    const area = 0.5 * 12 * 20 * 16 * Math.sin(rad(pitch)) - polygonDisc(3.4, 64);
    expect(hub.volume() / (area * 4)).toBeCloseTo(1, 2);
    expectBounds(hub, [-20, -20, 3.4, 20, 20, 7.4], 0.01);
  });

  test("the pawls are the same shape, a third of a turn apart", () => {
    const pawls = part(built("one-way-clutch"), "pawls");
    // three bodies of the same size round the middle: the whole is as wide one way as the other (to a tooth's worth)
    const b = box6(pawls);
    expect(bodies(pawls.mesh())).toBe(3);
    expect(Math.abs(b[0] + b[3])).toBeLessThan(b[3] - b[0]);
    const three = pawls.volume();
    const one = part(built("one-way-clutch", { pawls: 1 }), "pawls");
    expect(three / one.volume()).toBeCloseTo(3, 3);
  });

  test("turned forward through two whole teeth in small steps, no part overlaps another", () => {
    for (const turn of [...range(0, 60, 1), ...range(65, 360, 5)]) expect(clashes(built("one-way-clutch", { turn })), `turn ${turn}`).toEqual([]);
  });

  test("the pawls repeat every tooth: one pitch later the hub and the pawls are where they were", () => {
    for (const name of ["hub", "pawls"]) {
      const was = kept(part(built("one-way-clutch", { turn: 7 }), name));
      const later = part(built("one-way-clutch", { turn: 7 + pitch }), name);
      expect(overlapVolume(k, was, later), name).toBeGreaterThan(was.volume() * 0.999);
    }
  });

  test("the pawls lift over each tooth and drop behind it: how far in a pawl reaches changes with the turn", () => {
    // the first pawl's hook, on its own: it is the part of the pawls on the right of the hub, below the axle line
    const reach = (turn: number) => {
      const pawl = within(part(built("one-way-clutch", { turn }), "pawls"), [10, -5, -10], [40, 5, 50]);
      return pawl.bounds().min[0];
    };
    const rest = reach(0);
    const top = reach(pitch - 2);
    // 4 mm of tooth height: the hook is pushed out nearly that far at the top of a ramp
    expect(top - rest).toBeGreaterThan(3);
    expect(reach(pitch / 2)).toBeLessThan(top);
    expect(reach(pitch / 2)).toBeGreaterThan(rest + 1);
    expect(reach(3 * pitch)).toBeCloseTo(rest, 3);
  });

  test("the pawls block the hub from turning backward, and let it go forward", () => {
    for (const back of [-3, -5, -10, -20]) expect(clashes(built("one-way-clutch", { turn: back })), `turn ${back}`).toEqual(["pawls overlaps hub"]);
    for (const forward of [3, 5, 10, 20]) expect(clashes(built("one-way-clutch", { turn: forward })), `turn ${forward}`).toEqual([]);
    // the hub can go back just a little before a tooth meets a pawl: the pawl rests a gap away
    expect(clashes(built("one-way-clutch", { turn: -0.5 }))).toEqual([]);
  });

  test("a pawl rests against the hub: moved in towards it, it overlaps the hub", () => {
    for (const turn of [0, 5, 10, 15, 20, 25]) {
      const r = built("one-way-clutch", { pawls: 1, turn });
      expect(overlapVolume(k, moved(part(r, "pawls"), [-0.8, 0, 0]), part(r, "hub")), `turn ${turn}`).toBeGreaterThan(OVERLAP_VOLUME);
    }
  });

  test("a clearance of nothing, or less, is caught", () => {
    expect(clashes(built("one-way-clutch", { gap: -0.3 })).length).toBeGreaterThan(0);
  });

  test("a number of pawls that the teeth do not divide by is caught: the pawls are not posed alike", () => {
    const bad = [5, 7].some((pawls) => [0, 6, 12].some((turn) => clashes(built("one-way-clutch", { pawls, turn })).length > 0));
    expect(bad).toBe(true);
  });
});

describe("flexure box", () => {
  const OPENS = range(0, 180, 15);
  /** The hinge line, behind the box: its y and z */
  const hingeY = 41;
  const hingeZ = 26.9;

  /**
   * The example with the lid taken out of the one piece and made a part of its
   * own, and with the strip stopping exactly at the lid (no lap), so that the
   * checks for overlap can tell the lid from the rest.
   */
  function split(variables: Record<string, number> = {}): Program {
    const program = programOf("flexure-box", { lap: 0, ...variables });
    const one = allBlocks(program).find((b) => b.kind === "union" && b.args.name === "box and lid")!;
    const lid = one.slots!.inside.pop()!;
    program.find((s) => s.name === BUILD)!.blocks.push(lid);
    return program;
  }

  /** The lid's bounds worked out from the lid's rectangle (from 3.5 to 47 out from the hinge line, 3 thick) turned by `open` about it */
  function lidBounds(open: number): number[] {
    const a = rad(open);
    const ys: number[] = [];
    const zs: number[] = [];
    for (const out of [3.5, 47]) {
      for (const up of [-1.5, 1.5]) {
        // the lid starts pointing from the hinge line toward the front (-y); opening swings it up and over the back
        ys.push(hingeY - out * Math.cos(a) - up * Math.sin(a));
        zs.push(hingeZ + out * Math.sin(a) - up * Math.cos(a));
      }
    }
    return [Math.min(...ys), Math.min(...zs), Math.max(...ys), Math.max(...zs)];
  }

  test("is one body, a box with its lid, at every angle", () => {
    for (const open of OPENS) {
      const r = built("flexure-box", { open });
      expect(r.shapes.map((s) => s.name), `open ${open}`).toEqual(["box and lid"]);
      expect(bodies(r.combined!.mesh()), `open ${open}`).toBe(1);
    }
  });

  test("the lid does not overlap the rest at any angle", () => {
    for (const open of OPENS) {
      const r = run(split({ open }));
      expect(r.problem, `open ${open}`).toBeUndefined();
      expect(r.shapes.map((s) => s.name)).toEqual(["box and lid", "lid"]);
      expect(clashes(r), `open ${open}`).toEqual([]);
    }
  });

  test("the lid is where the hinge puts it, at every angle", () => {
    for (const open of OPENS) {
      const r = run(split({ open }));
      const b = box6(part(r, "lid"));
      const [y0, z0, y1, z1] = lidBounds(open);
      expect(b[1], `open ${open}`).toBeCloseTo(y0, 3);
      expect(b[4], `open ${open}`).toBeCloseTo(y1, 3);
      expect(b[2], `open ${open}`).toBeCloseTo(z0, 3);
      expect(b[5], `open ${open}`).toBeCloseTo(z1, 3);
    }
  });

  test("closed it lies on the box; at 90 it stands up behind it; at 180 it lies flat behind", () => {
    const lid = (open: number) => box6(part(run(split({ open })), "lid"));
    // closed: a gap above the 25 mm walls, 3 thick, from 6 in front to the strip
    expect(lid(0)[2]).toBeCloseTo(25.4, 3);
    expect(lid(0)[5]).toBeCloseTo(28.4, 3);
    expect(lid(0)[1]).toBeCloseTo(-6, 3);
    // up: 3 thick across the hinge line, from 3.5 to 47 above it
    expect(lid(90)[1]).toBeCloseTo(hingeY - 1.5, 3);
    expect(lid(90)[4]).toBeCloseTo(hingeY + 1.5, 3);
    expect(lid(90)[2]).toBeCloseTo(hingeZ + 3.5, 3);
    expect(lid(90)[5]).toBeCloseTo(hingeZ + 47, 3);
    // flat behind: the same height as closed, from 3.5 to 47 behind the hinge line
    expect(lid(180)[2]).toBeCloseTo(25.4, 3);
    expect(lid(180)[1]).toBeCloseTo(hingeY + 3.5, 3);
    expect(lid(180)[4]).toBeCloseTo(hingeY + 47, 3);
  });

  test("the strip is thin: the part that reaches beyond the post and pivot is 0.6 mm thick", () => {
    const rest = part(run(split({ open: 180 })), "box and lid");
    // flat behind the box the strip reaches from the hinge line (y = 41) to 44.5; the pivot and post stop at 42.5
    const beyond = within(rest, [-100, 42.6, -10], [100, 100, 100]);
    // 30 wide, 0.6 thick, 1.9 long (to the end at 44.5)
    expect(beyond.volume() / (30 * 0.6 * 1.9)).toBeGreaterThan(0.97);
    expect(beyond.volume() / (30 * 0.6 * 1.9)).toBeLessThan(1.03);
    expect(box6(beyond)[5] - box6(beyond)[2]).toBeCloseTo(0.6, 3);
  });

  test("the box has the volume of its walls: a shell open at the top, and a post, pivot and strip behind it", () => {
    const rest = part(run(split({ open: 0 })), "box and lid");
    // 50 x 40 x 25 less a 45 x 35 cavity 22.5 deep, the post behind it (50 wide, 3 deep, 26.9 up, the last 0.5 of its depth in the back wall),
    // the top half of the pivot's circle, and the strip's 36 mm3 outside the post
    const shell = 50 * 40 * 25 - 45 * 35 * 22.5;
    const expected = shell + 50 * 3 * 26.9 - 0.5 * 25 * 50 + ((Math.PI * 1.5 ** 2) / 2) * 50 + 36;
    expect(rest.volume() / expected).toBeGreaterThan(0.995);
    expect(rest.volume() / expected).toBeLessThan(1.005);
  });

  test("a clearance of nothing, or less, is caught: the lid sits on the box", () => {
    expect(clashes(run(split({ gap: -0.3 }))).length).toBeGreaterThan(0);
  });

  test("a strip that stops short of the lid leaves two bodies", () => {
    const program = programOf("flexure-box", { open: 60 });
    blockNamed(program, "strip").args.d = "lid_back - 1";
    const r = run(program);
    expect(r.problem).toBeUndefined();
    expect(bodies(r.combined!.mesh())).toBe(2);
  });
});
