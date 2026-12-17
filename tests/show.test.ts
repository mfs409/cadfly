import { describe, expect, test } from "vitest";
import { applyOps } from "../src/cadfly/assistant/ops";
import { CAD_TEXT } from "../src/cadfly/cad/textLayout";
import { sharedKernel } from "./helpers/kernel";
import { runProgram } from "../src/cadfly/cad/run";
import { snapshotOf } from "../src/cadfly/snapshot";
import { readoutText } from "../src/cadfly/ui/view/show";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/** The readout over the 3D view. */

const k = await sharedKernel();
const snap = (text: string) => snapshotOf(runProgram(k, applyOps(CAD_TEXT, [], [{ op: "append", blocks: text }]).program));

// What the readout over the 3D view says, for the app
describe("the readout", () => {
  test("a solid gives its size and volume", () => {
    expect(readoutText(snap("box w=10 d=20 h=30"))).toBe("1 shape\nsize  10 x 20 x 30 mm\nvolume  6,000 mm3");
  });

  test("flat shapes give their size and area", () => {
    expect(readoutText(snap("rectangle w=10 h=5"))).toBe("1 shape\nflat  10 x 5 mm\narea  50 mm2");
  });

  test("an empty program has nothing to measure", () => {
    expect(readoutText(snapshotOf(runProgram(k, [])))).toBeUndefined();
  });
});
