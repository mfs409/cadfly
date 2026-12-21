import { describe, expect, test } from "vitest";
import { findBlock } from "blockspression/src/language/program";
import type { Program } from "blockspression/src/language/types";
import { TargetKind, parseEditorTarget } from "blockspression/src/ui/editor";
import { targetRect } from "blockspression/src/ui/editor/target";
import { PartKind, layoutProgram } from "blockspression/src/ui/layout";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { programFromText } from "../src/cadfly/examples/read";

/**
 * Naming places in the workspace for a guide: the names are read, and a name
 * is turned into the rectangle where that place is laid out, including when
 * the place is hidden inside something that is folded.
 */

describe("the names of places in the workspace", () => {
  test("say a block, a block with what is in it, one field, or a script", () => {
    expect(parseEditorTarget("block:b3")).toEqual({ kind: TargetKind.Block, id: "b3" });
    expect(parseEditorTarget("group:b3")).toEqual({ kind: TargetKind.Group, id: "b3" });
    expect(parseEditorTarget("script:s1")).toEqual({ kind: TargetKind.Script, id: "s1" });
    expect(parseEditorTarget("field:b3.width")).toEqual({ kind: TargetKind.Field, id: "b3", param: "width" });
  });

  test("leave every other name to the page, and refuse a field with no parameter", () => {
    for (const name of ["palette", "build-button", "", "block:", "blocks:b3", "field:b3", "field:b3.", "field:.w"]) expect(parseEditorTarget(name), name).toBeUndefined();
  });
});

/** A program of a globals script that is folded and a build with a union that holds two boxes. */
function program(): Program {
  return programFromText([
    { collapsed: true, text: "set name=w value=4\nset name=h value=2" },
    { name: "build", text: "union name=both\n  box w=w d=3 h=h\n  box w=2 d=2 h=2" },
  ]);
}

/** The layout of a program, with every character a tenth of a meter wide. */
const laidOut = (p: Program) => layoutProgram(CAD_BLOCKS, p, { x: 0, y: 0, width: 20, measure: (text) => text.length * 0.1 });

describe("where a place is", () => {
  const p = program();
  const layout = laidOut(p);
  const union = findBlock(p, "b3")!.block;
  const inner = findBlock(p, "b4")!.block;
  const unionLaid = layout.blocks.find((b) => b.block.id === union.id)!;

  test("a block is its header, and a group is the block with everything in it", () => {
    const header = targetRect(layout, p, { kind: TargetKind.Block, id: union.id })!;
    const group = targetRect(layout, p, { kind: TargetKind.Group, id: union.id })!;
    expect(group).toEqual(unionLaid.bounds);
    // the header is only the row of words, so it is inside the union and much shorter than it with its two boxes
    expect(header.h).toBeLessThan(group.h / 2);
    expect(header.y).toBeGreaterThanOrEqual(group.y);
    expect(header.y + header.h).toBeLessThan(group.y + group.h);
  });

  test("a field is the chip that edits that parameter", () => {
    const innerLaid = layout.blocks.find((b) => b.block.id === inner.id)!;
    const chip = innerLaid.parts.find((x) => x.kind === PartKind.Field && x.param?.id === "w")!;
    expect(targetRect(layout, p, { kind: TargetKind.Field, id: inner.id, param: "w" })).toEqual(chip.rect);
    expect(targetRect(layout, p, { kind: TargetKind.Field, id: inner.id, param: "nothing" })).toBeUndefined();
  });

  test("a script is its whole frame", () => {
    expect(targetRect(layout, p, { kind: TargetKind.Script, id: "s2" })).toEqual(layout.scripts.find((s) => s.scriptId === "s2")!.frame);
  });

  test("a block in a folded script is the script's header, because that is all that shows of it", () => {
    expect(layout.blocks.some((b) => b.block.id === "b1")).toBe(false);
    expect(targetRect(layout, p, { kind: TargetKind.Block, id: "b1" })).toEqual(layout.scripts.find((s) => s.scriptId === "s1")!.header);
  });

  test("a block in a folded block is that block's header", () => {
    const folded = structuredClone(p);
    findBlock(folded, "b3")!.block.collapsed = true;
    const foldedLayout = laidOut(folded);
    expect(foldedLayout.blocks.some((b) => b.block.id === "b4")).toBe(false);
    const header = targetRect(foldedLayout, folded, { kind: TargetKind.Block, id: "b3" })!;
    expect(targetRect(foldedLayout, folded, { kind: TargetKind.Block, id: "b4" })).toEqual(header);
  });

  test("a block or script that is not in the program is nowhere", () => {
    expect(targetRect(layout, p, { kind: TargetKind.Block, id: "zz" })).toBeUndefined();
    expect(targetRect(layout, p, { kind: TargetKind.Script, id: "zz" })).toBeUndefined();
  });
});
