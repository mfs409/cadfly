import { describe, expect, test } from "vitest";
import { commandById } from "../src/cadfly/language/commands";
import { findBlock, createEmptyProgram } from "../src/cadfly/language/program";
import { DEFAULT_METRICS, type EditableScriptLayout, HitKind, PartKind, type Rect, type DropPoint, ScriptHeaderKind, type ScriptLayout, ScriptRole, acceptingPoints, blockOutline, fitText, hit, layoutProgram, nearestPoint, roundedPolygon, type Hit } from "../src/cadfly/ui/layout";
import type { Block, Point, Program } from "../src/cadfly/language/types";
import { oneScript, topBlocks } from "./helpers/script-helpers";
import { addScript, setScriptFold, takeBlock } from "../src/cadfly/language/edit";
import { UI_MODES, modeByName } from "../src/cadfly/language/modes";
import { blk, box, set, ids, columns, three } from "./helpers/blocks";

/** Blocks of these kinds with nothing inside them, for asking where blocks like them would drop. */
const ofKinds = (kinds: string[]): Block[] => kinds.map((k, i) => blk(`k${i}`, k));

/**
 * How blocks and scripts are laid out and hit-tested, where blocks would drop,
 * and the rounded outlines of blocks.
 */

/** The block a drop point is inside, or null if it is in a script */
const holderOf = (a: DropPoint): string | null => ("parentId" in a ? a.parentId : null);

const measure = (t: string) => t.length * 0.1;
const lay = (blocks: Block[], width = 8) => layoutProgram(oneScript(blocks), { x: 1, y: 2, width, measure });

const within = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x - 1e-9 && inner.y >= outer.y - 1e-9 && inner.x + inner.w <= outer.x + outer.w + 1e-9 && inner.y + inner.h <= outer.y + outer.h + 1e-9;

const m = DEFAULT_METRICS;

/**
 * What a script's header says, as one line: its name and inputs, then how many
 * blocks it has (or how many are folded away). A header with chips for the name
 * and inputs says it in them and in its text.
 */
const labelOf = (s: ScriptLayout): string => {
  if (s.kind !== ScriptHeaderKind.Editable) return s.text.text;
  const inputs = s.inputsChip.text === "( )" ? "" : s.inputsChip.text;
  return [s.nameChip.text + inputs, s.text.text].filter(Boolean).join(" · ");
};

/** The area inside a polygon (shoelace formula; positive whichever way round it goes) */
function polygonArea(points: Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

describe("one block", () => {
  const p: Block[] = [blk("b1", "box", { name: "plate", w: "40", d: "30", h: "5" })];

  test("its header is a word, then each label and field, in order, left to right", () => {
    const l = lay(p).blocks[0];
    // the caption (here "plate") is a line above the header, not part of it
    const fields = commandById("box")!.params.filter((param) => param.type.kind !== "caption");
    const given: Record<string, string> = { w: "40", d: "30", h: "5" };
    expect(l.parts.map((x) => [x.kind, x.text])).toEqual([
      ["caption", "plate"], // first, so Tab goes caption, then the fields
      ["fold", "−"], // every block starts with its fold button
      ["word", "box"],
      ...fields.flatMap((param) => [
        ["label", param.label],
        ["field", given[param.id] ?? param.default],
      ]),
      ["eye", "shown"], // every block that makes a shape ends with an eye
    ]);
    const header = l.parts.filter((x) => x.kind !== "caption");
    const xs = header.map((x) => x.rect.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(l.rows).toHaveLength(1);
    expect(l.bounds.x).toBe(1);
    expect(l.bounds.y).toBe(2);
    expect(l.rows[0].y).toBeCloseTo(2 + m.captionH); // the header starts under the caption
    header.forEach((x) => expect(within(x.rect, l.rows[0])).toBe(true));
    const caption = l.parts.find((x) => x.kind === PartKind.Caption)!;
    expect(caption.rect.y).toBe(2);
    expect(caption.param!.id).toBe("name");
  });

  test("a block with no caption takes no extra room: no caption line, nothing added to the header, and its word opens the caption", () => {
    const l = lay([blk("b1", "box", { name: "", w: "40", d: "30", h: "5" })]).blocks[0];
    expect(l.parts.map((x) => x.kind)).toEqual(["fold", "word", "label", "field", "label", "field", "label", "field", "label", "field", "label", "field", "label", "field", "eye"]);
    expect(l.parts.find((x) => x.kind === PartKind.Word)!.captionParam!.id).toBe("name"); // the word is the way to add one
    expect(l.rows[0].y).toBe(2); // nothing above it
    expect(l.bounds.h).toBeCloseTo(m.rowH);
    // the header is no wider than the same block would be with no caption field at all
    const widest = Math.max(...l.parts.map((x) => x.rect.x + x.rect.w));
    expect(widest).toBeLessThan(l.rows[0].x + l.rows[0].w);
  });

  test("a caption of only spaces is no caption: no blank line", () => {
    const l = lay([blk("b1", "box", { name: "   ", w: "4", d: "4", h: "4" })]).blocks[0];
    expect(l.parts.some((x) => x.kind === PartKind.Caption)).toBe(false);
    expect(l.bounds.h).toBeCloseTo(m.rowH);
    expect(l.parts.find((x) => x.kind === PartKind.Word)!.captionParam!.id).toBe("name");
  });

  test("a block with no caption field (set, move) has no caption line, and its word opens nothing", () => {
    const move = lay([blk("b1", "transform", {}, [])]).blocks[0];
    expect(move.parts.some((x) => x.kind === PartKind.Caption)).toBe(false);
    expect(move.parts.find((x) => x.kind === PartKind.Word)!.captionParam).toBeUndefined();
    expect(lay([blk("b1", "set", { name: "w", value: "4" })]).blocks[0].parts.find((x) => x.kind === PartKind.Word)!.captionParam).toBeUndefined();
  });

  test("tapping a label opens it for editing, and the block's word does not", () => {
    const named = lay(p);
    const cap = named.blocks[0].parts.find((x) => x.kind === PartKind.Caption)!;
    expect(hit(named, cap.rect.x + 0.05, cap.rect.y + cap.rect.h / 2)).toMatchObject({ kind: HitKind.Field, blockId: "b1" });
    const bare = lay([blk("b1", "box", { name: "" })]);
    const word = bare.blocks[0].parts.find((x) => x.kind === PartKind.Word)!;
    expect(hit(bare, word.rect.x + word.rect.w / 2, word.rect.y + word.rect.h / 2)).toEqual({ kind: HitKind.Block, blockId: "b1" });
  });

  test("a field is wide enough for what it holds, and no narrower than the minimum", () => {
    const l = lay([blk("b1", "box", { w: "a-very-long-expression", d: "1" })]).blocks[0];
    const [w, d] = l.parts.filter((x) => x.kind === PartKind.Field);
    expect(w.rect.w).toBeCloseTo(measure("a-very-long-expression") + 2 * m.chipPad);
    expect(d.rect.w).toBe(m.minChipW);
  });

  test("a long header wraps onto more rows, and every part stays inside its row", () => {
    const l = lay([blk("b1", "box", { name: "", w: "40", d: "30", h: "5" })], 3.2).blocks[0];
    expect(l.rows.length).toBeGreaterThan(1);
    expect(l.bounds.h).toBeCloseTo(l.rows.length * m.rowH);
    const rowOf = (part: { rect: Rect }) => l.rows.findIndex((r) => within(part.rect, r));
    l.parts.forEach((part) => expect(rowOf(part)).toBeGreaterThanOrEqual(0));
    // parts are in non-decreasing rows
    const rows = l.parts.map(rowOf);
    expect(rows).toEqual([...rows].sort((a, b) => a - b));
    l.rows.forEach((r) => expect(r.x + r.w).toBeLessThanOrEqual(1 + 3.2 + 1e-9));
  });

  test("a label never gets separated from its field, however narrow the block", () => {
    for (const width of [1.6, 2.2, 3.2, 4.5]) {
      const l = lay([blk("b1", "box", { name: "plate", w: "40", d: "30", h: "5" })], width).blocks[0];
      l.parts.forEach((part, i) => {
        if (part.kind !== "label") return;
        const field = l.parts[i + 1];
        expect(field.kind, `width ${width}`).toBe("field");
        expect(field.rect.y + field.rect.h / 2, `width ${width}`).toBeCloseTo(part.rect.y + part.rect.h / 2);
      });
    }
  });

  test("a flag shows a tick only when set", () => {
    const off = lay([blk("b1", "extrude", {}, [blk("b2", "circle", { hole: false })])]).blocks[1];
    const on = lay([blk("b1", "extrude", {}, [blk("b2", "circle", { hole: true })])]).blocks[1];
    expect(off.parts.find((x) => x.kind === PartKind.Flag)!.text).toBe("");
    expect(on.parts.find((x) => x.kind === PartKind.Flag)!.text).toBe("✓");
  });
});

describe("blocks in a list", () => {
  const p: Block[] = [blk("b1", "box"), blk("b2", "sphere"), blk("b3", "cylinder")];

  test("each sits right under the one before, with the same left edge", () => {
    const { blocks } = lay(p);
    expect(blocks.map((b) => b.bounds.x)).toEqual([1, 1, 1]);
    expect(blocks[1].bounds.y).toBeCloseTo(blocks[0].bounds.y + blocks[0].bounds.h);
    expect(blocks[2].bounds.y).toBeCloseTo(blocks[1].bounds.y + blocks[1].bounds.h);
  });

  test("there is a drop point before the first block, between blocks, and after the last", () => {
    const l = lay(p);
    expect(l.dropPoints.map((a) => [holderOf(a), a.index])).toEqual([[null, 0], [null, 1], [null, 2], [null, 3]]);
    expect(l.dropPoints[0]).toMatchObject({ x: 1, y: 2 });
    expect(l.dropPoints[1].y).toBeCloseTo(l.blocks[1].bounds.y);
    expect(l.bottom).toBeCloseTo(l.dropPoints[3].y + DEFAULT_METRICS.framePad); // the script's frame reaches a little below the last block
  });

  test("an empty program still has one drop point", () => {
    const l = lay([]);
    expect(l.dropPoints).toEqual([{ scriptId: "s1", index: 0, x: 1, y: 2 }]);
    expect(l.bottom).toBe(2);
  });
});

describe("a block with blocks inside", () => {
  const p: Block[] = [blk("b1", "extrude", { name: "plate" }, [blk("b2", "rectangle"), blk("b3", "circle")]), blk("b4", "box")];

  test("what is inside is indented, under the header, and the block frames it", () => {
    const l = lay(p);
    const [ext, rect, circ, box] = l.blocks;
    expect(rect.bounds.x).toBeCloseTo(1 + m.indent);
    expect(rect.bounds.y).toBeCloseTo(ext.rows[0].y + ext.rows.length * m.rowH);
    expect(circ.bounds.y).toBeCloseTo(rect.bounds.y + rect.bounds.h);
    expect(ext.spine).toBeDefined();
    expect(ext.footer!.y).toBeCloseTo(circ.bounds.y + circ.bounds.h);
    expect(within(rect.bounds, ext.bounds)).toBe(true);
    expect(within(circ.bounds, ext.bounds)).toBe(true);
    // the next block starts under the footer
    expect(box.bounds.y).toBeCloseTo(ext.footer!.y + ext.footer!.h);
    expect(ext.bounds.y + ext.bounds.h).toBeCloseTo(box.bounds.y);
  });

  test("the frame is as wide as the widest thing inside", () => {
    const wide = lay([blk("b1", "extrude", {}, [blk("b2", "rectangle", { u: "123456789012345678901234567890" })])], 12);
    const [ext, rect] = wide.blocks;
    expect(ext.bounds.w).toBeGreaterThanOrEqual(rect.bounds.x + rect.bounds.w - ext.bounds.x - 1e-9);
    expect(ext.footer!.w).toBeCloseTo(ext.bounds.w);
  });

  test("an empty one shows a gap to drop into, and a drop point inside it", () => {
    const l = lay([blk("b1", "extrude")]);
    const ext = l.blocks[0];
    expect(ext.empty).toBeDefined();
    expect(ext.empty!.h).toBe(m.emptyH);
    const inside = l.dropPoints.filter((a) => holderOf(a) === "b1");
    expect(inside).toEqual([{ parentId: "b1", index: 0, x: 1 + m.indent, y: 2 + m.rowH }]);
  });

  test("drop points inside name the block that holds them", () => {
    const l = lay(p);
    expect(l.dropPoints.filter((a) => holderOf(a) === "b1").map((a) => a.index)).toEqual([0, 1, 2]);
    expect(l.dropPoints.filter((a) => holderOf(a) === null).map((a) => a.index)).toEqual([0, 1, 2]);
  });
});

describe("where a dragged script may go", () => {
  const p: Block[] = [blk("b1", "extrude", {}, [blk("b2", "rectangle")]), blk("b3", "box"), blk("b4", "extrude")];

  test("a solid goes at the top level only; a flat shape goes there or into an extrude", () => {
    const l = lay(p);
    const top = acceptingPoints(l, oneScript(p), ofKinds(["box"]));
    expect(top.every((a) => holderOf(a) === null)).toBe(true);
    expect(top).toHaveLength(4);
    const piece = acceptingPoints(l, oneScript(p), ofKinds(["circle"]));
    expect(piece.every((a) => holderOf(a) === null || holderOf(a) === "b1" || holderOf(a) === "b4")).toBe(true);
    expect(piece).toHaveLength(7); // the four places at the top, and before and after the rectangle, and into the empty extrude
  });

  test("a script goes where all of its blocks are allowed", () => {
    const l = lay(p);
    expect(acceptingPoints(l, oneScript(p), ofKinds(["rectangle", "box"]))).toHaveLength(4); // only the top takes a box
    expect(acceptingPoints(l, oneScript(p), ofKinds(["rectangle", "circle"]))).toHaveLength(7);
  });

  test("the nearest drop point wins, within a range", () => {
    const l = lay(p);
    const all = acceptingPoints(l, oneScript(p), ofKinds(["box"]));
    expect(nearestPoint(all, 1.1, 2.1, 1)).toEqual(all[0]);
    const last = all[all.length - 1];
    expect(nearestPoint(all, last.x + 0.1, last.y - 0.1, 1)).toEqual(last);
    expect(nearestPoint(all, 50, 50, 1)).toBeUndefined();
  });
});

describe("what is under a pointer", () => {
  const p: Block[] = [blk("b1", "extrude", { name: "plate" }, [blk("b2", "circle", { hole: true })]), blk("b3", "box", { name: "b" })];
  const l = lay(p);
  const center = (r: Rect) => [r.x + r.w / 2, r.y + r.h / 2] as const;

  test("a field gives the field", () => {
    const field = l.blocks[0].parts.find((x) => x.kind === PartKind.Field && x.param?.id === "height")!;
    const h = hit(l, ...center(field.rect));
    expect(h).toMatchObject({ kind: HitKind.Field, blockId: "b1" });
    expect((h as { param: { id: string } }).param.id).toBe("height");
  });

  test("a flag gives the flag", () => {
    const flag = l.blocks[1].parts.find((x) => x.kind === PartKind.Flag)!;
    expect(hit(l, ...center(flag.rect))).toMatchObject({ kind: HitKind.Flag, blockId: "b2" });
  });

  test("the word, the frame and the footer give the block", () => {
    const word0 = l.blocks[0].parts.find((x) => x.kind === PartKind.Word)!;
    expect(hit(l, ...center(word0.rect))).toEqual({ kind: HitKind.Block, blockId: "b1" });
    expect(hit(l, ...center(l.blocks[0].spine!))).toEqual({ kind: HitKind.Block, blockId: "b1" });
    expect(hit(l, ...center(l.blocks[0].footer!))).toEqual({ kind: HitKind.Block, blockId: "b1" });
    // a block inside another is found as itself
    const word = l.blocks[1].parts.find((x) => x.kind === PartKind.Word)!.rect;
    expect(hit(l, ...center(word))).toEqual({ kind: HitKind.Block, blockId: "b2" });
  });

  test("empty space gives nothing", () => {
    expect(hit(l, 0, 0)).toBeUndefined();
    expect(hit(l, 1 + 7.9, 2 + 0.2)).toBeUndefined();
    expect(findBlock(oneScript(p), "b3")).toBeDefined();
  });
});

describe("holders of shapes", () => {
  const tree: Block[] = [
    blk("b1", "subtract", { name: "cut" }, [
      blk("b2", "set", { name: "r", value: "3" }),
      blk("b3", "box", { name: "block" }),
      blk("b4", "transform", {}, [blk("b5", "cylinder", { name: "pin" })]),
    ]),
  ];

  test("the first shape inside a subtract (not a set) is labeled as the base", () => {
    const l = lay(tree);
    const labeled = l.blocks.filter((b) => b.parts.some((p) => p.kind === PartKind.Label && p.text === "base:")).map((b) => b.block.id);
    expect(labeled).toEqual(["b3"]);
    const base = l.blocks.find((b) => b.block.id === "b3")!;
    const header = base.parts.filter((p) => p.kind !== "caption" && p.kind !== "fold");
    expect(header[0]).toMatchObject({ kind: PartKind.Label, text: "base:" });
    expect(header[1]).toMatchObject({ kind: PartKind.Word, text: "box" });
  });

  test("other holders have no base, and nesting goes as deep as the blocks do", () => {
    const l = lay([blk("b1", "transform", {}, [blk("b2", "transform", {}, [blk("b3", "transform", {}, [blk("b4", "box")])])])]);
    const lefts = l.blocks.map((b) => b.bounds.x);
    expect(lefts[0]).toBe(1);
    expect(lefts.every((x, i) => i === 0 || x > lefts[i - 1])).toBe(true); // each is further in than the one that holds it
    expect(l.blocks.some((b) => b.parts.some((p) => p.text === "base:"))).toBe(false);
  });

  test("shapes can be dropped inside a holder, and the parts of a block cannot", () => {
    const l = lay([blk("b1", "transform", {}, [])]);
    expect(acceptingPoints(l, oneScript([blk("b1", "transform", {}, [])]), ofKinds(["box", "transform", "set"])).length).toBeGreaterThan(0);
    expect(acceptingPoints(l, oneScript([blk("b1", "transform", {}, [])]), ofKinds(["point"])).every((a) => holderOf(a) !== "b1")).toBe(true);
  });
});

describe("folding a block", () => {
  const open: Block[] = [
    blk("b1", "transform", { x: "1" }, [blk("b2", "box"), blk("b3", "sphere")]),
    blk("b4", "box"),
  ];
  const folded = (id = "b1"): Block[] => open.map((b) => (b.id === id ? { ...b, collapsed: true } : b));

  test("every block starts with a - button (+ when it is folded)", () => {
    const l = lay(open);
    for (const b of l.blocks) expect(b.parts[0], b.block.id).toMatchObject({ kind: PartKind.Fold, text: "−" });
    expect(l.blocks[0].parts[0].param).toBeUndefined();
    expect(lay(folded()).blocks[0].parts[0]).toMatchObject({ kind: PartKind.Fold, text: "+" });
    expect(lay(folded("b4")).blocks.find((b) => b.block.id === "b4")!.parts[0]).toMatchObject({ kind: PartKind.Fold, text: "+" });
  });

  test("tapping the button gives a fold hit, before anything else under it", () => {
    const l = lay(open);
    for (const b of l.blocks) {
      const r = b.parts[0].rect;
      expect(hit(l, r.x + r.w / 2, r.y + r.h / 2)).toEqual({ kind: HitKind.BlockFold, blockId: b.block.id });
    }
  });

  test("a folded block is only its button: no word, no fields, no switches, and what was inside is gone from the layout", () => {
    const l = lay(folded());
    expect(l.blocks.map((b) => b.block.id)).toEqual(["b1", "b4"]);
    const b1 = l.blocks[0];
    expect(b1.parts.map((p) => p.kind)).toEqual(["fold"]);
    expect(b1.spine).toBeUndefined();
    expect(b1.footer).toBeUndefined();
    expect(b1.empty).toBeUndefined();
    // a small square, and the next block follows it directly
    expect(b1.bounds.w).toBeLessThan(0.8);
    expect(b1.bounds.h).toBeCloseTo(m.rowH);
    expect(l.blocks[1].bounds.y).toBeCloseTo(b1.bounds.y + b1.bounds.h);
  });

  test("a folded plain block is a button too, and a caption does not show while it is folded", () => {
    const l = lay([{ ...blk("b1", "box", { name: "plate", w: "40" }), collapsed: true }]).blocks[0];
    expect(l.parts.map((p) => p.kind)).toEqual(["fold"]);
    expect(l.bounds.h).toBeCloseTo(m.rowH);
  });

  test("nothing can be dropped inside a folded block, but the places above and below it remain", () => {
    const l = lay(folded());
    expect(l.dropPoints.filter((a) => holderOf(a) === "b1")).toEqual([]);
    expect(l.dropPoints.filter((a) => holderOf(a) === null)).toHaveLength(3);
  });

  test("a folded block is a plain rounded box: one rectangle, with no notch", () => {
    expect(blockOutline(lay(folded()).blocks[0], 0)).toBeUndefined(); // no notch to draw: the editor draws a plain rounded box
  });
});

describe("rounding a polygon", () => {
  const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];

  test("a radius of zero gives the corners back", () => {
    expect(roundedPolygon(square, 0)).toEqual(square);
  });

  test("rounding cuts the corners, so the area shrinks a little, and the points stay inside the square", () => {
    const rounded = roundedPolygon(square, 1);
    expect(rounded.length).toBeGreaterThan(square.length);
    expect(polygonArea(rounded)).toBeLessThan(100);
    expect(polygonArea(rounded)).toBeGreaterThan(95);
    for (const p of rounded) expect(p.x >= 0 && p.x <= 10 && p.y >= 0 && p.y <= 10).toBe(true);
  });

  test("a radius bigger than the edges allow is cut back to fit", () => {
    const rounded = roundedPolygon(square, 100);
    for (const p of rounded) expect(p.x >= 0 && p.x <= 10 && p.y >= 0 && p.y <= 10).toBe(true);
  });
});

describe("the outline of a block that holds others", () => {
  const program: Block[] = [blk("b1", "repeat", { times: "3", counter: "i" }, [blk("b2", "box", { name: "a" }), blk("b3", "box", { name: "b" })])];

  test("a block with nothing to hold has no outline", () => {
    expect(blockOutline(lay([blk("b1", "box")]).blocks[0])).toBeUndefined();
  });

  test("it is one polygon that covers the header, the left bar and the bottom bar and nothing of the gap", () => {
    const l = lay(program).blocks[0];
    const sharp = blockOutline(l, 0)!;
    expect(sharp).toHaveLength(8); // a C: eight corners
    const area = l.rows.reduce((s, r) => s + r.w * r.h, 0) + l.spine!.w * l.spine!.h + l.footer!.w * l.footer!.h;
    expect(polygonArea(sharp)).toBeCloseTo(area, 6);
    // the gap to the right of the bar is outside
    expect(polygonArea(sharp)).toBeLessThan(l.bounds.w * l.bounds.h);
  });

  test("the rounded outline stays inside the block's bounds", () => {
    const l = lay(program).blocks[0];
    const b = l.bounds;
    for (const p of blockOutline(l, 0.1)!) {
      expect(p.x).toBeGreaterThanOrEqual(b.x - 1e-9);
      expect(p.x).toBeLessThanOrEqual(b.x + b.w + 1e-9);
      expect(p.y).toBeGreaterThanOrEqual(b.y - 1e-9);
      expect(p.y).toBeLessThanOrEqual(b.y + b.h + 1e-9);
    }
  });

  test("a wrapped header (several rows) is still one rectangle at the top of the C", () => {
    const wide = blk("b1", "repeat", { times: "a-very-long-expression-to-make-the-header-wrap-onto-more-rows-than-one", counter: "i" }, [blk("b2", "box")]);
    const l = lay([wide], 3).blocks[0];
    expect(l.rows.length).toBeGreaterThan(1);
    expect(blockOutline(l, 0)).toHaveLength(8);
  });

  test("an empty block that holds others is a C with an empty slot", () => {
    const l = lay([blk("b1", "transform", {}, [])]).blocks[0];
    expect(l.empty).toBeDefined();
    expect(blockOutline(l, 0)).toHaveLength(8);
  });
});

describe("the layout of scripts", () => {
  const lay = (p: Program, width = 8) => layoutProgram(p, { x: 1, y: 2, width, measure: (t) => t.length * 0.1 });

  test("expanded scripts go one under another, in order, from the workspace corner", () => {
    const l = lay(three());
    const at = (id: string) => l.blocks.find((b) => b.block.id === id)!.bounds;
    expect([at("a1").x, at("a1").y]).toEqual([1, 2]);
    expect(at("a2").y).toBeCloseTo(at("a1").y + at("a1").h); // the rest of a script follows it down
    for (const id of ["b1", "c1", "c2"]) expect(at(id).x).toBe(1);
    expect(at("b1").y).toBeGreaterThan(at("a2").y + at("a2").h);
    expect(at("c1").y).toBeGreaterThan(at("b1").y + at("b1").h);
  });

  test("a script's own place plays no part in where it goes", () => {
    const placed = three().map((s, i) => ({ ...s, at: { x: 7 * i, y: 3 - i } }));
    const where = (p: Program) => lay(p).blocks.map((b) => [b.block.id, b.bounds.x, b.bounds.y]);
    expect(where(placed)).toEqual(where(three()));
  });

  test("a script with no place goes below the script before it, and the first is at the corner", () => {
    const l = lay([{ id: "s1", name: "build", blocks: [box("a")] }, { id: "s2", name: "f", blocks: [box("b")] }, { id: "s3", name: "g", blocks: [box("c"), box("d")] }]);
    const at = (id: string) => l.blocks.find((b) => b.block.id === id)!.bounds;
    expect([at("a").x, at("a").y]).toEqual([1, 2]);
    expect(at("b").x).toBe(1);
    expect(at("b").y).toBeGreaterThan(at("a").y + at("a").h); // below, with room for its header
    expect(at("c").y).toBeGreaterThan(at("b").y + at("b").h);
    // nothing overlaps: each header is below the script above it
    for (let i = 1; i < l.scripts.length; i++) expect(l.scripts[i].header.y).toBeGreaterThanOrEqual(i === 1 ? at("a").y + at("a").h : at("b").y + at("b").h);
  });

  test("a script with no place goes below an empty script before it, not on top of it", () => {
    const l = lay(addScript(createEmptyProgram(), "f"));
    expect(l.scripts[1].header.y).toBeGreaterThan(l.scripts[0].header.y + l.scripts[0].header.h);
    expect(l.dropPoints[1].y).toBeGreaterThan(l.dropPoints[0].y + 0.3); // and its drop point is not the build's
  });

  test("a program with several scripts gives each a header that names it; a program of just build has one only for several blocks", () => {
    const l = lay(three());
    expect(l.scripts.map((s) => [s.scriptId, labelOf(s), s.firstId, s.collapsed])).toEqual([
      ["s1", "build · 2 blocks", "a1", false],
      ["s2", "b", "b1", false],
      ["s3", "c(w) · 2 blocks", "c1", false],
    ]);
    const a = l.scripts[0];
    expect(a.header.y + a.header.h).toBeLessThanOrEqual(2); // above the first block
    expect(a.button!.x).toBe(1);
    expect(l.scripts[1].button).toBeDefined(); // a script of one block has the button too, so the names line up
    expect(l.scripts[1].button!.x).toBe(a.button!.x);
    expect(l.scripts[1].canFold).toBe(true);
    expect(lay(oneScript([box("x")])).scripts).toEqual([]);
    expect(lay(oneScript([box("x"), box("y")])).scripts.map(labelOf)).toEqual(["2 blocks"]);
    expect(lay(createEmptyProgram()).scripts).toEqual([]);
  });

  test("a global script's header says global, and an empty function still has a header", () => {
    const l = lay([{ id: "s1", blocks: [set("g")] }, ...oneScript([box("a")]), { id: "s2", name: "empty", blocks: [] }]);
    expect(l.scripts.map((s) => [labelOf(s), s.firstId])).toEqual([["global", "g"], ["build", "a"], ["empty", undefined]]);
  });

  test("the points where blocks can be dropped say which script they are in: above it, between its blocks, at its end", () => {
    const l = lay(three());
    const top = l.dropPoints.filter((a) => "scriptId" in a);
    expect(top.map((a) => [a.scriptId, a.index])).toEqual([["s1", 0], ["s1", 1], ["s1", 2], ["s2", 0], ["s2", 1], ["s3", 0], ["s3", 1], ["s3", 2]]);
    const aboveA = top.find((a) => a.scriptId === "s1" && a.index === 0)!;
    const endOfA = top.find((a) => a.scriptId === "s1" && a.index === 2)!;
    expect(endOfA.y).toBeGreaterThan(aboveA.y);
    expect(aboveA).toMatchObject({ x: 1, y: 2 });
    const aboveC = top.find((a) => a.scriptId === "s3" && a.index === 0)!;
    expect(aboveC.x).toBe(1);
    expect(aboveC.y).toBeGreaterThan(top.find((a) => a.scriptId === "s2" && a.index === 1)!.y);
  });

  test("an empty script has one point, so blocks can be dropped into it", () => {
    expect(lay(createEmptyProgram()).dropPoints).toEqual([{ scriptId: "s1", index: 0, x: 1, y: 2 }]);
    expect(lay([]).dropPoints).toEqual([]); // no scripts at all, nowhere to drop
  });

  test("points inside a holder name the holder, not a script", () => {
    const p: Program = [{ id: "s1", name: "build", blocks: [box("a")] }, { id: "s2", name: "f", at: { x: 0, y: 3 }, blocks: [blk("m", "transform", {}, { inner: [box("c")] })] }];
    const inside = lay(p).dropPoints.filter((a) => "parentId" in a && a.parentId === "m");
    expect(inside.map((a) => [Object.keys(a).includes("script"), a.index])).toEqual([[false, 0], [false, 1]]);
  });

  test("a global script takes only set blocks, and build and functions take any block that is not a part of another", () => {
    const p: Program = [{ id: "g1", blocks: [set("g")] }, ...three()];
    const l = lay(p);
    const scriptsFor = (kinds: string[]) => [...new Set(acceptingPoints(l, p, ofKinds(kinds)).flatMap((a) => ("scriptId" in a ? [a.scriptId] : [])))];
    expect(scriptsFor(["box"])).toEqual(["s1", "s2", "s3"]); // not the global script, g1
    expect(scriptsFor(["set"])).toEqual(["g1", "s1", "s2", "s3"]);
    expect(scriptsFor(["point"])).toEqual([]);
    expect(scriptsFor(["set", "box"])).toEqual(["s1", "s2", "s3"]);
  });

  test("a folded script shows none of its blocks, only its header and a strip, and offers one place to drop: its end, at the strip", () => {
    const l = lay(setScriptFold(three(), "s1", true));
    expect(l.blocks.map((b) => b.block.id)).toEqual(["b1", "c1", "c2"]); // a1 and a2 are both hidden
    const a = l.scripts[0];
    expect(a.collapsed).toBe(true);
    expect(a.strip).toBeDefined();
    expect(labelOf(a)).toBe("build · 2 blocks");
    const mine = l.dropPoints.filter((x) => "scriptId" in x && x.scriptId === "s1");
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ index: 2, x: a.strip!.x, y: a.strip!.y }); // after its two hidden blocks, where the strip is
    expect(l.dropPoints.filter((x) => "scriptId" in x && x.scriptId === "s2")).toHaveLength(2); // the others are as they were
  });

  test("a script of one block folds too, and says how many blocks it hides", () => {
    const l = lay(setScriptFold(three(), "s2", true));
    const b = l.scripts[1];
    expect(l.blocks.map((x) => x.block.id)).not.toContain("b1");
    expect([b.collapsed, labelOf(b), b.strip !== undefined]).toEqual([true, "b · 1 block", true]);
  });

  test("a script folded away leaves a header and its strip, below which the next script starts", () => {
    // no script has a place of its own here, so each goes below the one before
    const stacked: Program = [{ id: "s1", name: "build", blocks: [box("a1"), box("a2")] }, { id: "s2", name: "f", blocks: [box("b1")] }];
    const open = lay(stacked);
    const folded = lay(setScriptFold(stacked, "s1", true));
    expect(folded.scripts[1].header.y).toBeLessThan(open.scripts[1].header.y); // the space the blocks took is given back
    expect(folded.scripts[1].header.y).toBeGreaterThanOrEqual(folded.scripts[0].strip!.y + folded.scripts[0].strip!.h);
  });

  test("a script with no header is never folded, so a lone script cannot disappear", () => {
    const l = lay(setScriptFold(oneScript([box("x")]), "s1", true));
    expect(l.blocks.map((b) => b.block.id)).toEqual(["x"]);
    expect(l.scripts).toEqual([]);
  });

  test("the button of an empty script is there but does nothing", () => {
    const l = lay([...oneScript([box("a")]), { id: "s2", name: "empty", blocks: [] }]);
    const e = l.scripts[1];
    expect([e.button !== undefined, e.canFold]).toEqual([true, false]);
    const mid = (r: { x: number; y: number; w: number; h: number }) => [r.x + r.w / 2, r.y + r.h / 2] as const;
    expect(hit(l, ...mid(e.button!))).toEqual({ kind: HitKind.ScriptHeader, scriptId: "s2" } as Hit);
  });

  test("the script's button, its header and its strip are what is under a pointer there: the strip unfolds the script", () => {
    const folded = lay(setScriptFold(three(), "s1", true));
    const a = folded.scripts[0];
    const mid = (r: { x: number; y: number; w: number; h: number }) => [r.x + r.w / 2, r.y + r.h / 2] as const;
    expect(hit(folded, ...mid(a.button!))).toEqual({ kind: HitKind.ScriptFold, scriptId: "s1" });
    expect(hit(folded, a.header.x + a.header.w - 0.05, a.header.y + a.header.h / 2)).toEqual({ kind: HitKind.ScriptHeader, scriptId: "s1" });
    expect(hit(folded, ...mid(a.strip!))).toEqual({ kind: HitKind.ScriptFold, scriptId: "s1" } as Hit);
    const open = lay(three());
    expect(hit(open, ...mid(open.scripts[2].button!))).toEqual({ kind: HitKind.ScriptFold, scriptId: "s3" });
  });

  test("the lowest thing sets how far the workspace scrolls", () => {
    const l = lay(three());
    const lowest = Math.max(...l.blocks.map((b) => b.bounds.y + b.bounds.h));
    expect(l.bottom).toBeGreaterThanOrEqual(lowest); // the last block of the last script
    expect(lowest).toBe(Math.max(...["c1", "c2"].map((id) => l.blocks.find((b) => b.block.id === id)!.bounds.y + l.blocks.find((b) => b.block.id === id)!.bounds.h)));
  });

});

describe("asking again which drop points take some blocks (as a drag does at every movement)", () => {
  const measure = (t: string) => t.length * 0.1;
  const lay = (p: Program) => layoutProgram(p, { x: 0, y: 0, width: 8, measure });

  test("the answer is the same each time for the same program", () => {
    const p = three();
    const l = lay(p);
    const first = acceptingPoints(l, p, ofKinds(["box"]));
    expect(first.length).toBeGreaterThan(0);
    for (let i = 0; i < 3; i++) expect(acceptingPoints(l, p, ofKinds(["box"]))).toEqual(first);
    // and a different set of kinds is not confused with it: a global script takes only set blocks
    expect(acceptingPoints(l, [{ id: "s1", blocks: [set("g")] }], ofKinds(["box"]))).toEqual([]);
  });

  test("another program is worked out afresh, even when its ids are the same", () => {
    const holder = (kind: string): Program => oneScript([blk("h", kind, {}, [])]);
    const withUnion = holder("union");
    const withBox = holder("box"); // a box holds nothing, so nothing can go inside it
    const inside = (p: Program) => acceptingPoints(lay(p), p, ofKinds(["box"])).filter((a) => "parentId" in a);
    expect(inside(withUnion)).toHaveLength(1);
    expect(inside(withBox)).toHaveLength(0);
    // asking about the first again still gives its own answer
    expect(inside(withUnion)).toHaveLength(1);
  });
});

describe("the flow of scripts: folded ones share a row while they fit", () => {
  const lay = (p: Program, width = 8) => layoutProgram(p, { x: 1, y: 2, width, measure: (t) => t.length * 0.1 });
  /** Scripts n1, n2, ... of one block each, with the ones at the numbered places folded */
  const named = (count: number, foldedAt: number[]): Program => {
    const program: Program = Array.from({ length: count }, (_, i) => ({ id: `s${i + 1}`, name: `n${i + 1}`, blocks: [box(`b${i + 1}`)] }));
    return foldedAt.reduce((p, i) => setScriptFold(p, `s${i + 1}`, true), program);
  };
  /** The rows the scripts are in, as lists of script ids, by the y of their headers */
  const rowsOf = (l: ReturnType<typeof lay>) => {
    const rows = new Map<number, string[]>();
    for (const s of l.scripts) rows.set(+s.header.y.toFixed(4), [...(rows.get(+s.header.y.toFixed(4)) ?? []), s.scriptId]);
    return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, ids]) => ids);
  };
  const right = (r: Rect) => r.x + r.w;

  test("folded scripts that fit side by side share a row, left to right in order", () => {
    const l = lay(named(2, [0, 1]));
    expect(rowsOf(l)).toEqual([["s1", "s2"]]);
    for (let i = 1; i < 2; i++) expect(l.scripts[i].frame.x).toBeGreaterThanOrEqual(right(l.scripts[i - 1].frame) + DEFAULT_METRICS.scriptGap - 1e-9);
  });

  test("a folded script that would overflow the row starts a new one, and the rest follow it", () => {
    const l = lay(named(6, [0, 1, 2, 3, 4, 5]));
    const rows = rowsOf(l);
    expect(rows.flat()).toEqual(["s1", "s2", "s3", "s4", "s5", "s6"]);
    expect(rows.length).toBeGreaterThan(1);
    for (const s of l.scripts) expect(right(s.frame)).toBeLessThanOrEqual(1 + 8 + 1e-9); // no frame goes past the room
  });

  test("a wider room fits more in a row, and a narrower one fewer", () => {
    const perRow = (width: number) => rowsOf(lay(named(6, [0, 1, 2, 3, 4, 5]), width))[0].length;
    expect(perRow(14)).toBeGreaterThan(perRow(8));
    expect(perRow(8)).toBeGreaterThan(perRow(4));
  });

  test("an expanded script has a row to itself, and folded scripts after it start a new row", () => {
    const l = lay(named(5, [0, 1, 3, 4]));
    expect(rowsOf(l)).toEqual([["s1", "s2"], ["s3"], ["s4", "s5"]]);
  });

  test("a folded script after an expanded one does not join it, and one before an expanded one does not wait for it", () => {
    expect(rowsOf(lay(named(2, [1])))).toEqual([["s1"], ["s2"]]);
    expect(rowsOf(lay(named(2, [0])))).toEqual([["s1"], ["s2"]]);
  });

  test("a folded script too wide for any row still gets a row, and nothing is lost", () => {
    const l = lay(named(3, [0, 1, 2]), 1);
    expect(rowsOf(l)).toEqual([["s1"], ["s2"], ["s3"]]);
  });

  test("a row starts below the lowest frame of the one before it, and frames in a row never touch", () => {
    const l = lay(named(5, [0, 1, 2, 3, 4]));
    const rows = rowsOf(l);
    expect(rows.length).toBeGreaterThan(1);
    expect(rows[0].length).toBeGreaterThan(1);
    const frames = (ids: string[]) => l.scripts.filter((s) => ids.includes(s.scriptId)).map((s) => s.frame);
    for (let i = 1; i < rows.length; i++) {
      const above = Math.max(...frames(rows[i - 1]).map((f) => f.y + f.h));
      expect(Math.min(...frames(rows[i]).map((f) => f.y))).toBeGreaterThanOrEqual(above + DEFAULT_METRICS.scriptGap - 1e-9);
    }
  });

  test("unfolding a script in the middle of a row moves it to a row of its own, and the ones after it down", () => {
    const folded = lay(named(3, [0, 1, 2]), 14);
    const opened = lay(setScriptFold(named(3, [0, 1, 2]), "s2", false), 14);
    expect(rowsOf(folded)).toEqual([["s1", "s2", "s3"]]);
    expect(rowsOf(opened)).toEqual([["s1"], ["s2"], ["s3"]]);
    expect(opened.scripts[2].header.y).toBeGreaterThan(folded.scripts[2].header.y);
  });

  test("the first script's blocks start at the workspace corner, folded or not", () => {
    expect(lay(named(2, [0, 1])).scripts[0].header.x).toBe(1);
    expect(lay(named(2, [])).blocks[0].bounds).toMatchObject({ x: 1, y: 2 });
  });
});

describe("the frame around a script", () => {
  const lay = (p: Program, width = 8) => layoutProgram(p, { x: 1, y: 2, width, measure: (t) => t.length * 0.1 });
  const pad = DEFAULT_METRICS.framePad;
  /** A script's own blocks: the ones its drop points say are at the top of it */
  const blocksOf = (l: ReturnType<typeof lay>, program: Program, scriptId: string) => {
    const ids = new Set(program.find((s) => s.id === scriptId)!.blocks.map((b) => b.id));
    return l.blocks.filter((b) => ids.has(b.block.id)).map((b) => b.bounds);
  };
  const right = (r: Rect) => r.x + r.w;
  const bottom = (r: Rect) => r.y + r.h;

  test("the band is the frame's width, holds the header, and ends just under it", () => {
    const l = lay(three());
    for (const s of l.scripts) {
      expect([s.band.x, s.band.w]).toEqual([s.frame.x, s.frame.w]);
      expect(s.band.y).toBe(s.frame.y);
      expect(bottom(s.band)).toBeGreaterThan(bottom(s.header));
      expect(bottom(s.band)).toBeLessThan(s.frame.y + s.frame.h);
    }
  });

  test("anywhere on the band that is not a button or a chip takes hold of the script", () => {
    const l = lay(three());
    const s = l.scripts[0];
    const farRight = { x: right(s.band) - 0.1, y: s.band.y + s.band.h / 2 };
    expect(right(s.header)).toBeLessThan(farRight.x); // beyond the header's own words
    expect(hit(l, farRight.x, farRight.y)).toEqual({ kind: HitKind.ScriptHeader, scriptId: s.scriptId });
  });

  test("the frame goes around the header and all the blocks, with the same room on every side", () => {
    const program = three();
    const l = lay(program);
    for (const s of l.scripts) {
      const around = [s.header, ...blocksOf(l, program, s.scriptId)];
      expect(s.frame.x).toBeCloseTo(Math.min(...around.map((r) => r.x)) - pad);
      expect(s.frame.y).toBeCloseTo(Math.min(...around.map((r) => r.y)) - pad);
      expect(right(s.frame)).toBeCloseTo(Math.max(...around.map(right)) + pad);
      expect(bottom(s.frame)).toBeCloseTo(Math.max(...around.map(bottom)) + pad);
    }
  });

  test("the frame is as wide as the wider of the header and the blocks", () => {
    // an empty script has only its header, so the header gives the width
    const empty = lay([{ id: "s1", name: "build", blocks: [box("a")] }, { id: "s2", name: "a_name_that_is_longer_than_anything_else_here", blocks: [] }]).scripts[1];
    expect(right(empty.frame)).toBeCloseTo(right(empty.header) + pad);
    // a script whose blocks go past its header gives the width by its blocks
    const program = three();
    const l = lay(program);
    const first = l.scripts[0];
    const widest = Math.max(...blocksOf(l, program, "s1").map(right));
    expect(widest).toBeGreaterThan(right(first.header));
    expect(right(first.frame)).toBeCloseTo(widest + pad);
  });

  test("a folded script is framed around its header and its strip", () => {
    const l = lay(setScriptFold(three(), "s1", true));
    const a = l.scripts[0];
    expect(a.strip).toBeDefined();
    expect(bottom(a.frame)).toBeCloseTo(bottom(a.strip!) + pad);
    expect(a.frame.x).toBeLessThan(a.strip!.x);
    expect(right(a.frame)).toBeGreaterThanOrEqual(right(a.strip!) + pad - 1e-9);
    const open = lay(three()).scripts[0];
    expect(a.frame.h).toBeLessThan(open.frame.h); // the blocks it hides are not framed
  });

  test("a script with no header has no frame, and neither does a lone block", () => {
    expect(lay(oneScript([box("x")])).scripts).toEqual([]);
    expect(lay(createEmptyProgram()).scripts).toEqual([]);
    expect(lay(oneScript([box("x"), box("y")])).scripts[0].frame.h).toBeGreaterThan(0); // two blocks do have one
  });

  test("scripts with no place of their own are framed apart, and the frames never touch", () => {
    const l = lay([{ id: "s1", name: "build", blocks: [box("a"), box("b")] }, { id: "s2", name: "f", blocks: [box("c")] }, { id: "s3", name: "g", blocks: [box("d"), box("e")] }, { id: "s4", name: "empty", blocks: [] }]);
    for (let i = 1; i < l.scripts.length; i++) {
      const above = l.scripts[i - 1].frame;
      expect(l.scripts[i].frame.y).toBeGreaterThan(bottom(above) + 0.1);
    }
  });

  test("the layout's top and bottom reach the frames", () => {
    const l = lay(three());
    expect(l.top).toBeLessThanOrEqual(Math.min(...l.scripts.map((s) => s.frame.y)) + 1e-9);
    expect(l.bottom).toBeGreaterThanOrEqual(Math.max(...l.scripts.map((s) => bottom(s.frame))) - 1e-9);
    const folded = lay(setScriptFold(three(), "s1", true));
    expect(folded.bottom).toBeGreaterThanOrEqual(Math.max(...folded.scripts.map((s) => bottom(s.frame))) - 1e-9);
  });

  test("each script says what kind it is: build, named, or global", () => {
    const l = lay([{ id: "g", blocks: [set("g")] }, ...oneScript([box("a")]), { id: "f", name: "f", blocks: [box("b")] }]);
    expect(l.scripts.map((s) => s.role)).toEqual([ScriptRole.Global, ScriptRole.Build, ScriptRole.Named]);
  });

  test("a frame is only a background: the places blocks drop, and what is under a pointer, are what they were", () => {
    const l = lay(three());
    const a = l.scripts[1]; // a one-block script, framed
    // a point on the frame but outside the band and every block is over nothing
    const x = a.frame.x + 0.02;
    const y = a.band.y + a.band.h + 0.02;
    expect(hit(l, x, y)).toBeUndefined();
    // the drop points are where the blocks are (not moved out by the frame)
    expect(l.dropPoints.find((d) => "scriptId" in d && d.scriptId === "s2" && d.index === 0)).toMatchObject({ x: 1 });
  });
});

describe("the header of a named script, in a mode that has scripts", () => {
  const builder = modeByName("Builder");
  const firstSteps = modeByName("First steps");
  const lay = (p: Program, mode?: ReturnType<typeof modeByName>) => layoutProgram(p, { x: 1, y: 2, width: 8, measure: (t) => t.length * 0.1, mode });
  const mid = (r: { x: number; y: number; w: number; h: number }) => [r.x + r.w / 2, r.y + r.h / 2] as const;
  const withGlobal = (): Program => [{ id: "s1", blocks: [set("g")] }, ...three()];
  /** The layout of a script whose header is editable (it fails the test if it is not) */
  const editable = (s: ScriptLayout): EditableScriptLayout => {
    if (s.kind !== ScriptHeaderKind.Editable) throw new Error(`the header of script ${s.scriptId} is ${s.kind}, not editable`);
    return s;
  };

  test("a function has chips for its name and inputs and a button to remove it; build and a global script have none", () => {
    const l = lay(withGlobal(), builder);
    const byLabel = (label: string) => l.scripts.find((s) => labelOf(s).split(" · ")[0] === label)!;
    const c = editable(byLabel("c(w)"));
    expect(c.nameChip.text).toBe("c");
    expect(c.inputsChip.text).toBe("(w)");
    expect(c.remove).toBeDefined();
    expect(c.text.text).toBe("2 blocks"); // the name and inputs are the chips; the rest of the header is only the count
    expect(editable(byLabel("b")).inputsChip.text).toBe("( )"); // no inputs: empty brackets to tap
    for (const plain of [byLabel("global"), byLabel("build")]) expect(plain.kind).toBe(ScriptHeaderKind.Plain);
  });

  test("the chips and the button are in a row, in order, inside the header, and do not overlap", () => {
    const c = editable(lay(three(), builder).scripts[2]);
    const items = [c.button!, c.nameChip.rect, c.inputsChip.rect, c.text.rect, c.remove];
    for (let i = 1; i < items.length; i++) expect(items[i].x).toBeGreaterThanOrEqual(items[i - 1].x + items[i - 1].w - 1e-9);
    for (const r of items) {
      expect(r.x).toBeGreaterThanOrEqual(c.header.x - 1e-9);
      expect(r.x + r.w).toBeLessThanOrEqual(c.header.x + c.header.w + 1e-9);
      expect(r.y).toBeGreaterThanOrEqual(c.header.y - 1e-9);
      expect(r.y + r.h).toBeLessThanOrEqual(c.header.y + c.header.h + 1e-9);
    }
  });

  test("a pointer on each part finds it: the name, the inputs, the remove button, and the rest of the header takes the script", () => {
    const l = lay(three(), builder);
    const c = editable(l.scripts[2]);
    expect(hit(l, ...mid(c.nameChip.rect))).toEqual({ kind: HitKind.ScriptName, scriptId: "s3", rect: c.nameChip.rect });
    expect(hit(l, ...mid(c.inputsChip.rect))).toEqual({ kind: HitKind.ScriptInputs, scriptId: "s3", rect: c.inputsChip.rect });
    expect(hit(l, ...mid(c.remove))).toEqual({ kind: HitKind.ScriptRemove, scriptId: "s3" });
    expect(hit(l, ...mid(c.button!))).toEqual({ kind: HitKind.ScriptFold, scriptId: "s3" });
    expect(hit(l, ...mid(c.text.rect))).toEqual({ kind: HitKind.ScriptHeader, scriptId: "s3" });
    expect(hit(l, c.header.x + c.header.w - 0.01, c.header.y + 0.01)).toEqual({ kind: HitKind.ScriptHeader, scriptId: "s3" });
  });

  test("a mode without scripts shows the name as text only, and the header takes the script still", () => {
    const l = lay(three(), firstSteps);
    expect(l.scripts.map((s) => [labelOf(s), s.kind])).toEqual([
      ["build · 2 blocks", ScriptHeaderKind.Plain],
      ["b", ScriptHeaderKind.Plain],
      ["c(w) · 2 blocks", ScriptHeaderKind.Plain],
    ]);
    expect(l.scripts[2].text.text).toBe("c(w) · 2 blocks");
    expect(hit(l, ...mid(l.scripts[1].header))).toEqual({ kind: HitKind.ScriptHeader, scriptId: "s2" });
    // no mode at all has everything, scripts too
    expect(editable(lay(three()).scripts[1]).nameChip.text).toBe("b");
  });

  test("which modes have scripts: Builder and Everything do, the first two do not", () => {
    expect(UI_MODES.map(({ name, spec }) => [name, lay(three(), spec).scripts[1].kind === ScriptHeaderKind.Editable])).toEqual([
      ["First steps", false],
      ["Starter", false],
      ["Builder", true],
      ["Everything", true],
    ]);
  });

});

describe("picking up one block", () => {
  test("a block from the middle comes out alone and the others close up", () => {
    const { program, blocks } = takeBlock(three(), "a2");
    expect(ids(blocks)).toEqual(["a2"]);
    expect(columns(program)).toEqual([["a1"], ["b1"], ["c1", "c2"]]);
  });

  test("the first block of a script comes out alone, and the rest of the script keeps the script's place", () => {
    const { program, blocks } = takeBlock(three(), "c1");
    expect(ids(blocks)).toEqual(["c1"]);
    expect(program[2]).toEqual({ id: "s3", name: "c", inputs: "w", at: { x: 6, y: 0 }, blocks: [box("c2")] });
  });

  test("a holder comes out with what is inside it", () => {
    const p = oneScript([{ id: "m", kind: "transform", args: {}, inner: [{ id: "c", kind: "box", args: {} }, { id: "d", kind: "box", args: {} }] }, { id: "z", kind: "box", args: {} }]);
    const { program, blocks } = takeBlock(p, "m");
    expect(ids(blocks)).toEqual(["m"]);
    expect(ids(blocks[0].inner ?? [])).toEqual(["c", "d"]);
    expect(ids(topBlocks(program))).toEqual(["z"]);
  });

  test("one block of the inside of a holder comes out alone", () => {
    const p = oneScript([{ id: "m", kind: "transform", args: {}, inner: [{ id: "c", kind: "box", args: {} }, { id: "d", kind: "box", args: {} }, { id: "e", kind: "box", args: {} }] }]);
    const { program, blocks } = takeBlock(p, "d");
    expect(ids(blocks)).toEqual(["d"]);
    expect(ids(program[0].blocks[0].inner ?? [])).toEqual(["c", "e"]);
  });

  test("a block that is not there leaves the program alone", () => {
    const p = three();
    const out = takeBlock(p, "nope");
    expect(out).toEqual({ program: p, blocks: [] });
    expect(out.program).not.toBe(p);
  });
});

describe("how far the layout reaches", () => {
  test("a script's header is above its first block, and the layout says how far up it goes", () => {
    const l = layoutProgram(addScript(createEmptyProgram(), "f"), { x: 1, y: 2, width: 8, measure });
    const highest = Math.min(...l.scripts.map((s) => s.header.y));
    expect(highest).toBeLessThan(2); // above y, where the first script's blocks start
    expect(l.top).toBeCloseTo(highest - DEFAULT_METRICS.framePad); // the frame reaches a little above the header
  });

  test("with nothing above y, the top is y", () => {
    expect(lay([box("a")]).top).toBe(2);
  });
});

describe("a value too long for its block", () => {
  test("fitText leaves text that fits, and cuts the rest short with an ellipsis", () => {
    expect(fitText("short", 5, measure)).toBe("short");
    expect(fitText("abcdefghij", 0.55, measure)).toBe("abcd…");
    expect(fitText("abc", 0.05, measure)).toBe("…");
  });

  test("a field's chip stays inside its block, and the program keeps the whole value", () => {
    const long = "9".repeat(150);
    for (const width of [3, 6, 8]) {
      const b = [blk("b1", "box", { name: "plate", w: long })];
      const l = lay(b, width).blocks[0];
      for (const part of l.parts) expect(within(part.rect, l.bounds), `${part.kind} at width ${width}`).toBe(true);
      const chip = l.parts.find((p) => p.kind === PartKind.Field && p.param?.id === "w")!;
      expect(chip.text.endsWith("…")).toBe(true);
      expect(chip.text.length).toBeLessThan(long.length);
      expect(b[0].args.w).toBe(long);
    }
  });

  test("a value that fits is shown whole", () => {
    const chip = lay([blk("b1", "box", { name: "plate", w: "40" })]).blocks[0].parts.find((p) => p.kind === PartKind.Field && p.param?.id === "w")!;
    expect(chip.text).toBe("40");
  });
});
