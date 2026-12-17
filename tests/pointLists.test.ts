import { describe, expect, test } from "vitest";
import { CAD_ASSISTANT } from "../src/cadfly/cad/assistant";
import { systemPrompt } from "../src/cadfly/assistant/prompt";
import { sharedKernel } from "./helpers/kernel";
import { runProgram } from "../src/cadfly/cad/run";
import type { Block } from "blockspression/src/language/types";
import { blk, holding, oneScript } from "./helpers/slotBlocks";

/**
 * Making the points of an outline, a solid's corners and a sweep's path with
 * `repeat`, `if` and `set` blocks, from a formula: what they build. (Where such
 * blocks may go, and how they are dropped, wrapped and numbered, is checked
 * with the blocks in slots.)
 */

const k = await sharedKernel();

/** A point of a polygon */
const pt = (id: string, u: string, v: string) => blk(id, "point", { u, v });
/** A corner of a solid or a sweep's path */
const vx = (id: string, x: string, y: string, z: string) => blk(id, "vertex", { x, y, z });
/** A repeat of shapes, `times` passes, counting with `i` */
const rep = (id: string, times: string, inner: Block[], counter = "i") => blk(id, "repeat", { times, counter }, inner);
/** A repeat that makes the points of a polygon */
const repPoints = (id: string, times: string, inner: Block[], counter = "i") => blk(id, "repeatPoint", { times, counter }, inner);
/** A repeat that makes the vertices of a solid or the path of a sweep */
const repVertices = (id: string, times: string, inner: Block[], counter = "i") => blk(id, "repeatVertex", { times, counter }, inner);
/** A polygon extruded 5 high */
const slab = (polygon: Block) => blk("e", "extrude", { height: "5" }, [polygon]);
/** Run blocks as the program's `build` */
const run = (...blocks: Block[]) => runProgram(k, oneScript(blocks));

/**
 * What running blocks as the program's `build` came to, read at once: the next
 * run frees the shapes of this one.
 */
const measure = (...blocks: Block[]) => {
  const result = run(...blocks);
  const shape = result.combined;
  return {
    problem: result.problem,
    volume: shape?.volume() ?? 0,
    bounds: shape?.bounds() ?? { min: [0, 0, 0], max: [0, 0, 0] },
    hullFaces: result.hullFaces,
    overlays: result.overlays,
  };
};

/** A number as text a field can hold: rounded, and never in scientific form */
const num = (value: number) => String(Math.round(value * 1e6) / 1e6);
/** The x and y of a point at this angle (degrees) and distance from the middle, as text */
const around = (degrees: number, radius: number): [string, string] => [num(radius * Math.cos((degrees * Math.PI) / 180)), num(radius * Math.sin((degrees * Math.PI) / 180))];

/** The corners of a regular hexagon of radius 10, written out */
const hexagon = [0, 60, 120, 180, 240, 300].map((deg, n) => pt(`h${n}`, ...around(deg, 10)));

describe("the points of a polygon made by blocks", () => {
  test("a repeat makes the same outline as the points written out", () => {
    const made = measure(slab(blk("p", "polygon", {}, [repPoints("r", "6", [pt("q", "10 * cos(i * 60)", "10 * sin(i * 60)")])])));
    const written = measure(slab(blk("p", "polygon", {}, hexagon)));
    expect(made.problem).toBeUndefined();
    expect(made.volume).toBeCloseTo(written.volume, 4);
    const [a, b] = [made.bounds, written.bounds];
    a.min.forEach((v, n) => expect(v).toBeCloseTo(b.min[n], 4));
    a.max.forEach((v, n) => expect(v).toBeCloseTo(b.max[n], 4));
  });

  test("a repeat inside a repeat makes every point, and the outer counter is still there inside", () => {
    // 3 teeth of 2 points each, around a circle: 6 points, one counter for the tooth and one for the point in it
    const nested = measure(slab(blk("p", "polygon", {}, [repPoints("r", "3", [repPoints("s", "2", [pt("q", "10 * cos(t * 120 + j * 60)", "10 * sin(t * 120 + j * 60)")], "j")], "t")])));
    const written = measure(slab(blk("p", "polygon", {}, hexagon)));
    expect(nested.problem).toBeUndefined();
    expect(nested.volume).toBeCloseTo(written.volume, 4);
  });

  test("an if chooses between the points of its branch and of its else", () => {
    // a ten-pointed star: even points far out, odd points near in
    const star = (arms: Block[]) => measure(slab(blk("p", "polygon", {}, arms)));
    const angle = "i * 36";
    const made = star([
      repPoints("r", "10", [
        holding("f", "ifPoint", { condition: "i % 2 == 0" }, { then: [pt("a", `10 * cos(${angle})`, `10 * sin(${angle})`)], else: [pt("b", `4 * cos(${angle})`, `4 * sin(${angle})`)] }),
      ]),
    ]);
    const written = star(
      Array.from({ length: 10 }, (_, n) => {
        const radius = n % 2 === 0 ? 10 : 4;
        return pt(`w${n}`, ...around(n * 36, radius));
      }),
    );
    expect(made.problem).toBeUndefined();
    expect(made.volume).toBeCloseTo(written.volume, 4);
  });

  test("a set inside a repeat is there for the points after it in that pass, and gone after", () => {
    const square = measure(slab(blk("p", "polygon", {}, [repPoints("r", "4", [blk("s", "setPoint", { name: "a", value: "i * 90 + 45" }), pt("q", "10 * cos(a)", "10 * sin(a)")])])));
    expect(square.problem).toBeUndefined();
    // a square with corners 10 from the middle has sides 10 * sqrt(2)
    expect(square.volume).toBeCloseTo(200 * 5, 4);
    const leaked = measure(slab(blk("p", "polygon", {}, [repPoints("r", "4", [blk("s", "setPoint", { name: "a", value: "i * 90" }), pt("q", "10 * cos(a)", "10 * sin(a)")]), pt("z", "a", "0")])));
    expect(leaked.problem?.blockId).toBe("z");
  });

  test("the counter is gone after the repeat", () => {
    const result = measure(slab(blk("p", "polygon", {}, [repPoints("r", "3", [pt("q", "i * 5", "i * 5 + 1")]), pt("z", "i", "0")])));
    expect(result.problem?.blockId).toBe("z");
  });

  test("a problem in a point is reported on that point, wherever it is made", () => {
    const result = measure(slab(blk("p", "polygon", {}, [repPoints("r", "3", [pt("q", "i * 5", "nope")])])));
    expect(result.problem?.blockId).toBe("q");
    expect(result.problem?.message).toMatch(/nope/);
  });

  test("a repeat that is not a whole number of passes is reported on the repeat", () => {
    const result = measure(slab(blk("p", "polygon", {}, [repPoints("r", "2.5", [pt("q", "i", "i")])])));
    expect(result.problem?.blockId).toBe("r");
    expect(result.problem?.message).toMatch(/whole number/);
  });

  test("too few points, however they are made, is reported on the polygon", () => {
    const result = measure(slab(blk("p", "polygon", {}, [repPoints("r", "2", [pt("q", "i", "i")])])));
    expect(result.problem?.blockId).toBe("p");
    expect(result.problem?.message).toMatch(/at least three points/);
  });

  test("a repeat inside a repeat cannot run for ever: the program's limit on what it builds applies", () => {
    const result = measure(slab(blk("p", "polygon", {}, [repPoints("r", "1000", [repPoints("s", "1000", [blk("f", "ifPoint", { condition: "false" }, [pt("q", "0", "0")])], "j")])])));
    expect(result.problem?.blockId).toBe("p");
    expect(result.problem?.message).toMatch(/built more than/);
  });

  test("blocks that are not points or the blocks that make them are refused when a run meets them", () => {
    // the loader refuses this (see below), but a program can reach a run another way
    const result = measure(slab(holding("p", "polygon", {}, { points: [blk("bx", "box", {})] })));
    expect(result.problem?.blockId).toBe("bx");
  });
});

describe("the corners of a solid and the path of a sweep made by blocks", () => {
  /** A solid whose vertices are these blocks, and whose faces are given (none by default) */
  const solid = (corners: Block[], faces: Block[] = [], show = false) => holding("sd", "solid", { showVertices: show }, { vertices: corners, faces });

  const squareBase = [45, 135, 225, 315].map((deg, n) => vx(`c${n}`, ...around(deg, 10), "0"));
  const apex = vx("ap", "0", "0", "20");

  test("a hull of repeated vertices has the volume of the hull of the same vertices written out", () => {
    const made = measure(solid([repVertices("r", "4", [vx("q", "10 * cos(i * 90 + 45)", "10 * sin(i * 90 + 45)", "0")]), apex]));
    const written = measure(solid([...squareBase, apex]));
    expect(made.problem).toBeUndefined();
    expect(made.volume).toBeCloseTo(written.volume, 2);
    // a square pyramid: a third of the base, 200, times its height
    expect(made.volume).toBeCloseTo((200 * 20) / 3, 3);
  });

  test("faces refer to the vertices in the order they were made", () => {
    const faces = [blk("f1", "face", { corners: "4 3 2 1" }), blk("f2", "face", { corners: "1 2 5" }), blk("f3", "face", { corners: "2 3 5" }), blk("f4", "face", { corners: "3 4 5" }), blk("f5", "face", { corners: "4 1 5" })];
    const made = measure(solid([repVertices("r", "4", [vx("q", "10 * cos(i * 90 + 45)", "10 * sin(i * 90 + 45)", "0")]), apex], faces));
    const written = measure(solid([...squareBase, apex], faces));
    expect(made.problem).toBeUndefined();
    expect(made.volume).toBeCloseTo(written.volume, 4);
  });

  test("a face that names a vertex that was not made is reported on the face", () => {
    const made = measure(solid([repVertices("r", "4", [vx("q", "i * 10", "0", "i % 2 * 10")]), apex], [blk("f1", "face", { corners: "1 2 9" })]));
    expect(made.problem?.blockId).toBe("f1");
  });

  test("the hull button's faces follow the vertices that were made", () => {
    const made = measure(solid([repVertices("r", "4", [vx("q", "10 * cos(i * 90 + 45)", "10 * sin(i * 90 + 45)", "0")]), apex]));
    const faces = made.hullFaces.sd;
    expect(faces).toBeDefined();
    // a square pyramid has five faces, and every vertex is used
    expect(faces).toHaveLength(5);
    expect(new Set(faces.flat())).toEqual(new Set([1, 2, 3, 4, 5]));
  });

  test("shown corners are numbered in the order they were made, one dot for each", () => {
    const made = measure(solid([repVertices("r", "4", [vx("q", "10 * cos(i * 90 + 45)", "10 * sin(i * 90 + 45)", "0")]), apex], [], true));
    const dots = made.overlays.filter((o) => o.kind === "point");
    expect(dots.map((o) => (o.kind === "point" ? o.label : ""))).toEqual(["1", "2", "3", "4", "5"]);
  });

  test("a sweep's path can be made with a repeat, and the shape it carries can still be repeated", () => {
    const circle = blk("c", "circle", { r: "2" });
    const path = [vx("a", "0", "0", "0"), vx("b", "0", "0", "10"), vx("c2", "10", "0", "20")];
    const written = measure(holding("sw", "sweep", {}, { shape: [circle], path }));
    const made = measure(holding("sw", "sweep", {}, { shape: [circle], path: [repVertices("r", "3", [vx("q", "max(0, (i - 1) * 10)", "0", "i * 10")])] }));
    expect(made.problem).toBeUndefined();
    expect(made.volume).toBeCloseTo(written.volume, 4);
    // two circles side by side, made by a repeat, are still the shape that is swept
    const twins = [blk("c3", "circle", { r: "2", u: "0" }), blk("c4", "circle", { r: "2", u: "10" })];
    const twinMade = measure(holding("sw", "sweep", {}, { shape: [rep("rs", "2", [blk("c5", "circle", { r: "2", u: "i * 10" })])], path }));
    const twinWritten = measure(holding("sw", "sweep", {}, { shape: twins, path }));
    expect(twinMade.problem).toBeUndefined();
    expect(twinMade.volume).toBeCloseTo(twinWritten.volume, 3);
  });
});

describe("how blocks in a list of points are described to the assistant", () => {
  test("the instructions to the assistant say that a list of points can be made by repeat, if and set", () => {
    const lines = systemPrompt(CAD_ASSISTANT).split("\n");
    const lineFor = (id: string) => lines.find((l) => l.startsWith(`- ${id}`) || l.startsWith(`- ${id} `)) ?? "";
    expect(lineFor("polygon")).toMatch(/Holds point; repeat\/if\/set make them/);
    expect(lineFor("vertices")).toMatch(/Holds vertex; repeat\/if\/set make them/);
    // a sweep already says it holds vertex points, and repeats and ifs of the shape it carries
    expect(lineFor("sweep")).toMatch(/Holds flat shapes and vertex points/);
  });
});
