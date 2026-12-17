import { describe, expect, test } from "vitest";
import { BlockTextError, parseBlocks } from "../src/cadfly/assistant/blocktext";
import { WORKED_EXAMPLES } from "../src/cadfly/cad/workedExamples";
import { applyOps } from "../src/cadfly/assistant/ops";
import { CAD_TEXT } from "../src/cadfly/cad/textLayout";
import { programView } from "../src/cadfly/assistant/prompt";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/** Reading and writing the block text that the model is shown and writes. */

const why = (text: string) => {
  try {
    parseBlocks(BLOCKS, text);
  } catch (e) {
    expect(e).toBeInstanceOf(BlockTextError);
    return (e as Error).message;
  }
  throw new Error("expected an error");
};

describe("reading block text", () => {
  test("a block is its kind and the fields it sets", () => {
    expect(parseBlocks(BLOCKS, "box name=plate w=40 h=5")).toEqual([{ kind: "box", args: { name: "plate", w: "40", h: "5" } }]);
    expect(parseBlocks(BLOCKS, "union")).toEqual([{ kind: "union" }]);
  });

  test("a flag is a bare word, and may be written as hole=true too", () => {
    expect(parseBlocks(BLOCKS, "circle r=3 hole")).toEqual([{ kind: "circle", args: { r: "3", hole: true } }]);
    expect(parseBlocks(BLOCKS, "circle hole r=3")).toEqual([{ kind: "circle", args: { hole: true, r: "3" } }]);
    expect(parseBlocks(BLOCKS, "circle hole=false r=3")).toEqual([{ kind: "circle", args: { hole: "false", r: "3" } }]); // applyOps turns the text into a flag
  });

  test("a block inside another is indented under it, to any depth", () => {
    const blocks = parseBlocks(BLOCKS, ["union name=u", "  transform z=20", "    transform rx=90", "      box w=5", "  sphere r=3", "box w=1"].join("\n"));
    expect(blocks.map((b) => b.kind)).toEqual(["union", "box"]);
    expect(blocks[0].inner!.map((b) => b.kind)).toEqual(["transform", "sphere"]);
    expect(blocks[0].inner![0].inner![0].inner![0]).toEqual({ kind: "box", args: { w: "5" } });
  });

  test("any amount of indentation will do, as long as inner blocks are further in", () => {
    const blocks = parseBlocks(BLOCKS, "transform z=1\n    box\n    sphere");
    expect(blocks[0].inner!.map((b) => b.kind)).toEqual(["box", "sphere"]);
    expect(parseBlocks(BLOCKS, "transform z=1\n\tbox")[0].inner).toHaveLength(1); // a tab is two spaces
  });

  test("values with spaces are quoted, and an expression that was not quoted still reads", () => {
    expect(parseBlocks(BLOCKS, 'transform x="i * 12" y=0')).toEqual([{ kind: "transform", args: { x: "i * 12", y: "0" } }]);
    expect(parseBlocks(BLOCKS, "transform x=i * 12 y=0")).toEqual([{ kind: "transform", args: { x: "i * 12", y: "0" } }]);
    expect(parseBlocks(BLOCKS, "box w=width / 4 d=2 h=width + 1")).toEqual([{ kind: "box", args: { w: "width / 4", d: "2", h: "width + 1" } }]);
    expect(parseBlocks(BLOCKS, 'box name="my plate, big" w=1')).toEqual([{ kind: "box", args: { name: "my plate, big", w: "1" } }]);
    expect(parseBlocks(BLOCKS, 'box name="say \\"hi\\"" w=1')[0].args!.name).toBe('say "hi"');
  });

  test("a value runs on over spaces after an operator, a comma or a bracket, and no other way", () => {
    expect(parseBlocks(BLOCKS, "transform x=max(1, 2) y=sqrt(4) + 1")).toEqual([{ kind: "transform", args: { x: "max(1, 2)", y: "sqrt(4) + 1" } }]);
    expect(parseBlocks(BLOCKS, "box w=(1 + 2) * 3 d=2")).toEqual([{ kind: "box", args: { w: "(1 + 2) * 3", d: "2" } }]);
    // a stray word after a finished value is a mistake, and the kind's fields are listed
    expect(why("cylinder r=3 h=5 hole")).toMatch(/I do not understand "hole": a cylinder block has the fields name, r, top, h/);
    expect(why("teleport x=1 y")).toMatch(/there is no block called "teleport"/);
  });

  test("an id in front of the kind, as the program view writes it, is ignored", () => {
    expect(parseBlocks(BLOCKS, "b7 circle u=1 r=2 hole")).toEqual([{ kind: "circle", args: { u: "1", r: "2", hole: true } }]);
  });

  test("blank lines and # comments are skipped", () => {
    expect(parseBlocks(BLOCKS, "\n# a plate\nbox w=1\n\n")).toEqual([{ kind: "box", args: { w: "1" } }]);
    expect(parseBlocks(BLOCKS, "")).toEqual([]);
  });

  test("what is wrong is said, with the line", () => {
    expect(why("box w=1\n  = 5")).toMatch(/^line 2 .*a block starts with its kind/);
    expect(why('box name="oops')).toMatch(/line 1.*a quote is not closed after name=/);
    expect(why("box 40")).toMatch(/I do not understand "40"/);
  });

  test("a kind that does not exist reads (applyOps says what is wrong with it)", () => {
    expect(parseBlocks(BLOCKS, "teleport x=1")).toEqual([{ kind: "teleport", args: { x: "1" } }]);
  });
});

describe("block text the model sees", () => {
  test("every worked example's block text reads", () => {
    for (const ex of WORKED_EXAMPLES) {
      for (const o of ex.ops) {
        const texts = [(o as { blocks?: unknown }).blocks, (o as { with?: unknown }).with].filter((x): x is string => typeof x === "string");
        for (const text of texts) {
          expect(parseBlocks(BLOCKS, text).length, ex.user).toBeGreaterThan(0);
        }
      }
    }
  });

  test("it reads what the program view writes (without the ids), so the model can copy what it sees", () => {
    const { program } = applyOps(CAD_TEXT, [], [{ op: "append", blocks: "transform x=5\n  extrude name=plate height=5\n    rectangle w=40 h=30\n    circle u=8 v=8 r=3 hole" }]);
    const view = programView(CAD_TEXT, program).replace(/\bb\d+ /g, "");
    expect(parseBlocks(BLOCKS, view)).toEqual(parseBlocks(BLOCKS, "transform x=5\n  extrude name=plate plane=XY height=5\n    rectangle u=0 v=0 w=40 h=30\n    circle u=8 v=8 r=3 hole"));
  });
});

describe("as ops", () => {
  test("a mistake in the text is an op error that names the op and the line", () => {
    expect(() => applyOps(CAD_TEXT, [], [{ op: "append", blocks: "box w=1\nbox \"x" }])).toThrow(/op 1 \(append\): line 2/);
  });
});

describe("a field that may be written without its name", () => {
  test("a face is its vertex numbers", () => {
    expect(parseBlocks(BLOCKS, "face 1 2 3 4")).toEqual([{ kind: "face", args: { corners: "1 2 3 4" } }]);
    expect(parseBlocks(BLOCKS, "face 1, 2, 3")).toEqual([{ kind: "face", args: { corners: "1, 2, 3" } }]);
    expect(parseBlocks(BLOCKS, 'face corners="1 2 3"')).toEqual([{ kind: "face", args: { corners: "1 2 3" } }]);
    expect(parseBlocks(BLOCKS, "face corners=1")).toEqual([{ kind: "face", args: { corners: "1" } }]);
    expect(parseBlocks(BLOCKS, "solid name=p\n  vertices\n    vertex x=0 y=0 z=0\n  faces\n    face 1 2 3")[0].inner!.map((b) => b.kind)).toEqual(["vertices", "faces"]);
  });

  test("other blocks do not read a bare value that way", () => {
    expect(() => parseBlocks(BLOCKS, "box 10")).toThrow(/I do not understand "10"/);
  });
});
