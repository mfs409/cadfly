import { type BlockSet, POINT_LIST_FLOW } from "../../language/commands";
import type { ListPoint } from "../../language/program";
import type { Block, Program, Script } from "../../language/types";
import { flowGroups, headerGroups } from "./header";
import { HEADER_GAP, hasHeader, layoutScriptHeader } from "./scripts";
import type { BlockLayout, LayoutOptions, Metrics, ProgramLayout, ScriptLayout } from "./types";
import { DEFAULT_METRICS, PartKind } from "./types";

/**
 * The layout of a whole program: each script where it floats, its blocks one
 * under another, a block that holds others as a C around them, and a drop
 * point before and after every block.
 */

/** What laying out a program carries along: the options and sizes, and the result being built */
interface Context {
  /** The block kinds. */
  blockSet: BlockSet;
  /** What the caller asked for. */
  opts: LayoutOptions;
  /** The sizes to lay out with. */
  m: Metrics;
  /** The layout being built. */
  out: ProgramLayout;
}

/** The list place for a list of blocks inside `parentId`, or in the script `scriptId` if that is null */
function listPoint(parentId: string | null, scriptId: string, index: number): ListPoint {
  return parentId !== null ? { parentId, index } : { scriptId, index };
}

/**
 * Lay out a list of blocks one under another, noting a drop point before the
 * first and after each. Gives the y below the last one and the furthest right
 * that anything reaches.
 *
 * @param ctx The layout being built.
 * @param blocks The blocks to lay out.
 * @param parentId The block they are inside of, or null at the top of a script.
 * @param scriptId The id of the script they are in, for the drop points.
 * @param x Where their left edge is.
 * @param y Where the top of the first one is.
 * @param width How wide they may be.
 * @param baseAt The position of the base among them (a subtract's first shape),
 *               which is labeled as such; -1 if there is none.
 * @param numbering Do numbered blocks (a vertex) show their place in the list as
 *                  their number? Not inside a repeat or if, nor beside one,
 *                  because it can make several points from one block.
 */
function layoutList(ctx: Context, blocks: Block[], parentId: string | null, scriptId: string, x: number, y: number, width: number, baseAt = -1, numbering = true) {
  let right = x;
  ctx.out.dropPoints.push({ ...listPoint(parentId, scriptId, 0), x, y });
  // where a repeat or if makes some of the points, a block's place in the list is not its number
  const numbered = numbering && !blocks.some((k) => k.kind === "repeat" || k.kind === "if");
  blocks.forEach((b, i) => {
    const ordinal = numbered && ctx.blockSet.command(b.kind)?.numbered !== undefined ? blocks.slice(0, i + 1).filter((k) => k.kind === b.kind).length : 0;
    const placed = layoutBlock(ctx, b, scriptId, x, y, width, i === baseAt, ordinal);
    y = placed.bottom;
    right = Math.max(right, placed.right);
    ctx.out.dropPoints.push({ ...listPoint(parentId, scriptId, i + 1), x, y });
  });
  return { bottom: y, right };
}

/**
 * Lay out one block, and what is inside it. Adds its `BlockLayout` to the
 * result, and gives the y below it and the furthest right it reaches.
 *
 * @param ctx The layout being built.
 * @param block The block to lay out.
 * @param scriptId The id of the script it is in.
 * @param x Where its left edge is.
 * @param y Where its top is.
 * @param width How wide it may be.
 * @param isBase Is it the base of its parent (labeled "base:")?
 * @param ordinal For a numbered block (a vertex), its place among the blocks of
 *                its kind in its list, counting from 1; otherwise 0.
 */
function layoutBlock(ctx: Context, block: Block, scriptId: string, x: number, y: number, width: number, isBase: boolean, ordinal: number) {
  const { opts, m, out } = ctx;
  const def = ctx.blockSet.command(block.kind);
  if (!def) throw new Error(`no such command: ${block.kind}`);

  const { groups, folded, captionParam, captionText } = headerGroups(block, def, opts, m, width, isBase, ordinal);
  const top = y;
  if (captionText) y += m.captionH;
  const { parts, rowCount, usedMax } = flowGroups(groups, x, y, width, m);
  if (captionText) parts.unshift({ kind: PartKind.Caption, rect: { x: x + m.padX, y: top, w: Math.max(m.minChipW, opts.measure(captionText) + 2 * m.chipPad), h: m.captionH }, text: captionText, param: captionParam });
  const rowW = folded ? usedMax : Math.min(width, Math.max(usedMax, 1.2));
  const rows = Array.from({ length: rowCount }, (_, r) => ({ x, y: y + r * m.rowH, w: rowW, h: m.rowH }));
  const headerBottom = y + rowCount * m.rowH;
  const layout: BlockLayout = { block, def, rows, parts, bounds: { x, y: top, w: rowW, h: headerBottom - top } };
  out.blocks.push(layout);
  out.top = Math.min(out.top, top);

  // ---- what is inside a C-shaped block ----
  let bottom = headerBottom;
  if (folded) {
    // just the button: nothing of what is inside is laid out, and nothing can
    // be dropped in
  } else if (def.inner) {
    const kids = block.inner ?? [];
    const baseAt = def.baseFirst ? kids.findIndex((k) => ctx.blockSet.command(k.kind)?.shape) : -1;
    const inner = layoutList(ctx, kids, block.id, scriptId, x + m.indent, headerBottom, width - m.indent, baseAt, !POINT_LIST_FLOW.includes(block.kind));
    const innerEnd = kids.length ? inner.bottom : headerBottom + m.emptyH;
    // as wide as the header, or as the widest thing inside, or as an empty
    // slot needs
    const fullW = Math.max(rowW, inner.right - x, kids.length ? 0 : m.indent + 0.6);
    if (!kids.length) layout.empty = { x: x + m.indent, y: headerBottom, w: fullW - m.indent, h: m.emptyH };
    layout.spine = { x, y: headerBottom, w: m.indent, h: innerEnd - headerBottom };
    layout.footer = { x, y: innerEnd, w: fullW, h: m.footH };
    bottom = innerEnd + m.footH;
    layout.bounds = { x, y: top, w: fullW, h: bottom - top };
  }
  out.bottom = Math.max(out.bottom, bottom);
  return { bottom, right: x + layout.bounds.w };
}

/** How wide a folded script's strip is at least (meters) */
const FOLDED_MIN_W = 1.2;

/** A script, and what the flow needs to know of it before placing it */
interface FlowItem {
  /** The script. */
  script: Script;
  /** Does it have a header? A script with none is never folded. */
  headed: boolean;
  /** Is it folded, so that only its header and strip show? */
  folded: boolean;
  /** How wide its frame is when folded, which does not depend on where it goes. */
  width: number;
}

/**
 * Split the scripts into rows, in order. An expanded script has a row to
 * itself. A folded script joins the row of the script before it when that one
 * is folded too and the two frames fit side by side in `room`, and starts a
 * row of its own when they do not.
 *
 * @param items The scripts, in the program's order.
 * @param room How wide a row of frames may be.
 * @param gap How much room there is between two frames in a row.
 */
function flowRows(items: FlowItem[], room: number, gap: number): FlowItem[][] {
  const rows: FlowItem[][] = [];
  let used = 0;
  for (const item of items) {
    const row = rows[rows.length - 1];
    const last = row?.[row.length - 1];
    if (row && item.folded && last.folded && used + gap + item.width <= room) {
      row.push(item);
      used += gap + item.width;
    } else {
      rows.push([item]);
      used = item.width;
    }
  }
  return rows;
}

/**
 * Lay out a program with its first script's blocks starting at (x, y), `width`
 * wide, with header text measured by `measure`.
 *
 * The scripts are placed in the order of the program, in rows down the page.
 * An expanded script has a row to itself, and folded scripts share a row for as
 * long as their frames fit side by side. Each script's blocks go one under
 * another. A script of several blocks gets a header line above it, and so does
 * every script when the program has more than one, to say which is which. A
 * header is above its script's first block, so the layout reaches above y:
 * `top` says how far. A script's own `at` plays no part.
 *
 * @param blockSet The block kinds.
 * @param program The scripts to lay out.
 * @param opts Where, how wide, and how to measure text.
 */
export function layoutProgram(blockSet: BlockSet, program: Program, opts: LayoutOptions): ProgramLayout {
  const m = opts.metrics ?? DEFAULT_METRICS;
  const out: ProgramLayout = { blocks: [], scripts: [], dropPoints: [], top: opts.y, bottom: opts.y };
  const ctx: Context = { blockSet, opts, m, out };

  const several = program.length > 1;
  const items = program.map((script): FlowItem => {
    // a script with no header has no button to unfold it, so it is never folded
    const headed = hasHeader(script, several);
    const folded = headed && script.collapsed === true && script.blocks.length > 0;
    const width = folded ? layoutScriptHeader(script, several, true, 0, 0, { right: FOLDED_MIN_W, bottom: 0 }, opts, m).frame.w : 0;
    return { script, headed, folded, width };
  });
  // frames reach a little to the left of x, as far as the first one does
  const rows = flowRows(items, opts.width + m.framePad, m.scriptGap);

  let y = opts.y;
  let rowBottom = opts.y;
  rows.forEach((row, n) => {
    // a row starts below the frames of the one before, with room for its header
    if (n > 0) y = rowBottom + m.scriptGap + 2 * m.framePad + m.scriptHeaderH + HEADER_GAP;
    let x = opts.x;
    rowBottom = y;
    for (const { script, headed, folded } of row) {
      const dropPointsBefore = out.dropPoints.length;
      const inner = layoutList(ctx, folded ? [] : script.blocks, null, script.id, x, y, Math.max(opts.width - (x - opts.x), 3));
      // nothing can be dropped among hidden blocks: a folded script takes them at its end, from its strip
      if (folded) out.dropPoints.length = dropPointsBefore;
      rowBottom = Math.max(rowBottom, inner.bottom);
      if (!headed) continue;
      const stripY = inner.bottom + 0.04;
      const reach = { right: folded ? Math.max(inner.right, x + FOLDED_MIN_W) : inner.right, bottom: folded ? stripY + m.foldH : inner.bottom };
      const layout: ScriptLayout = layoutScriptHeader(script, several, folded, x, y, reach, opts, m);
      out.top = Math.min(out.top, layout.frame.y);
      out.bottom = Math.max(out.bottom, layout.frame.y + layout.frame.h);
      rowBottom = Math.max(rowBottom, layout.frame.y + layout.frame.h - m.framePad);
      if (folded) {
        layout.strip = { x, y: stripY, w: Math.max(FOLDED_MIN_W, inner.right - x), h: m.foldH };
        out.bottom = Math.max(out.bottom, layout.strip.y + layout.strip.h);
        out.dropPoints.push({ ...listPoint(null, script.id, script.blocks.length), x, y: stripY });
      }
      out.scripts.push(layout);
      // the next frame in the row starts after this one, and its blocks a little in from it
      x = layout.frame.x + layout.frame.w + m.scriptGap + m.framePad;
    }
  });
  return out;
}
