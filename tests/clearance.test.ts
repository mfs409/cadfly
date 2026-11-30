import { beforeAll, describe, expect, test } from "vitest";
import { createManifoldKernel } from "../src/cadfly/geometry/manifold";
import type { Kernel } from "../src/cadfly/geometry/kernel";
import { runProgram } from "../src/cadfly/language/run";
import { applyOps } from "../src/cadfly/assistant/ops";
import { readoutText } from "../src/cadfly/ui/view/show";
import { snapshotOf } from "../src/cadfly/snapshot";
import { OVERLAP_VOLUME, overlapVolume } from "../src/cadfly/geometry/clearance";

/**
 * The overlap check: when a run is asked to check, the later one of two
 * overlapping solids at the top of `build` is marked.
 */

let k: Kernel;
beforeAll(async () => {
  k = await createManifoldKernel();
});

/** Run block text as a program, checking for overlaps unless told not to. */
const run = (text: string, check = true) => runProgram(k, applyOps([], [{ op: "append", blocks: text }]).program, {}, false, check);

/** What the clearance check marked, as "name overlaps other". */
const clashes = (text: string, check = true) => run(text, check).shapes.filter((s) => s.clash !== undefined).map((s) => `${s.name} overlaps ${s.clash}`);

describe("keep apart", () => {
  test("marks the later of two overlapping solids", () => {
    expect(
      clashes(`
        box name=first w=10 d=10 h=10
        box name=second w=10 d=10 h=10 x=5
      `),
    ).toEqual(["second overlaps first"]);
  });

  test("does nothing unless the run is asked to check", () => {
    expect(clashes(`
      box w=10 d=10 h=10
      box w=10 d=10 h=10 x=5
    `, false)).toEqual([]);
  });

  test("changes nothing that is built or exported", () => {
    const text = "box w=10 d=10 h=10\nbox w=10 d=10 h=10 x=5";
    expect(run(text, true).combined!.volume()).toBeCloseTo(run(text, false).combined!.volume(), 6);
  });

  test("solids that only touch, or that are apart, are not marked", () => {
    expect(
      clashes(`
        box w=10 d=10 h=10
        box w=10 d=10 h=10 x=10
        box w=10 d=10 h=10 x=30
      `),
    ).toEqual([]);
  });

  test("a gap inside a socket is clear, and a pin touching its wall is not", () => {
    const joint = (pin: number) => `
      subtract name=socket
        box w=20 d=20 h=20
        cylinder r=5 h=30 z=-5
      cylinder name=pin r=${pin} h=20
    `;
    expect(clashes(joint(4.5))).toEqual([]);
    expect(clashes(joint(5.5))).toEqual(["pin overlaps socket"]);
  });

  test("the parts of a used script are checked against each other", () => {
    const box = (id: string, name: string, x: number) => ({ id, kind: "box", args: { name, w: "4", d: "4", h: "4", x: String(x) } });
    const r = runProgram(k, [
      { id: "s1", name: "build", blocks: [{ id: "b2", kind: "use", args: { name: "pair", values: "" } }] },
      { id: "s2", name: "pair", blocks: [box("b3", "a", 0), box("b4", "b", 1)] },
    ], {}, false, true);
    expect(r.shapes.filter((s) => s.clash !== undefined).map((s) => s.name)).toEqual(["b"]);
  });

  test("reaches the snapshot and the readout", () => {
    const snap = snapshotOf(run(`
      box name=first w=10 d=10 h=10
      box name=second w=10 d=10 h=10 x=5
    `));
    expect(snap.shapes.map((s) => s.clash)).toEqual([undefined, "first"]);
    expect(readoutText(snap)).toContain("second overlaps first");
  });
});

/** A box of this size whose middle is here. */
const boxAt = (w: number, d: number, h: number, at: [number, number, number]) => k.place(k.box(w, d, h), { position: at });

describe("overlap between two solids", () => {
  test("is the volume they share, and nothing for solids that are apart or only touch", () => {
    expect(overlapVolume(k, boxAt(10, 10, 10, [0, 0, 0]), boxAt(10, 10, 10, [5, 0, 0]))).toBeCloseTo(500, 5);
    expect(overlapVolume(k, boxAt(10, 10, 10, [0, 0, 0]), boxAt(10, 10, 10, [10, 0, 0]))).toBeLessThanOrEqual(OVERLAP_VOLUME);
    expect(overlapVolume(k, boxAt(10, 10, 10, [0, 0, 0]), boxAt(10, 10, 10, [50, 0, 0]))).toBe(0);
  });
});
