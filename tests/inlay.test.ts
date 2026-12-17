import { describe, expect, test } from "vitest";
import { validateProgram } from "blockspression/src/language/format";
import { BUILD } from "blockspression/src/language/types";
import { applyOps } from "../src/cadfly/assistant/ops";
import { programView } from "../src/cadfly/assistant/prompt";
import { CAD_TEXT } from "../src/cadfly/cad/textLayout";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { type RunResult, runProgram } from "../src/cadfly/cad/run";
import { readExample } from "../src/cadfly/examples/read";
import { sharedKernel } from "./helpers/kernel";

/**
 * The inlay block: what is in `clear` (or, with nothing there, the convex hull
 * of `fill`) is cut out of `base`, and `fill` is put in its place. The expected
 * volumes are worked out from separate programs of plain shapes, never from the
 * inlay itself, and every program is built with the real geometry kernel.
 */

const k = await sharedKernel();

/** Build block text as the `build` script. */
function built(text: string): RunResult {
  const program = readExample({ id: "t", name: "t", description: "t", build: text }).program;
  return runProgram(k, program);
}

/** The volume of what block text builds, which must build. */
function volumeOf(text: string): number {
  const r = built(text);
  expect(r.problem).toBeUndefined();
  expect(r.combined!.isValid()).toBe(true);
  return r.combined!.volume();
}

/** The block of a socket set in a plate: a ball with a ball-shaped hollow, whose middle is 14 above the plate's bottom and whose top is inside a plate 30 tall. */
const SOCKET = `
          subtract
            sphere r=8 z=6
            sphere r=4 z=10
`;

describe("inlay", () => {
  test("clearing the outline of a hollow piece and setting it in leaves the plate with the hollow in it", () => {
    const plate = volumeOf("box w=40 d=40 h=30");
    const hollow = volumeOf("sphere r=4 z=10");
    const result = volumeOf(`
      inlay
        base
          box w=40 d=40 h=30
        clear
        fill${SOCKET.replace(/\n {10}/g, "\n          ")}`);
    expect(result).toBeCloseTo(plate - hollow, 3);
  });

  test("the result is a valid solid with the volume of cutting the hollow out of the plate directly", () => {
    const direct = built(`
      subtract
        box w=40 d=40 h=30
        sphere r=4 z=10
    `).combined!;
    const inlaid = built(`
      inlay
        base
          box w=40 d=40 h=30
        clear
        fill${SOCKET.replace(/\n {10}/g, "\n          ")}`).combined!;
    expect(inlaid.volume()).toBeCloseTo(direct.volume(), 3);
    expect(inlaid.isValid()).toBe(true);
  });

  test("a region of its own that is bigger than the fill leaves a gap around it", () => {
    const plate = volumeOf("box w=40 d=40 h=20");
    const room = volumeOf("cylinder r=10 h=20");
    const post = volumeOf("cylinder r=6 h=20");
    const result = volumeOf(`
      inlay
        base
          box w=40 d=40 h=20
        clear
          cylinder r=10 h=20
        fill
          cylinder r=6 h=20
    `);
    expect(result).toBeCloseTo(plate - room + post, 3);
  });

  test("a fill that sticks out of the base adds what sticks out", () => {
    const plate = volumeOf("box w=40 d=40 h=20");
    const pegAbove = volumeOf("cylinder r=5 h=10 z=20");
    const result = volumeOf(`
      inlay
        base
          box w=40 d=40 h=20
        fill
          cylinder r=5 h=30
    `);
    // the peg's part inside the plate was cleared and put back, so only the part above is new
    expect(result).toBeCloseTo(plate + pegAbove, 3);
  });

  test("it is a block of three slots that a program keeps and checks", () => {
    const program = structuredClone(readExample({ id: "t", name: "t", description: "t", build: "inlay\n  base\n    box\n  clear\n  fill\n    sphere r=4" }).program);
    validateProgram(CAD_BLOCKS, program);
    const inlay = program.find((s) => s.name === BUILD)!.blocks[0];
    expect(inlay.kind).toBe("inlay");
    expect(Object.keys(inlay.slots!)).toEqual(["base", "clear", "fill"]);
    expect(inlay.slots!.base.map((b) => b.kind)).toEqual(["box"]);
    expect(inlay.slots!.clear).toEqual([]);
    expect(inlay.slots!.fill.map((b) => b.kind)).toEqual(["sphere"]);
  });

  test("other blocks may hold an inlay: it can be cut, moved and repeated like any shape", () => {
    const plain = volumeOf("box w=40 d=40 h=30");
    const inlay = "inlay\n  base\n    box w=40 d=40 h=30\n  fill\n    sphere r=4 z=10";
    const cut = volumeOf(`subtract\n  inlay\n    base\n      box w=40 d=40 h=30\n    fill\n      sphere r=4 z=10\n  box w=10 d=10 h=10 z=20`);
    expect(cut).toBeCloseTo(plain - volumeOf("box w=10 d=10 h=10"), 2);
    const moved = built(`transform x=100\n  ${inlay.replace(/\n/g, "\n  ")}`).combined!;
    expect(moved.bounds().min[0]).toBeCloseTo(80, 5);
  });

  test("the model writes an inlay's three parts as blocks, and the program keeps them in slots", () => {
    const made = applyOps(CAD_TEXT, [], [{ op: "append", blocks: "inlay\n  base\n    box w=40 d=40 h=30\n  clear\n  fill\n    sphere r=4" }]).program;
    const inlay = made.find((s) => s.name === BUILD)!.blocks[0];
    expect(Object.keys(inlay.slots!)).toEqual(["base", "clear", "fill"]);
    expect(inlay.slots!.fill.map((b) => b.kind)).toEqual(["sphere"]);
    const seen = programView(CAD_TEXT, made)
      .split("\n")
      .map((line) => line.trim().split(" ")[1]);
    expect(seen).toEqual(expect.arrayContaining(["inlay", "base", "box", "clear", "fill", "sphere"]));
  });

  test("a new block starts out working", () => {
    const slots = CAD_BLOCKS.type("inlay")!.slots!;
    expect(slots.map((s) => s.id)).toEqual(["base", "clear", "fill"]);
    expect(slots.find((s) => s.id === "base")!.fill!.map((b) => b.kind)).toEqual(["box"]);
    expect(slots.find((s) => s.id === "fill")!.fill!.map((b) => b.kind)).toEqual(["subtract"]);
  });

  test("it says what is missing, and refuses flat shapes", () => {
    expect(built("inlay\n  base\n  fill\n    sphere r=4").problem?.message).toMatch(/base/);
    expect(built("inlay\n  base\n    box\n  fill").problem?.message).toMatch(/fill/);
    expect(built("inlay\n  base\n    box\n  fill\n    circle r=4").problem?.message).toMatch(/3D/);
  });
});
