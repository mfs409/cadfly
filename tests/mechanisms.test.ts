import { describe, expect, test } from "vitest";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import * as mechanisms from "../src/cadfly/examples/mechanisms";
import { readExample } from "../src/cadfly/examples/read";
import type { ExampleSpec } from "../src/cadfly/examples/types";
import { OVERLAP_VOLUME, overlapVolume } from "../src/cadfly/geometry/clearance";
import type { Kernel, MeshData, Solid } from "../src/cadfly/geometry/kernel";
import { sharedKernel } from "./helpers/kernel";
import { validateProgram } from "blockspression/src/language/format";
import { type RunResult } from "../src/cadfly/cad/run";
import { runProgram } from "../src/cadfly/cad/run";
import { BUILD, type Program } from "blockspression/src/language/types";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The mechanism examples: each builds, its moving parts are separate bodies
 * with a clearance, and its motion variable moves them without any two parts
 * overlapping (except where a part is meant to be blocked). Everything is built
 * with the real geometry kernel.
 */

const k = await sharedKernel();

/** The examples of the file, as they are written */
const SPECS: ExampleSpec[] = Object.values(mechanisms);

/** The example with this id, as a program to change */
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
  // the union has one body for each part (or more where a part is several bodies)
  expect(bodies(r.combined!.mesh())).toBe(bodiesWanted);
}

/** Move a solid by this much */
const moved = (s: Solid, by: [number, number, number]) => k.place(s, { position: by });

describe("the mechanism examples", () => {
  test("each is written as a valid example with the id it is listed under", () => {
    expect(SPECS.map((s) => s.id).sort()).toEqual(["ball-bearing", "bayonet-lock", "bolt-and-nut", "cam-and-follower", "ratchet-and-pawl", "trigger-and-sear"]);
    for (const spec of SPECS) {
      expect(spec.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(spec.name.length).toBeGreaterThan(0);
      expect(spec.description.length).toBeGreaterThan(20);
      validateProgram(CAD_BLOCKS, structuredClone(readExample(spec).program));
    }
  });

  test("each builds with nothing wrong, as a valid solid, with its motion variable at 0", () => {
    for (const spec of SPECS) {
      const r = built(spec.id);
      expect(r.shapes.length, spec.id).toBeGreaterThanOrEqual(2);
      expect(clashes(r), spec.id).toEqual([]);
    }
  });
});

describe("ratchet and pawl", () => {
  const pitch = 360 / 12;

  test("the frame, the wheel and the pawl are three separate bodies that do not overlap", () => {
    expectSeparateParts(built("ratchet-and-pawl"), ["frame", "wheel", "pawl"]);
  });

  test("the wheel is a sawtooth: its size and its volume match the teeth", () => {
    const r = built("ratchet-and-pawl");
    // a tooth is a triangle of the polygon: tip at 20, root at 16, one pitch apart; the area is half N * 20 * 16 * sin(pitch)
    const area = 0.5 * 12 * 20 * 16 * Math.sin((pitch * Math.PI) / 180) - polygonDisc(3.4, 64);
    expect(part(r, "wheel").volume() / (area * 4)).toBeCloseTo(1, 2);
    // teeth point along both axes (12 teeth), so the wheel reaches 20 each way, and it floats 0.4 above the 3 thick floor
    expectBounds(part(r, "wheel"), [-20, -20, 3.4, 20, 20, 7.4], 0.01);
    expect(built("ratchet-and-pawl", { teeth: 8 }).shapes.map((s) => s.name)).toEqual(["frame", "wheel", "pawl"]);
  });

  test("turned forward through two whole teeth in small steps, no part overlaps another", () => {
    for (const turn of [...range(0, 90, 0.5), ...range(95, 360, 5)]) {
      expect(clashes(built("ratchet-and-pawl", { turn })), `turn ${turn}`).toEqual([]);
    }
  });

  test("the pawl lifts over each tooth and drops behind it", () => {
    // the pawl's pin is on its side of the wheel, and the hook moves in and out as the wheel turns: how far in it reaches changes
    const reach = (turn: number) => {
      const hook = k.intersect(part(built("ratchet-and-pawl", { turn }), "pawl"), k.place(k.box(21, 15, 100), { position: [10.5, -2.5, 0] }));
      return hook.bounds().min[0];
    };
    const rest = reach(0);
    const halfway = reach(pitch / 2);
    const top = reach(pitch - 2);
    // 4 mm of tooth height: the hook is pushed out nearly that far at the top of a ramp
    expect(top - rest).toBeGreaterThan(3);
    expect(halfway - rest).toBeGreaterThan(1);
    expect(halfway).toBeLessThan(top);
    // and one whole tooth later it is back where it started
    expect(reach(pitch)).toBeCloseTo(rest, 3);
    expect(reach(3 * pitch)).toBeCloseTo(rest, 3);
  });

  test("the pawl blocks the wheel from turning backward, and lets it go forward", () => {
    // from a locked position (turn 0 and every tooth after it), a small turn back makes the wheel run into the pawl
    for (const back of [-3, -5, -10, -20]) {
      const r = built("ratchet-and-pawl", { turn: back });
      expect(clashes(r), `turn ${back}`).toEqual(["pawl overlaps wheel"]);
    }
    // the same small turn forward is free
    for (const forward of [3, 5, 10, 20]) expect(clashes(built("ratchet-and-pawl", { turn: forward })), `turn ${forward}`).toEqual([]);
    // the wheel can go back just a little before the face of the tooth meets the pawl: the pawl rests a gap away
    expect(clashes(built("ratchet-and-pawl", { turn: -0.5 }))).toEqual([]);
  });

  test("the pawl rests against the wheel: moved in towards it, it overlaps the wheel", () => {
    // 0.4 clearance, so 0.8 in is well into the ramp, wherever the wheel is
    for (const turn of [0, 5, 10, 15, 20, 25]) {
      const r = built("ratchet-and-pawl", { turn });
      const inward = moved(part(r, "pawl"), [-0.8, 0, 0]);
      expect(overlapVolume(k, inward, part(r, "wheel")), `turn ${turn}`).toBeGreaterThan(OVERLAP_VOLUME);
    }
  });

  test("a clearance of nothing, or less, is caught", () => {
    expect(clashes(built("ratchet-and-pawl", { gap: -0.3 })).length).toBeGreaterThan(0);
  });

  test("a smaller clearance still works, so the pose follows the wheel closely", () => {
    for (const turn of range(0, 28, 4)) expect(clashes(built("ratchet-and-pawl", { gap: 0.15, turn })), `turn ${turn}`).toEqual([]);
  });
});

describe("cam and follower", () => {
  const smallest = 14;
  const rise = 8;
  const gap = 0.4;
  // the cam's axle is this high above the ground: the cam reaches 22 and has a 0.4 gap above the 4 thick base
  const axleHeight = smallest + rise + gap + 4;

  test("the frame, the cam and the follower are three separate bodies that do not overlap", () => {
    expectSeparateParts(built("cam-and-follower"), ["frame", "cam", "follower"]);
  });

  test("the cam is an egg whose volume and size match its formula", () => {
    const r = built("cam-and-follower");
    // the mean of the square of the radius over a turn is (smallest + rise / 2)^2 + rise^2 / 8, and the area is half of that, times the turn
    const area = Math.PI * ((smallest + rise / 2) ** 2 + rise ** 2 / 8) - polygonDisc(3.4, 64);
    // the outline has 90 points, so it is a little under the true curve
    expect(part(r, "cam").volume() / (area * 6)).toBeCloseTo(1, 2);
    // its axle is along y, and it is longest sideways when it has not turned: 22 one way, 14 the other
    const b = box6(part(r, "cam"));
    expect(b[3]).toBeCloseTo(22, 1);
    expect(b[0]).toBeCloseTo(-14, 1);
    // its height is at least the two radii at 90 and 270 degrees (18 each), and at most twice the longest
    expect(b[5] - b[2]).toBeGreaterThan(2 * 18 - 0.1);
    expect(b[5] - b[2]).toBeLessThan(2 * 22);
  });

  test("the follower's foot is a gap above the cam's edge, all the way round", () => {
    for (const turn of range(0, 360, 15)) {
      const r = built("cam-and-follower", { turn });
      // the highest the cam gets along the line the follower slides on
      const line = k.intersect(part(r, "cam"), k.place(k.box(0.1, 100, 100), { position: [0, 0, 0] }));
      const top = line.bounds().max[2];
      // the cam's radius at the top is smallest + rise * (1 + sin(turn)) / 2
      expect(top - axleHeight).toBeCloseTo(smallest + (rise * (1 + Math.sin((turn * Math.PI) / 180))) / 2, 1);
      const foot = part(r, "follower").bounds().min[2];
      expect(foot - top, `turn ${turn}`).toBeGreaterThan(gap - 0.03);
      expect(foot - top, `turn ${turn}`).toBeLessThan(gap + 0.1);
    }
  });

  test("the follower is as high as the cam is wide: one rise and one fall in each turn", () => {
    const foot = (turn: number) => part(built("cam-and-follower", { turn }), "follower").bounds().min[2];
    expect(foot(90) - foot(270)).toBeCloseTo(rise, 1);
    expect(foot(0)).toBeCloseTo(foot(180), 1);
    expect(foot(90)).toBeCloseTo(foot(450), 3);
  });

  test("turned all the way round in steps of 5 degrees, no part overlaps another", () => {
    for (const turn of range(0, 360, 5)) expect(clashes(built("cam-and-follower", { turn })), `turn ${turn}`).toEqual([]);
  });

  test("the follower moved down by more than the gap overlaps the cam", () => {
    for (const turn of [0, 60, 120, 180, 240, 300]) {
      const r = built("cam-and-follower", { turn });
      expect(overlapVolume(k, moved(part(r, "follower"), [0, 0, -(gap + 0.4)]), part(r, "cam")), `turn ${turn}`).toBeGreaterThan(OVERLAP_VOLUME);
    }
  });

  test("a clearance of nothing, or less, is caught", () => {
    expect(clashes(built("cam-and-follower", { gap: -0.3 })).length).toBeGreaterThan(0);
  });
});

describe("bolt and nut", () => {
  const lead = 8;

  test("the bolt and the nut are two bodies that do not overlap", () => {
    expectSeparateParts(built("bolt-and-nut"), ["bolt", "nut"]);
  });

  test("the bolt and the nut have the volume and size that the thread and hexagons give", () => {
    const r = built("bolt-and-nut");
    const hexagon = (across: number) => 1.5 * Math.sqrt(3) * across * across;
    // a thread of two lobes has radius 5.3 + 0.8 cos(2a): the area of that is pi * (5.3^2 + 0.8^2 / 2), and twisting keeps the area
    const threadArea = Math.PI * (5.3 ** 2 + 0.8 ** 2 / 2);
    // the head is 5 tall, and the thread is 26 long and starts 4.5 up, so half a mm of it is inside the head
    const bolt = hexagon(9) * 5 + threadArea * (26 - 0.5);
    expect(part(r, "bolt").volume() / bolt).toBeCloseTo(1, 2);
    expectBounds(part(r, "bolt"), [-9, -9 * Math.sin(Math.PI / 3), 0, 9, 9 * Math.sin(Math.PI / 3), 30.5], 0.05);
    // the nut is a hexagon 7 tall, with a hole of the thread's shape with the gap all round
    const hole = Math.PI * (5.8 ** 2 + 0.8 ** 2 / 2);
    expect(part(r, "nut").volume() / ((hexagon(9) - hole) * 7)).toBeCloseTo(1, 1);
    expectBounds(part(r, "nut"), [-9, -9 * Math.sin(Math.PI / 3), 7, 9, 9 * Math.sin(Math.PI / 3), 14], 0.05);
  });

  test("the thread twists: the bolt is not the same shape if the pitch changes", () => {
    const wide = built("bolt-and-nut", { pitch: 5 });
    expect(clashes(wide)).toEqual([]);
    expect(part(wide, "bolt").volume()).toBeCloseTo(part(built("bolt-and-nut"), "bolt").volume(), -1);
  });

  test("screwed along the bolt, the nut rises one lead for each turn and never overlaps the bolt", () => {
    for (const turn of range(0, 600, 40)) {
      const r = built("bolt-and-nut", { turn });
      expect(clashes(r), `turn ${turn}`).toEqual([]);
      expect(part(r, "nut").bounds().min[2], `turn ${turn}`).toBeCloseTo(7 + (turn / 360) * lead, 3);
    }
  });

  test("the nut is a gap away from the thread: moved sideways by more than the gap it overlaps the bolt", () => {
    for (const turn of [0, 100, 300]) {
      const r = built("bolt-and-nut", { turn });
      expect(overlapVolume(k, moved(part(r, "nut"), [0.8, 0, 0]), part(r, "bolt")), `turn ${turn}`).toBeGreaterThan(OVERLAP_VOLUME);
    }
  });

  test("a nut screwed down into the head, or with a hole smaller than the bolt, is caught", () => {
    // 180 degrees back is 4 mm down, which is below the top of the head
    expect(clashes(built("bolt-and-nut", { turn: -180 })).length).toBeGreaterThan(0);
    // a negative gap makes the hole smaller than the bolt
    expect(clashes(built("bolt-and-nut", { gap: -0.3 })).length).toBeGreaterThan(0);
  });
});

describe("ball bearing", () => {
  test("the inner ring, the outer ring and the balls do not overlap, and no two balls touch", () => {
    // 2 rings and 8 balls: ten bodies
    expectSeparateParts(built("ball-bearing"), ["inner ring", "outer ring", "balls"], 10);
    expect(bodies(part(built("ball-bearing"), "balls").mesh())).toBe(8);
  });

  test("there are as many balls as the variable says, all the size of the groove", () => {
    for (const balls of [3, 6, 8, 12]) {
      const r = built("ball-bearing", { balls });
      expectSeparateParts(r, ["inner ring", "outer ring", "balls"], 2 + balls);
      const together = part(r, "balls");
      expect(bodies(together.mesh())).toBe(balls);
      // a ball of radius 2.6 (a 48-sided sphere is a little under that)
      expect(together.volume() / (balls * ((4 / 3) * Math.PI * 2.6 ** 3))).toBeGreaterThan(0.95);
      expect(together.volume() / (balls * ((4 / 3) * Math.PI * 2.6 ** 3))).toBeLessThan(1);
    }
  });

  test("the rings and the balls are the size the measurements give", () => {
    const r = built("ball-bearing");
    expectBounds(part(r, "outer ring"), [-18, -18, 0, 18, 18, 8], 0.05);
    expectBounds(part(r, "inner ring"), [-9, -9, 0, 9, 9, 8], 0.05);
    // the balls are on a circle of radius 11 and 2.6 across: the first is on the x axis, so the balls reach 13.6 that way
    const b = box6(part(r, "balls"));
    expect(b[3]).toBeCloseTo(13.6, 1);
    expect(b[2]).toBeCloseTo(4 - 2.6, 1);
    expect(b[5]).toBeCloseTo(4 + 2.6, 1);
  });

  test("the balls are held in the grooves: moved out or in by more than the gap, a ball overlaps a ring", () => {
    const r = built("ball-bearing");
    const balls = part(r, "balls");
    expect(overlapVolume(k, moved(balls, [0.8, 0, 0]), part(r, "outer ring"))).toBeGreaterThan(OVERLAP_VOLUME);
    expect(overlapVolume(k, moved(balls, [-0.8, 0, 0]), part(r, "inner ring"))).toBeGreaterThan(OVERLAP_VOLUME);
    // and a bearing with fewer balls than fit has no overlap between them
    expect(bodies(part(built("ball-bearing", { balls: 12 }), "balls").mesh())).toBe(12);
  });

  test("turned all the way round, the rings and the balls never overlap", () => {
    for (const turn of range(0, 360, 20)) expect(clashes(built("ball-bearing", { turn })), `turn ${turn}`).toEqual([]);
  });

  test("balls that are bigger than their grooves, or too many to fit, are caught", () => {
    expect(clashes(built("ball-bearing", { gap: -0.3 })).length).toBeGreaterThan(0);
    // 14 balls of 5.2 across do not fit on a circle of 69 round: they merge into fewer bodies
    expect(bodies(part(built("ball-bearing", { balls: 14 }), "balls").mesh())).toBeLessThan(14);
  });
});

describe("bayonet lock", () => {
  test("the base and the lid are two bodies that do not overlap, with the lid down", () => {
    expectSeparateParts(built("bayonet-lock"), ["base", "lid"]);
  });

  test("the base and the lid have the sizes and volumes that the measurements give", () => {
    const r = built("bayonet-lock");
    // a flange of radius 16 and 3 thick, and a post of radius 10 up to 21 (3.4 + 18 - 0.4), with two pegs that stick out 2.5 more
    expectBounds(part(r, "base"), [-16, -16, 0, 16, 16, 21], 0.05);
    const base = polygonDisc(16, 48) * 3 + polygonDisc(10, 48) * 18 + 2 * Math.PI * 1.6 ** 2 * 2.5;
    expect(part(r, "base").volume() / base).toBeCloseTo(1, 1);
    // the lid is 21 tall (18 inside and a roof of 3), stands 0.4 above the flange, and is 14.4 out
    expectBounds(part(r, "lid"), [-14.4, -14.4, 3.4, 14.4, 14.4, 24.4], 0.05);
    const solidLid = polygonDisc(14.4, 48) * 21 - polygonDisc(10.4, 48) * 18;
    // less the two ways in (about 160 in all) and the two ways round (about 370)
    const lid = part(r, "lid").volume();
    expect(lid).toBeLessThan(solidLid - 350);
    expect(lid).toBeGreaterThan(solidLid - 700);
  });

  test("lowered with no turn, the lid goes straight down over the pegs and never overlaps the base", () => {
    for (const lift of range(0, 20, 1)) expect(clashes(built("bayonet-lock", { lift })), `lift ${lift}`).toEqual([]);
  });

  test("turned a quarter turn when down, the lid slides round the pegs without overlapping", () => {
    for (const turn of range(0, 90, 3)) expect(clashes(built("bayonet-lock", { turn })), `turn ${turn}`).toEqual([]);
  });

  test("locked, the lid cannot be lifted: it overlaps the base in the way", () => {
    // a peg is held under the roof of the slot at a quarter turn, and everywhere on the way round
    for (const turn of [20, 45, 90]) {
      expect(clashes(built("bayonet-lock", { turn, lift: 3 })), `turn ${turn}`).toEqual(["lid overlaps base"]);
    }
    // only at the way in is there a way up
    expect(clashes(built("bayonet-lock", { turn: 0, lift: 3 }))).toEqual([]);
  });

  test("it cannot be turned past a quarter turn, or the other way, and it cannot be turned before it is down", () => {
    expect(clashes(built("bayonet-lock", { turn: 120 }))).toEqual(["lid overlaps base"]);
    expect(clashes(built("bayonet-lock", { turn: -20 }))).toEqual(["lid overlaps base"]);
    // half way down the way in, the roof of the slot is in the peg's way once the lid turns
    expect(clashes(built("bayonet-lock", { turn: 30, lift: 4 }))).toEqual(["lid overlaps base"]);
  });

  test("the lid can come all the way off: unlocked and lifted, a lid clear of the pegs is free", () => {
    for (const lift of [8, 12, 20]) expect(clashes(built("bayonet-lock", { turn: 0, lift })), `lift ${lift}`).toEqual([]);
  });

  test("a clearance of nothing, or less, is caught", () => {
    expect(clashes(built("bayonet-lock", { gap: -0.3 })).length).toBeGreaterThan(0);
  });
});
