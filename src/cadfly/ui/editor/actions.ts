import { BlockFlag, addScript, createBlock, insertBlocks, removeScript, setArg, setFlag, setScriptFold, setScriptInputs, setScriptName, takeBlock, unfoldTo } from "../../language/edit";
import { allBlocks, blocksWithin, findBlock, freshScriptName } from "../../language/program";
import { type Hit, HitKind, PartKind, type Rect, ScriptHeaderKind } from "../layout";
import { deletedMessage, isTypedInto, sameValue } from "../rules";
import { FIELD_REVEAL, PROBLEM_REVEAL, SCRIPT_CHIP_TEXT_SIZE } from "./geometry";
import { ChipAction, canSelect } from "./chip";
import { TouchKind, type Touched } from "./gesture";
import type { EditorContext } from "./types";

/**
 * What a tap does: adding a block from the palette, folding, switching and
 * ticking, and opening a field for typing or a pop-up for reading.
 */

/**
 * The switches on a block's header that turn one of its settings over, with
 * the setting each turns and whether Undo takes the change back. Folding
 * changes how a block is shown, not what the program makes.
 */
const TOGGLES = {
  [HitKind.BlockFold]: { flag: BlockFlag.Collapsed, undoable: false },
  [HitKind.Power]: { flag: BlockFlag.Disabled, undoable: true },
  [HitKind.Eye]: { flag: BlockFlag.Hidden, undoable: true },
} as const;

/** The two chips of a named script's header that can be typed in */
enum ScriptField {
  /** The script's name */
  Name = "name",
  /** The script's inputs */
  Inputs = "inputs",
}

/**
 * The answers to taps, for one editor.
 */
export class Actions {
  /** The editor's host: the program, and what changes it */
  private readonly host: EditorContext["host"];
  /** The editor's state: its layout and scroll */
  private readonly st: EditorContext["st"];

  /**
   * @param ctx The editor.
   */
  constructor(private readonly ctx: EditorContext) {
    this.host = ctx.host;
    this.st = ctx.st;
  }

  /**
   * A tap: the finger went down and up without moving.
   *
   * @param t What it landed on.
   */
  onTap(t: Touched) {
    // a tap anywhere is the end of the edit of the field that is open, as it is when the focus moves
    this.ctx.closePopups();
    const before = this.st.selected;
    if (t.kind === TouchKind.Palette) this.appendBlock(t.blockKind);
    else if (t.kind === TouchKind.Work) this.tapWork(t.hit);
    else if (t.kind === TouchKind.Chip) this.pressChip(t.action, t.blockId);
    // a tap on anything but a block, or on the bar, takes the bar away
    if (this.st.selected === before && t.kind !== TouchKind.Chip && !(t.kind === TouchKind.Work && t.hit.kind === HitKind.Block)) this.deselect();
  }

  /** Take the bar of buttons away from the block it is over, if it is over one. */
  private deselect() {
    if (this.st.selected === undefined) return;
    this.st.selected = undefined;
    this.ctx.render();
  }

  /**
   * A button of the bar over the selected block was pressed: Label gives the
   * block a label that says "Label", which can then be tapped to change, and
   * Delete takes the block (and what is inside it) out, and says so, with a way
   * to take that back.
   *
   * @param action The button.
   * @param blockId The block the bar is over.
   */
  private pressChip(action: ChipAction, blockId: string) {
    const layout = this.st.layout.blocks.find((b) => b.block.id === blockId);
    if (action === ChipAction.Label) {
      const word = layout?.parts.find((p) => p.captionParam);
      if (word?.captionParam && findBlock(this.host.program(), blockId)) this.host.change(setArg(this.host.program(), blockId, word.captionParam.id, "Label"));
      return;
    }
    const program = this.host.program();
    if (!findBlock(program, blockId)) return;
    const taken = takeBlock(program, blockId);
    this.st.selected = undefined;
    this.host.change(taken.program);
    const count = blocksWithin(taken.blocks).length;
    this.host.notify?.(deletedMessage(count), false, true);
  }

  /**
   * Select the block with this id, and scroll to it if it is out of sight.
   * Whatever hides it (a folded script, a folded block around it, or the block
   * itself being folded) is opened first, which is a change to how the program
   * is shown, not to what it builds.
   *
   * @param id The block's id.
   */
  selectBlock(id: string) {
    const program = this.host.program();
    if (!findBlock(program, id)) return;
    const opened = unfoldTo(program, id);
    if (!sameValue(opened, program)) this.host.change(opened, { undoable: false });
    const block = this.st.layout.blocks.find((b) => b.block.id === id);
    if (!block || !canSelect(this.host.blockSet, block.block.kind)) return;
    this.st.selected = id;
    this.ctx.reveal(block.bounds, PROBLEM_REVEAL);
    this.ctx.render();
  }

  /**
   * Scroll to the block that has a problem, so that the person sees what is
   * wrong with it.
   */
  showProblem() {
    const id = this.host.problem()?.blockId;
    const block = id === undefined ? undefined : this.st.layout.blocks.find((b) => b.block.id === id);
    if (block) this.ctx.reveal(block.bounds, PROBLEM_REVEAL);
  }

  /**
   * The block with this id as the program has it now, or undefined if it is
   * gone: a tap can arrive after the program changed under it.
   *
   * @param id The block's id.
   */
  private blockNow(id: string) {
    return findBlock(this.host.program(), id)?.block;
  }

  /**
   * Tapping a block in the palette adds it at the end (a sketch piece goes into
   * the last sketch)
   */
  private appendBlock(kind: string) {
    const program = this.host.program();
    const def = this.host.blockSet.command(kind)!;
    const fresh = createBlock(this.host.blockSet, program, kind);
    if (!def.piece) {
      this.host.change(insertBlocks(program, { end: true }, [fresh]));
      return;
    }
    // the last block, anywhere, that can hold this piece
    const holder = allBlocks(program).findLast((b) => this.host.blockSet.command(b.kind)?.inner?.includes(kind));
    if (holder) {
      this.host.change(insertBlocks(program, { parentId: holder.id, index: holder.inner?.length ?? 0 }, [fresh]));
      return;
    }
    // a solid made without a faces section (some other way, say) gets one when its first face is added
    const solid = kind === "face" ? allBlocks(program).findLast((b) => b.kind === "solid") : undefined;
    if (solid) this.host.change(insertBlocks(program, { parentId: solid.id, index: solid.inner?.length ?? 0 }, [{ ...createBlock(this.host.blockSet, program, "faces"), inner: [fresh] }]));
    else this.host.notify?.(`A ${def.word} goes inside ${def.partOf ?? "a sketch"}: put one in the program first.`);
  }

  /**
   * Move from one field to the next (or previous) in reading order, as Tab does
   * in a form. Only fields you type into are stops: drop-downs and ticks are
   * skipped. Works from the layout as it is now, found again by block and
   * field, since keeping the value that was just typed may have moved things.
   *
   * @param blockId The block of the field Tab was pressed in.
   * @param paramId The field.
   * @param direction 1 for the next field, -1 for the previous.
   * @returns The field to go to, with where it is, or undefined if there is
   *          none that way.
   */
  private nextField(blockId: string, paramId: string, direction: 1 | -1) {
    const fields = this.st.layout.blocks.flatMap((b) => b.parts.filter((p) => (p.kind === PartKind.Field || p.kind === PartKind.Caption) && p.param).map((p) => ({ blockId: b.block.id, param: p.param!, rect: p.rect })));
    const typed = (f: (typeof fields)[number]) => isTypedInto(f.param);
    let i = fields.findIndex((f) => f.blockId === blockId && f.param.id === paramId);
    if (i < 0) return undefined;
    do i += direction;
    while (i >= 0 && i < fields.length && !typed(fields[i]));
    return fields[i];
  }

  /**
   * Open the next (or previous) field for typing, scrolling it into view first
   * if it is out of sight.
   *
   * @param blockId The block of the field Tab was pressed in.
   * @param paramId The field.
   * @param direction 1 for the next field, -1 for the previous.
   */
  private tabFrom(blockId: string, paramId: string, direction: 1 | -1) {
    const next = this.nextField(blockId, paramId, direction);
    if (!next) return;
    this.ctx.reveal(next.rect, FIELD_REVEAL);
    const now = this.st.layout.blocks.find((b) => b.block.id === next.blockId)?.parts.find((p) => p.param?.id === next.param.id);
    if (now) this.openField({ kind: HitKind.Field, blockId: next.blockId, param: next.param, rect: now.rect });
  }

  /**
   * The pop-up of a measure block's "?": what it measured, and the names to use
   * it by.
   *
   * @param blockId The measure block.
   * @param rect Where its "?" is in the workspace.
   */
  private showMeasurements(blockId: string, rect: Rect) {
    // found again at every drawing, since the workspace can scroll or change under it
    const where = () => this.st.layout.blocks.find((b) => b.block.id === blockId)?.parts.find((p) => p.kind === PartKind.Info)?.rect ?? rect;
    const block = this.blockNow(blockId);
    const name = String(block?.args.name ?? "part").trim() || "part";
    const found = this.host.measurements?.(blockId);
    if (!found) {
      this.ctx.info.open({ where, title: `${name}: not measured yet`, lines: ["This block has not run yet: either the program is still loading, or a problem above it (shown in red) stopped it."] });
      return;
    }
    /** A measured value to three decimals, as text. */
    const n = (key: string) => String(Math.round(found[`${name}_${key}`] * 1000) / 1000);
    this.ctx.info.open({
      where,
      title: `${name}: what was measured (mm)`,
      lines: [
        `size: ${n("w")} wide x ${n("d")} deep x ${n("h")} high`,
        `x: ${n("x0")} to ${n("x1")}`,
        `y: ${n("y0")} to ${n("y1")}`,
        `z: ${n("z0")} to ${n("z1")}`,
        "",
        `Use them below this block as: ${name}_w ${name}_d ${name}_h  ${name}_x0 ${name}_x1  ${name}_y0 ${name}_y1  ${name}_z0 ${name}_z1`,
      ],
    });
  }

  /**
   * Add an empty script with a name nobody has (script1, script2, ...), show
   * it, and ready its name to be typed over
   */
  addNewScript() {
    const program = this.host.program();
    const name = freshScriptName(program);
    try {
      this.host.change(addScript(program, name));
    } catch (e) {
      this.host.notify?.(`The script was not added: ${(e as Error).message}`);
      return;
    }
    const added = this.host.program().at(-1); // addScript puts the new script last
    const header = this.st.layout.scripts.find((s) => s.scriptId === added?.id);
    if (!header) return;
    this.ctx.reveal(header.header, FIELD_REVEAL);
    if (header.kind === ScriptHeaderKind.Editable) this.openScriptField(header.scriptId, ScriptField.Name);
  }

  /**
   * Edit the name or the inputs of a named script, in the same pop-up the
   * blocks' fields use. The script is found again by its id when the edit is
   * kept, since where it is in the program (or what it is called) may have
   * changed. A name or inputs that will not do leave the script as it was, and
   * the person is told why. Renaming a script does not change the `use` blocks
   * that name it: they report that there is no such script until they are
   * changed to match. Tab goes between the name and the inputs.
   *
   * @param scriptId The id of the script.
   * @param which The name, or the inputs.
   */
  private openScriptField(scriptId: string, which: ScriptField) {
    const script = this.host.program().find((s) => s.id === scriptId);
    if (script?.name === undefined) return;
    this.ctx.text.open({
      value: which === ScriptField.Name ? script.name : (script.inputs ?? ""),
      // the chip's text is smaller than the blocks' text, and the field keeps its size
      textSize: SCRIPT_CHIP_TEXT_SIZE,
      preview: (program, value) => {
        try {
          return which === ScriptField.Name ? setScriptName(program, scriptId, value.trim()) : setScriptInputs(program, scriptId, value);
        } catch {
          return program; // a name that will not do is explained when it is kept; until then the chip is as it was
        }
      },
      // the chip is found again at every drawing, since the workspace can scroll or change under it
      where: () => {
        const header = this.st.layout.scripts.find((s) => s.scriptId === scriptId);
        return header?.kind === ScriptHeaderKind.Editable ? (which === ScriptField.Name ? header.nameChip.rect : header.inputsChip.rect) : undefined;
      },
      onCommit: (value) => {
        const program = this.host.program();
        try {
          this.host.change(which === ScriptField.Name ? setScriptName(program, scriptId, value.trim()) : setScriptInputs(program, scriptId, value));
        } catch (e) {
          this.host.notify?.(`${which === ScriptField.Name ? "The script was not renamed" : "The inputs were not changed"}: ${(e as Error).message}`);
        }
      },
      onTab: (direction) => {
        const header = this.st.layout.scripts.find((s) => s.scriptId === scriptId);
        const chip = header?.kind === ScriptHeaderKind.Editable ? (direction === 1 ? header.inputsChip : header.nameChip) : undefined;
        if (chip) this.openScriptField(scriptId, direction === 1 ? ScriptField.Inputs : ScriptField.Name);
      },
      canTab: (direction) => (which === ScriptField.Name ? direction === 1 : direction === -1),
    });
  }

  /**
   * Open the editor for a block's field where it is, or the files menu for a
   * file field.
   *
   * @param h The field that was tapped.
   */
  private openField(h: Extract<Hit, { kind: HitKind.Field }>) {
    const block = this.blockNow(h.blockId);
    if (!block) return;
    const where = () => this.st.layout.blocks.find((b) => b.block.id === h.blockId)?.parts.find((p) => p.param?.id === h.param.id)?.rect;
    const pick = (name: string) => this.host.change(setArg(this.host.program(), h.blockId, h.param.id, name));
    if (h.param.type.kind === "file" && this.host.pickFile) {
      // the page has a menu of its own for the project's files
      this.host.pickFile(String(block.args[h.param.id] ?? h.param.default), pick);
      return;
    }
    // a file field is a drop-down of the files there are
    const param =
      h.param.type.kind === "file"
        ? { ...h.param, type: { kind: "choice" as const, options: [{ value: "", label: "(choose a file)" }, ...(this.host.files?.() ?? []).map((name) => ({ value: name, label: name }))] } }
        : h.param;
    const value = String(block.args[h.param.id] ?? h.param.default);
    const onCommit = (v: string) => this.host.change(setArg(this.host.program(), h.blockId, h.param.id, v));
    const onTab = (direction: 1 | -1) => this.tabFrom(h.blockId, h.param.id, direction);
    const canTab = (direction: 1 | -1) => this.nextField(h.blockId, h.param.id, direction) !== undefined;
    if (param.type.kind === "choice") {
      this.ctx.dropdown.open({ options: param.type.options, current: value, where, onPick: onCommit });
      return;
    }
    this.ctx.text.open({
      value,
      suggestions: param.type.kind === "text" ? param.type.suggestions : undefined,
      preview: (program, v) => setArg(program, h.blockId, h.param.id, v),
      where,
      onCommit,
      onTab,
      canTab,
    });
  }

  /**
   * A tap on something in the workspace.
   *
   * @param h What was under the finger.
   */
  private tapWork(h: Hit) {
    if (h.kind === HitKind.ScriptName || h.kind === HitKind.ScriptInputs) {
      this.openScriptField(h.scriptId, h.kind === HitKind.ScriptName ? ScriptField.Name : ScriptField.Inputs);
    } else if (h.kind === HitKind.ScriptRemove) {
      try {
        this.host.change(removeScript(this.host.program(), h.scriptId)); // the blocks in it go too, and Undo brings them back
      } catch (e) {
        this.host.notify?.(`The script was not removed: ${(e as Error).message}`);
      }
    } else if (h.kind === HitKind.ScriptFold) {
      this.host.change(setScriptFold(this.host.program(), h.scriptId, this.host.program().find((s) => s.id === h.scriptId)?.collapsed !== true), { undoable: false });
      // folding or opening a script moves what is around it (an open script has a row of its own), so its header is brought back into sight
      const band = this.st.layout.scripts.find((s) => s.scriptId === h.scriptId)?.band;
      if (band) this.ctx.reveal(band, PROBLEM_REVEAL);
    } else if (h.kind === HitKind.BlockFold || h.kind === HitKind.Power || h.kind === HitKind.Eye) {
      const toggle = TOGGLES[h.kind];
      const block = this.blockNow(h.blockId);
      if (block) this.host.change(setFlag(this.host.program(), h.blockId, toggle.flag, block[toggle.flag] !== true), toggle.undoable ? undefined : { undoable: false });
    } else if (h.kind === HitKind.Button) {
      this.host.pressButton?.(h.blockId, h.id);
    } else if (h.kind === HitKind.Info) {
      this.showMeasurements(h.blockId, h.rect);
    } else if (h.kind === HitKind.Flag) {
      const block = this.blockNow(h.blockId);
      if (block) this.host.change(setArg(this.host.program(), h.blockId, h.param.id, (block.args[h.param.id] ?? h.param.default) !== true));
    } else if (h.kind === HitKind.Field) {
      this.openField(h);
    } else if (h.kind === HitKind.Block) {
      const block = this.blockNow(h.blockId);
      if (block && canSelect(this.host.blockSet, block.kind)) {
        this.st.selected = h.blockId;
        this.ctx.render();
      }
    }
  }
}
