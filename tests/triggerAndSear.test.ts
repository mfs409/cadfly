import { describe, expect, test } from "vitest";
import { sharedKernel } from "./helpers/kernel";
import { runProgram } from "../src/cadfly/cad/run";
import { readExample } from "../src/cadfly/examples/read";
import { triggerAndSear } from "../src/cadfly/examples/mechanisms";

/**
 * The trigger and sear example: a trigger on a pin whose nose holds a plunger
 * rod in a notch until the trigger is pulled far enough, with the housing, the
 * pin and the rod as bodies of their own. It is run at several settings of
 * `pull` and `spring` with the overlap check, with the real kernel.
 */

/** The geometry kernel the example is built with. */
const k = await sharedKernel();

/** Run the example with `pull` and `spring` set, checking for overlaps. */
const posed = (pull: number, spring = 0) =>
  runProgram(k, readExample({ id: triggerAndSear.id, name: triggerAndSear.name, description: triggerAndSear.description, build: triggerAndSear.build!.replace("set name=pull value=0", `set name=pull value=${pull}`).replace("set name=spring value=1", `set name=spring value=${spring}`) }).program, {}, false, true);

/** The highest point of a body, by its name. */
const topOf = (pull: number, name: string) => {
  return posed(pull).shapes.find((s) => s.name === name)!.solid.bounds().max[2];
};

describe("the trigger and sear", () => {
  test("has a housing, a rod, a pin and a trigger, and builds at rest", () => {
    const r = posed(0, 1);
    expect(r.problem).toBeUndefined();
    expect(r.shapes.map((s) => s.name)).toEqual(["housing", "rod", "pin", "trigger"]);
    expect(r.shapes.filter((s) => s.clash)).toEqual([]);
  });

  test("with the spring left out, the trigger clears everything at every angle from rest to well past the release", () => {
    for (let pull = 0; pull <= 25; pull++) {
      const clashes = posed(pull).shapes.filter((s) => s.clash).map((s) => `${s.name} overlaps ${s.clash} at ${pull}`);
      expect(clashes).toEqual([]);
    }
  });

  test("the nose stands in the rod's notch at rest and is below the rod once the trigger is pulled far enough, somewhere between 10 and 14 degrees", () => {
    // the rod's underside is 4 mm above the pin; the nose reaches 7 at rest
    expect(topOf(0, "trigger")).toBeCloseTo(7, 1);
    let released = -1;
    for (let pull = 0; pull <= 25 && released < 0; pull++) if (topOf(pull, "trigger") < 4) released = pull;
    expect(released).toBeGreaterThanOrEqual(10);
    expect(released).toBeLessThanOrEqual(14);
    expect(topOf(25, "trigger")).toBeLessThan(4);
  });

  test("the return spring touches its seat at rest and presses into it once the trigger is pulled, where it would flex", () => {
    expect(posed(0, 1).shapes.filter((s) => s.clash)).toEqual([]);
    for (const pull of [4, 12, 25]) expect(posed(pull, 1).shapes.filter((s) => s.clash).map((s) => `${s.name} overlaps ${s.clash}`)).toEqual(["trigger overlaps housing"]);
  });
});
