// @vitest-environment happy-dom
import { CanvasTextMetrics, Container } from "pixi.js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Program } from "blockspression/src/language/types";
import { Editor, type EditorHost, TargetKind } from "blockspression/src/ui/editor";
import { scriptSlots } from "blockspression/src/ui/layout";
import { PiecePool } from "blockspression/src/ui/pool";
import type { Surface } from "blockspression/src/ui/surface";
import { box, oneScript, set } from "./helpers/slotBlocks";
import { theme } from "./helpers/theme";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";

/*
 * The editor as a whole, on a stand-in for the canvas: that drawing is asked
 * for often but done once a frame, that a field, a list or a panel whose block
 * goes away is closed, that a press away from a field ends its edit, and that
 * taking the editor apart leaves nothing on the page.
 */

/** What a test needs to drive an editor and look at what it did. */
interface Setup {
  /** What the editor told the person, in order. */
  told: () => string[];
  /** The editor being checked. */
  editor: Editor;
  /** The program the host holds now. */
  program: () => Program;
  /** Sets the program, as the page would when the person changed it. */
  setProgram: (next: Program) => void;
  /** Runs what the editor asked to be told once a frame. */
  frame: () => void;
  /** The listeners the editor added to the canvas, by event. */
  listeners: Map<string, Set<unknown>>; // cast: the listeners are only counted
  /** How many times the surface was told to stop telling. */
  unsubscribed: () => number;
}

/** An editor over a stand-in for the surface, holding this program. */
function setup(start: Program): Setup {
  let current = start;
  let told: string[] = [];
  // as the page does, the editor is told of a change at once
  const host: EditorHost = { blockSet: CAD_BLOCKS, program: () => current, change: (next) => void ((current = next), editor?.update()), problem: () => undefined, notify: (message) => void told.push(message) };
  const listeners = new Map<string, Set<unknown>>(); // cast: the listeners are only counted
  const canvas = document.createElement("canvas");
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1280, height: 720, right: 1280, bottom: 720, x: 0, y: 0, toJSON: () => ({}) });
  canvas.setPointerCapture = () => undefined;
  const add = canvas.addEventListener.bind(canvas);
  const remove = canvas.removeEventListener.bind(canvas);
  canvas.addEventListener = ((type: string, f: EventListener, o?: unknown) => (listeners.set(type, (listeners.get(type) ?? new Set()).add(f)), add(type, f, o as never))) as typeof canvas.addEventListener; // cast: the options are passed on as they came
  canvas.removeEventListener = ((type: string, f: EventListener) => (listeners.get(type)?.delete(f), remove(type, f))) as typeof canvas.removeEventListener;
  const frames: ((seconds: number) => void)[] = [];
  let unsubscribed = 0;
  const surface = {
    canvas,
    world: { container: new Container(), pixelsPerMeter: () => 80, changed: () => undefined },
    hud: { container: new Container(), pixelsPerMeter: () => 80, changed: () => undefined },
    pixelsPerMeter: 80,
    meters: { w: 16, h: 9 },
    measure: (text: string) => text.length * 0.1,
    pageRect: (r: { x: number; y: number; w: number; h: number }) => ({ left: r.x * 80, top: r.y * 80, width: r.w * 80, height: r.h * 80 }),
    setScroll: () => undefined,
    onFrame: (f: (seconds: number) => void) => (frames.push(f), () => void unsubscribed++),
    onResize: () => () => void unsubscribed++,
  } as unknown as Surface; // cast: only what the editor reads of a surface
  const editor: Editor = new Editor(host, surface, theme);
  return { editor, told: () => told, program: () => current, setProgram: (next) => void (current = next), frame: () => frames.forEach((f) => f(0.016)), listeners, unsubscribed: () => unsubscribed };
}

/** The parts of an editor that tests reach into. */
interface Inside {
  /** The field being typed in. */
  text: import("blockspression/src/ui/editor/text").TextInput;
  /** The list being chosen from. */
  dropdown: import("blockspression/src/ui/editor/dropdown").DropDown;
  /** The panel of information. */
  info: import("blockspression/src/ui/editor/info").InfoPanel;
  /** Where everything is. */
  st: import("blockspression/src/ui/editor/types").EditorState;
}

/** Look inside an editor, at what it keeps private. */
const inside = (editor: Editor) => editor as unknown as Inside; // cast: the parts are private, and these tests are about how they work together

/** The input a field keeps on the page. */
const inputs = () => document.body.querySelectorAll("input, [role=listbox]");

/**
 * Send a pointer event to the canvas, at a place in meters (the page is 80
 * pixels to the meter).
 */
function pointer(editor: Editor, type: string, at: { x: number; y: number }, id = 1) {
  const canvas = (editor as unknown as { surface: Surface }).surface.canvas; // cast: the surface is private
  canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, button: 0, isPrimary: true, clientX: at.x * 80, clientY: at.y * 80, bubbles: true }));
}

/** The middle of the first field of a block, in screen meters. */
function fieldOf(editor: Editor, blockId: string) {
  const { st } = inside(editor);
  const rect = st.layout.blocks.find((b) => b.block.id === blockId)!.parts.find((p) => p.param)!.rect;
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 - st.scrollY, rect };
}

let started: Setup;

beforeEach(() => {
  // there is no canvas to measure text on here, and clipped text is measured to be cut off
  vi.spyOn(CanvasTextMetrics, "measureText").mockReturnValue({ width: 20, height: 12 } as never); // cast: only the size of the text is read
  started = setup(oneScript([box("a"), box("b")]));
  started.editor.update();
});

afterEach(() => {
  started.editor.dispose();
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("drawing again", () => {
  test("is done once a frame however many times it was asked for, and not at all when nothing asked", () => {
    const { editor, frame } = started;
    const begun = vi.spyOn(PiecePool.prototype, "begin");
    frame();
    expect(begun).not.toHaveBeenCalled();
    // every blink and every selection change asks to be drawn again
    inside(editor).text.open({ value: "x", where: () => inside(editor).st.layout.blocks[0].parts.find((p) => p.param)?.rect, onCommit: () => undefined });
    begun.mockClear();
    for (let i = 0; i < 20; i++) inside(editor).text.tick(0.6);
    expect(begun).not.toHaveBeenCalled();
    frame();
    expect(begun.mock.calls.length).toBeGreaterThan(0);
    const once = begun.mock.calls.length;
    frame();
    expect(begun.mock.calls.length).toBe(once);
  });

  test("an update is drawn at once, because what follows needs the new layout", () => {
    const { editor, setProgram } = started;
    setProgram(oneScript([box("a"), box("b"), box("c")]));
    editor.update();
    expect(inside(editor).st.layout.blocks.map((b) => b.block.id)).toEqual(["a", "b", "c"]);
  });
});

describe("pointing at places in the workspace", () => {
  test("a block is where it is drawn on the page, and a block that does not exist is nowhere", () => {
    const { editor } = started;
    const { st } = inside(editor);
    const laid = st.layout.blocks.find((b) => b.block.id === "b")!;
    const rect = editor.where({ kind: TargetKind.Group, id: "b" })!;
    // the page is 80 pixels to the meter, and the canvas starts at the page's corner
    expect(rect.left).toBeCloseTo(laid.bounds.x * 80, 6);
    expect(rect.top).toBeCloseTo(laid.bounds.y * 80, 6);
    expect(rect.width).toBeCloseTo(laid.bounds.w * 80, 6);
    expect(rect.height).toBeCloseTo(laid.bounds.h * 80, 6);
    expect(editor.where({ kind: TargetKind.Group, id: "zz" })).toBeUndefined();
  });

  test("a place that is below the canvas's edge is out of sight, and showing it scrolls to it", () => {
    const many = oneScript(Array.from({ length: 40 }, (_, i) => box(`x${i}`)));
    const { editor, setProgram } = started;
    setProgram(many);
    editor.update();
    const last = { kind: TargetKind.Block, id: "x39" };
    expect(editor.where(last)).toBeUndefined();
    editor.show(last);
    expect(inside(editor).st.scrollY).toBeGreaterThan(0);
    // the canvas stand-in has no scroll of its own, so what changed is the editor's own idea of where the view is
    const laid = inside(editor).st.layout.blocks.find((b) => b.block.id === "x39")!;
    const { scrollY } = inside(editor).st;
    expect(laid.rows[0].y).toBeGreaterThanOrEqual(scrollY);
    expect(laid.rows[0].y + laid.rows[0].h).toBeLessThanOrEqual(scrollY + 9);
  });

  test("showing a place inside a folded script unfolds that script, as a change that undo does not take back, and then the place is in sight", () => {
    const folded = oneScript([box("a"), box("b")]);
    folded[0].collapsed = true;
    const { editor, setProgram, program } = started;
    setProgram(folded);
    editor.update();
    const field = { kind: TargetKind.Field, id: "b", param: "w" };
    // folded, the field is not drawn, so the place is the script's header
    const header = editor.where(field)!;
    editor.show(field);
    expect(program()[0].collapsed).toBeFalsy();
    const chip = inside(editor).st.layout.blocks.find((b) => b.block.id === "b")!.parts.find((p) => p.param?.id === "w")!.rect;
    const rect = editor.where(field)!;
    expect(rect.left).toBeCloseTo(chip.x * 80, 6);
    expect(rect.width).toBeLessThan(header.width);
  });

  test("showing a script does not unfold it", () => {
    const folded = oneScript([box("a")]);
    folded[0].collapsed = true;
    const { editor, setProgram, program } = started;
    setProgram(folded);
    editor.update();
    editor.show({ kind: TargetKind.Script, id: "s1" });
    expect(program()[0].collapsed).toBe(true);
  });

  test("showing a place that is already in sight does not move the view", () => {
    const { editor } = started;
    const before = inside(editor).st.scrollY;
    editor.show({ kind: TargetKind.Block, id: "a" });
    expect(inside(editor).st.scrollY).toBe(before);
  });

  test("whoever asked is told once a frame when something was drawn, and no more after it stops asking", () => {
    const { editor, frame } = started;
    let told = 0;
    const stop = editor.onDrawn(() => void told++);
    frame();
    expect(told).toBe(0);
    editor.update();
    expect(told).toBe(1);
    stop();
    editor.update();
    expect(told).toBe(1);
  });
});

describe("a field, a list or a panel whose block is gone", () => {
  /** Where the first field of block b is, asked for at every drawing. */
  const whereOfB = (editor: Editor) => () => inside(editor).st.layout.blocks.find((b) => b.block.id === "b")?.parts.find((p) => p.param)?.rect;

  test("is closed when the program changes under it, and its element leaves the page", () => {
    const { editor, setProgram } = started;
    inside(editor).text.open({ value: "x", where: whereOfB(editor), onCommit: () => undefined });
    expect(inputs()).toHaveLength(1);
    setProgram(oneScript([box("a")]));
    editor.update();
    expect(inside(editor).text.isOpen()).toBe(false);
    expect(inputs()).toHaveLength(0);
  });

  test("a list is closed the same way, and a panel too", () => {
    const { editor, setProgram } = started;
    inside(editor).dropdown.open({ options: [{ value: "x", label: "x" }], current: "x", where: whereOfB(editor), onPick: () => undefined });
    inside(editor).info.open({ title: "t", lines: [], where: whereOfB(editor) });
    setProgram(oneScript([box("a")]));
    editor.update();
    expect(inside(editor).dropdown.isOpen()).toBe(false);
    expect(inside(editor).info.isOpen()).toBe(false);
    expect(inputs()).toHaveLength(0);
  });

  test("stays open when the program changes and its block is still there", () => {
    const { editor, setProgram } = started;
    inside(editor).text.open({ value: "x", where: whereOfB(editor), onCommit: () => undefined });
    setProgram(oneScript([box("a"), box("b"), box("c")]));
    editor.update();
    expect(inside(editor).text.isOpen()).toBe(true);
  });
});

describe("taking the editor apart", () => {
  test("closes what is open, leaves the page and the canvas without its listeners, and can be done twice", () => {
    const { editor, listeners, unsubscribed } = started;
    inside(editor).text.open({ value: "x", where: () => inside(editor).st.layout.blocks[0].parts.find((p) => p.param)?.rect, onCommit: () => undefined });
    expect(inputs()).toHaveLength(1);
    expect(listeners.get("pointerdown")?.size).toBe(1);
    editor.dispose();
    editor.dispose();
    expect(inputs()).toHaveLength(0);
    for (const [, fs] of listeners) expect(fs.size).toBe(0);
    expect(unsubscribed()).toBe(2); // the frame and the resize
    expect(inside(editor).text.isOpen()).toBe(false);
  });

  test("draws nothing after, even if something asks", () => {
    const { editor, frame } = started;
    editor.dispose();
    const begun = vi.spyOn(PiecePool.prototype, "begin");
    editor.update();
    frame();
    expect(begun).not.toHaveBeenCalled();
  });
});

describe("pressing on the canvas while a field is open", () => {
  /** Open the first field of block a, recording what is kept. */
  function openA(editor: Editor) {
    const kept: string[] = [];
    inside(editor).text.open({ value: "10", where: () => inside(editor).st.layout.blocks.find((b) => b.block.id === "a")?.parts.find((p) => p.param)?.rect, onCommit: (v) => void kept.push(v) });
    (document.body.querySelector("input") as HTMLInputElement).value = "25";
    return kept;
  }

  test("away from the field ends its edit and keeps what was typed (a touch's press leaves the focus where it was)", () => {
    const { editor } = started;
    const kept = openA(editor);
    pointer(editor, "pointerdown", { x: 12, y: 8 });
    expect(kept).toEqual(["25"]);
    expect(inside(editor).text.isOpen()).toBe(false);
  });

  test("on the field keeps it open", () => {
    const { editor } = started;
    const kept = openA(editor);
    pointer(editor, "pointerdown", fieldOf(editor, "a"));
    expect(kept).toEqual([]);
    expect(inside(editor).text.isOpen()).toBe(true);
  });

  test("a block pressed on the page's palette ends the edit, closes a list and a panel, and is then carried", () => {
    const { editor } = started;
    const kept = openA(editor);
    inside(editor).dropdown.open({ options: [{ value: "x", label: "x" }], current: "x", where: () => fieldOf(editor, "b").rect, onPick: () => undefined });
    inside(editor).info.open({ title: "t", lines: [], where: () => fieldOf(editor, "b").rect });
    editor.beginPaletteDrag(1, "sphere", 900, 400);
    expect(kept).toEqual(["25"]);
    expect([inside(editor).text.isOpen(), inside(editor).dropdown.isOpen(), inside(editor).info.isOpen()]).toEqual([false, false, false]);
    expect(inside(editor).st.gesture.kind).toBe("pressing");
  });

  test("a press that the system takes away is given up: no tap opens a field", () => {
    const { editor } = started;
    pointer(editor, "pointerdown", fieldOf(editor, "b"));
    pointer(editor, "pointercancel", { x: 0, y: 0 });
    expect(inside(editor).text.isOpen()).toBe(false);
    pointer(editor, "pointerdown", fieldOf(editor, "b"));
    pointer(editor, "pointerup", fieldOf(editor, "b"));
    expect(inside(editor).text.isOpen()).toBe(true);
  });

  test("a press whose end was lost does not stop the next press from working", () => {
    const { editor } = started;
    pointer(editor, "pointerdown", fieldOf(editor, "b"), 1);
    pointer(editor, "pointerdown", fieldOf(editor, "b"), 2); // the first one never came up
    pointer(editor, "pointerup", fieldOf(editor, "b"), 2);
    expect(inside(editor).text.isOpen()).toBe(true);
  });

  test("the mouse press that follows a touch is kept from moving the focus while a field is open, and not otherwise", () => {
    const { editor } = started;
    const canvas = (editor as unknown as { surface: Surface }).surface.canvas; // cast: the surface is private
    const press = () => {
      const e = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
      canvas.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(press()).toBe(false);
    openA(editor);
    expect(press()).toBe(true);
  });
});

describe("moving a script by its header", () => {
  /** Three scripts, each of one block. */
  const threeScripts = (): Program => [
    { id: "s1", name: "build", blocks: [box("a")] },
    { id: "s2", name: "f", blocks: [box("b")] },
    { id: "s3", name: "g", blocks: [box("c")] },
  ];
  /** Start an editor over a program, in place of the one every test starts with. */
  const startOver = (program: Program) => {
    started.editor.dispose();
    started = setup(program);
    started.editor.update();
  };
  /** Where the right end of a script's header is, in screen meters: not on a button or a chip. */
  const headerOf = (editor: Editor, scriptId: string) => {
    const { st } = inside(editor);
    const h = st.layout.scripts.find((s) => s.scriptId === scriptId)!.header;
    return { x: h.x + h.w - 0.05, y: h.y + h.h / 2 - st.scrollY };
  };
  /** Press on a header, drag in steps to a point, and let go there (or give the press up). */
  const drag = (editor: Editor, from: { x: number; y: number }, to: { x: number; y: number }, end = "pointerup") => {
    pointer(editor, "pointerdown", from);
    for (let i = 1; i <= 8; i++) pointer(editor, "pointermove", { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 });
    pointer(editor, end, to);
  };
  /** The middle of the bar of a place, in screen meters. */
  const placeOf = (editor: Editor, scriptId: string, index: number) => {
    const { st } = inside(editor);
    const m = scriptSlots(st.layout, scriptId).find((s) => s.index === index)!.marker;
    return { x: m.x + m.w / 2, y: m.y + m.h / 2 - st.scrollY };
  };

  test("dropped at the place after the last script, it becomes the last", () => {
    startOver(threeScripts());
    const { editor, program } = started;
    drag(editor, headerOf(editor, "s1"), placeOf(editor, "s1", 3));
    expect(program().map((x) => x.id)).toEqual(["s2", "s3", "s1"]);
  });

  test("dropped at the place before the first script, it becomes the first", () => {
    startOver(threeScripts());
    const { editor, program } = started;
    drag(editor, headerOf(editor, "s3"), placeOf(editor, "s3", 0));
    expect(program().map((x) => x.id)).toEqual(["s3", "s1", "s2"]);
  });

  test("a move that is given up changes nothing", () => {
    startOver(threeScripts());
    const { editor, program } = started;
    drag(editor, headerOf(editor, "s1"), placeOf(editor, "s1", 3), "pointercancel");
    expect(program().map((x) => x.id)).toEqual(["s1", "s2", "s3"]);
  });

  test("an expanded script is picked up by the band beyond its header, not only by the header's own words", () => {
    startOver(threeScripts());
    const { editor, program } = started;
    const { st } = inside(editor);
    const { band, header } = st.layout.scripts[0];
    expect(band.x + band.w).toBeGreaterThan(header.x + header.w + 0.5); // the case is real: there is band to the right of the header
    const grab = { x: band.x + band.w - 0.2, y: band.y + band.h / 2 - st.scrollY };
    drag(editor, grab, placeOf(editor, "s1", 3));
    expect(program().map((x) => x.id)).toEqual(["s2", "s3", "s1"]);
  });

  test("a script is not moved when the program changed while it was held", () => {
    startOver(threeScripts());
    const { editor, program, setProgram } = started;
    const from = headerOf(editor, "s1");
    const to = placeOf(editor, "s1", 3);
    pointer(editor, "pointerdown", from);
    for (let i = 1; i <= 8; i++) pointer(editor, "pointermove", { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 });
    const changed = threeScripts().filter((x) => x.id !== "s2");
    setProgram(changed);
    pointer(editor, "pointerup", to);
    expect(program()).toBe(changed);
  });

  test("a program with one script has nowhere to move it, and dragging its header changes nothing", () => {
    startOver(oneScript([box("a"), box("b")])); // two blocks give it a header
    const { editor, program } = started;
    const before = program();
    drag(editor, headerOf(editor, "s1"), { x: 6, y: 6 });
    expect(program()).toBe(before);
  });
});

describe("dropping blocks on open space", () => {
  /** Press on a block, drag it to a point in steps, and let go there. */
  const dragBlock = (editor: Editor, blockId: string, to: { x: number; y: number }) => {
    const { st } = inside(editor);
    const bounds = st.layout.blocks.find((b) => b.block.id === blockId)!.bounds;
    const from = { x: bounds.x + 0.05, y: bounds.y + bounds.h / 2 - st.scrollY };
    pointer(editor, "pointerdown", from);
    for (let i = 1; i <= 8; i++) pointer(editor, "pointermove", { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 });
    pointer(editor, "pointerup", to);
  };

  test("a set block dropped there starts a new script at the end of the order", () => {
    started.editor.dispose();
    started = setup(oneScript([set("w"), box("b")]));
    started.editor.update();
    dragBlock(started.editor, "w", { x: 12, y: 7 });
    expect(started.program().map((x) => x.blocks.map((b) => b.id))).toEqual([["b"], ["w"]]);
  });

  test("a block that is not a set block starts a named script too", () => {
    started.editor.dispose();
    started = setup(oneScript([box("a"), box("b")]));
    started.editor.update();
    dragBlock(started.editor, "a", { x: 12, y: 7 });
    expect(started.program().map((x) => x.blocks.map((b) => b.id))).toEqual([["b"], ["a"]]);
    expect(started.program()[1].name).toBe("script1");
    expect(started.told()).toEqual(["Started a new script, script1, at the end."]);
  });

  test("a block dropped on the strip of a folded script goes in at its end, and the script opens", () => {
    started.editor.dispose();
    const folded: Program = [
      { id: "s1", name: "build", collapsed: true, blocks: [box("a1"), box("a2")] },
      { id: "s2", name: "f", blocks: [box("b1"), box("b2")] },
    ];
    started = setup(folded);
    started.editor.update();
    const { editor } = started;
    const { st } = inside(editor);
    const strip = st.layout.scripts[0].strip!;
    // the top left of the carried block is what is nearest to a place: the pointer is a little in from it
    dragBlock(editor, "b1", { x: strip.x + 0.4, y: strip.y + 0.3 - st.scrollY });
    const [build, f] = started.program();
    expect(build.blocks.map((b) => b.id)).toEqual(["a1", "a2", "b1"]);
    expect(f.blocks.map((b) => b.id)).toEqual(["b2"]);
    expect(build.collapsed).toBeUndefined();
  });

  test("the new script is brought into view when it is out of sight, and the person is told", () => {
    started.editor.dispose();
    started = setup(oneScript([set("w"), ...Array.from({ length: 40 }, (_, i) => box(`b${i}`))]));
    started.editor.update();
    const { editor } = started;
    expect(inside(editor).st.scrollY).toBeLessThan(1);
    dragBlock(editor, "w", { x: 12, y: 7 });
    const { st } = inside(editor);
    const added = st.layout.scripts.at(-1)!;
    expect(started.program().at(-1)!.blocks.map((b) => b.id)).toEqual(["w"]);
    expect(st.scrollY).toBeGreaterThan(5); // the end of forty blocks is far below where it was dropped
    expect(added.frame.y).toBeGreaterThanOrEqual(st.scrollY - 1e-6);
    expect(started.told().length).toBe(1);
  });
});

describe("folding and opening a script", () => {
  /** A long open script, and then three folded ones that share a row. */
  const longThenRow = (): Program => [
    { id: "s0", name: "build", blocks: Array.from({ length: 40 }, (_, i) => box(`b${i}`)) },
    ...["s1", "s2", "s3"].map((id): Program[number] => ({ id, name: id, collapsed: true, blocks: [box(`${id}b`)] })),
  ];
  const view = (editor: Editor) => {
    const { st } = inside(editor);
    const frame = (editor as unknown as { frame: () => { top: number; bottom: number } }).frame(); // cast: the frame is private
    return { top: st.scrollY + frame.top, bottom: st.scrollY + frame.bottom };
  };

  test("opening a script that then moves out of sight scrolls it back into sight", () => {
    started.editor.dispose();
    started = setup(longThenRow());
    started.editor.update();
    const { editor } = started;
    const { st } = inside(editor);
    const third = () => st.layout.scripts.find((s) => s.scriptId === "s3")!;
    expect(third().header.y).toBeCloseTo(st.layout.scripts[1].header.y); // the case is real: the three share a row
    // scrolled so that the row's header is just inside the bottom of the view, where a script that opens would drop out of it
    (editor as unknown as { scrollTo: (v: number) => void }).scrollTo(third().band.y + third().band.h + 0.05 - (view(editor).bottom - st.scrollY)); // cast: scrolling is private
    editor.update();
    const rowAt = third().band.y;
    expect(rowAt).toBeGreaterThanOrEqual(view(editor).top);
    expect(third().band.y + third().band.h).toBeLessThanOrEqual(view(editor).bottom);
    const button = third().button!;
    const at = { x: button.x + button.w / 2, y: button.y + button.h / 2 - st.scrollY };
    pointer(editor, "pointerdown", at);
    pointer(editor, "pointerup", at);
    expect(started.program().find((x) => x.id === "s3")!.collapsed).toBeUndefined(); // it opened
    expect(third().band.y).toBeGreaterThan(rowAt); // and now has a row of its own, lower down
    expect(third().band.y).toBeGreaterThanOrEqual(view(editor).top);
    expect(third().band.y + third().band.h).toBeLessThanOrEqual(view(editor).bottom);
  });

  test("a script whose header stays in sight does not make the view move", () => {
    started.editor.dispose();
    started = setup(longThenRow());
    started.editor.update();
    const { editor } = started;
    const { st } = inside(editor);
    const second = () => st.layout.scripts.find((s) => s.scriptId === "s2")!;
    // scrolled so that the row is some way down the view, with room below it for the script to move
    (editor as unknown as { scrollTo: (v: number) => void }).scrollTo(second().band.y - 3); // cast: scrolling is private
    editor.update();
    const before = st.scrollY;
    expect(before).toBeGreaterThan(5);
    const button = second().button!;
    const at = { x: button.x + button.w / 2, y: button.y + button.h / 2 - st.scrollY };
    pointer(editor, "pointerdown", at);
    pointer(editor, "pointerup", at);
    expect(started.program().find((x) => x.id === "s2")!.collapsed).toBeUndefined(); // it opened
    expect(st.scrollY).toBe(before);
  });
});
