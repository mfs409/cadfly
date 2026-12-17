import { describe, expect, test } from "vitest";
import { createEmptyProgram } from "blockspression/src/language/program";
import type { Block, Program } from "blockspression/src/language/types";
import { contentText, unsavedChanges } from "../src/cadfly/unsaved";
import { blk, oneScript } from "./helpers/slotBlocks";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";

/**
 * Whether the project has changed since it was saved. How the blocks are shown
 * is not a change; the blocks and the files are.
 */

const box = (extra: Partial<Block> = {}): Block => ({ id: "b1", kind: "box", args: { w: "10" }, ...extra });
const files = { "a.stl": "AAAA" };

describe("the program as text, without how it is shown", () => {
  test("whether a script is folded is not part of it", () => {
    const plain: Program = [{ id: "s1", name: "build", blocks: [box()] }];
    const folded: Program = [{ id: "s1", name: "build", collapsed: true, blocks: [box()] }];
    expect(contentText(CAD_BLOCKS, folded)).toBe(contentText(CAD_BLOCKS, plain));
  });

  test("a block's fold is not part of it", () => {
    expect(contentText(CAD_BLOCKS, oneScript([box({ collapsed: true })]))).toBe(contentText(CAD_BLOCKS, oneScript([box()])));
    const holder: Block = { id: "b2", kind: "union", args: {}, slots: { inside: [box({ collapsed: true })] } };
    const plainHolder: Block = { id: "b2", kind: "union", args: {}, slots: { inside: [box()] } };
    expect(contentText(CAD_BLOCKS, oneScript([holder]))).toBe(contentText(CAD_BLOCKS, oneScript([plainHolder])));
  });

  test("a field that is only for looking is not part of it", () => {
    const solid = (showVertices: boolean): Block => blk("b1", "solid", { showVertices, showFaces: false });
    expect(contentText(CAD_BLOCKS, oneScript([solid(true)]))).toBe(contentText(CAD_BLOCKS, oneScript([solid(false)])));
  });

  test("a change to a block's field is part of it", () => {
    expect(contentText(CAD_BLOCKS, oneScript([box({ args: { w: "11" } })]))).not.toBe(contentText(CAD_BLOCKS, oneScript([box()])));
  });
});

describe("has the project changed since it was saved", () => {
  const program = oneScript([box()]);
  const saved = contentText(CAD_BLOCKS, program);

  test("not when nothing differs", () => {
    expect(unsavedChanges(CAD_BLOCKS, program, files, saved, files)).toBe(false);
  });

  test("not when only how it is shown differs: folding a script, folding a block", () => {
    const shown: Program = [{ ...program[0], collapsed: true, blocks: [box({ collapsed: true })] }];
    expect(unsavedChanges(CAD_BLOCKS, shown, files, saved, files)).toBe(false);
  });

  test("yes when a block changed", () => {
    expect(unsavedChanges(CAD_BLOCKS, oneScript([box({ args: { w: "12" } })]), files, saved, files)).toBe(true);
  });

  test("yes when a file was added, removed or replaced, however the file set is held", () => {
    expect(unsavedChanges(CAD_BLOCKS, program, { ...files, "b.stl": "BBBB" }, saved, files)).toBe(true);
    expect(unsavedChanges(CAD_BLOCKS, program, {}, saved, files)).toBe(true);
    expect(unsavedChanges(CAD_BLOCKS, program, { "a.stl": "AAAB" }, saved, files)).toBe(true);
  });

  test("not when the files are another object with the same text", () => {
    expect(unsavedChanges(CAD_BLOCKS, program, { ...files }, saved, files)).toBe(false);
  });

  test("never for an empty program, which has nothing to lose", () => {
    expect(unsavedChanges(CAD_BLOCKS, createEmptyProgram(), files, saved, {})).toBe(false);
  });
});
