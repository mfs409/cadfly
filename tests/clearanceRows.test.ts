import { beforeAll, describe, expect, test } from "vitest";
import { createManifoldKernel } from "../src/cadfly/geometry/manifold";
import type { Kernel, Solid } from "../src/cadfly/geometry/kernel";
import { OVERLAP_VOLUME, overlapVolume } from "../src/cadfly/geometry/clearance";
import { readExample } from "../src/cadfly/examples/read";
import { ballStudMount, cSocketBallJoint, limitedBallJoint } from "../src/cadfly/examples/ballJoints";
import { snapInPinHinge } from "../src/cadfly/examples/hinges";
import type { ExampleSpec } from "../src/cadfly/examples/types";
import { type RunResult, runProgram } from "../src/cadfly/language/run";
import { BUILD, type Program } from "../src/cadfly/language/types";

/**
 * The snap-together joint examples can lay out a row to choose the clearance
 * from (`clearances` at 1): the parts that depend on the clearance are made at
 * four values of it, `step` apart and marked with 1 to 4 pits, and the part that
 * does not is made once. The row must lie flat, keep its copies apart, give each
 * copy the clearance it says (checked against the same part built alone at that
 * clearance), and ignore the pose; with `clearances` at 0 the example is the one
 * joint it always was.
 */

let k: Kernel;
beforeAll(async () => {
  k = await createManifoldKernel();
});

/** What differs between the examples: which variables hold the clearance and its step, and what the parts are called */
interface Case {
  /** The example */
  spec: ExampleSpec;
  /** The variable that holds the clearance, and the one that holds its step */
  clearance: string;
  step: string;
  /** The clearance's value, and its step, as the example has them (the numbers are written here as a check on it) */
  base: number;
  stepValue: number;
  /** The parts that depend on the clearance (a row has four of each) */
  dependent: string[];
  /** The part that does not depend on it, and so is made once */
  shared: string;
  /** The pose variables the example has, which a row ignores (with a value to try for each) */
  pose: Record<string, string>;
}

const CASES: Case[] = [
  { spec: ballStudMount, clearance: "gap", step: "gap_step", base: 0.3, stepValue: 0.1, dependent: ["socket_part"], shared: "stud_part", pose: { flex: "3", tilt: "20", apart: "10" } },
  { spec: limitedBallJoint, clearance: "gap", step: "gap_step", base: 0.3, stepValue: 0.1, dependent: ["socket_part"], shared: "stud_part", pose: { flex: "3", tilt: "20", apart: "10" } },
  { spec: cSocketBallJoint, clearance: "gap", step: "gap_step", base: 0.3, stepValue: 0.1, dependent: ["socket_part"], shared: "stud_part", pose: { flex: "3", tilt: "20", slide: "9" } },
  { spec: snapInPinHinge, clearance: "fit", step: "fit_step", base: 0.15, stepValue: 0.1, dependent: ["fixed leaf", "moving leaf"], shared: "pin", pose: { apart: "10", open: "50" } },
];

/**
 * A copy of the example's program, with some variables of `build` given other
 * values: each is a new `set` block right after the block that first sets the
 * variable, so the value may use the variable's own earlier value.
 */
function program(spec: ExampleSpec, changes: Record<string, string> = {}): Program {
  const p = structuredClone(readExample(spec).program);
  const build = p.find((s) => s.name === BUILD)!;
  let n = 0;
  for (const [name, value] of Object.entries(changes)) {
    const at = build.blocks.findIndex((b) => b.kind === "set" && b.args.name === name);
    if (at < 0) throw new Error(`no variable ${name}`);
    build.blocks.splice(at + 1, 0, { id: `changed${++n}`, kind: "set", args: { name, value } });
  }
  return p;
}

/** Run the example (checking for overlaps, as the page does), which must build without a problem */
function build(spec: ExampleSpec, changes: Record<string, string> = {}): RunResult {
  const r = runProgram(k, program(spec, changes), {}, false, true);
  expect(r.problem).toBeUndefined();
  return r;
}

/** The solid of the part with this name in a run */
function part(r: RunResult, name: string): Solid {
  const found = r.shapes.find((s) => s.name === name);
  if (!found) throw new Error(`no part ${name} in ${r.shapes.map((s) => s.name).join(", ")}`);
  return found.solid;
}

/**
 * A solid's separate pieces, from the left (least x) to the right: its
 * triangles, joined where they share a corner, make one group for each piece.
 */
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

/** How far (mm³) the volume of a part may be from what it should be: parts far from the origin are held in 32-bit numbers, which lose about one part in ten thousand */
const VOLUME_ERROR = 1;

/** The volume of one round pit that `tag` cuts (r 0.8, 0.6 deep), as the kernel makes it */
const PIT = Math.PI * 0.8 * 0.8 * 0.6;

describe.each(CASES)("a row of clearances: $spec.name", (c) => {
  const row = (changes: Record<string, string> = {}) => build(c.spec, { clearances: "1", ...changes });

  test("with clearances at 0 it is the one joint: the same parts, and the step does nothing", () => {
    const one = build(c.spec);
    const stepped = build(c.spec, { [c.step]: "5" });
    for (const name of [...c.dependent, c.shared]) {
      expect(pieces(part(one, name))).toHaveLength(1);
      expect(part(stepped, name).volume()).toBeCloseTo(part(one, name).volume(), 6);
    }
    expect(one.shapes.map((s) => s.name).sort()).toEqual([...c.dependent, c.shared].sort());
  });

  test("a row has four copies of what depends on the clearance and one of what does not", () => {
    const r = row();
    for (const name of c.dependent) expect(pieces(part(r, name))).toHaveLength(4);
    expect(pieces(part(r, c.shared))).toHaveLength(1);
  });

  test("everything lies on the bed and nothing overlaps anything else", () => {
    const r = row();
    const all = [...c.dependent, c.shared].flatMap((name) => pieces(part(r, name)));
    for (const piece of all) expect(piece.bounds().min[2]).toBeCloseTo(0, 2);
    for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) expect(overlapVolume(k, all[a], all[b])).toBeLessThanOrEqual(OVERLAP_VOLUME);
    expect(r.shapes.filter((s) => s.clash !== undefined).map((s) => s.name)).toEqual([]);
  });

  test("each copy has the clearance for its place, one step more than the one before", () => {
    const r = row();
    for (const name of c.dependent) {
      const found = pieces(part(r, name));
      // the same part alone at each clearance (which the example's other tests measure), less the pits
      const alone = [0, 1, 2, 3].map((i) => part(build(c.spec, { [c.clearance]: String(c.base + (i - 1) * c.stepValue) }), name).volume());
      const pits = name === "moving leaf" ? 0 : 1;
      found.forEach((piece, i) => {
        expect(Math.abs(piece.volume() - (alone[i] - pits * (i + 1) * PIT))).toBeLessThan(VOLUME_ERROR);
        // and a step off would be seen: the neighbouring clearances are far from this volume
        for (const other of [i - 1, i + 1]) if (alone[other] !== undefined) expect(Math.abs(piece.volume() - alone[other])).toBeGreaterThan(4);
      });
    }
  });

  test("copies are marked with 1 to 4 pits, on the parts that carry a mark", () => {
    const r = row();
    const marked = c.dependent.filter((name) => name !== "moving leaf");
    for (const name of marked) {
      pieces(part(r, name)).forEach((piece, i) => {
        const bare = part(build(c.spec, { [c.clearance]: String(c.base + (i - 1) * c.stepValue) }), name).volume();
        expect(bare - piece.volume()).toBeGreaterThan((i + 1) * PIT * 0.8);
        expect(bare - piece.volume()).toBeLessThan((i + 1) * PIT * 1.3);
      });
    }
  });

  test("the pose is ignored in a row", () => {
    const plain = row();
    const posed = row(c.pose);
    for (const name of [...c.dependent, c.shared]) {
      expect(part(posed, name).volume()).toBeCloseTo(part(plain, name).volume(), 3);
      expect(part(posed, name).bounds().min[2]).toBeCloseTo(0, 2);
      expect(part(posed, name).bounds().max).toEqual(part(plain, name).bounds().max);
    }
  });

  test("a step of 0 would make the four copies the same, and the test above would catch it", () => {
    const r = row({ [c.step]: "0" });
    for (const name of c.dependent) {
      const volumes = pieces(part(r, name)).map((p, i) => p.volume() + (name === "moving leaf" ? 0 : (i + 1) * PIT));
      expect(Math.max(...volumes) - Math.min(...volumes)).toBeLessThan(2 * VOLUME_ERROR);
    }
  });
});
