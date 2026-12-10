import { beforeEach, describe, expect, test, vi } from "vitest";
import { Actions } from "blockspression/src/ui/editor/actions";
import { ChipAction } from "blockspression/src/ui/editor/chip";
import { TouchKind, type Touched } from "blockspression/src/ui/editor/gesture";
import type { EditorContext, EditorHost } from "blockspression/src/ui/editor/types";
import { type Hit, HitKind, PartKind } from "blockspression/src/ui/layout";
import { findBlock } from "blockspression/src/language/program";
import type { Param, Program } from "blockspression/src/language/types";
import { blk } from "./helpers/blocks";
import { oneScript } from "./helpers/script-helpers";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * What a tap does in the editor: which change to the program each kind of tap
 * asks for, and what is opened for typing or reading.
 */

/** A workspace rectangle for a tap to land on. */
const RECT = { x: 1, y: 2, w: 3, h: 4 };
/** A numeric input field of the kind the editor asks about. */
const W: Param = { id: "w", label: "width", type: { kind: "expr", want: "number" }, default: "10" } as Param; // cast: only the shape the editor reads is needed

/**
 * An editor over this program: the changes the taps ask for are applied to it,
 * and recorded.
 */
function setup(program: Program, extra: Partial<EditorHost> = {}) {
  let current = program;
  const changes: { program: Program; options?: { undoable?: boolean } }[] = [];
  const notices: string[] = [];
  const pressed: [string, string][] = [];
  const host = {
    blockSet: BLOCKS,
    program: () => current,
    change: (next: Program, options?: { undoable?: boolean }) => {
      current = next;
      changes.push({ program: next, options });
    },
    problem: () => undefined,
    buttons: () => [],
    notify: (m: string) => notices.push(m),
    pressButton: (blockId: string, id: string) => pressed.push([blockId, id]),
    ...extra,
  } as unknown as EditorHost; // cast: the editor's host has more parts than the taps use
  const st = { layout: { blocks: [], scripts: [] } };
  const ctx = { host, st, render: vi.fn(), reveal: vi.fn(), closePopups: vi.fn(), text: { open: vi.fn() }, dropdown: { open: vi.fn() }, info: { open: vi.fn() }, measure: (t: string) => t.length * 0.1 } as unknown as EditorContext; // cast: only what the taps use
  const actions = new Actions(ctx);
  const tap = (t: Touched) => actions.onTap(t);
  const work = (hit: Hit) => tap({ kind: TouchKind.Work, hit });
  return { tap, work, actions, changes, notices, pressed, st, ctx, program: () => current };
}

/** A box block whose id is b1. */
const box = () => blk("b1", "box", { w: "10", d: "10", h: "10" });

beforeEach(() => vi.clearAllMocks());

describe("tapping a block, and the bar of buttons over it", () => {
  /** The layout of a box with a label field, as far as the bar reads it. */
  const withLabel = (id: string) => ({ block: box(), bounds: { x: 1, y: 3, w: 6, h: 0.5 }, parts: [{ kind: PartKind.Word, rect: RECT, captionParam: { id: "name", label: "", type: { kind: "caption" }, default: "" } }] }) as never; // cast: the bar reads only the block, its bounds and parts
  const tapBlock = (t: ReturnType<typeof setup>, id = "b1") => t.work({ kind: HitKind.Block, blockId: id });

  test("a tap on a block selects it, and a tap on nothing or on a field takes the selection away", () => {
    const t = setup(oneScript([box()]));
    tapBlock(t);
    expect(t.st).toMatchObject({ selected: "b1" });
    t.tap({ kind: TouchKind.Empty });
    expect((t.st as { selected?: string }).selected).toBeUndefined(); // cast: the test's state has the one field
    tapBlock(t);
    t.work({ kind: HitKind.Field, blockId: "b1", param: W, rect: RECT });
    expect((t.st as { selected?: string }).selected).toBeUndefined(); // cast: the test's state has the one field
  });

  test("a part of another block cannot be selected", () => {
    const t = setup(oneScript([blk("s1", "solid", {}, [blk("f1", "faces", {}, [])])]));
    tapBlock(t, "f1");
    expect((t.st as { selected?: string }).selected).toBeUndefined(); // cast: the test's state has the one field
  });

  test("Delete takes the block out as a step and says so, with a way to take it back", () => {
    const t = setup(oneScript([box(), blk("b2", "sphere", { r: "5" })]));
    tapBlock(t);
    const notes: unknown[][] = []; // cast: what is said is only compared
    (t.ctx.host as { notify?: unknown }).notify = (...a: unknown[]) => notes.push(a); // cast: the test replaces the host's way of saying things
    t.tap({ kind: TouchKind.Chip, action: ChipAction.Delete, blockId: "b1" });
    expect(t.program()[0].blocks.map((b) => b.id)).toEqual(["b2"]);
    expect(t.changes.at(-1)?.options).toBeUndefined();
    expect(notes).toEqual([["Deleted a block.", false, true]]);
    expect((t.st as { selected?: string }).selected).toBeUndefined(); // cast: the test's state has the one field
  });

  test("Label gives the block a label that says Label, as a step", () => {
    const t = setup(oneScript([box()]));
    (t.st as { layout: { blocks: unknown[] } }).layout.blocks = [withLabel("b1")]; // cast: the test's layout has only the blocks
    t.tap({ kind: TouchKind.Chip, action: ChipAction.Label, blockId: "b1" });
    expect(t.changes).toHaveLength(1);
    expect(t.program()[0].blocks[0].args.name).toBe("Label");
  });
});

describe("tapping a block in the palette", () => {
  test("a block is added at the end of the program, with all its fields, as a step", () => {
    const t = setup(oneScript([box()]));
    t.tap({ kind: TouchKind.Palette, blockKind: "sphere" });
    const blocks = t.program()[0].blocks;
    expect(blocks.map((b) => b.kind)).toEqual(["box", "sphere"]);
    expect(Object.keys(blocks[1].args).length).toBeGreaterThan(0);
    expect(t.changes).toHaveLength(1);
    expect(t.changes[0].options).toBeUndefined();
  });

  test("a piece goes into the last block that can hold it", () => {
    const t = setup(oneScript([blk("b1", "polygon", {}, [blk("b2", "point", { u: "0", v: "0" })]), blk("b3", "polygon", {}, [])]));
    t.tap({ kind: TouchKind.Palette, blockKind: "point" });
    const [first, second] = t.program()[0].blocks;
    expect(first.inner).toHaveLength(1);
    expect(second.inner!.map((b) => b.kind)).toEqual(["point"]);
  });

  test("a piece with nothing to hold it is not added, and the person is told where it goes", () => {
    const t = setup(oneScript([box()]));
    t.tap({ kind: TouchKind.Palette, blockKind: "point" });
    expect(t.changes).toEqual([]);
    expect(t.notices).toHaveLength(1);
    expect(t.notices[0]).toMatch(/point/);
  });
});

describe("adding a new script", () => {
  test("a new script is added last with a name nobody has, as a step", () => {
    const t = setup(oneScript([box()]));
    t.actions.addNewScript();
    t.actions.addNewScript();
    const names = t.program().map((s) => s.name);
    expect(names).toHaveLength(3);
    expect(new Set(names).size).toBe(3);
    expect(t.changes).toHaveLength(2);
  });

  test("a tap on nothing does nothing", () => {
    const t = setup(oneScript([box()]));
    t.tap({ kind: TouchKind.Empty });
    expect(t.changes).toEqual([]);
  });
});

describe("tapping the switches of a block", () => {
  test("the eye and the power switch turn a setting over, and Undo takes that back", () => {
    const t = setup(oneScript([blk("b1", "subtract", {}, [box()])]));
    t.work({ kind: HitKind.Eye, blockId: "b1" });
    expect(findBlock(t.program(), "b1")!.block.hidden).toBe(true);
    expect(t.changes[0].options).toBeUndefined();
    t.work({ kind: HitKind.Eye, blockId: "b1" });
    expect(findBlock(t.program(), "b1")!.block.hidden).not.toBe(true);
    t.work({ kind: HitKind.Power, blockId: "b1" });
    expect(findBlock(t.program(), "b1")!.block.disabled).toBe(true);
    expect(t.changes[2].options).toBeUndefined();
  });

  test("folding a block changes how it is shown, not what it makes, so Undo does not take it back", () => {
    const t = setup(oneScript([blk("b1", "union", {}, [box()])]));
    t.work({ kind: HitKind.BlockFold, blockId: "b1" });
    expect(findBlock(t.program(), "b1")!.block.collapsed).toBe(true);
    expect(t.changes[0].options).toEqual({ undoable: false });
  });

  test("a tap on a block that has gone changes nothing", () => {
    const t = setup(oneScript([box()]));
    t.work({ kind: HitKind.Eye, blockId: "gone" });
    t.work({ kind: HitKind.Flag, blockId: "gone", param: W });
    expect(t.changes).toEqual([]);
  });

  test("a tick is turned over, starting from its default when the block has not set it", () => {
    const hole: Param = { id: "hole", label: "hole", type: { kind: "flag" }, default: false } as Param; // cast: only the shape the editor reads is needed
    const t = setup(oneScript([blk("b1", "circle", {})]));
    t.work({ kind: HitKind.Flag, blockId: "b1", param: hole });
    expect(findBlock(t.program(), "b1")!.block.args.hole).toBe(true);
    t.work({ kind: HitKind.Flag, blockId: "b1", param: hole });
    expect(findBlock(t.program(), "b1")!.block.args.hole).not.toBe(true);
  });

  test("a block's own button is handed to the page, with the block it belongs to", () => {
    const t = setup(oneScript([box()]));
    t.work({ kind: HitKind.Button, blockId: "b1", id: "hull" });
    expect(t.pressed).toEqual([["b1", "hull"]]);
    expect(t.changes).toEqual([]);
  });
});

describe("tapping the header of a script", () => {
  const program = (): Program => [
    { id: "s1", name: "build", blocks: [box()] },
    { id: "s2", name: "leg", inputs: "w", blocks: [box()] },
  ];

  test("the fold button folds and unfolds it, without a step to undo", () => {
    const t = setup(program());
    t.work({ kind: HitKind.ScriptFold, scriptId: "s2" });
    expect(t.program()[1].collapsed).toBe(true);
    t.work({ kind: HitKind.ScriptFold, scriptId: "s2" });
    expect(t.program()[1].collapsed).not.toBe(true);
    expect(t.changes.every((c) => c.options?.undoable === false)).toBe(true);
  });

  test("the remove button takes the script away, and a script that cannot go is explained", () => {
    const t = setup(program());
    t.work({ kind: HitKind.ScriptRemove, scriptId: "s2" });
    expect(t.program().map((s) => s.id)).toEqual(["s1"]);
    t.work({ kind: HitKind.ScriptRemove, scriptId: "s1" }); // build cannot be removed
    expect(t.program().map((s) => s.id)).toEqual(["s1"]);
    expect(t.notices).toHaveLength(1);
    expect(t.notices[0]).toMatch(/not removed/);
  });

  test("the name and the inputs open for typing with what they hold, and a name that will not do is explained", () => {
    const t = setup(program());
    t.work({ kind: HitKind.ScriptName, scriptId: "s2", rect: RECT });
    const typed = vi.mocked(t.ctx.text.open);
    const name = typed.mock.calls[0][0];
    expect(name.value).toBe("leg");
    name.onCommit("foot");
    expect(t.program()[1].name).toBe("foot");
    t.work({ kind: HitKind.ScriptInputs, scriptId: "s2", rect: RECT });
    const inputs = typed.mock.calls[1][0];
    expect(inputs.value).toBe("w");
    inputs.onCommit("w, h");
    expect(t.program()[1].inputs).toBe("w, h");
    name.onCommit("2 bad name");
    expect(t.notices.at(-1)).toMatch(/not renamed/);
    expect(t.program()[1].name).toBe("foot"); // left as it was
  });

  test("the name goes on to the inputs with Tab, and no further back than the name", () => {
    const t = setup(program());
    t.work({ kind: HitKind.ScriptName, scriptId: "s2", rect: RECT });
    const { canTab } = vi.mocked(t.ctx.text.open).mock.calls[0][0];
    expect(canTab!(1)).toBe(true);
    expect(canTab!(-1)).toBe(false);
  });

  test("an unnamed script (the globals) has no name to type", () => {
    const t = setup([{ id: "g", blocks: [blk("b1", "set", { name: "w", value: "1" })] }, ...program()]);
    t.work({ kind: HitKind.ScriptName, scriptId: "g", rect: RECT });
    expect(t.ctx.text.open).not.toHaveBeenCalled();
  });
});

describe("tapping a field", () => {
  test("it opens for typing with what the block holds, or the default, and keeping it changes the block as a step", () => {
    const t = setup(oneScript([blk("b1", "box", { w: "40" })]));
    t.work({ kind: HitKind.Field, blockId: "b1", param: W, rect: RECT });
    const open = vi.mocked(t.ctx.text.open).mock.calls[0][0];
    expect(open.value).toBe("40");
    open.onCommit("55");
    expect(findBlock(t.program(), "b1")!.block.args.w).toBe("55");
    expect(t.changes[0].options).toBeUndefined();
    const other: Param = { ...W, id: "d" };
    t.work({ kind: HitKind.Field, blockId: "b1", param: other, rect: RECT });
    expect(vi.mocked(t.ctx.text.open).mock.calls[1][0].value).toBe("10"); // the default
  });

  test("the field is found again, by block and field, wherever the layout puts it now", () => {
    const t = setup(oneScript([blk("b1", "box", { w: "40" })]));
    t.work({ kind: HitKind.Field, blockId: "b1", param: W, rect: RECT });
    const { where } = vi.mocked(t.ctx.text.open).mock.calls[0][0];
    expect(where()).toBeUndefined(); // not in the layout (yet)
    const moved = { x: 5, y: 6, w: 1, h: 0.5 };
    t.st.layout = { blocks: [{ block: { id: "b1" }, parts: [{ kind: PartKind.Field, param: W, rect: moved }] }], scripts: [] } as unknown as typeof t.st.layout; // cast: only the parts the lookup reads
    expect(where()).toBe(moved);
  });

  test("a choice opens a list of its options, with the one it holds chosen, and picking one changes the block", () => {
    const choice: Param = { id: "mode", label: "mode", type: { kind: "choice", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] }, default: "a" } as Param; // cast: only the shape the editor reads is needed
    const t = setup(oneScript([blk("b1", "text", { mode: "b" })]));
    t.work({ kind: HitKind.Field, blockId: "b1", param: choice, rect: RECT });
    const open = vi.mocked(t.ctx.dropdown.open).mock.calls[0][0];
    expect(open.options.map((o) => o.value)).toEqual(["a", "b"]);
    expect(open.current).toBe("b");
    open.onPick("a");
    expect(findBlock(t.program(), "b1")!.block.args.mode).toBe("a");
    expect(t.changes[0].options).toBeUndefined(); // a step to undo
    expect(t.ctx.text.open).not.toHaveBeenCalled();
  });

  test("a text field with suggestions is typed into, and offers them as it goes", () => {
    const suggesting: Param = { id: "font", label: "font", type: { kind: "text", suggestions: ["Arimo"] }, default: "" } as Param; // cast: only the shape the editor reads is needed
    const t = setup(oneScript([blk("b1", "text", { mode: "a", font: "" })]));
    t.work({ kind: HitKind.Field, blockId: "b1", param: suggesting, rect: RECT });
    expect(t.ctx.text.open).toHaveBeenCalledTimes(1);
    expect(vi.mocked(t.ctx.text.open).mock.calls[0][0].suggestions).toEqual(["Arimo"]);
    expect(t.ctx.dropdown.open).not.toHaveBeenCalled();
  });

  test("a field of a block that has gone does not open", () => {
    const t = setup(oneScript([box()]));
    t.work({ kind: HitKind.Field, blockId: "gone", param: W, rect: RECT });
    expect(t.ctx.text.open).not.toHaveBeenCalled();
  });

  test("a file field is a list of the project's files when the page has no menu of its own", () => {
    const file: Param = { id: "file", label: "file", type: { kind: "file" }, default: "" } as Param; // cast: only the shape the editor reads is needed
    const t = setup(oneScript([blk("b1", "import", { file: "" })]), { files: () => ["a.stl", "b.stl"] });
    t.work({ kind: HitKind.Field, blockId: "b1", param: file, rect: RECT });
    expect(vi.mocked(t.ctx.dropdown.open).mock.calls[0][0].options.map((o) => o.value)).toEqual(["", "a.stl", "b.stl"]);
  });
});

describe("a file field on a page with a menu of its own", () => {
  test("is handed to the page, which says the file chosen, and the editor's menu stays closed", () => {
    const file: Param = { id: "file", label: "file", type: { kind: "file" }, default: "" } as Param; // cast: only the shape the editor reads is needed
    const asked: string[] = [];
    let choose: (name: string) => void = () => {};
    const t = setup(oneScript([blk("b1", "import", { file: "a.stl" })]), {
      pickFile: (current: string, pick: (name: string) => void) => {
        asked.push(current);
        choose = pick;
      },
    });
    t.work({ kind: HitKind.Field, blockId: "b1", param: file, rect: RECT });
    expect(asked).toEqual(["a.stl"]);
    expect(t.ctx.dropdown.open).not.toHaveBeenCalled();
    choose("b.stl");
    expect(findBlock(t.program(), "b1")!.block.args.file).toBe("b.stl");
  });
});

describe("selecting a block from outside the editor", () => {
  const layoutOf = (t: ReturnType<typeof setup>, kind: string) => {
    t.st.layout = { blocks: [{ block: { id: "b1", kind }, bounds: { x: 1, y: 9, w: 3, h: 0.5 } }], scripts: [] } as unknown as typeof t.st.layout; // cast: only the parts the selection reads
  };

  test("a block on show is selected and scrolled to", () => {
    const t = setup(oneScript([box()]));
    layoutOf(t, "box");
    t.actions.selectBlock("b1");
    expect(t.st).toMatchObject({ selected: "b1" });
    expect(t.ctx.reveal).toHaveBeenCalledTimes(1);
  });

  test("what hides the block is opened first, without a step to undo", () => {
    const folded = oneScript([box(), blk("b2", "sphere", { r: "5" })]);
    folded[0].collapsed = true;
    const t = setup(folded);
    t.actions.selectBlock("b2");
    expect(t.program()[0].collapsed).toBeUndefined();
    expect(t.changes).toHaveLength(1);
    expect(t.changes[0].options).toEqual({ undoable: false });
  });

  test("a block that is not on show, or that is part of another, is left alone", () => {
    const t = setup(oneScript([box()]));
    layoutOf(t, "box");
    t.actions.selectBlock("zz");
    layoutOf(t, "faces");
    t.actions.selectBlock("b1");
    expect((t.st as { selected?: string }).selected).toBeUndefined(); // cast: the test's state has the one field
    expect(t.ctx.reveal).not.toHaveBeenCalled();
  });
});

describe("going to the block that has a problem", () => {
  test("the problem goes to the block that has it, so that the person sees what is wrong", () => {
    const t = setup(oneScript([box()]), { problem: () => ({ message: "bad", blockId: "b1" }) });
    const bounds = { x: 1, y: 9, w: 3, h: 0.5 };
    t.st.layout = { blocks: [{ block: { id: "b1" }, bounds }], scripts: [] } as unknown as typeof t.st.layout; // cast: only the parts the tap reads
    t.actions.showProblem();
    expect(t.ctx.reveal).toHaveBeenCalledWith(bounds, expect.anything());
  });

  test("a problem with no block id, or one that is not in the layout, goes nowhere", () => {
    const none = setup(oneScript([box()]), { problem: () => ({ message: "bad", blockId: "" }) });
    none.actions.showProblem();
    expect(none.ctx.reveal).not.toHaveBeenCalled();
    const gone = setup(oneScript([box()]), { problem: () => ({ message: "bad", blockId: "zz" }) });
    gone.actions.showProblem();
    expect(gone.ctx.reveal).not.toHaveBeenCalled();
  });
});

describe("tapping the ? of a measure block", () => {
  test("it shows what was measured, named for use below the block, or says it has not run yet", () => {
    const measure = blk("b1", "measure", { name: "plate" }, [box()]);
    const none = setup(oneScript([measure]), { measurements: () => undefined });
    none.work({ kind: HitKind.Info, blockId: "b1", rect: RECT });
    expect(vi.mocked(none.ctx.info.open).mock.calls[0][0].title).toMatch(/not measured yet/);
    const found = { plate_w: 40, plate_d: 30, plate_h: 5, plate_x0: -20, plate_x1: 20, plate_y0: -15, plate_y1: 15, plate_z0: 0, plate_z1: 5 };
    const some = setup(oneScript([measure]), { measurements: () => found });
    some.work({ kind: HitKind.Info, blockId: "b1", rect: RECT });
    const { title, lines } = vi.mocked(some.ctx.info.open).mock.calls[0][0];
    expect(title).toContain("plate");
    expect(lines.join("\n")).toContain("40 wide");
    expect(lines.join("\n")).toContain("plate_w");
  });
});
