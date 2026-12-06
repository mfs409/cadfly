import { commandById } from "../../language/commands";
import { createBlock, dropBlocks as dropIntoProgram, insertBlocks, moveScript, takeBlock } from "../../language/edit";
import { blocksWithin, findBlock } from "../../language/program";
import type { Point, Program } from "../../language/types";
import { HitKind, hit } from "../layout";
import { allowsScripts } from "../../language/modes";
import { deletedMessage, dropPlan, isStale, movedEnough, sameValue } from "../rules";
import type { Actions } from "./actions";
import { PALETTE_GRAB, SNAP, inWorkspace, overTrash, workArea } from "./geometry";
import {
  type Drag,
  type Gesture,
  GestureKind,
  type Move,
  PressEnd,
  ReleaseStep,
  TouchKind,
  type Touched,
  aimedAt,
  beginCarrying,
  beginMoving,
  carriedTo,
  giveUp,
  markMoved,
  movedTo,
  panScrollTarget,
  release,
  scriptMoveTarget,
  scrollsWorkspace,
  startPress,
} from "./gesture";
import type { EditorContext } from "./types";
import { chipActionAt, chipButtons, chipObstacles } from "./chip";

/**
 * What the finger or the mouse does: going down, moving far enough to be a
 * drag, carrying blocks or a script about, and coming up. It decides what each
 * of those means from the gesture in progress, keeps the gesture's state, and
 * hands taps on.
 */

/**
 * The kinds of hit that are on a script's header: a drag that starts on any of
 * them moves the script
 */
const HEADER_HITS = new Set<HitKind>([HitKind.ScriptFold, HitKind.ScriptName, HitKind.ScriptInputs, HitKind.ScriptRemove, HitKind.ScriptHeader]);

/**
 * Work out where the carried blocks would land if they were dropped now, and
 * note it in the gesture: on the nearest drop point that takes them, in open
 * space if they may start a script, or nowhere. Does nothing when nothing is
 * being carried.
 *
 * @param ctx The editor.
 */
export function retarget(ctx: EditorContext) {
  const { st, host } = ctx;
  const g = st.gesture;
  if (g.kind !== GestureKind.Carrying) return;
  const d = g.drag;
  const corner = { x: d.pointer.x + d.grabOffset.dx, y: d.pointer.y + d.grabOffset.dy + st.scrollY };
  // near nothing to join, a drop in the workspace starts a global script of its own, right there, if that is allowed; otherwise the blocks go back
  st.gesture = aimedAt(g, dropPlan(st.layout, d.programWithout, d.blocks, corner, inWorkspace(d.pointer, ctx.frame()) && !overTrash(d.pointer, ctx.minTarget(), ctx.frame()), workArea(ctx.frame()), host.mode?.(), SNAP));
}

/**
 * The handlers for the gestures: what the finger or the mouse does. They are
 * called on the object, so none is handed out on its own.
 */
export class PointerHandlers {
  /** The page the editor is in */
  private readonly host: EditorContext["host"];
  /**
   * What the editor knows about the gesture in progress and where things are
   */
  private readonly st: EditorContext["st"];

  /**
   * Make the handlers for one editor.
   *
   * @param ctx The editor.
   * @param actions What a tap does.
   */
  constructor(
    private readonly ctx: EditorContext,
    private readonly actions: Actions,
  ) {
    this.host = ctx.host;
    this.st = ctx.st;
  }

  /**
   * Find what a touch landed on: a button of the bar over the selected block,
   * something in the workspace, or nothing.
   *
   * @param p Where the touch is on the screen.
   */
  private classify(p: Point): Touched {
    const min = this.ctx.minTarget();
    // the bar over the selected block is above everything else
    const selected = this.st.selected === undefined ? undefined : this.st.layout.blocks.find((b) => b.block.id === this.st.selected);
    const action = selected && chipActionAt(chipButtons(selected, min, this.st.scrollY, this.ctx.frame(), chipObstacles(this.st.layout, selected)), p);
    if (selected && action) return { kind: TouchKind.Chip, action, blockId: selected.block.id };
    if (inWorkspace(p, this.ctx.frame())) {
      const h = hit(this.st.layout, p.x, p.y + this.st.scrollY, min);
      if (h) return { kind: TouchKind.Work, hit: h };
    }
    return { kind: TouchKind.Empty };
  }

  /**
   * Start carrying blocks: a new block of this kind from the palette, or an
   * existing block taken out of the program (and what is inside it). Does
   * nothing for a block that is part of another, which cannot be pulled out.
   *
   * @param blockKind The kind to make, when the drag started on the palette.
   * @param blockId The block to take, when the drag started on a block.
   * @param p Where the pointer is.
   */
  private startCarrying(blockKind: string | undefined, blockId: string | undefined, p: Point) {
    const program = this.host.program();
    let drag: Drag | undefined;
    if (blockKind) {
      const blocks = [createBlock(program, blockKind)];
      drag = { blocks, startedFrom: program, programWithout: program, grabOffset: PALETTE_GRAB, pointer: p };
    } else if (blockId) {
      // the sections of a solid and the ends of a loft are parts of it: they cannot be pulled out (a drag there scrolls instead)
      const kind = findBlock(program, blockId)?.block.kind;
      if (kind !== undefined && commandById(kind)?.automatic) return;
      const taken = takeBlock(program, blockId);
      if (!taken.blocks.length) return;
      // where the block was drawn, in screen coordinates
      const was = this.st.layout.blocks.find((b) => b.block.id === blockId)!.bounds;
      drag = { blocks: taken.blocks, startedFrom: program, programWithout: taken.program, grabOffset: { dx: was.x - p.x, dy: was.y - this.st.scrollY - p.y }, pointer: p };
    }
    if (drag) {
      this.st.selected = undefined; // a block that is picked up is no longer the one that was tapped
      this.st.gesture = beginCarrying(this.st.gesture, drag);
    }
  }

  /**
   * Start carrying a script by its header, if the mode has scripts to move.
   *
   * @param scriptId The id of the script.
   * @param p Where the pointer is.
   */
  private startMovingScript(scriptId: string, p: Point) {
    if (!allowsScripts(this.host.mode?.())) return;
    const places = new Map(this.st.layout.scripts.map((l) => [l.scriptId, l.blocksAt]));
    const at = places.get(scriptId);
    if (!at) return;
    /** A place to two decimals. */
    const round = (v: number) => Math.round(v * 100) / 100;
    const program = this.host.program();
    const programWithPlaces = program.map((s) => (s.at ? s : { ...s, at: { x: round(places.get(s.id)?.x ?? 0), y: round(places.get(s.id)?.y ?? 0) } }));
    const move: Move = { scriptId, startedFrom: program, from: at, to: at, pointer: p, programWithPlaces };
    this.st.selected = undefined;
    this.st.gesture = beginMoving(this.st.gesture, move);
  }

  /**
   * Put down the script that was being carried: where it was left, if that is
   * somewhere else. It is a change to how the program is shown, not to what it
   * builds, so Undo does not take it back. A script left where it started, or
   * moved less than the step a place is kept to, changes nothing.
   *
   * @param m The move that ended.
   */
  private dropScript(m: Move) {
    if (isStale(m.startedFrom, this.host.program()) || !movedEnough(m.from, m.to)) this.ctx.render();
    else this.host.change(moveScript(m.programWithPlaces, m.scriptId, m.to), { undoable: false });
  }

  /**
   * Put down the carried blocks: on the palette they are thrown away, at a drop
   * point they go there (wrapping the blocks after it, if they are an empty
   * holder), in open space they start a script, anywhere else they go back. A
   * block thrown away from the program is said to be deleted, with a way to
   * take that back. The
   * change is made only if it is different from the program as it was, and
   * not at all if the program has changed since the blocks were picked up.
   *
   * @param d The drag that ended.
   * @param p Where the pointer is.
   */
  private dropBlocks(d: Drag, p: Point) {
    let next: Program | undefined;
    let thrownAway = false;
    if (isStale(d.startedFrom, this.host.program())) next = undefined;
    else if (overTrash(p, this.ctx.minTarget(), this.ctx.frame())) {
      // carried onto the trash: thrown away
      next = d.programWithout;
      thrownAway = true;
    }
    else if (d.snap) next = dropIntoProgram(d.programWithout, d.snap, d.blocks);
    else if (d.newScriptAt) next = insertBlocks(d.programWithout, { newScript: { at: d.newScriptAt } }, d.blocks);
    // dropped nowhere: put back as it was
    if (next && !sameValue(next, this.host.program())) {
      this.host.change(next);
      if (thrownAway) {
        const count = blocksWithin(d.blocks).length;
        this.host.notify?.(deletedMessage(count), false, true);
      }
    } else this.ctx.render();
  }

  /**
   * The gesture ended: the state goes back to nothing, and what the gesture
   * leaves is done.
   *
   * @param g The gesture that ended.
   * @param how The end of a drag, or the pointer coming up.
   * @param p Where the pointer is.
   */
  private finish(g: Gesture, how: PressEnd, p: Point) {
    this.st.gesture = giveUp();
    const r = release(g, how);
    if (r.then === ReleaseStep.DropScript && g.kind === GestureKind.MovingScript) this.dropScript(g.move);
    else if (r.then === ReleaseStep.DropBlocks && g.kind === GestureKind.Carrying) this.dropBlocks(g.drag, p);
    else if (r.then === ReleaseStep.Tap) this.actions.onTap(r.touched);
  }

  /**
   * The pointer moved during a drag: move what is carried, or scroll the
   * workspace if nothing is carried. (Near the top or bottom edge the workspace
   * also scrolls as time passes, whether the pointer moves or not.)
   *
   * @param p Where the pointer is.
   */
  onPanMove(p: Point) {
    const g = this.st.gesture;
    if (g.kind === GestureKind.MovingScript) {
      this.st.gesture = movedTo(g, scriptMoveTarget(g.move, g.press, p, this.st.scrollY), p);
      this.ctx.render();
    } else if (g.kind === GestureKind.Carrying) {
      this.st.gesture = carriedTo(g, p);
      this.ctx.render();
    } else if (g.kind === GestureKind.Pressing && scrollsWorkspace(g.press)) {
      // the blocks only move; the screen is drawn again only if something on it is placed beside the workspace
      this.ctx.setScroll(panScrollTarget(g.press, p));
    }
  }

  /**
   * A finger or the mouse went down at `p`.
   *
   * @param p Where.
   * @param touched What it landed on, when that is not something the editor can
   *                find at `p` (a block of a palette that is a page element).
   */
  onDown(p: Point, touched?: Touched) {
    this.st.gesture = startPress(touched ?? this.classify(p), p, this.st.scrollY);
  }

  /**
   * The pointer moved far enough to be a drag. A drag that starts on the
   * palette or on a block carries it, one that starts on a script's header
   * moves the script, and any other drag scrolls the workspace.
   */
  onPanStart(p: Point) {
    const g = this.st.gesture;
    if (g.kind !== GestureKind.Pressing) return;
    this.st.gesture = markMoved(g);
    const t = g.press.touched;
    if (t.kind === TouchKind.Palette) this.startCarrying(t.blockKind, undefined, g.press.at);
    else if (t.kind === TouchKind.Work) {
      // a script's header takes hold of the whole script (where scripts are a thing: otherwise it scrolls, like empty space); anything else is a block
      if ("scriptId" in t.hit && HEADER_HITS.has(t.hit.kind)) this.startMovingScript(t.hit.scriptId, g.press.at);
      else if ("blockId" in t.hit) this.startCarrying(undefined, t.hit.blockId, g.press.at);
    }
    // anything else that is dragged inside the workspace scrolls it
    this.onPanMove(p);
  }

  /** The drag ended. */
  onPanStop(p: Point) {
    this.finish(this.st.gesture, PressEnd.PanStop, p);
  }

  /** The finger or mouse came up. */
  onUp(p: Point) {
    this.finish(this.st.gesture, PressEnd.Up, p);
  }

  /**
   * The press was taken away (the system took the touch, or the pointer was
   * lost): whatever was going is given up, and nothing is answered or put
   * down. What was carried goes back.
   */
  onCancel() {
    if (this.st.gesture.kind === GestureKind.None) return;
    this.st.gesture = giveUp();
    this.ctx.render();
  }
}
