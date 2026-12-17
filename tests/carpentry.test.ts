import { describe, expect, test } from "vitest";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { sharedKernel } from "./helpers/kernel";
import type { Kernel, Solid, Vec3 } from "../src/cadfly/geometry/kernel";
import { OVERLAP_VOLUME, overlapVolume } from "../src/cadfly/geometry/clearance";
import { readExample } from "../src/cadfly/examples/read";
import * as joints from "../src/cadfly/examples/carpentry";
import type { ExampleSpec } from "../src/cadfly/examples/types";
import { validateProgram } from "blockspression/src/language/format";
import { type RunResult } from "../src/cadfly/cad/run";
import { runProgram } from "../src/cadfly/cad/run";
import { BUILD, type Program } from "blockspression/src/language/types";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The woodworking joint examples: each builds, its parts are the size that
 * the joint's dimensions say, they fit together with the room that
 * `clearance` gives (measured by pushing a part until it touches), they come
 * apart when `apart` is large, and a clearance below 0 is caught as parts that
 * overlap.
 */

const k = await sharedKernel();

/** The examples by id */
const BY_ID = new Map<string, ExampleSpec>(Object.values(joints).map((spec) => [spec.id, spec]));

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

/** Run an example, checking for overlaps as the page does */
function run(id: string, changes: Record<string, string> = {}): RunResult {
  return runProgram(k, program(id, changes), {}, false, true);
}

/** The solids of the parts of an example that built without a problem, one for each block of `build` that makes one */
function parts(id: string, changes: Record<string, string> = {}): Solid[] {
  const r = run(id, changes);
  expect(r.problem).toBeUndefined();
  expect(r.combined!.isValid()).toBe(true);
  return r.shapes.map((s) => s.solid);
}

/** A solid moved by this much */
const moved = (solid: Solid, by: Vec3): Solid => k.place(solid, { position: by });

/** A direction scaled to this length */
// cast: map gives a plain array, which is three numbers here
const along = (direction: Vec3, length: number): Vec3 => direction.map((v) => v * length) as Vec3;

/** Whether the bounding boxes of two solids are apart on some axis, so that nothing of one is near the other */
function boxesApart(a: Solid, b: Solid): boolean {
  const p = a.bounds();
  const q = b.bounds();
  return [0, 1, 2].some((i) => p.max[i] < q.min[i] || q.max[i] < p.min[i]);
}

/** The first overlap found between two of the solids as "i-j", or none */
function firstOverlap(solids: Solid[]): string | undefined {
  for (let i = 0; i < solids.length; i++) {
    for (let j = i + 1; j < solids.length; j++) if (overlapVolume(k, solids[i], solids[j]) > OVERLAP_VOLUME) return `${i}-${j}`;
  }
  return undefined;
}

/** How a joint is measured: how many parts, which part to push into which, and the way to push */
interface Case {
  id: string;
  /** How many separate parts the example makes */
  count: number;
  /** The part that is pushed */
  mover: number;
  /** The part it is pushed into */
  other: number;
  /** The direction to push, of length 1, along which the mating faces are `clearance` apart */
  push: Vec3;
  /** The part that is pulled away by `apart`, and the part it leaves behind */
  pulled: [number, number];
}

const HALF = Math.SQRT1_2;

/** The examples and how each is measured */
const CASES: Case[] = [
  { id: "mortise-and-tenon", count: 2, mover: 1, other: 0, push: [0, 1, 0], pulled: [1, 0] },
  { id: "half-lap-joint", count: 2, mover: 1, other: 0, push: [0, 0, -1], pulled: [1, 0] },
  { id: "bridle-joint", count: 2, mover: 1, other: 0, push: [1, 0, 0], pulled: [1, 0] },
  { id: "miter-joint", count: 3, mover: 1, other: 0, push: [HALF, -HALF, 0], pulled: [1, 0] },
  { id: "tongue-and-groove", count: 2, mover: 1, other: 0, push: [0, 0, 1], pulled: [1, 0] },
  { id: "box-joint-corner", count: 3, mover: 1, other: 0, push: [1, 0, 0], pulled: [1, 0] },
  { id: "biscuit-joint", count: 3, mover: 2, other: 0, push: [0, 0, 1], pulled: [1, 0] },
  { id: "pocket-hole-joint", count: 3, mover: 2, other: 1, push: [1, 0, 0], pulled: [1, 0] },
];

/** The volume (mm3) of a rectangular block */
const block = (w: number, d: number, h: number) => w * d * h;

/** The mortise and tenon example's parts, with the room that 0.2 mm leaves, each measured as a bare block less the hole in it or plus the tongue on it. */
const EXPECTED_VOLUMES: Record<string, number[]> = {
  // post less the pocket (14.2 deep, 10.4 by 14.4); rail plus the tenon (14 long, 10 by 14)
  "mortise-and-tenon": [block(30, 30, 50) - block(14.2, 10.4, 14.4), block(50, 20, 26) + block(14, 10, 14)],
  // each bar less a notch 20.4 wide, and either 5 or 5.2 deep, through a bar 20 across
  "half-lap-joint": [block(60, 20, 10) - block(20.4, 20, 5), block(60, 20, 10) - block(20, 20.4, 5.2)],
  // post less the slot (8.4 across, 16.2 deep, all the way through); rail plus the tongue (8 by 20 by 16)
  "bridle-joint": [block(20, 20, 40) - block(8.4, 20, 16.2), block(20, 50, 16) + block(8, 20, 16)],
  // each board 40 by 60 by 14, less a groove 6.2 deep and 5.4 high, or plus a tongue 6 long and 5 high
  "tongue-and-groove": [block(40, 60, 14) - block(6.2, 60, 5.4), block(40, 60, 14) + block(6, 60, 5)],
};

describe("the woodworking examples", () => {
  test("there is one example for each case, and each is complete", () => {
    expect([...BY_ID.keys()].sort()).toEqual(CASES.map((c) => c.id).sort());
    for (const spec of BY_ID.values()) {
      const e = readExample(spec);
      validateProgram(CAD_BLOCKS, e.program);
      expect(e.description.length).toBeLessThanOrEqual(140);
      expect(e.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      // each has the variables that its description promises
      const build = e.program.find((s) => s.name === BUILD)!;
      const variables = build.blocks.filter((b) => b.kind === "set").map((b) => b.args.name as string);
      expect(variables).toContain("clearance");
      expect(variables).toContain("apart");
      for (const v of variables) expect(v).toMatch(/^[a-z]+(_[a-z]+)*$/);
    }
  });

  for (const c of CASES) {
    describe(c.id, () => {
      test("builds the right number of parts, which fit together without touching", () => {
        const solids = parts(c.id, { apart: "0" });
        expect(solids).toHaveLength(c.count);
        expect(firstOverlap(solids)).toBeUndefined();
        // and the page's own check, which colors the overlapping parts red, agrees
        expect(run(c.id, { apart: "0" }).shapes.every((s) => s.clash === undefined)).toBe(true);
      });

      test("leaves exactly the clearance between the mating faces", () => {
        for (const clearance of [0.2, 0.4]) {
          const solids = parts(c.id, { apart: "0", clearance: String(clearance) });
          const touching = (by: number) => overlapVolume(k, moved(solids[c.mover], along(c.push, by)), solids[c.other]) > OVERLAP_VOLUME;
          // pushed by less than the clearance, the part has not touched; by more, it has
          expect(touching(clearance * 0.5)).toBe(false);
          expect(touching(clearance + 0.1)).toBe(true);
        }
      });

      test("comes apart when apart is large", () => {
        const solids = parts(c.id, { apart: "60" });
        expect(firstOverlap(solids)).toBeUndefined();
        expect(boxesApart(solids[c.pulled[0]], solids[c.pulled[1]])).toBe(true);
      });

      test("a negative clearance, which makes a part too big for its place, is caught", () => {
        const r = run(c.id, { apart: "0", clearance: "-0.5" });
        expect(r.problem).toBeUndefined();
        expect(r.shapes.some((s) => s.clash !== undefined)).toBe(true);
        expect(firstOverlap(r.shapes.map((s) => s.solid))).toBeDefined();
      });
    });
  }

  for (const [id, volumes] of Object.entries(EXPECTED_VOLUMES)) {
    test(`${id}: each part is the size its dimensions say`, () => {
      const solids = parts(id, { apart: "0" });
      volumes.forEach((v, i) => expect(solids[i].volume()).toBeCloseTo(v, 1));
    });
  }

  test("miter-joint: each bar is a trapezoid less half of the slot, and the key is a plate", () => {
    const [first, second, key] = parts("miter-joint", { apart: "0" });
    // the bar is 50 long along its outer edge and 20 wide, and its end is cut at 45 degrees (so 20 shorter on the inside), pulled back by 0.1 each side of the line; the slot's half on this side of the miter is 8.1 long, 3.4 across and 10.4 tall
    const back = 0.2 / Math.SQRT2;
    const trapezoid = ((50 - back + (50 - 20 - back)) / 2) * 20 * 16;
    expect(first.volume()).toBeCloseTo(trapezoid - 8.1 * 3.4 * 10.4, 0);
    expect(second.volume()).toBeCloseTo(first.volume(), 3);
    expect(key.volume()).toBeCloseTo(16 * 3 * 10, 3);
    // the key lies across the miter, so it is as long in x as in y, and as wide as it is long once turned
    const { min, max } = key.bounds();
    expect(max[0] - min[0]).toBeCloseTo(max[1] - min[1], 3);
  });

  test("box-joint-corner: the walls and panel are the size the fingers and grooves say", () => {
    const [first, second, panel] = parts("box-joint-corner", { apart: "0" });
    // a wall 40 by 4 by 40, less two notches 4.2 by 4 by 8.4, and a groove 35.8 long, 2 deep and 3.4 high
    expect(first.volume()).toBeCloseTo(block(40, 4, 40) - 2 * block(4.2, 4, 8.4) - block(35.8, 2, 3.4), 1);
    // the other wall loses 3 notches (the bottom and top ones are cut off by the ends: 8.2 high), and the same groove
    expect(second.volume()).toBeCloseTo(block(40, 4, 40) - block(4, 4.2, 8.2 + 8.4 + 8.2) - block(2, 35.8, 3.4), 1);
    // a square panel 37.8 across, less a square 2 across that is cut from its corner
    expect(panel.volume()).toBeCloseTo((37.8 * 37.8 - 2 * 2) * 3, 1);
  });

  test("box-joint-corner: the fingers take turns, so the first wall is whole at the bottom and the second at the next height", () => {
    const [first, second] = parts("box-joint-corner", { apart: "0" });
    // looking at the corner column (x, y between 0 and 4) layer by layer, each finger is 8 tall: the first wall has the bottom one
    const layer = (solid: Solid, z0: number) => k.intersect(solid, k.place(k.box(4, 4, 8), { position: [2, 2, z0 + 4] })).volume();
    expect(layer(first, 0)).toBeGreaterThan(100);
    expect(layer(second, 0)).toBeCloseTo(0, 3);
    expect(layer(first, 8)).toBeCloseTo(0, 3);
    expect(layer(second, 8)).toBeGreaterThan(100);
  });

  test("biscuit-joint: the biscuit is a lens, and each board has a pocket for half of it", () => {
    const [first, second, biscuit] = parts("biscuit-joint", { apart: "0" });
    // a lens of 12 by 7 by 2 around is 4/3 pi a b c (a few percent less, being made of flat faces)
    const lens = (4 / 3) * Math.PI * 12 * 7 * 2;
    expect(biscuit.volume()).toBeGreaterThan(lens * 0.97);
    expect(biscuit.volume()).toBeLessThan(lens);
    // a board is 40 by 50 by 12, less half of a pocket of 12.2 by 7.2 by 2.2
    const half = ((4 / 3) * Math.PI * 12.2 * 7.2 * 2.2) / 2;
    expect(first.volume()).toBeGreaterThan(block(40, 50, 12) - half);
    expect(first.volume()).toBeLessThan(block(40, 50, 12) - half * 0.97);
    expect(second.volume()).toBeCloseTo(first.volume(), 3);
    // the biscuit is centered on the seam between the boards, and thin: 4 tall
    const { min, max } = biscuit.bounds();
    expect((min[0] + max[0]) / 2).toBeCloseTo(20, 3);
    expect(max[2] - min[2]).toBeCloseTo(4, 1);
  });

  test("pocket-hole-joint: the screw leans back, and its head comes out through the back of the rail", () => {
    const [plate, rail, screw] = parts("pocket-hole-joint", { apart: "0" });
    // the plate is 60 by 60 by 18 less a pilot hole of radius 2.2 and 10 long
    expect(plate.volume()).toBeGreaterThan(block(60, 60, 18) * 0.999 - Math.PI * 2.2 * 2.2 * 10);
    expect(plate.volume()).toBeLessThan(block(60, 60, 18) - Math.PI * 2.2 * 2.2 * 10 * 0.99);
    // the screw is a shaft of radius 2 (32.2 long, up to the head) and a head of radius 4 and 2.5 tall
    expect(screw.volume()).toBeCloseTo(Math.PI * 4 * 32.2 + Math.PI * 16 * 2.5, -1);
    // it goes in from the back of the rail (y above 9) and its foot is in the plate (below the rail's foot at 18)
    const s = screw.bounds();
    expect(s.max[1]).toBeGreaterThan(9);
    expect(s.min[1]).toBeLessThan(0);
    expect(s.min[2]).toBeLessThan(18);
    // the back of the rail is cut open for the head, so it has lost more than a plain hole's worth
    expect(rail.volume()).toBeLessThan(block(30, 18, 50) - Math.PI * 2.2 * 2.2 * 20);
    expect(rail.volume()).toBeGreaterThan(block(30, 18, 50) - Math.PI * 4.2 * 4.2 * 30 - Math.PI * 2.2 * 2.2 * 24);
    // with no slant the screw is straight up, so it is only as wide as its head
    const straight = parts("pocket-hole-joint", { apart: "0", angle: "0" })[2].bounds();
    expect(straight.max[1] - straight.min[1]).toBeCloseTo(8, 1);
    expect(s.max[1] - s.min[1]).toBeGreaterThan(straight.max[1] - straight.min[1] + 5);
  });

  test("the clearance changes the pockets and not the parts that go in them", () => {
    const tight = parts("mortise-and-tenon", { apart: "0", clearance: "0.1" });
    const loose = parts("mortise-and-tenon", { apart: "0", clearance: "0.4" });
    // a bigger mortise takes more out of the post; the rail (with the tenon in it) is not changed
    expect(loose[0].volume()).toBeLessThan(tight[0].volume());
    expect(loose[1].volume()).toBeCloseTo(tight[1].volume(), 3);
  });
});
