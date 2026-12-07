import { blocksToWrap, hasBlocks } from "../../language/program";
import type { Block, Program } from "../../language/types";
import { type BlockLayout, type Part, PartKind, type ProgramLayout, type Rect, ScriptHeaderKind, ScriptRole, blockOutline, layoutProgram, metricsForTouch } from "../layout";
import { Icon } from "../icons";
import type { PiecePool, ShapePool } from "../pool";
import type { BlockColors, Theme } from "../theme";
import { ChipAction, chipButtons, chipObstacles } from "./chip";
import { SCRIPT_CHIP_TEXT_SIZE, TEXT_SIZE, overTrash, trashRect, workArea, zIndex } from "./geometry";
import { drawDropDown } from "./dropdown";
import { GestureKind } from "./gesture";
import { drawInfo } from "./info";
import { drawTextBox } from "./text";
import type { EditorContext } from "./types";

/**
 * Drawing: everything the editor shows, drawn from the numbers of the layout
 * and the state of the editor. Nothing here changes the state.
 */

/**
 * How to draw one kind of part of a block's header: on this pool, in this
 * block, at this stacking order, faded or not
 */
type PartDrawer = (pool: PiecePool, p: Part, b: BlockLayout, zBase: number, faded: boolean, c: BlockColors) => void;

/** A part drawn as a chip of text on a box with a fill and a line */
function chip(pool: PiecePool, p: Part, zBase: number, look: { fill: string; line: string; lineWidth?: number; textColor: string; textSize: number; radius?: boolean }) {
  pool.draw({ ...p.rect, fill: look.fill, line: look.line, lineWidth: look.lineWidth, radius: look.radius ? p.rect.h / 2 : undefined, boxZ: zIndex(zBase + 1), text: p.text, textColor: look.textColor, textSize: look.textSize, textZ: zIndex(zBase + 2) });
}

/** Plain text, with no box */
const plainText: PartDrawer = (pool, p, _b, zBase, faded, c) => {
  pool.draw({ ...p.rect, text: p.text, textColor: faded ? c.wordsFaded : p.kind === PartKind.Word ? c.words : c.wordsSoft, textSize: TEXT_SIZE, textZ: zIndex(zBase + 2) });
};

/** How each kind of part is drawn */
const PART_DRAWERS: Record<PartKind, PartDrawer> = {
  [PartKind.Word]: plainText,
  [PartKind.Label]: plainText,
  // a block's own button (hull): a chip that stands out from the fields
  [PartKind.Button]: (pool, p, _b, zBase, _f, c) => chip(pool, p, zBase, { fill: c.hullFill, line: c.hullLine, lineWidth: QUIET_LINE, radius: true, textColor: c.dark, textSize: TEXT_SIZE - 3 }),
  // the number of a vertex (1, 2, 3) or of a face (f1, f2, f3): a badge, so a face's "1 2 3" can be matched to the points and the face to its drawing
  [PartKind.Number]: (pool, p, _b, zBase, _f, c) => chip(pool, p, zBase, { fill: c.badgeFill, line: c.dark, lineWidth: 0.02, radius: true, textColor: c.dark, textSize: TEXT_SIZE - 3 }),
  // the "?" of a block that reports on what is inside it
  [PartKind.Info]: (pool, p, _b, zBase, _f, c) => chip(pool, { ...p, text: "?" }, zBase, { fill: c.infoFill, line: c.infoLine, lineWidth: QUIET_LINE, radius: true, textColor: c.words, textSize: TEXT_SIZE - 2 }),
  // a power switch: a round button with the power symbol; lit when the block works, dark when it is off
  [PartKind.Power]: (pool, p, b, zBase, _f, c) => {
    const on = b.block.disabled !== true;
    pool.draw({ ...p.rect, fill: on ? c.switchOn : c.switchOff, line: on ? c.switchOnLine : c.switchOffLine, lineWidth: QUIET_LINE, radius: p.rect.h / 2, boxZ: zIndex(zBase + 1), icon: { kind: Icon.Power, color: on ? c.dark : c.switchOffInk } });
  },
  // an eye: open when the block shows, with a line through it (on a dark button) when it is hidden
  [PartKind.Eye]: (pool, p, b, zBase, _faded, c) => {
    // shut only when this block's own eye is shut: a block that is only switched off still shows
    const shut = b.block.hidden === true;
    pool.draw({ ...p.rect, fill: shut ? c.switchOff : c.switchOn, line: shut ? c.switchOffLine : c.switchOnLine, lineWidth: QUIET_LINE, radius: p.rect.h / 2, boxZ: zIndex(zBase + 1), icon: { kind: shut ? Icon.EyeOff : Icon.Eye, color: shut ? c.switchOffInk : c.dark } });
  },
  // a label for people, on its own line above the block
  [PartKind.Caption]: (pool, p, _b, zBase, _f, c) => pool.draw({ ...p.rect, text: p.text, textColor: c.caption, textSize: TEXT_SIZE - 4, textZ: zIndex(zBase + 2) }),
  // the - / + button that folds a block that holds others
  [PartKind.Fold]: (pool, p, _b, zBase, _f, c) => chip(pool, p, zBase, { fill: c.quietFill, line: c.quietLine, lineWidth: QUIET_LINE, textColor: c.words, textSize: TEXT_SIZE }),
  // a field's value, and a tick: a light chip
  [PartKind.Field]: (pool, p, _b, zBase, _f, c) => chip(pool, p, zBase, { fill: c.chip, line: c.chipLine, textColor: c.dark, textSize: TEXT_SIZE }),
  [PartKind.Flag]: (pool, p, _b, zBase, _f, c) => chip(pool, p, zBase, { fill: c.chip, line: c.chipLine, textColor: c.dark, textSize: TEXT_SIZE }),
};

/** The width (meters) of the thin line around a button or chip that is not a block */
const QUIET_LINE = 0.015;

/** The alpha, as two hex digits added to a block's color, that fades a block that is hidden or switched off */
const FADED_ALPHA = "66";

/**
 * Draw a laid-out program with a pool. The z of block backgrounds is `zBase`;
 * fields are one above, text two.
 *
 * @param pool The pool to draw boxes and text with.
 * @param shapes The pool to draw blocks that hold others as one polygon with,
 *               if there is one.
 * @param l The layout to draw.
 * @param zBase The stacking order of block backgrounds.
 * @param problemId The block that has a problem, drawn with a red line.
 * @param editing The chip that is being typed in, which is not drawn here.
 * @param theme The colors to draw with.
 */
function drawLayout(pool: PiecePool, shapes: ShapePool | undefined, l: ProgramLayout, zBase: number, problemId: string | undefined, editing: Rect | undefined, theme: Theme) {
  const c = theme.blocks;
  for (const b of l.blocks) {
    const bad = b.block.id === problemId;
    // a hidden block is drawn faded: it is built, but gives nothing to the picture
    const faded = b.block.hidden === true || b.block.disabled === true;
    const kind = theme.kinds[b.def.color];
    const frame = { fill: faded ? `${kind}${FADED_ALPHA}` : kind, line: bad ? c.problem : faded ? c.frameFadedLine : c.frameLine, lineWidth: bad ? 0.07 : 0.03, boxZ: zIndex(zBase) };
    const outline = shapes && blockOutline(b);
    if (outline) {
      // one polygon for the whole block; it sits just under the blocks and fields drawn on it
      shapes.draw({ points: outline, fill: frame.fill, line: frame.line, lineWidth: frame.lineWidth, z: zIndex(zBase - 1) });
    } else {
      // a header that wraps onto several rows is one box, not a box for each row
      const first = b.rows[0];
      const last = b.rows[b.rows.length - 1];
      pool.draw({ x: first.x, y: first.y, w: first.w, h: last.y + last.h - first.y, ...frame });
      if (b.spine) pool.draw({ ...b.spine, ...frame });
      if (b.footer) pool.draw({ ...b.footer, ...frame });
    }
    if (b.empty) pool.draw({ ...b.empty, fill: c.hollowFill, line: c.hollowLine, boxZ: zIndex(zBase) });
    for (const p of b.parts) if (p.rect !== editing) PART_DRAWERS[p.kind](pool, p, b, zBase, faded, c);
  }
}

/**
 * The color of the band and edge of a script's frame.
 *
 * @param role What kind of script it is.
 * @param c The colors to draw with.
 */
function bandOf(role: ScriptRole, c: BlockColors): string {
  return role === ScriptRole.Build ? c.scriptBuild : role === ScriptRole.Named ? c.scriptNamed : c.scriptGlobal;
}

/** How round the corners of a script's frame are (meters) */
const SCRIPT_FRAME_RADIUS = 0.14;

/** How wide the edge down the left of a script's frame is (meters) */
const SCRIPT_EDGE_W = 0.06;

/**
 * The frame behind each script that has a header: a panel around the header
 * and the blocks, with a colored band under the header and a colored edge down
 * the left, so that a script reads as one thing and where it ends is clear.
 * The color says what kind of script it is. It is only drawn: nothing can be
 * touched on it, and it is drawn under the blocks.
 *
 * @param pool The pool to draw with.
 * @param l The layout to draw the script frames of.
 * @param c The colors to draw with.
 */
function drawScriptFrames(pool: PiecePool, l: ProgramLayout, c: BlockColors) {
  for (const s of l.scripts) {
    const { frame, band: bandRect } = s;
    const band = bandOf(s.role, c);
    pool.draw({ ...frame, fill: c.scriptPanelFill, line: c.scriptPanelLine, lineWidth: 0.02, radius: SCRIPT_FRAME_RADIUS, boxZ: zIndex(-4) });
    pool.draw({ ...bandRect, fill: band, radius: SCRIPT_FRAME_RADIUS, boxZ: zIndex(-3) });
    // the edge down the left joins the band to the bottom of the frame
    const edgeY = frame.y + bandRect.h - SCRIPT_FRAME_RADIUS;
    pool.draw({ x: frame.x, y: edgeY, w: SCRIPT_EDGE_W, h: frame.y + frame.h - edgeY - SCRIPT_FRAME_RADIUS, fill: band, radius: 0, boxZ: zIndex(-3) });
  }
}

/**
 * The line above each script that has one: a +/- button (drawn dim when the
 * script has no blocks to fold), the name (and for a named script in a mode
 * that has scripts, chips to rename it and change its inputs, and a button to
 * remove it), and how many blocks; and the strip that stands for a folded
 * script.
 *
 * @param pool The pool to draw with.
 * @param l The layout to draw the script headers of.
 * @param editing The chip that is being typed in, which is not drawn here.
 * @param c The colors to draw with.
 */
function drawScripts(pool: PiecePool, l: ProgramLayout, editing: Rect | undefined, c: BlockColors) {
  for (const s of l.scripts) {
    if (s.button) pool.draw({ ...s.button, fill: s.canFold ? c.quietFill : c.quietDimFill, line: s.canFold ? c.quietLine : c.quietDimLine, lineWidth: QUIET_LINE, boxZ: zIndex(1), text: s.collapsed ? "+" : "−", textColor: s.canFold ? c.words : c.wordsFaded, textSize: TEXT_SIZE, textZ: zIndex(2) });
    if (s.kind === ScriptHeaderKind.Editable) {
      for (const chipOf of [s.nameChip, s.inputsChip]) if (chipOf.rect !== editing) pool.draw({ ...chipOf.rect, fill: c.chip, line: c.chipLine, boxZ: zIndex(1), text: chipOf.text, textColor: c.dark, textSize: SCRIPT_CHIP_TEXT_SIZE, textZ: zIndex(2) });
    }
    if (s.text.text) pool.draw({ ...s.text.rect, text: s.text.text, textColor: c.scriptWords, textSize: TEXT_SIZE - 5, textZ: zIndex(2) });
    if (s.kind === ScriptHeaderKind.Editable) pool.draw({ ...s.remove, fill: c.removeFill, line: c.removeLine, lineWidth: QUIET_LINE, boxZ: zIndex(1), text: "×", textColor: c.words, textSize: TEXT_SIZE, textZ: zIndex(2) });
    if (s.strip) pool.draw({ ...s.strip, fill: c.hollowFill, line: c.hollowLine, boxZ: zIndex(0), text: "...", textColor: c.stripWords, textSize: TEXT_SIZE, textZ: zIndex(2) });
  }
}

/**
 * Blocks that are being carried, as a program to lay out: one script with no
 * place of its own.
 *
 * @param blocks The blocks being carried.
 */
const carriedProgram = (blocks: Block[]): Program => [{ id: "carried", blocks }];

/**
 * The line that shows where carried blocks would snap to, and, when a holder
 * dropped there would wrap the blocks from there to the end of the list, an
 * outline round the blocks it would wrap.
 *
 * @param ctx The editor.
 * @param shown The program the blocks are being dragged over.
 */
function drawSnap(ctx: EditorContext, shown: Program) {
  const g = ctx.st.gesture;
  if (g.kind !== GestureKind.Carrying || !g.drag.snap) return;
  const { world } = ctx.pools;
  const snap = g.drag.snap;
  const c = ctx.theme.blocks;
  world.draw({ x: snap.x, y: snap.y - 0.05, w: 2.6, h: 0.1, fill: c.snapFill, line: c.snapLine, boxZ: zIndex(3) });
  // a holder dropped here would wrap the blocks from here to the end of the list: outline them
  const wrapped = new Set(blocksToWrap(shown, snap, g.drag.blocks).map((b) => b.id));
  const covered = ctx.st.layout.blocks.filter((b) => wrapped.has(b.block.id)).map((b) => b.bounds);
  if (covered.length) {
    const x = Math.min(...covered.map((r) => r.x)) - 0.05;
    const y = Math.min(...covered.map((r) => r.y)) - 0.05;
    const w = Math.max(...covered.map((r) => r.x + r.w)) + 0.05 - x;
    const h = Math.max(...covered.map((r) => r.y + r.h)) + 0.05 - y;
    world.draw({ x, y, w, h, fill: c.wrapFill, line: c.wrapLine, lineWidth: 0.04, boxZ: zIndex(3) });
  }
}

/**
 * The trash, a strip down the right edge of the program's room, which is there
 * only while something is carried: it widens toward the blocks and turns red
 * when what is carried is over it.
 *
 * @param ctx The editor.
 * @param hovered Is what is carried over the trash?
 */
function drawTrash(ctx: EditorContext, hovered: boolean) {
  const size = ctx.minTarget();
  const r = trashRect(size, ctx.frame());
  // over it, it widens, so that it is plain that dropping here deletes
  const grow = hovered ? 0.25 * size : 0;
  const rect = { x: r.x - grow, y: r.y, w: r.w + grow, h: r.h };
  const { hud } = ctx.pools;
  const c = ctx.theme.blocks;
  hud.draw({ ...rect, fill: hovered ? c.trashHot : c.trash, line: hovered ? c.trashHotLine : c.trashLine, lineWidth: 0.04, boxZ: zIndex(1), icon: { kind: Icon.Trash, color: c.words, width: 0.03 } });
}

/**
 * The selected block's outline, and the bar of buttons over it, if a block was
 * tapped and is still in the program.
 *
 * @param ctx The editor.
 */
function drawSelection(ctx: EditorContext) {
  const { st, pools } = ctx;
  const b = st.selected === undefined ? undefined : st.layout.blocks.find((x) => x.block.id === st.selected);
  if (!b) return;
  const c = ctx.theme.blocks;
  pools.world.draw({ ...b.bounds, line: c.words, lineWidth: 0.05, boxZ: zIndex(1) });
  for (const button of chipButtons(b, ctx.minTarget(), st.scrollY, ctx.frame(), chipObstacles(st.layout, b))) {
    const remove = button.action === ChipAction.Delete;
    pools.hud.draw({ ...button.rect, fill: remove ? c.removeFill : c.chip, line: remove ? c.removeLine : c.chipLine, lineWidth: 0.02, boxZ: zIndex(1), text: button.text, textColor: remove ? c.words : c.dark, textSize: TEXT_SIZE - 4, textZ: zIndex(2) });
  }
}

/**
 * Draw everything: the workspace, the line and outline that show where carried
 * blocks would land, and the blocks being carried. It only reads the layout and
 * the gesture that were worked out before it; where a carried block would land
 * is not decided here.
 *
 * @param ctx The editor.
 */
export function draw(ctx: EditorContext) {
  const { st, host, pools } = ctx;
  const { world, worldShapes, hud, hudShapes } = pools;
  world.begin();
  worldShapes.begin();
  hud.begin();
  hudShapes.begin();
  const mode = host.mode?.();
  const g = st.gesture;
  const c = ctx.theme.blocks;

  // the workspace: the program, or the program without what is being carried (the layout was made from it)
  const editing = ctx.text.view()?.rect;
  const frame = ctx.frame();
  drawScriptFrames(world, st.layout, c);
  drawLayout(world, worldShapes, st.layout, 0, host.problem()?.blockId, editing, ctx.theme);
  drawScripts(world, st.layout, editing, c);
  drawTextBox(ctx);
  drawDropDown(ctx);
  drawInfo(ctx);
  if (g.kind !== GestureKind.Carrying) drawSelection(ctx);

  // the carried blocks, laid out where the pointer holds them
  const carried =
    g.kind === GestureKind.Carrying ? layoutProgram(carriedProgram(g.drag.blocks), { x: g.drag.pointer.x + g.drag.grabOffset.dx, y: g.drag.pointer.y + g.drag.grabOffset.dy, width: workArea(frame).width, measure: ctx.measure, mode, metrics: metricsForTouch(ctx.minTarget()) }) : undefined;

  // where the carried blocks would land
  if (g.kind === GestureKind.Carrying) {
    drawSnap(ctx, g.drag.programWithout);
    if (g.drag.newScriptAt && carried) {
      const w = Math.max(...carried.blocks.map((b) => b.bounds.w), 1);
      const h = carried.bottom - (g.drag.pointer.y + g.drag.grabOffset.dy);
      world.draw({ x: workArea(frame).x + g.drag.newScriptAt.x, y: workArea(frame).y + g.drag.newScriptAt.y, w, h, fill: c.newScriptFill, line: c.newScriptLine, lineWidth: 0.03, boxZ: zIndex(3) });
    }
  }

  // the script that is being moved: a bar where it would be put, and its header at the pointer
  if (g.kind === GestureKind.MovingScript) {
    const moving = st.layout.scripts.find((s) => s.scriptId === g.move.scriptId);
    if (g.move.slot) world.draw({ ...g.move.slot.marker, fill: c.snapFill, line: c.snapLine, lineWidth: QUIET_LINE, boxZ: zIndex(3) });
    if (moving) {
      const { w, h } = moving.header;
      const name = moving.kind === ScriptHeaderKind.Editable ? moving.nameChip.text : moving.text.text;
      hud.draw({ x: g.move.pointer.x - w / 2, y: g.move.pointer.y - h / 2, w, h, fill: bandOf(moving.role, c), line: c.scriptPanelLine, lineWidth: QUIET_LINE, radius: SCRIPT_FRAME_RADIUS, boxZ: zIndex(2), text: name, textColor: c.scriptWords, textSize: TEXT_SIZE - 3, textZ: zIndex(3) });
    }
  }

  // an empty workspace says what to do
  const work = workArea(frame);
  if (!hasBlocks(host.program()) && g.kind !== GestureKind.Carrying) hud.draw({ x: work.x, y: work.y + 0.05, w: 6, h: 0.5, text: "Press + Add block, then drag blocks in or tap them.", textColor: c.hint, textSize: 16, textZ: zIndex(1) });

  if (g.kind === GestureKind.Carrying && carried) {
    drawTrash(ctx, overTrash(g.drag.pointer, ctx.minTarget(), frame));
    drawLayout(hud, hudShapes, carried, 2, undefined, undefined, ctx.theme);
  }

  world.end();
  worldShapes.end();
  hud.end();
  hudShapes.end();
}
