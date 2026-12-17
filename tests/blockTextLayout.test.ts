import { describe, expect, test } from "vitest";
import { BUILD, type Block, type Program } from "blockspression/src/language/types";
import { applyOps } from "../src/cadfly/assistant/ops";
import { programView } from "../src/cadfly/assistant/prompt";
import { CAD_TEXT, partId, splitPartId } from "../src/cadfly/cad/textLayout";
import { EXAMPLES } from "../src/cadfly/examples";
import { programFromText } from "../src/cadfly/examples/read";
import { blk, oneScript } from "./helpers/slotBlocks";

/**
 * How block text and a program in slots go together. The model reads and writes
 * a solid's vertices and faces, a loft's bottom and top and the else of an if as
 * blocks of their own, and a sweep's shape and path in one list, while the
 * program keeps each in a slot. These tests write out the text the model must
 * see for programs in slots, and check that block text the model writes comes
 * back as the same text.
 */

/** The text of a program as the model sees it. */
const view = (program: Program) => programView(CAD_TEXT, program);

/** A program made from block text the way an op does it: appended to an empty program. */
const made = (text: string): Program => applyOps(CAD_TEXT, [], [{ op: "append", blocks: text }]).program;

/** The blocks of a program with every id left out, to compare what they are and not what they are called. */
const withoutIds = (x: unknown): unknown => JSON.parse(JSON.stringify(x, (key, value) => (key === "id" ? undefined : value)));

/** What the model reads with the ids taken off, which is how it writes the same blocks. */
const unnumbered = (text: string) => text.split("\n").map((line) => line.replace(/^(\s*)\S+ /, "$1")).join("\n");

describe("what the model is shown of a program in slots", () => {
  test("a solid shows its vertices and its faces as blocks of their own, with the ids of the slots and a show tick that is on only when the solid says so", () => {
    const solid = blk("b1", "solid", { name: "pyr", showVertices: true, showFaces: false }, { slots: {
      vertices: [blk("b3", "vertex", { x: "1", y: "2", z: "3" }), blk("b4", "vertex", { x: "0", y: "0", z: "0" })],
      faces: [blk("b6", "face", { corners: "1 2 3" })],
    } });
    expect(view(oneScript([solid])).split("\n")).toEqual([
      "b1 solid name=pyr",
      "  b1~vertices vertices show",
      "    b3 vertex x=1 y=2 z=3",
      "    b4 vertex x=0 y=0 z=0",
      "  b1~faces faces",
      '    b6 face corners="1 2 3"',
    ]);
    const both = { ...solid, args: { ...solid.args, showFaces: true } };
    expect(view(oneScript([both])).split("\n")[4]).toBe("  b1~faces faces show");
  });

  test("a loft shows its bottom and its top", () => {
    const loft = blk("b1", "loft", { height: "5" }, { slots: { bottom: [blk("b3", "rectangle", { w: "3" })], top: [blk("b5", "circle", { r: "2" })] } });
    expect(view(oneScript([loft])).split("\n")).toEqual([
      "b1 loft plane=XY height=5",
      "  b1~bottom bottom",
      "    b3 rectangle u=0 v=0 w=3 h=10",
      "  b1~top top",
      "    b5 circle u=0 v=0 r=2",
    ]);
  });

  test("a sweep shows its shape and its path in one list, and a repeat in its path is a repeat", () => {
    const sweep = blk("b1", "sweep", {}, { slots: {
      shape: [blk("b2", "circle", { r: "1" })],
      path: [blk("b3", "vertex", { x: "0" }), blk("b4", "repeatVertex", { times: "3", counter: "i" }, { slots: { do: [blk("b5", "vertex", { x: "i", y: "1" })] } })],
    } });
    expect(view(oneScript([sweep])).split("\n")).toEqual([
      "b1 sweep",
      "  b2 circle u=0 v=0 r=1",
      "  b3 vertex x=0 y=0 z=0",
      "  b4 repeat times=3 counter=i",
      "    b5 vertex x=i y=1 z=0",
    ]);
  });

  test("a polygon shows its points, and a repeat of points is a repeat", () => {
    const polygon = blk("b2", "polygon", {}, { slots: {
      points: [blk("b3", "point", { u: "1", v: "2" }), blk("b4", "repeatPoint", { times: "4", counter: "i" }, { slots: { do: [blk("b5", "point", { u: "i", v: "i" })] } })],
    } });
    expect(view(oneScript([blk("b1", "extrude", { height: "3" }, [polygon])])).split("\n")).toEqual([
      "b1 extrude plane=XY height=3",
      "  b2 polygon",
      "    b3 point u=1 v=2",
      "    b4 repeat times=4 counter=i",
      "      b5 point u=i v=i",
    ]);
  });

  test("an if shows an else only when its else slot has blocks, and a repeat of points is not told apart from a repeat of shapes", () => {
    const withElse = blk("b1", "if", { condition: "1" }, { slots: { then: [blk("b2", "box")], else: [blk("b4", "sphere")] } });
    expect(view(oneScript([withElse])).split("\n")).toEqual([
      "b1 if condition=1",
      "  b2 box w=10 d=10 h=10",
      "  b1~else else",
      "    b4 sphere r=5",
    ]);
    const without = blk("b1", "if", { condition: "1" }, { slots: { then: [blk("b2", "box")], else: [] } });
    expect(view(oneScript([without])).split("\n")).toEqual(["b1 if condition=1", "  b2 box w=10 d=10 h=10"]);
  });
});

describe("block text the model writes", () => {
  test("a solid's vertices and faces go to its slots, and the show of each section is the solid's own", () => {
    const [solid] = made("solid name=pyr\n  vertices show\n    vertex x=1 y=2 z=3\n    vertex\n  faces\n    face 1 2 3").flatMap((s) => s.blocks);
    expect(solid.args).toEqual({ name: "pyr", showVertices: true, showFaces: false });
    expect(solid.slots!.vertices.map((b) => [b.id, b.kind, b.args.x])).toEqual([["b3", "vertex", "1"], ["b4", "vertex", "0"]]);
    expect(solid.slots!.faces.map((b) => [b.id, b.args.corners])).toEqual([["b6", "1 2 3"]]);
    expect(Object.keys(solid.slots!)).toEqual(["vertices", "faces"]);
  });

  test("a loft's bottom and top go to its slots", () => {
    const [loft] = made("loft height=5\n  bottom\n    rectangle w=3\n  top\n    circle r=2\n    circle r=1 hole").flatMap((s) => s.blocks);
    expect(loft.slots!.bottom.map((b) => b.kind)).toEqual(["rectangle"]);
    expect(loft.slots!.top.map((b) => b.kind)).toEqual(["circle", "circle"]);
  });

  test("what a sweep holds is divided: what makes vertices is the path, a repeat of vertices is the one for vertices, and the rest is the shape", () => {
    const [sweep] = made("sweep\n  circle r=1\n  vertex x=0\n  repeat times=3 counter=i\n    vertex x=i\n  repeat times=2 counter=j\n    circle r=j").flatMap((s) => s.blocks);
    expect(sweep.slots!.shape.map((b) => b.kind)).toEqual(["circle", "repeat"]);
    expect(sweep.slots!.path.map((b) => b.kind)).toEqual(["vertex", "repeatVertex"]);
    expect(sweep.slots!.path[1].slots!.do.map((b) => b.kind)).toEqual(["vertex"]);
  });

  test("a repeat, if and set among a polygon's points, or a solid's vertices, are the block types for points", () => {
    const [extrude] = made("extrude\n  polygon\n    repeat times=3 counter=i\n      if condition=i\n        point u=i\n        else\n          point v=i\n    set name=a value=1").flatMap((s) => s.blocks);
    const points = extrude.slots!.inside[0].slots!.points;
    expect(points.map((b) => b.kind)).toEqual(["repeatPoint", "setPoint"]);
    const inner = points[0].slots!.do[0];
    expect(inner.kind).toBe("ifPoint");
    expect(inner.slots!.then.map((b) => b.kind)).toEqual(["point"]);
    expect(inner.slots!.else.map((b) => b.kind)).toEqual(["point"]);
    const [solid] = made("solid\n  vertices\n    repeat times=3 counter=i\n      vertex x=i").flatMap((s) => s.blocks);
    expect(solid.slots!.vertices.map((b) => b.kind)).toEqual(["repeatVertex"]);
  });

  test("an if with an else has the else in its else slot, and one without has an empty one", () => {
    const [full, bare] = made("if condition=1\n  box\n  else\n    sphere\nif condition=2\n  box").flatMap((s) => s.blocks);
    expect(full.slots!.then.map((b) => b.kind)).toEqual(["box"]);
    expect(full.slots!.else.map((b) => b.kind)).toEqual(["sphere"]);
    expect(bare.slots!.else).toEqual([]);
  });

  test("a block of a kind that holds nothing written inside a solid or a loft outside its sections is refused, not dropped", () => {
    expect(() => made("solid\n  vertex")).toThrow(/vertex block cannot go inside a solid block/);
    expect(() => made("loft\n  circle")).toThrow(/circle block cannot go inside a loft block/);
  });
});

describe("block text read, written and read again", () => {
  const samples = [
    "solid name=pyr\n  vertices show\n    vertex x=1 y=2 z=3\n    vertex\n  faces\n    face 1 2 3",
    "solid\n  vertices\n    vertex\n    repeat times=3 counter=i\n      vertex x=i\n  faces show",
    "loft height=5\n  bottom\n    rectangle w=3\n  top\n    circle r=2",
    "sweep\n  circle r=1\n  vertex x=0\n  repeat times=3 counter=i\n    vertex x=i y=1",
    "extrude height=3\n  polygon\n    point u=1 v=2\n    repeat times=4 counter=i\n      point u=i v=i",
    "if condition=1\n  box\n  else\n    sphere",
    "if condition=1\n  box",
  ];

  test.each(samples.map((s) => [s.split("\n")[0], s] as const))("%s comes back as the same text, and the same blocks", (_name, text) => {
    const program = made(text);
    const written = unnumbered(view(program));
    const again = made(written);
    expect(unnumbered(view(again))).toBe(written);
    expect(withoutIds(again)).toEqual(withoutIds(program));
  });

  test("every built-in example, written as the model sees it and read again, is the same text", () => {
    for (const example of EXAMPLES) {
      for (const script of example.program) {
        // one script at a time, as `build`, so that the text has no headers
        const alone = (blocks: Block[]): Program => [{ id: "s1", name: BUILD, blocks }];
        const written = unnumbered(view(alone(script.blocks)));
        const again = programFromText([{ name: BUILD, text: written }]);
        expect(unnumbered(view(alone(again[0].blocks))), `${example.id}: ${script.name ?? "globals"}`).toBe(written);
      }
    }
  });
});

describe("the ids of the blocks that stand for slots", () => {
  test("they are made from the id of the block that has the slot, and taken apart again", () => {
    expect(partId("b7", "vertices")).toBe("b7~vertices");
    expect(splitPartId("b7~vertices")).toEqual({ blockId: "b7", slotId: "vertices" });
    expect(splitPartId("b7")).toBeUndefined();
    expect(splitPartId("~faces")).toBeUndefined();
    expect(splitPartId("b7~")).toBeUndefined();
  });

  test("a block that is none of the kinds that have such slots has none", () => {
    expect(CAD_TEXT.layout.pieces("solid")).toEqual(["vertices", "faces"]);
    expect(CAD_TEXT.layout.pieces("loft")).toEqual(["bottom", "top"]);
    expect(CAD_TEXT.layout.pieces("ifPoint")).toEqual(["else"]);
    expect(CAD_TEXT.layout.pieces("sweep")).toEqual([]);
    expect(CAD_TEXT.layout.showField("solid", "faces")).toBe("showFaces");
    expect(CAD_TEXT.layout.showField("loft", "top")).toBeUndefined();
  });
});

describe("ops that name a block that stands for a slot", () => {
  const solid = () => made("solid\n  vertices\n    vertex\n    vertex x=1\n    vertex y=1\n    vertex z=1\n  faces");

  test("set changes the show tick of the solid", () => {
    const out = applyOps(CAD_TEXT, solid(), [{ op: "set", block: "b1~vertices", field: "show", value: true }]);
    expect(out.program[0].blocks[0].args).toMatchObject({ showVertices: true, showFaces: false });
    expect(out.changeLog).toEqual(["changed show of vertices to true"]);
    expect(() => applyOps(CAD_TEXT, solid(), [{ op: "set", block: "b1~vertices", field: "x", value: "1" }])).toThrow(/vertices block has no field "x"/);
  });

  test("insert_into puts the blocks at the end of the slot", () => {
    const out = applyOps(CAD_TEXT, solid(), [{ op: "insert_into", block: "b1~vertices", blocks: "vertex x=5" }]);
    expect(out.program[0].blocks[0].slots!.vertices.map((b) => b.args.x)).toEqual(["0", "1", "0", "0", "5"]);
    expect(out.changeLog).toEqual(["added vertex inside vertices"]);
  });

  test("insert_into the solid itself takes sections written in it, and refuses anything else, saying where blocks go", () => {
    const out = applyOps(CAD_TEXT, solid(), [{ op: "insert_into", block: "b1", blocks: "faces\n  face 1 2 3" }]);
    expect(out.program[0].blocks[0].slots!.faces.map((b) => b.args.corners)).toEqual(["1 2 3"]);
    expect(() => applyOps(CAD_TEXT, solid(), [{ op: "insert_into", block: "b1", blocks: "face 1 2 3" }])).toThrow(/put them inside b1~vertices or b1~faces/);
  });

  test("an else can be added to an if, and taken away by deleting it", () => {
    const bare = made("if condition=1\n  box");
    const added = applyOps(CAD_TEXT, bare, [{ op: "insert_into", block: "b1", blocks: "else\n  sphere" }]).program;
    expect(added[0].blocks[0].slots!.else.map((b) => b.kind)).toEqual(["sphere"]);
    expect(view(added)).toContain("b1~else else");
    const removed = applyOps(CAD_TEXT, added, [{ op: "delete", block: "b1~else" }]);
    expect(removed.program[0].blocks[0].slots!.else).toEqual([]);
    expect(removed.changeLog).toEqual(["removed else"]);
  });

  test("a block that stands for a slot has no place beside it, and ids that are not there are named", () => {
    expect(() => applyOps(CAD_TEXT, solid(), [{ op: "insert_after", block: "b1~faces", blocks: "box" }])).toThrow(/faces block is a part of its solid/);
    expect(() => applyOps(CAD_TEXT, solid(), [{ op: "delete", block: "b9~vertices" }])).toThrow(/no block "b9~vertices"/);
    expect(() => applyOps(CAD_TEXT, made("if condition=1\n  box"), [{ op: "delete", block: "b1~else" }])).toThrow(/no block "b1~else"/);
  });

  test("a block inserted after one in a list of points is a block for points", () => {
    const program = made("extrude\n  polygon\n    point u=1\n    point u=2");
    const out = applyOps(CAD_TEXT, program, [{ op: "insert_after", block: "b3", blocks: "repeat times=2 counter=i\n  point u=i" }]).program;
    expect(out[0].blocks[0].slots!.inside[0].slots!.points.map((b) => b.kind)).toEqual(["point", "repeatPoint", "point"]);
    expect(() => applyOps(CAD_TEXT, program, [{ op: "insert_after", block: "b3", blocks: "box" }])).toThrow(/box block cannot go inside a polygon block/);
  });

  test("a block wrapped in a repeat among points is wrapped in the repeat for points", () => {
    const program = made("extrude\n  polygon\n    point u=1\n    point u=2");
    const out = applyOps(CAD_TEXT, program, [{ op: "wrap", blocks: ["b3"], holder: "repeat times=2 counter=i" }]).program;
    const points = out[0].blocks[0].slots!.inside[0].slots!.points;
    expect(points.map((b) => b.kind)).toEqual(["repeatPoint", "point"]);
    expect(points[0].slots!.do.map((b) => b.id)).toEqual(["b3"]);
  });
});
