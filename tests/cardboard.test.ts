import { beforeAll, describe, expect, test } from "vitest";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { createManifoldKernel } from "../src/cadfly/geometry/manifold";
import type { Kernel, Solid } from "../src/cadfly/geometry/kernel";
import { OVERLAP_VOLUME, overlapVolume } from "../src/cadfly/geometry/clearance";
import { readExample } from "../src/cadfly/examples/read";
import { cardboardCornerClip, cardboardTClip } from "../src/cadfly/examples/cardboard";
import type { ExampleSpec } from "../src/cadfly/examples/types";
import { validateProgram } from "blockspression/src/language/format";
import { type RunResult } from "../src/cadfly/cad/run";
import { runProgram } from "../src/cadfly/cad/run";
import { BUILD, type Program } from "blockspression/src/language/types";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The two cardboard clips: each example prints a row of four clips whose slots
 * are `gap_step` wider each time than the cardboard, labelled with pits. A clip
 * is made by a script that takes every size as an input, so it is also made here
 * by calling the script alone. The slots' widths are measured from the geometry
 * with probes, a sheet of the cardboard's thickness goes into every slot to the
 * depth the example says without touching the clip, a thicker one does not,
 * the slots of a clip are where the sheets of a corner or a T need them, and
 * each size an input of the script changes the clip. Wrong clips, with a slot
 * narrower than the cardboard, must be caught.
 */

let k: Kernel;
beforeAll(async () => {
  k = await createManifoldKernel();
});

/** The example's sizes as `build` sets them: the cardboard, the first clip's room and the step, how deep a sheet goes, the wall and the height */
const [CARD, GAP_MIN, STEP, DEPTH, WALL, LENGTH] = [3, 0.1, 0.1, 12, 2, 15];
/** The room in the slots of the four clips of a row */
const GAPS = [0.1, 0.2, 0.3, 0.4];

/** The volume of one round pit that `tag` cuts (radius 0.8, 0.6 deep) */
const PIT = Math.PI * 0.8 * 0.8 * 0.6;

/** The two examples, with the script each makes a clip with and the parts of the clip's size */
const CLIPS = [
  { spec: cardboardCornerClip, script: "corner_clip", name: "Cardboard corner clip" },
  { spec: cardboardTClip, script: "t_clip", name: "Cardboard T clip" },
];

/** The example, built as it is laid out for printing, with variables of `build` given other values if asked */
function printed(spec: ExampleSpec, changes: Record<string, string> = {}): RunResult {
  const p = structuredClone(readExample(spec).program);
  const build = p.find((s) => s.name === BUILD)!;
  let n = 0;
  for (const [name, value] of Object.entries(changes)) {
    const at = build.blocks.findIndex((b) => b.kind === "set" && b.args.name === name);
    if (at < 0) throw new Error(`no variable ${name}`);
    build.blocks.splice(at + 1, 0, { id: `changed${++n}`, kind: "set", args: { name, value } });
  }
  const r = runProgram(k, p, {}, false, true);
  expect(r.problem).toBeUndefined();
  return r;
}

/** The sizes a clip is made with, as the script's inputs */
interface Sizes {
  card_t: number;
  gap: number;
  depth: number;
  wall: number;
  length: number;
  n: number;
}

/** The sizes the example uses for its first clip */
const FIRST: Sizes = { card_t: CARD, gap: GAP_MIN, depth: DEPTH, wall: WALL, length: LENGTH, n: 1 };

/** A clip with these sizes, made by calling the example's script on its own, at the origin */
function clip(spec: ExampleSpec, script: string, sizes: Partial<Sizes> = {}): Solid {
  const s = { ...FIRST, ...sizes };
  const example: ExampleSpec = {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    scripts: [{ name: BUILD, text: `use name=${script} values="${s.card_t}, ${s.gap}, ${s.depth}, ${s.wall}, ${s.length}, ${s.n}"` }, ...(spec.scripts ?? []).filter((t) => t.name !== BUILD)],
  };
  const program: Program = structuredClone(readExample(example).program);
  const r = runProgram(k, program, {}, false, true);
  expect(r.problem).toBeUndefined();
  expect(r.shapes).toHaveLength(1);
  expect(r.shapes[0].solid.isValid()).toBe(true);
  return r.shapes[0].solid;
}

/** A solid's separate pieces, from the left (least x) to the right: its triangles, joined where they share a corner, make one group for each piece */
function pieces(solid: Solid): Solid[] {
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
  const triangles: [number, number, number][] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [idOf(indices[t]), idOf(indices[t + 1]), idOf(indices[t + 2])];
    parent[find(a)] = find(b);
    parent[find(b)] = find(c);
    triangles.push([a, b, c]);
  }
  const groups = new Map<number, number[]>();
  for (const [a, b, c] of triangles) groups.set(find(a), [...(groups.get(find(a)) ?? []), a, b, c]);
  const where = new Map<number, [number, number, number]>();
  for (let p = 0; p < indices.length; p++) where.set(idOf(indices[p]), [positions[3 * indices[p]], positions[3 * indices[p] + 1], positions[3 * indices[p] + 2]]);
  const made = [...groups.values()].map((corners) => {
    const verts = new Float32Array(corners.length * 3);
    corners.forEach((c, i) => verts.set(where.get(c)!, 3 * i));
    return k.fromMesh({ positions: verts, indices: Uint32Array.from(corners.map((_, i) => i)) });
  });
  return made.sort((a, b) => a.bounds().min[0] - b.bounds().min[0]);
}

/** Where a clip is in a row: the corner of its bounds, which is where its script puts its origin */
const originOf = (c: Solid) => c.bounds().min;

/**
 * A sheet of cardboard, as a box: `thick` thick, `height` tall, reaching from
 * `from` to `to` along the direction `dir` (x or y), with its middle plane at
 * `across` along the other, and its bottom at `z`.
 */
function sheet(dir: "x" | "y", from: number, to: number, across: number, thick: number, z: number, height: number): Solid {
  const [along, width] = [(from + to) / 2, to - from];
  return dir === "x"
    ? k.place(k.box(width, thick, height), { position: [along, across, z + height / 2] })
    : k.place(k.box(thick, width, height), { position: [across, along, z + height / 2] });
}

/** How much a sheet overlaps a clip */
const overlap = (c: Solid, s: Solid) => overlapVolume(k, c, s);

/** The sizes of a clip that its sheets depend on, worked out from the inputs as the script says */
function size(s: Partial<Sizes> = {}) {
  const v = { ...FIRST, ...s };
  const slot = v.card_t + v.gap;
  return { ...v, slot, side: 2 * v.wall + slot + v.depth, wide: 2 * v.depth + 2 * v.wall, tall: 2 * v.wall + slot + v.depth };
}

/**
 * The sheets that go into a clip's slots, as boxes of a given thickness, for a
 * clip whose corner (least x and y) is at `at`, pushed in `push` deeper than the
 * slot goes (negative is not as deep): the corner clip has one running along +x
 * and one along +y, and the T clip has two along x, from the left and from the
 * right, and one along +y.
 */
function sheetsFor(which: "corner_clip" | "t_clip", s: ReturnType<typeof size>, at: [number, number, number], thick: number, push = 0): Record<string, Solid> {
  const [x0, y0, z0] = at;
  const mid = (offset: number) => offset + s.slot / 2;
  if (which === "corner_clip") {
    return {
      x: sheet("x", x0 + s.side - s.depth - push, x0 + s.side + 25, y0 + mid(s.wall), thick, z0, s.length),
      y: sheet("y", y0 + s.side - s.depth - push, y0 + s.side + 25, x0 + mid(s.wall), thick, z0, s.length),
    };
  }
  return {
    left: sheet("x", x0 - 25, x0 + s.depth + push, y0 + mid(s.wall), thick, z0, s.length),
    right: sheet("x", x0 + s.wide - s.depth - push, x0 + s.wide + 25, y0 + mid(s.wall), thick, z0, s.length),
    up: sheet("y", y0 + s.tall - s.depth - push, y0 + s.tall + 25, x0 + s.wide / 2, thick, z0, s.length),
  };
}

for (const { spec, script, name } of CLIPS) {
  const which = script as "corner_clip" | "t_clip";
  const slots = which === "corner_clip" ? 2 : 3;

  describe(`${name}: the print layout`, () => {
    test("the example is complete", () => {
      const e = readExample(spec);
      validateProgram(CAD_BLOCKS, e.program);
      expect(e.name).toBe(name);
      expect(e.description.length).toBeLessThanOrEqual(140);
    });

    test("it is four clips, each one valid body lying on the bed, in a row and clear of each other", () => {
      const r = printed(spec);
      expect(r.shapes.map((s) => s.name)).toEqual([which]);
      expect(r.shapes.filter((s) => s.clash !== undefined)).toEqual([]);
      const clips = pieces(r.shapes[0].solid);
      expect(clips).toHaveLength(4);
      for (const c of clips) {
        expect(c.isValid()).toBe(true);
        expect(c.bounds().min[2]).toBeCloseTo(0, 3);
        expect(c.bounds().max[2]).toBeCloseTo(LENGTH, 3);
      }
      for (let i = 0; i + 1 < 4; i++) expect(clips[i].bounds().max[0]).toBeLessThan(clips[i + 1].bounds().min[0]);
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(overlapVolume(k, clips[i], clips[j])).toBeLessThanOrEqual(OVERLAP_VOLUME);
    });

    test("clip n has n round pits in its top: its volume is what a clip with none has, less n pits", () => {
      for (let n = 0; n <= 4; n++) {
        const bare = clip(spec, script, { n: 0 }).volume();
        expect(bare - clip(spec, script, { n }).volume()).toBeCloseTo(n * PIT, 1);
      }
    });

    test("the pits make the row's clips differ only there: each clip in the layout is the clip that its inputs make", () => {
      const clips = pieces(printed(spec).shapes[0].solid);
      clips.forEach((c, i) => {
        // parts far from the origin are held in 32-bit numbers, which lose about one part in ten thousand
        expect(Math.abs(c.volume() - clip(spec, script, { gap: GAPS[i], n: i + 1 }).volume())).toBeLessThan(1);
      });
    });
  });

  describe(`${name}: the slots`, () => {
    /** The widest sheet, in the first slot, that goes in without touching the clip (found by halving), for a clip at `at` */
    const widest = (c: Solid, s: ReturnType<typeof size>, first: string) => {
      const [x0, y0, z0] = originOf(c);
      let [lo, hi] = [1, 8];
      for (let i = 0; i < 16; i++) {
        const mid = (lo + hi) / 2;
        if (overlap(c, sheetsFor(which, s, [x0, y0, z0], mid)[first]) > OVERLAP_VOLUME) hi = mid;
        else lo = mid;
      }
      return lo;
    };

    test("each clip's first slot is as wide as the cardboard and the room for that clip, as measured with probes, and the rooms are one step apart", () => {
      const clips = pieces(printed(spec).shapes[0].solid);
      const first = which === "corner_clip" ? "x" : "left";
      const widths = clips.map((c, i) => widest(c, size({ gap: GAPS[i] }), first));
      widths.forEach((w, i) => expect(w).toBeCloseTo(CARD + GAPS[i], 2));
      for (let i = 1; i < 4; i++) expect(widths[i] - widths[i - 1]).toBeCloseTo(STEP, 2);
    });

    test("every slot of a clip is that wide", () => {
      const c = clip(spec, script, { gap: 0.25 });
      for (const key of Object.keys(sheetsFor(which, size({ gap: 0.25 }), [0, 0, 0], CARD))) {
        let [lo, hi] = [1, 8];
        for (let i = 0; i < 16; i++) {
          const mid = (lo + hi) / 2;
          if (overlap(c, sheetsFor(which, size({ gap: 0.25 }), [0, 0, 0], mid)[key]) > OVERLAP_VOLUME) hi = mid;
          else lo = mid;
        }
        expect(lo, key).toBeCloseTo(CARD + 0.25, 2);
      }
    });

    test("a sheet of the cardboard's thickness goes into every slot to the depth the clip says, without touching the clip, and the sheets do not touch each other", () => {
      for (const gap of GAPS) {
        const c = clip(spec, script, { gap });
        const sheets = Object.values(sheetsFor(which, size({ gap }), [0, 0, 0], CARD));
        expect(sheets).toHaveLength(slots);
        for (const s of sheets) expect(overlap(c, s)).toBeLessThanOrEqual(OVERLAP_VOLUME);
        for (let i = 0; i < sheets.length; i++) for (let j = i + 1; j < sheets.length; j++) expect(overlapVolume(k, sheets[i], sheets[j])).toBeLessThanOrEqual(OVERLAP_VOLUME);
      }
    });

    test("a sheet thicker than the cardboard and the room does not go in, in any slot", () => {
      const c = clip(spec, script, { gap: 0.1 });
      for (const [key, s] of Object.entries(sheetsFor(which, size({ gap: 0.1 }), [0, 0, 0], CARD + 0.1 + 0.2))) expect(overlap(c, s), key).toBeGreaterThan(OVERLAP_VOLUME);
    });

    test("a sheet pushed in deeper than the slot goes meets the back of the slot, in every slot", () => {
      const c = clip(spec, script);
      for (const [key, s] of Object.entries(sheetsFor(which, size(), [0, 0, 0], CARD, 0.5))) expect(overlap(c, s), key).toBeGreaterThan(OVERLAP_VOLUME);
    });

    test("the slots are open at the top and the bottom: a sheet taller than the clip, reaching past both, goes in", () => {
      const c = clip(spec, script);
      for (const [key, s] of Object.entries(sheetsFor(which, size({ length: LENGTH + 10 }), [0, 0, -5], CARD))) {
        expect(s.bounds().min[2], key).toBeLessThan(0);
        expect(s.bounds().max[2], key).toBeGreaterThan(LENGTH);
        expect(overlap(c, s), key).toBeLessThanOrEqual(OVERLAP_VOLUME);
      }
    });
  });

  describe(`${name}: each size is an input`, () => {
    test("the cardboard's thickness changes the slots: a clip for 5 mm cardboard takes a 5 mm sheet in every slot and not one of 5.4 mm", () => {
      const s = size({ card_t: 5 });
      const c = clip(spec, script, { card_t: 5 });
      for (const [key, sh] of Object.entries(sheetsFor(which, s, [0, 0, 0], 5))) expect(overlap(c, sh), key).toBeLessThanOrEqual(OVERLAP_VOLUME);
      for (const [key, sh] of Object.entries(sheetsFor(which, s, [0, 0, 0], 5.4))) expect(overlap(c, sh), key).toBeGreaterThan(OVERLAP_VOLUME);
    });

    test("the depth sets how far a sheet goes in and the size of the clip, the wall the plastic around the slots, and the length the height", () => {
      const base = clip(spec, script).bounds();
      const deeper = clip(spec, script, { depth: 16 }).bounds();
      expect(deeper.max[1] - deeper.min[1] - (base.max[1] - base.min[1])).toBeCloseTo(4, 2);
      const walled = clip(spec, script, { wall: 3 }).bounds();
      expect(walled.max[1] - walled.min[1] - (base.max[1] - base.min[1])).toBeCloseTo(2, 2);
      const taller = clip(spec, script, { length: 22 }).bounds();
      expect(taller.max[2] - taller.min[2]).toBeCloseTo(22, 3);
    });

    test("a clip with another thickness and depth is one body that has the sheets of that thickness in its slots", () => {
      const s = size({ card_t: 4, depth: 14, gap: 0.3 });
      const c = clip(spec, script, { card_t: 4, depth: 14, gap: 0.3 });
      expect(pieces(c)).toHaveLength(1);
      for (const [key, sh] of Object.entries(sheetsFor(which, s, [0, 0, 0], 4))) expect(overlap(c, sh), key).toBeLessThanOrEqual(OVERLAP_VOLUME);
    });

    test("the example's thickness variable resizes the whole bed, and the clips still do not touch each other", () => {
      const r = printed(spec, { card_t: "6" });
      const clips = pieces(r.shapes[0].solid);
      expect(clips).toHaveLength(4);
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(overlapVolume(k, clips[i], clips[j])).toBeLessThanOrEqual(OVERLAP_VOLUME);
      const widthOf = (solids: Solid[]) => solids[0].bounds().max[1] - solids[0].bounds().min[1];
      expect(widthOf(clips)).toBeGreaterThan(widthOf(pieces(printed(spec).shapes[0].solid)) + 2);
    });
  });

  describe(`${name}: wrong clips are caught`, () => {
    test("a clip whose slot is narrower than the cardboard holds a sheet that overlaps it", () => {
      const c = clip(spec, script, { gap: -0.3 });
      for (const [key, sh] of Object.entries(sheetsFor(which, size({ gap: -0.3 }), [0, 0, 0], CARD))) expect(overlap(c, sh), key).toBeGreaterThan(OVERLAP_VOLUME);
    });

    test("the clip built for one thickness does not take a sheet that is a whole millimetre thicker", () => {
      const c = clip(spec, script, { card_t: 3 });
      for (const [key, sh] of Object.entries(sheetsFor(which, size({ card_t: 3 }), [0, 0, 0], 4))) expect(overlap(c, sh), key).toBeGreaterThan(OVERLAP_VOLUME);
    });
  });
}

describe("the corner clip's slots are at a right angle", () => {
  test("the two slots open on neighbouring sides, +x and +y, each at the height of its own slot and nowhere else", () => {
    const s = size();
    const c = clip(cardboardCornerClip, "corner_clip");
    // a thin probe just outside the +x side goes in only at the y of the slot for the sheet along x, and likewise for +y
    const mouthX = (y: number) => overlap(c, k.place(k.box(1, 0.5, s.length), { position: [s.side - 0.4, y, s.length / 2] }));
    expect(mouthX(s.wall + s.slot / 2)).toBeLessThanOrEqual(OVERLAP_VOLUME);
    expect(mouthX(s.side - 3)).toBeGreaterThan(OVERLAP_VOLUME);
    const mouthY = (x: number) => overlap(c, k.place(k.box(0.5, 1, s.length), { position: [x, s.side - 0.4, s.length / 2] }));
    expect(mouthY(s.wall + s.slot / 2)).toBeLessThanOrEqual(OVERLAP_VOLUME);
    expect(mouthY(s.side - 3)).toBeGreaterThan(OVERLAP_VOLUME);
  });

  test("the slots do not cross: a sheet along x pushed in at the height of the other slot meets the clip", () => {
    const s = size();
    const c = clip(cardboardCornerClip, "corner_clip");
    const crossX = sheet("x", s.side - s.depth, s.side + 25, s.side - 3, CARD, 0, s.length);
    expect(overlap(c, crossX)).toBeGreaterThan(OVERLAP_VOLUME);
    const crossY = sheet("y", s.side - s.depth, s.side + 25, s.side - 3, CARD, 0, s.length);
    expect(overlap(c, crossY)).toBeGreaterThan(OVERLAP_VOLUME);
  });
});

describe("the T clip's slots make a T", () => {
  test("the two sheets that run along x are in a line, end to end, and the third meets them at a right angle in the middle", () => {
    const s = size();
    const c = clip(cardboardTClip, "t_clip");
    const sheets = sheetsFor("t_clip", s, [0, 0, 0], CARD);
    for (const sh of Object.values(sheets)) expect(overlap(c, sh)).toBeLessThanOrEqual(OVERLAP_VOLUME);
    // the left and right sheets are on one line (the same y) and the up sheet crosses the middle of the clip
    const [left, right, up] = [sheets.left.bounds(), sheets.right.bounds(), sheets.up.bounds()];
    expect(left.min[1]).toBeCloseTo(right.min[1], 3);
    expect(left.max[0]).toBeLessThan(right.min[0]);
    expect((up.min[0] + up.max[0]) / 2).toBeCloseTo(s.wide / 2, 3);
    expect(up.min[1]).toBeGreaterThan(left.max[1]);
    // the up sheet is clear of the two others, and a sheet along x put in the slot for the up sheet hits the clip
    const wrong = sheet("x", s.wide / 2 - s.depth, s.wide / 2 + s.depth, s.tall - s.depth / 2, CARD, 0, s.length);
    expect(overlap(c, wrong)).toBeGreaterThan(OVERLAP_VOLUME);
  });
});
