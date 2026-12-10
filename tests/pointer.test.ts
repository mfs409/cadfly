import { describe, expect, test, vi } from "vitest";
import type { Program } from "blockspression/src/language/types";
import type { Actions } from "blockspression/src/ui/editor/actions";
import { TRASH_SIZE_FOR_TESTS, trashAt } from "./helpers/trash";
import { trashRect, workArea } from "blockspression/src/ui/editor/geometry";
import { PointerHandlers } from "blockspression/src/ui/editor/pointer";
import { GestureKind, NO_GESTURE, TouchKind } from "blockspression/src/ui/editor/gesture";
import type { EditorContext, EditorHost, EditorState } from "blockspression/src/ui/editor/types";
import { layoutProgram } from "blockspression/src/ui/layout";
import { blk } from "./helpers/blocks";
import { TEST_FRAME } from "./helpers/frame";
import { oneScript } from "./helpers/script-helpers";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * What a drag does with the blocks it carries, where they can be dropped: onto
 * the trash (which is there only while something is carried) they are deleted,
 * and over the program they go where they are aimed; and what a press finds.
 */

/** A text measure in which every character is 0.1 wide. */
const measure = (t: string) => t.length * 0.1;
/** A box block with this id. */
const box = (id: string) => blk(id, "box", { w: "10", d: "10", h: "10" });

/** What a test needs to drive the pointer and look at the results. */
interface Setup {
  /** The handlers being checked. */
  pointer: PointerHandlers;
  /** The programs the host was asked to change to, in order. */
  changes: Program[];
  /** What the host was told to say to the person, in order. */
  notes: { message: string; isProblem?: boolean; undo?: boolean }[];
  /** The editor's state, including its layout and the gesture. */
  st: EditorState;
  /** The taps that reached the actions. */
  taps: unknown[]; // cast: taps are only counted, never read
}

/** A pointer over a program laid out for real. */
function setup(program: Program): Setup {
  let current = program;
  const changes: Program[] = [];
  const notes: { message: string; isProblem?: boolean; undo?: boolean }[] = [];
  const taps: unknown[] = []; // cast: taps are only counted, never read
  const host = { blockSet: BLOCKS, program: () => current, change: (next: Program) => (changes.push(next), (current = next)), problem: () => undefined, notify: (message: string, isProblem?: boolean, undo?: boolean) => void notes.push({ message, isProblem, undo }) } as unknown as EditorHost; // cast: only what a drag reads
  const work = workArea(TEST_FRAME);
  const st: EditorState = {
    scrollY: 0,
    gesture: NO_GESTURE,
    layout: layoutProgram(BLOCKS, program, { x: work.x, y: work.y, width: work.width, measure }),
    lastProblem: undefined,
    selected: undefined,
  };
  const ctx = { host, st, render: vi.fn(), setScroll: vi.fn(), minTarget: () => TRASH_SIZE_FOR_TESTS, frame: () => TEST_FRAME } as unknown as EditorContext; // cast: only what a drag reads
  const actions = { onTap: (t: unknown) => void taps.push(t) } as unknown as Actions; // cast: only what a tap reaches
  return { pointer: new PointerHandlers(ctx, actions), changes, notes, st, taps };
}

/**
 * Where, on the screen, the first of a program's blocks can be taken hold of: a
 * little in from its left edge, in its first row
 */
const grab = (s: Setup, id: string) => {
  const b = s.st.layout.blocks.find((x) => x.block.id === id)!;
  return { x: b.bounds.x + 0.03, y: b.rows[0].y + b.rows[0].h / 2 };
};

/** Take hold of a block at a point, drag it to another, and let go. */
function drag(s: Setup, from: { x: number; y: number }, via: { x: number; y: number }[], to: { x: number; y: number }) {
  s.pointer.onDown(from);
  s.pointer.onPanStart(via[0] ?? to);
  for (const p of via) s.pointer.onPanMove(p);
  s.pointer.onPanMove(to);
  s.pointer.onPanStop(to);
}

describe("dropping what is carried on the trash", () => {
  test("deletes the block that was taken out of the program", () => {
    const s = setup(oneScript([box("a"), box("b")]));
    drag(s, grab(s, "a"), [{ x: 5, y: 5 }], trashAt());
    expect(s.changes).toHaveLength(1);
    expect(s.changes[0][0].blocks.map((b) => b.id)).toEqual(["b"]);
  });

  test("says a block was deleted, with a way to take that back, and says nothing for a block that was not deleted", () => {
    const s = setup(oneScript([box("a"), box("b")]));
    drag(s, grab(s, "a"), [{ x: 5, y: 5 }], trashAt());
    expect(s.notes).toHaveLength(1);
    expect(s.notes[0]).toMatchObject({ undo: true });
    const t = setup(oneScript([box("a"), box("b")]));
    drag(t, grab(t, "a"), [{ x: 3, y: 3 }], { x: 3, y: 3 });
    expect(t.notes).toEqual([]);
  });

  test("a block is deleted wherever up and down it is carried to the trash strip", () => {
    const s = setup(oneScript([box("a"), box("b")]));
    const strip = trashRect(TRASH_SIZE_FOR_TESTS, TEST_FRAME);
    drag(s, grab(s, "a"), [{ x: 5, y: 5 }], { x: strip.x + strip.w / 2, y: strip.y + 0.3 });
    expect(s.changes.at(-1)?.[0].blocks.map((b) => b.id)).toEqual(["b"]);
  });

  test("is not a place a block can snap to: over the trash a block does not join what is under it", () => {
    const s = setup(oneScript([box("a"), box("b")]));
    // the trash is under the blocks' room: carry a block to it and it is deleted, not put somewhere
    drag(s, grab(s, "b"), [], trashAt());
    expect(s.changes[0][0].blocks.map((b) => b.id)).toEqual(["a"]);
  });

  test("a block dropped somewhere else in the program is not deleted", () => {
    const s = setup(oneScript([box("a"), box("b")]));
    const dropped = { x: 3, y: 3 };
    drag(s, grab(s, "a"), [dropped], dropped);
    // it went back, or was put somewhere else: either way both blocks are still in the program
    const final = s.changes.at(-1);
    expect(final ? final.flatMap((script) => script.blocks).length : 2).toBe(2);
  });

  test("a new block taken from the palette and dropped on the trash adds nothing", () => {
    const s = setup(oneScript([box("a")]));
    s.pointer.onDown({ x: 1, y: 2.2 }, { kind: TouchKind.Palette, blockKind: "sphere" }); // the page says it is a block of the palette
    s.pointer.onPanStart({ x: 5, y: 5 });
    s.pointer.onPanMove({ x: 5, y: 5 });
    s.pointer.onPanMove(trashAt());
    s.pointer.onPanStop(trashAt());
    expect(s.changes).toEqual([]);
  });
});

describe("what a press finds", () => {
  test("the left of the canvas is the program, so a block there is found", () => {
    const s = setup(oneScript([box("a")]));
    const at = grab(s, "a");
    expect(at.x).toBeLessThan(1); // the program starts at the left edge
    s.pointer.onDown(at);
    s.pointer.onUp(at);
    expect(s.taps[0]).toMatchObject({ kind: TouchKind.Work });
  });

  test("a press on nothing is a press on nothing", () => {
    const s = setup(oneScript([box("a")]));
    s.pointer.onDown({ x: 9, y: 8 });
    s.pointer.onUp({ x: 9, y: 8 });
    expect(s.taps[0]).toMatchObject({ kind: TouchKind.Empty });
  });
});

describe("a press that began on a palette that is a page element", () => {
  test("is what the page says it is, wherever on the canvas it is", () => {
    const s = setup(oneScript([box("a")]));
    s.pointer.onDown({ x: 9, y: 8 }, { kind: TouchKind.Palette, blockKind: "cylinder" });
    s.pointer.onUp({ x: 9, y: 8 });
    expect(s.taps).toEqual([{ kind: TouchKind.Palette, blockKind: "cylinder" }]);
  });

  test("carries a new block of that kind once it is dragged", () => {
    const s = setup(oneScript([box("a")]));
    s.pointer.onDown({ x: 9, y: 8 }, { kind: TouchKind.Palette, blockKind: "cylinder" });
    s.pointer.onPanStart({ x: 8, y: 7 });
    const g = s.st.gesture;
    expect(g.kind).toBe(GestureKind.Carrying);
    if (g.kind === GestureKind.Carrying) expect(g.drag.blocks.map((b) => b.kind)).toEqual(["cylinder"]);
  });
});
