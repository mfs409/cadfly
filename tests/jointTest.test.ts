import { beforeEach, describe, expect, test } from "vitest";
import { sharedKernel } from "./helpers/kernel";
import { type Swing, type SwingStep, sweepOverlapOfMeshes } from "../src/cadfly/geometry/clearance";
import { Mood } from "../src/cadfly/ui/wordlook";
import { JointTest, type JointTestHost, type TestShape } from "../src/cadfly/ui/view/jointTest";

/**
 * The joint test: what it says as the choices change, what a sweep does with
 * the real geometry (a door that swings against a wall), the slider that turns
 * the part, and what puts everything back. The sweep itself is the real one;
 * the page's drawing is a recorder.
 */

/** The geometry kernel the tests build and measure with. */
const k = await sharedKernel();

/** A box of this size whose middle is here, as a solid the test can use. */
const shape = (index: number, name: string, w: number, d: number, h: number, at: [number, number, number]): TestShape => ({ index, name, mesh: k.place(k.box(w, d, h), { position: at }).mesh() });

/** What the page was asked to draw. */
let turned: { index: number; degrees: number; red: boolean }[];
/** The turning lines the page was asked to show, in order. */
let axes: (Swing | undefined)[];
/** The solids kept clear while the rest were faded, in order. */
let fades: (number[] | undefined)[];
/** How often the test asked to be drawn again. */
let redraws: number;
/**
 * How the next sweep answers: the real one, or one the test settles by hand.
 */
let sweeper: JointTestHost["sweep"];

/** The host: records what is drawn and runs the sweep chosen above. */
const host: JointTestHost = {
  turn: (index, _swing, degrees, red) => void turned.push({ index, degrees, red }),
  showAxis: (swing) => void axes.push(swing),
  fadeExcept: (keep) => void fades.push(keep),
  sweep: (stills, moving, swing, from, to) => sweeper(stills, moving, swing, from, to),
};

/** The sweep that runs on the real geometry. */
const realSweep: JointTestHost["sweep"] = async (stills, moving, swing, from, to) => sweepOverlapOfMeshes(k, stills, moving, swing, from, to);

/**
 * A wall along y beside the post, a leaf that turns about z through the post,
 * and a third solid far away.
 */
const wall = () => shape(0, "wall", 2, 20, 10, [-6, 10, 5]);
/** The solid that turns about the post. */
const leaf = () => shape(1, "leaf", 10, 1, 10, [5, 0, 5]);
/** A solid too far away to touch the others. */
const far = () => shape(2, "far", 2, 2, 2, [100, 100, 100]);

/** The joint test being checked. */
let joint: JointTest;

beforeEach(() => {
  turned = [];
  axes = [];
  fades = [];
  redraws = 0;
  sweeper = realSweep;
  joint = new JointTest(host, () => void redraws++);
});

/** What the test says now. */
const view = () => joint.view()!;

/** Wait for what the sweep promised. */
const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Set the line and the range the way a person does: the axis, the boxes and the
 * angles.
 */
function aim(through: [string, string], from: string, to: string) {
  joint.setAxis("z");
  // with the line along z, the boxes left are x and y
  joint.setThrough(0, through[0]);
  joint.setThrough(1, through[1]);
  joint.setFrom(from);
  joint.setTo(to);
}

describe("opening it", () => {
  test("needs two solids, and does nothing for fewer", () => {
    joint.open([wall()]);
    expect(joint.isOpen()).toBe(false);
    joint.open([wall(), leaf()]);
    expect(joint.isOpen()).toBe(true);
  });

  test("starts with the first solid moving against the next, the line in the middle of it, and the others faded", () => {
    joint.open([wall(), leaf()]);
    expect(view().mover).toBe("0");
    expect(view().against).toBe("1");
    // the middle of the wall is (-6, 10, 5), and the box along the line, x, is left out when turning about x: y and z are left
    expect(view().through.map((t) => t.value)).toEqual(["10", "5"]);
    expect(fades.at(-1)).toEqual([0, 1]);
    expect(axes.at(-1)).toBeDefined();
  });

  test("offers everything else only when there is more than one other solid", () => {
    joint.open([wall(), leaf()]);
    expect(view().others.map((o) => o.label)).toEqual(["leaf"]);
    joint.open([wall(), leaf(), far()]);
    expect(view().others.map((o) => o.label)).toEqual(["leaf", "far", "everything else"]);
  });

  test("has no view when it is not open", () => {
    expect(joint.view()).toBeUndefined();
  });

  test("lists the solids, and the axes", () => {
    joint.open([wall(), leaf(), far()]);
    expect(view().shapes.map((s) => s.label)).toEqual(["wall", "leaf", "far"]);
    expect(view().axes).toEqual(["x", "y", "z"]);
  });
});

describe("choosing what moves", () => {
  beforeEach(() => joint.open([wall(), leaf(), far()]));

  test("a different solid moving is moved against the first of the others, and the line goes to the middle of it", () => {
    joint.chooseMover(2);
    expect(view().mover).toBe("2");
    expect(view().through.map((t) => t.value)).toEqual(["100", "100"]);
    expect(redraws).toBeGreaterThan(0);
  });

  test("moving against everything else keeps all the solids plain", () => {
    joint.setAgainst("everything");
    expect(fades.at(-1)).toBeUndefined();
  });

  test("the box along the line is left out, whatever the axis", () => {
    const letters = () => view().through.map((t) => t.letter);
    expect(letters()).toEqual(["y", "z"]); // the line runs along x to begin with
    joint.setAxis("z");
    expect(letters()).toEqual(["x", "y"]);
    joint.setAxis("y");
    expect(letters()).toEqual(["x", "z"]);
    expect(view().through.map((t) => t.index)).toEqual([0, 2]); // each box says which of x, y, z it sets
  });

  test("a name that is not an axis changes nothing", () => {
    joint.setAxis("nonsense");
    expect(view().axis).toBe("x");
  });
});

describe("sweeping a door against a wall", () => {
  beforeEach(() => {
    joint.open([wall(), leaf()]);
    // the leaf moves, against the wall
    joint.chooseMover(1);
  });

  test("with a line or a range that is not a line or a range, the sweep is turned off and it says why", () => {
    expect(view().canSweep).toBe(true);
    joint.setFrom("");
    expect(view().canSweep).toBe(false);
    expect(view().status?.text).toMatch(/give a number/);
    joint.setFrom("-90");
    joint.setTo("-100"); // the last angle is not more than the first
    expect(view().canSweep).toBe(false);
  });

  test("finds where it turns freely and where the wall blocks it, and shows the part at the first angle", async () => {
    aim(["0", "0"], "-90", "180");
    expect(view().canSweep).toBe(true);
    joint.run();
    expect(view().status?.text).toMatch(/sweeping/);
    expect(view().canSweep).toBe(false); // not twice
    await settled();
    expect(view().status?.mood).toBe(Mood.Warning);
    expect(view().status?.text).toMatch(/blocked at 1\d\d°/); // the tip meets the wall at about 120 degrees
    expect(turned.at(-1)).toMatchObject({ index: 1, degrees: -90, red: false });
    expect(view().canSweep).toBe(true);
  });

  test("a slider turns the part to each angle of the sweep, red where it overlaps", async () => {
    aim(["0", "0"], "-90", "180");
    joint.run();
    await settled();
    const slider = view().slider!;
    expect(slider.at).toBe(0);
    expect(slider.max).toBeGreaterThan(50);
    joint.setStep(slider.max);
    expect(turned.at(-1)).toMatchObject({ index: 1, degrees: 180, red: true });
    expect(view().slider!.at).toBe(slider.max);
    expect(view().slider!.label).toMatch(/^180° overlap \d/);
    expect(view().slider!.overlaps).toBe(true);
    joint.setStep(0);
    expect(turned.at(-1)).toMatchObject({ degrees: -90, red: false });
    expect(view().slider!.overlaps).toBe(false);
  });

  test("a step past either end is the nearest end, and a slider that is not there does nothing", async () => {
    joint.setStep(3);
    expect(turned).toEqual([]);
    aim(["0", "0"], "-90", "180");
    joint.run();
    await settled();
    joint.setStep(100000);
    expect(view().slider!.at).toBe(view().slider!.max);
    joint.setStep(-5);
    expect(view().slider!.at).toBe(0);
  });

  test("a sweep with nothing in the way says the part turns freely", async () => {
    aim(["0", "0"], "0", "80");
    joint.run();
    await settled();
    expect(view().status?.mood).toBe(Mood.Good);
    expect(view().status?.text).toMatch(/turns freely from 0° to 80°/);
    expect(turned.at(-1)!.red).toBe(false);
  });

  test("changing anything after a sweep puts the part back and takes the slider away", async () => {
    aim(["0", "0"], "-90", "180");
    joint.run();
    await settled();
    expect(view().slider).toBeDefined();
    joint.setTo("170");
    expect(turned.at(-1)).toMatchObject({ index: 1, degrees: 0, red: false });
    expect(view().slider).toBeUndefined();
  });

  test("an answer that comes after a change is ignored", async () => {
    let answer: (steps: SwingStep[]) => void = () => undefined;
    sweeper = () => new Promise<SwingStep[]>((resolve) => (answer = resolve));
    aim(["0", "0"], "-90", "180");
    joint.run();
    joint.setTo("170"); // something changes while it works
    answer([{ angle: -90, overlap: 0 }]);
    await settled();
    expect(view().slider).toBeUndefined();
    expect(view().status?.text ?? "").not.toBe("sweeping...");
  });

  test("a sweep that fails says so, and can be run again", async () => {
    sweeper = () => Promise.reject(new Error("stopped"));
    aim(["0", "0"], "-90", "180");
    joint.run();
    await settled();
    expect(view().status?.mood).toBe(Mood.Error);
    expect(view().status?.text).toMatch(/stopped or failed/);
    expect(view().canSweep).toBe(true);
  });
});

describe("closing it", () => {
  test("puts the turned part back, takes the line away and shows every solid plainly", async () => {
    joint.open([wall(), leaf()]);
    joint.chooseMover(1);
    aim(["0", "0"], "-90", "180");
    joint.run();
    await settled();
    joint.close();
    expect(turned.at(-1)).toMatchObject({ index: 1, degrees: 0, red: false });
    expect(axes.at(-1)).toBeUndefined();
    expect(fades.at(-1)).toBeUndefined();
    expect(joint.isOpen()).toBe(false);
    expect(joint.view()).toBeUndefined();
  });

  test("an answer that comes after it is closed is ignored", async () => {
    let answer: (steps: SwingStep[]) => void = () => undefined;
    sweeper = () => new Promise<SwingStep[]>((resolve) => (answer = resolve));
    joint.open([wall(), leaf()]);
    joint.run();
    joint.close();
    const before = turned.length;
    answer([{ angle: 0, overlap: 5 }]);
    await settled();
    expect(turned.length).toBe(before);
  });

  test("closing a test that is not open does nothing", () => {
    joint.close();
    expect(axes).toEqual([]);
    expect(fades).toEqual([]);
  });
});
