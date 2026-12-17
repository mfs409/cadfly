import { describe, expect, test } from "vitest";
import { sharedKernel } from "./helpers/kernel";
import { applyOps } from "../src/cadfly/assistant/ops";
import { runProgram } from "../src/cadfly/cad/run";
import { CAD_TEXT } from "../src/cadfly/cad/textLayout";

/**
 * The stand on block: the first shape is a surface, and each separate piece of
 * the others is moved onto it and tipped to point away from it. It is run as
 * block text with the real kernel.
 */

/** The geometry kernel the shapes are built with. */
const k = await sharedKernel();

/** Run block text as the program, and give the result. */
const run = (text: string) => runProgram(k, applyOps(CAD_TEXT, [], [{ op: "append", blocks: text }]).program);

/** The corners of a result's combined solid: min x, y, z, then max. */
const bounds = (text: string) => {
  const r = run(text);
  expect(r.problem?.message).toBeUndefined();
  const { min, max } = r.combined!.bounds();
  return [...min, ...max];
};

describe("the stand on block", () => {
  test("a post comes down onto a flat plate and stands on it", () => {
    const b = bounds(`
      standOn axis=z side=high
        box name=plate w=40 d=40 h=4
        cylinder name=post r=2 h=10 x=5 y=3 z=30
    `);
    // the plate is 4 thick on the ground, and the post stands on top of it
    expect(b[5]).toBeCloseTo(14, 5);
    expect(b[2]).toBeCloseTo(0, 5);
  });

  test("from the low side, the post hangs from the underside", () => {
    const b = bounds(`
      standOn axis=z side=low
        box name=plate w=40 d=40 h=4
        cylinder name=post r=2 h=10 z=30
    `);
    expect(b[2]).toBeCloseTo(-10, 5);
  });

  test("sink pushes the post into the plate, so that it is part of it", () => {
    const r = run(`
      standOn sink=1
        box name=plate w=40 d=40 h=4
        cylinder name=post r=2 h=10 z=30
    `);
    // the post's volume above the plate is 9 mm of it, since 1 mm is inside the plate
    expect(r.combined!.volume()).toBeCloseTo(40 * 40 * 4 + Math.PI * 4 * 9, -1);
    expect(r.combined!.bounds().max[2]).toBeCloseTo(13, 5);
  });

  test("each spine a repeat makes stands on a ball on its own and leans away from it, unless they are kept together", () => {
    const text = (together: string) => `
      standOn together=${together}
        sphere name=ball r=20 z=-20
        repeat times=2 counter=i
          cylinder name=spine r=1 h=25 x="i * 20 - 10" z=40
    `;
    // the spine at x = 10 is tipped 30 degrees outward: its top is at about x = 23
    expect(bounds(text("false"))[3]).toBeGreaterThan(22);
    // kept together, the two spines are one piece that stands where its middle is, at x = 0 and not tipped, so the ball is the widest thing
    expect(bounds(text("true"))[3]).toBeCloseTo(20, 1);
  });

  test("bend to fit lays a plate on a ball, where tipping it touches only in the middle", () => {
    const volume = (bend: string) =>
      run(`
        standOn sink=0.5 ${bend}
          sphere name=ball r=40 z=-40
          box name=plate w=30 d=10 h=2 z=60
      `).combined!.volume();
    // the ball as it is built, which is made of flat faces and so a little under the exact volume
    const ball = run("sphere r=40 z=-40").combined!.volume();
    // pressed 0.5 mm into the ball over all of its 30 by 10: about 150 mm3 of it is inside
    expect(ball + 600 - volume("bend")).toBeGreaterThan(120);
    // tipped, only the middle of it is
    expect(ball + 600 - volume("")).toBeLessThan(60);
  });

  test("bend to fit says so when the edge length is too small for the shape, and when the shape is not all over the surface", () => {
    const tooFine = run("standOn bend edge=0.001\n  sphere r=40 z=-40\n  box w=30 d=10 h=2 z=60");
    expect(tooFine.problem?.message).toMatch(/too big to bend/);
    const hangsOff = run("standOn bend\n  box w=10 d=10 h=2\n  box w=30 d=10 h=2 z=60");
    expect(hangsOff.problem?.message).toMatch(/not all over it/);
  });

  test("a piece that is not over the surface is an error that says so", () => {
    const r = run(`
      standOn
        box name=plate w=10 d=10 h=2
        cylinder name=post r=1 h=5 x=30 z=10
    `);
    expect(r.problem?.message).toMatch(/is not all over it along z/);
  });

  test("it needs a surface and something to stand on it, and works on 3D shapes", () => {
    expect(run("standOn\n  box name=plate").problem?.message).toMatch(/at least two shapes inside: the first is the base/);
    expect(run("standOn\n  box name=plate\n  circle r=3").problem?.message).toMatch(/3D/);
  });
});
