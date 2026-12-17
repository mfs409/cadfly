import { describe, expect, test } from "vitest";
import { sharedKernel } from "./helpers/kernel";
import { applyOps } from "../src/cadfly/assistant/ops";
import { runProgram } from "../src/cadfly/cad/run";
import { CAD_TEXT } from "../src/cadfly/cad/textLayout";
import { readoutLine, readoutText } from "../src/cadfly/ui/view/show";
import { snapshotOf } from "../src/cadfly/snapshot";
import { MAX_STEPS, OVERLAP_VOLUME, overlapVolume, sweepOverlap, sweepOverlapOfMeshes, swingAngles, turnAbout, TurnAxis, turnAxisNamed } from "../src/cadfly/geometry/clearance";
import { centerOf, describeSweep, readSweep, solidsShowing, testedAgainst, whyNoJointTest } from "../src/cadfly/ui/view/jointTest";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The overlap check: when a run is asked to check, the later one of two
 * overlapping solids at the top of `build` is marked. Testing a joint turns one
 * solid about a line against others and finds the angles at which they
 * overlap.
 */

/** The geometry kernel the tests build and measure with. */
const k = await sharedKernel();

/** Run block text as a program, checking for overlaps unless told not to. */
const run = (text: string, check = true) => runProgram(k, applyOps(CAD_TEXT, [], [{ op: "append", blocks: text }]).program, {}, false, check);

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

/** A bounding box as [minx, miny, maxx, maxy], rounded. */
const footprint = (s: ReturnType<typeof boxAt>) => {
  const { min, max } = s.bounds();
  return [min[0], min[1], max[0], max[1]].map((v) => Math.round(v * 1e3) / 1e3);
};

describe("overlap between two solids", () => {
  test("is the volume they share, and nothing for solids that are apart or only touch", () => {
    expect(overlapVolume(k, boxAt(10, 10, 10, [0, 0, 0]), boxAt(10, 10, 10, [5, 0, 0]))).toBeCloseTo(500, 5);
    expect(overlapVolume(k, boxAt(10, 10, 10, [0, 0, 0]), boxAt(10, 10, 10, [10, 0, 0]))).toBeLessThanOrEqual(OVERLAP_VOLUME);
    expect(overlapVolume(k, boxAt(10, 10, 10, [0, 0, 0]), boxAt(10, 10, 10, [50, 0, 0]))).toBe(0);
  });
});

describe("turning a solid about a line", () => {
  test("about z through a point turns the solid about that point, not the origin", () => {
    // the box spans x 25..35 and y -5..5, so it is 5..15 from the line along x; a quarter turn puts that stretch along y (5..15) and centers it on the line in x (15..25)
    const turned = turnAbout(k, boxAt(10, 10, 10, [30, 0, 5]), { axis: TurnAxis.Z, through: [20, 0, 0] }, 90);
    expect(footprint(turned)).toEqual([15, 5, 25, 15]);
  });

  test("about x and y follows the right-hand rule", () => {
    const start = boxAt(2, 2, 2, [4, 4, 4]);
    // about x: (y, z) goes to (-z, y); about y: (z, x) goes to (-x, z)
    expect(turnAbout(k, start, { axis: TurnAxis.X, through: [0, 0, 0] }, 90).bounds().min.map(Math.round)).toEqual([3, -5, 3]);
    expect(turnAbout(k, start, { axis: TurnAxis.Y, through: [0, 0, 0] }, 90).bounds().min.map(Math.round)).toEqual([3, 3, -5]);
  });

  test("by 0 leaves it alone, and turning back undoes a turn", () => {
    const start = boxAt(3, 4, 5, [7, 8, 9]);
    expect(turnAbout(k, start, { axis: TurnAxis.Z, through: [1, 2, 3] }, 0)).toBe(start);
    const back = turnAbout(k, turnAbout(k, start, { axis: TurnAxis.Y, through: [1, 2, 3] }, 37), { axis: TurnAxis.Y, through: [1, 2, 3] }, -37);
    start.bounds().min.forEach((v, i) => expect(back.bounds().min[i]).toBeCloseTo(v, 4));
    expect(back.volume()).toBeCloseTo(60, 4);
  });
});

describe("the angles of a sweep", () => {
  test("run from one end to the other, in whole degrees, in a bounded number of steps", () => {
    const wide = swingAngles(-90, 180);
    expect([wide[0], wide[wide.length - 1]]).toEqual([-90, 180]);
    expect(wide.length).toBeLessThanOrEqual(MAX_STEPS + 1);
    expect(wide.every(Number.isInteger)).toBe(true);
    expect(swingAngles(0, 20)).toHaveLength(21);
    expect(swingAngles(0, 0.5)).toEqual([0, 0.5]);
  });
});

describe("sweeping a door against a wall", () => {
  // a wall along y beside the post, and a leaf that turns about z through the post
  const wall = () => boxAt(2, 20, 10, [-6, 10, 5]);
  const leaf = () => boxAt(10, 1, 10, [5, 0, 5]);
  const post = { axis: TurnAxis.Z, through: [0, 0, 0] as [number, number, number] };

  test("is free where the leaf swings clear, and blocked where it meets the wall", () => {
    const steps = sweepOverlap(k, [wall()], leaf(), post, -90, 180);
    const at = (angle: number) => steps.find((s) => s.angle === angle)!.overlap;
    expect(at(-90)).toBe(0);
    expect(at(0)).toBe(0);
    expect(at(90)).toBe(0);
    expect(at(150)).toBeGreaterThan(OVERLAP_VOLUME);
    expect(at(180)).toBeGreaterThan(OVERLAP_VOLUME);
    // the blocked angles are one stretch at the end, where the tip reaches the wall (x = -5) at about 120 degrees
    const blocked = steps.filter((s) => s.overlap).map((s) => s.angle);
    expect(Math.min(...blocked)).toBeGreaterThan(110);
    expect(Math.min(...blocked)).toBeLessThan(130);
    expect(blocked.length).toBe(steps.filter((s) => s.angle >= Math.min(...blocked)).length);
  });

  test("gives the same answer from meshes, which is all the page has", () => {
    const fromSolids = sweepOverlap(k, [wall()], leaf(), post, 0, 180).map((s) => s.overlap > 0);
    const fromMeshes = sweepOverlapOfMeshes(k, [wall().mesh()], leaf().mesh(), post, 0, 180).map((s) => s.overlap > 0);
    expect(fromMeshes).toEqual(fromSolids);
  });

  test("a line put in the wrong place is not the turning's fault: it overlaps at every angle", () => {
    // the line runs through the wall, so the parts overlap from the start
    const steps = sweepOverlap(k, [wall()], boxAt(10, 4, 10, [-6, 10, 5]), post, 0, 10);
    expect(steps.every((s) => s.overlap > 0)).toBe(true);
    expect(describeSweep(steps)).toMatch(/overlaps at every angle/);
  });
});

describe("sweeping against several solids", () => {
  const post = { axis: TurnAxis.Z, through: [0, 0, 0] as [number, number, number] };
  const leaf = () => boxAt(10, 1, 10, [5, 0, 5]);

  test("adds up the overlaps, so a part that hits any of them is blocked", () => {
    const wall = boxAt(2, 20, 10, [-6, 10, 5]);
    const far = boxAt(2, 2, 2, [100, 100, 100]);
    const alone = sweepOverlap(k, [wall], leaf(), post, 0, 180);
    const among = sweepOverlap(k, [far, wall], leaf(), post, 0, 180);
    expect(among.map((s) => s.overlap)).toEqual(alone.map((s) => s.overlap));
    // a second wall on the leaf's own side, which the leaf is inside at the start, and then swings clear of
    const second = boxAt(2, 20, 10, [6, 10, 5]);
    const both = sweepOverlap(k, [wall, second], leaf(), post, 0, 180);
    expect(both.filter((s) => s.overlap).length).toBeGreaterThan(alone.filter((s) => s.overlap).length);
  });
});

describe("the joint test panel's rules", () => {
  const mesh = () => boxAt(2, 4, 6, [10, 20, 30]).mesh();
  const shape = (name: string, extra: { outline?: true; linesOnly?: true } = {}) => ({ name, mesh: mesh(), ...extra });

  test("a joint needs at least two solids showing, but none of them has to be hidden", () => {
    expect(whyNoJointTest(solidsShowing([shape("a")]))).toMatch(/at least two/);
    expect(whyNoJointTest(solidsShowing([shape("a"), shape("b")]))).toBeUndefined();
    expect(whyNoJointTest(solidsShowing([shape("a"), shape("b"), shape("c"), shape("d")]))).toBeUndefined();
  });

  test("a flat shape, a sketch and a piece's outline are not parts of a joint, and the places of the solids are kept", () => {
    const found = solidsShowing([shape("plate", { outline: true }), shape("a"), shape("piece", { linesOnly: true }), shape("b")]);
    expect(found.map((s) => [s.index, s.name])).toEqual([[1, "a"], [3, "b"]]);
  });

  test("solids with the same name are numbered, so they can be told apart", () => {
    const found = solidsShowing([shape("box"), shape("post"), shape("box"), shape("box")]);
    expect(found.map((s) => s.name)).toEqual(["box (1)", "post", "box (2)", "box (3)"]);
  });

  test("moving against one solid tests it and leaves two plain; against everything else tests all the others and leaves all plain", () => {
    const solids = solidsShowing([shape("plate", { outline: true }), shape("a"), shape("b"), shape("c")]);
    // places in `solids`: a is 0 (view place 1), b is 1 (view place 2), c is 2 (view place 3)
    expect(testedAgainst(solids, 0, "2")).toEqual({ stills: [2], plain: [1, 3] });
    expect(testedAgainst(solids, 1, "everything")).toEqual({ stills: [0, 2], plain: undefined });
  });

  test("the line starts in the middle of the moving part", () => {
    expect(centerOf(mesh())).toEqual([10, 20, 30]);
  });

  test("says where a swing is free and where it is blocked", () => {
    const step = (angle: number, overlap = 0) => ({ angle, overlap });
    expect(describeSweep([step(0), step(10), step(20)])).toBe("turns freely from 0° to 20°");
    expect(describeSweep([step(0), step(10, 2), step(20, 3), step(30), step(40, 1)])).toBe("blocked at 10° to 20°, 40°; free elsewhere in 0° to 40°");
    expect(describeSweep([])).toBe("nothing to test");
  });
});

describe("reading the axis the panel's drop-down holds", () => {
  test("each axis is found by its text, and any other text is no axis", () => {
    for (const axis of Object.values(TurnAxis)) expect(turnAxisNamed(axis)).toBe(axis);
    for (const text of ["", "w", "X", "xy", " x"]) expect(turnAxisNamed(text)).toBeUndefined();
  });
});

describe("reading the panel's boxes", () => {
  test("a line and a range that make sense are read", () => {
    expect(readSweep(TurnAxis.X, ["12.5", "-8", "4", "-90", "90"])).toEqual({ swing: { axis: TurnAxis.X, through: [12.5, -8, 4] }, from: -90, to: 90 });
  });

  test("an empty or non-numeric box, or a range that does not go up, is not read", () => {
    expect(readSweep(TurnAxis.X, ["", "0", "0", "-90", "90"])).toBeUndefined();
    expect(readSweep(TurnAxis.Y, ["0", "abc", "0", "-90", "90"])).toBeUndefined();
    expect(readSweep(TurnAxis.Z, ["0", "0", "0", "90", "90"])).toBeUndefined();
    expect(readSweep(TurnAxis.Z, ["0", "0", "0", "90", "-90"])).toBeUndefined();
  });
});

describe("the readout as one line", () => {
  test("joins what the readout says, with its words squeezed to single spaces", () => {
    const r = readoutLine("2 shapes\nsize  25 x 40 x 8 mm\nvolume  3,600.6 mm3")!;
    expect(r.line).toBe("2 shapes  ·  size 25 x 40 x 8 mm  ·  volume 3,600.6 mm3");
    expect(r.clashes).toEqual([]);
    // the pop-up that opens when the line is cut short has every line, one each
    expect(r.details).toEqual(["2 shapes", "size 25 x 40 x 8 mm", "volume 3,600.6 mm3"]);
  });

  test("counts the overlaps in front, and keeps them for the Test panel to list", () => {
    const r = readoutLine("2 shapes\nsecond overlaps first\nsize  1 x 1 x 1 mm\nvolume  1.0 mm3")!;
    expect(r.line.startsWith("⚠ 1 overlap  ·  2 shapes")).toBe(true);
    expect(r.clashes).toEqual(["second overlaps first"]);
    expect(r.details).toContain("second overlaps first");
    expect(readoutLine("x\na overlaps b\nc overlaps d")!.line).toMatch(/^⚠ 2 overlaps/);
  });

  test("is nothing when there is no readout", () => {
    expect(readoutLine(undefined)).toBeUndefined();
  });
});
