import { describe, expect, test } from "vitest";
import type { Block } from "blockspression/src/language/types";
import { runProgram } from "../src/cadfly/cad/run";
import { sharedKernel } from "./helpers/kernel";

/**
 * The interpreter reading programs written directly in slots, with no
 * conversion: what a solid, a loft, a sweep, a polygon
 * and an if build from the blocks in their slots, and which block a problem
 * is reported on.
 */

const k = await sharedKernel();

/** A script of just `build`, holding these blocks. */
const build = (...blocks: Block[]) => [{ id: "s1", name: "build", blocks }];

/** A vertex block at x, y, z. */
const vertex = (id: string, x: string, y: string, z: string): Block => ({ id, kind: "vertex", args: { x, y, z } });

/** A square pyramid with a 40 by 40 base and a height of 25, whose faces are given. */
const pyramid = (faces: Block[], fields: Record<string, boolean> = {}): Block => ({
  id: "sd",
  kind: "solid",
  args: { ...fields },
  slots: {
    vertices: [vertex("v1", "-20", "-20", "0"), vertex("v2", "20", "-20", "0"), vertex("v3", "20", "20", "0"), vertex("v4", "-20", "20", "0"), vertex("v5", "0", "0", "25")],
    faces,
  },
});

/** A face block listing vertex numbers. */
const face = (id: string, corners: string): Block => ({ id, kind: "face", args: { corners } });

/** The faces of the pyramid, each counterclockwise as seen from outside. */
const FACES = ["1 4 3 2", "1 2 5", "2 3 5", "3 4 5", "4 1 5"].map((c, i) => face(`f${i + 1}`, c));

describe("a solid in slots", () => {
  test("with vertices only is the hull of them", () => {
    const r = runProgram(k, build(pyramid([])));
    expect(r.problem).toBeUndefined();
    expect(r.combined!.volume()).toBeCloseTo((40 * 40 * 25) / 3, 2);
  });

  test("with faces is exactly those faces, and its showVertices and showFaces fields draw the corners and the faces", () => {
    const r = runProgram(k, build(pyramid(FACES, { showVertices: true, showFaces: true })));
    expect(r.problem).toBeUndefined();
    expect(r.combined!.volume()).toBeCloseTo((40 * 40 * 25) / 3, 2);
    expect(r.overlays.filter((o) => o.kind === "point").map((o) => (o.kind === "point" ? o.label : ""))).toEqual(["1", "2", "3", "4", "5"]);
    expect(r.overlays.filter((o) => o.kind === "face").map((o) => (o.kind === "face" ? o.blockId : ""))).toEqual(["f1", "f2", "f3", "f4", "f5"]);
    expect(runProgram(k, build(pyramid(FACES))).overlays).toEqual([]);
  });

  test("offers the hull's faces under its own id while its faces slot is empty", () => {
    expect(runProgram(k, build(pyramid([]))).hullFaces.sd).toHaveLength(5);
    expect(runProgram(k, build(pyramid(FACES))).hullFaces).toEqual({});
  });

  test("reports a problem with a face on that face, and one with its vertices on the solid", () => {
    const bad = runProgram(k, build(pyramid([face("f1", "1 2 9")]))).problem!;
    expect(bad.blockId).toBe("f1");
    expect(bad.message).toMatch(/vertex 9 does not exist/);
    const gap = runProgram(k, build(pyramid(FACES.slice(0, 4)))).problem!;
    expect(gap.blockId).toMatch(/^f[1-4]$/);
    const few: Block = { id: "sd", kind: "solid", args: {}, slots: { vertices: [vertex("v1", "0", "0", "0")], faces: [] } };
    const problem = runProgram(k, build(few)).problem!;
    expect(problem.blockId).toBe("sd");
    expect(problem.message).toMatch(/at least 4 vertex blocks/);
  });

  test("makes vertices with a repeatVertex, counting with its variable", () => {
    const ring: Block = { id: "r", kind: "repeatVertex", args: { times: "4", counter: "i" }, slots: { do: [vertex("q", "20 * cos(i * 90 + 45)", "20 * sin(i * 90 + 45)", "0")] } };
    const made: Block = { id: "sd", kind: "solid", args: {}, slots: { vertices: [ring, vertex("ap", "0", "0", "25")], faces: [] } };
    const r = runProgram(k, build(made));
    expect(r.problem).toBeUndefined();
    expect(r.combined!.volume()).toBeCloseTo((Math.sqrt(2) * 20) ** 2 * 25 / 3, 1);
  });
});

describe("a loft in slots", () => {
  const rectangle = (id: string): Block => ({ id, kind: "rectangle", args: { u: "0", v: "0", w: "10", h: "10" } });
  const circle = (id: string): Block => ({ id, kind: "circle", args: { u: "0", v: "0", r: "3" } });
  const loft = (bottom: Block[], top: Block[]): Block => ({ id: "lf", kind: "loft", args: { height: "10" }, slots: { bottom, top } });

  test("blends its bottom into its top", () => {
    const r = runProgram(k, build(loft([rectangle("a")], [circle("b")])));
    expect(r.problem).toBeUndefined();
    const volume = r.combined!.volume();
    expect(volume).toBeGreaterThan(Math.PI * 9 * 10);
    expect(volume).toBeLessThan(100 * 10);
  });

  test("reports a problem with an end on the loft", () => {
    const empty = runProgram(k, build(loft([rectangle("a")], []))).problem!;
    expect(empty.blockId).toBe("lf");
    expect(empty.message).toMatch(/inside the top/);
    const two = runProgram(k, build(loft([rectangle("a"), { ...circle("c"), args: { u: "30", v: "0", r: "2" } }], [circle("b")]))).problem!;
    expect(two.blockId).toBe("lf");
    expect(two.message).toMatch(/the bottom must be a single outline/);
  });
});

describe("a sweep in slots", () => {
  test("carries the blocks of its shape slot along the path slot, which a repeatVertex may make", () => {
    const circle: Block = { id: "c", kind: "circle", args: { u: "0", v: "0", r: "2" } };
    const path = [vertex("a", "0", "0", "0"), vertex("b", "0", "0", "30")];
    const written = runProgram(k, build({ id: "sw", kind: "sweep", args: {}, slots: { shape: [circle], path } }));
    const repeated: Block = { id: "r", kind: "repeatVertex", args: { times: "2", counter: "i" }, slots: { do: [vertex("q", "0", "0", "i * 30")] } };
    const made = runProgram(k, build({ id: "sw", kind: "sweep", args: {}, slots: { shape: [circle], path: [repeated] } }));
    expect(made.problem).toBeUndefined();
    expect(written.combined!.volume() / (Math.PI * 4 * 30)).toBeCloseTo(1, 2); // a circle of many sides
    expect(made.combined!.volume()).toBeCloseTo(written.combined!.volume(), 4);
  });

  test("says on the sweep that its path is too short", () => {
    const circle: Block = { id: "c", kind: "circle", args: {} };
    const problem = runProgram(k, build({ id: "sw", kind: "sweep", args: {}, slots: { shape: [circle], path: [vertex("a", "0", "0", "0")] } })).problem!;
    expect(problem.blockId).toBe("sw");
    expect(problem.message).toMatch(/at least 2 vertex blocks/);
  });
});

describe("a polygon in slots", () => {
  const point = (id: string, u: string, v: string): Block => ({ id, kind: "point", args: { u, v } });

  test("makes its points with a repeatPoint, and a set among them", () => {
    const corners: Block = { id: "r", kind: "repeatPoint", args: { times: "4", counter: "i" }, slots: { do: [{ id: "s", kind: "setPoint", args: { name: "a", value: "i * 90 + 45" } }, point("q", "10 * cos(a)", "10 * sin(a)")] } };
    const polygon: Block = { id: "pg", kind: "polygon", args: {}, slots: { points: [corners] } };
    const extrude: Block = { id: "ex", kind: "extrude", args: { height: "5" }, slots: { inside: [polygon] } };
    const r = runProgram(k, build(extrude));
    expect(r.problem).toBeUndefined();
    // a square with corners 10 from the middle has an area of 200
    expect(r.combined!.volume()).toBeCloseTo(200 * 5, 2);
  });

  test("says on the polygon that it has fewer than three points", () => {
    const polygon: Block = { id: "pg", kind: "polygon", args: {}, slots: { points: [point("a", "0", "0")] } };
    const problem = runProgram(k, build({ id: "ex", kind: "extrude", args: { height: "5" }, slots: { inside: [polygon] } })).problem!;
    expect(problem.blockId).toBe("pg");
  });
});

describe("an if in slots", () => {
  const box = (id: string, w: string): Block => ({ id, kind: "box", args: { w, d: "10", h: "10" } });
  const choose = (condition: string): Block => ({ id: "if", kind: "if", args: { condition }, slots: { then: [box("t", "10")], else: [box("e", "20")] } });
  const widthOf = (condition: string) => {
    const holder: Block = { id: "tr", kind: "transform", args: {}, slots: { inside: [choose(condition)] } };
    const r = runProgram(k, build(holder));
    expect(r.problem).toBeUndefined();
    const { min, max } = r.combined!.bounds();
    return max[0] - min[0];
  };

  test("builds its then slot when the condition is true and its else slot when it is false", () => {
    expect(widthOf("true")).toBeCloseTo(10, 3);
    expect(widthOf("false")).toBeCloseTo(20, 3);
  });

  test("only looks at the branch it takes", () => {
    const broken: Block = { id: "bad", kind: "box", args: { w: "nonsense" } };
    const holder: Block = { id: "if", kind: "if", args: { condition: "true" }, slots: { then: [box("t", "10")], else: [broken] } };
    expect(runProgram(k, build(holder)).problem).toBeUndefined();
    const taken: Block = { ...holder, args: { condition: "false" } };
    expect(runProgram(k, build(taken)).problem!.blockId).toBe("bad");
  });

  test("is called an if when it has an else, and by what it holds when it has none", () => {
    expect(runProgram(k, build(choose("true"))).shapes[0].name).toBe("if");
    const bare: Block = { id: "if", kind: "if", args: { condition: "true" }, slots: { then: [{ ...box("t", "10"), args: { w: "10", d: "10", h: "10", name: "cube" } }], else: [] } };
    expect(runProgram(k, build(bare)).shapes[0].name).toBe("cube");
  });
});

describe("a holder in slots", () => {
  test("reports a problem inside its inside slot on that block", () => {
    const holder: Block = { id: "tr", kind: "transform", args: {}, slots: { inside: [{ id: "bx", kind: "box", args: { w: "-1" } }] } };
    expect(runProgram(k, build(holder)).problem!.blockId).toBe("bx");
  });
});
