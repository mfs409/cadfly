import { describe, expect, test } from "vitest";
import { findBlock } from "blockspression/src/language/program";
import { parseEditorTarget } from "blockspression/src/ui/editor";
import { targetRect } from "blockspression/src/ui/editor/target";
import { layoutProgram } from "blockspression/src/ui/layout";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { EXAMPLES } from "../src/cadfly/examples";
import { brokenPoints, explanationOf } from "../src/cadfly/examples/explain";
import { readExample } from "../src/cadfly/examples/read";
import type { Example, ExampleSpec } from "../src/cadfly/examples/types";

/** Where the app is served from, which the guide's picture is found beside */
const BASE = "https://cadfly.example/app/";

/**
 * The explanation that goes with an example: its steps name things the way a
 * person would, those names become the ids of the example's blocks, and every
 * example that has an explanation can be pointed at, step by step.
 */

/** An example with scripts and steps, read as the examples are. */
function example(explain: ExampleSpec["explain"]): Example {
  const spec: ExampleSpec = {
    id: "t",
    name: "Test example",
    description: "an example to test with",
    explain,
    scripts: [
      { collapsed: true, text: "set name=width value=4" },
      { name: "build", text: "box name=plate w=width d=3 h=2\nrepeat times=2 counter=i\n  cylinder name=post r=1 h=3\nrepeat times=3 counter=j\n  sphere r=1" },
      { name: "leg", inputs: "h", text: "cylinder r=1 h=h" },
    ],
  };
  return readExample(spec);
}

describe("the names in an explanation", () => {
  const ex = example([
    { say: "a", point: "block:plate" },
    { say: "b", point: "group:post" },
    { say: "c", point: "field:plate.w" },
    { say: "d", point: "field:width.value" },
    { say: "e", point: "block:repeat#2" },
    { say: "f", point: "block:b1" },
    { say: "g", point: "script:build" },
    { say: "h", point: "script:globals" },
    { say: "i", point: "script:leg" },
    { say: "j", point: "fit" },
    { say: "k" },
  ]);
  const script = explanationOf(ex, BASE)!;
  const ids = (name: string) => findBlock(ex.program, name)!.block.id;

  test("are the ids of the blocks they name: a block's name, its place among blocks of its kind, or its id", () => {
    const points = script.steps.map((s) => s.point);
    expect(points[0]).toBe(`block:${ids("b2")}`);
    expect(points[1]).toBe(`group:${ids("b4")}`);
    expect(points[2]).toBe(`field:${ids("b2")}.w`);
    expect(points[3]).toBe("field:b1.value");
    // the second repeat is the one that makes the spheres' loop, which comes after the first repeat and its cylinder
    expect(points[4]).toBe(`block:${ids("b5")}`);
    expect(ex.program.flatMap((s) => s.blocks).filter((b) => b.kind === "repeat")[1].id).toBe(ids("b5"));
    expect(points[5]).toBe("block:b1");
  });

  test("name a script by its name, or globals for the one with no name", () => {
    const points = script.steps.map((s) => s.point);
    expect(points[6]).toBe(`script:${ex.program[1].id}`);
    expect(points[7]).toBe(`script:${ex.program[0].id}`);
    expect(points[8]).toBe(`script:${ex.program[2].id}`);
  });

  test("leave a name of a place on the page alone, and a step with no point has none", () => {
    expect(script.steps[9].point).toBe("fit");
    expect(script.steps[10].point).toBeUndefined();
  });

  test("point without moving on, because the person may press what is pointed at to change it", () => {
    for (const step of script.steps) expect(step.advance, step.say).toBe(step.point === undefined ? undefined : false);
  });
});

describe("an explanation that names what the example does not have", () => {
  const bad = example([{ say: "a", point: "block:nothing" }, { say: "b", point: "script:missing" }, { say: "c", point: "field:ghost.w" }, { say: "d", point: "block:repeat#9" }, { say: "e", point: "block:plate" }]);

  test("is found by brokenPoints, and its steps just talk", () => {
    expect(brokenPoints(bad)).toEqual(["block:nothing", "script:missing", "field:ghost.w", "block:repeat#9"]);
    const steps = explanationOf(bad, BASE)!.steps;
    expect(steps.slice(0, 4).every((s) => s.point === undefined)).toBe(true);
    expect(steps[4].point).toMatch(/^block:b/);
  });
});

describe("an example with no explanation", () => {
  test("has no walkthrough", () => {
    expect(explanationOf(example(undefined), BASE)).toBeUndefined();
    expect(explanationOf(example([]), BASE)).toBeUndefined();
  });
});

describe("the explanations that the examples have", () => {
  const explained = EXAMPLES.filter((e) => e.explain?.length);

  test("there are some", () => {
    expect(explained.length).toBeGreaterThan(0);
  });

  test.each(explained.map((e) => [e.id, e] as const))("%s: every step has words, and points at something the example has, that the editor can ring", (_id, e) => {
    expect(brokenPoints(e)).toEqual([]);
    const layout = layoutProgram(CAD_BLOCKS, e.program, { x: 0, y: 0, width: 20, measure: (text) => text.length * 0.1 });
    for (const step of explanationOf(e, BASE)!.steps) {
      expect(step.say.trim().length, step.say).toBeGreaterThan(0);
      const place = step.point === undefined ? undefined : parseEditorTarget(step.point);
      if (place) expect(targetRect(layout, e.program, place), `${e.id}: ${step.point}`).toBeDefined();
    }
  });
});
