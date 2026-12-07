import type { BlockSet } from "../../language/commands";
import { type BlockLayout, PartKind, type ProgramLayout, type Rect, rectContains } from "../layout";
import type { Point } from "../../language/types";
import type { Frame } from "./geometry";

/**
 * The small bar of buttons that stands over the block that was tapped: what
 * can be done to that block without dragging it. Where the buttons are is
 * worked out here from the block's layout alone.
 */

/** What a button of the bar does */
export enum ChipAction {
  /** Add or change the block's label */
  Label = "label",
  /** Delete the block, and what is inside it */
  Delete = "delete",
}

/** One button of the bar */
export interface ChipButton {
  /** What it does */
  action: ChipAction;
  /** Where it is on the screen, in meters */
  rect: Rect;
  /** The word on it */
  text: string;
}

/** How wide a button is, in the smallest sizes of a thing to touch */
const BUTTON_WIDTH = 3;

/** Rectangles that differ by less than this are taken to touch, in meters */
const EPS = 1e-6;

/** The gap between the bar and the block, and between the buttons, in meters */
const GAP = 0.06;

/**
 * Can a tap on this block select it? Not for a part of another block, such as
 * the sections of a solid, which cannot be taken out.
 *
 * @param blockSet The block kinds.
 * @param kind The block's kind.
 */
export const canSelect = (blockSet: BlockSet, kind: string) => !blockSet.command(kind)?.automatic;

/**
 * The parts of the layout that the bar should keep off if it can: the other
 * blocks (but not the ones that hold the selected block or are inside it) and
 * the words and button of each script's header.
 *
 * @param layout What is laid out.
 * @param selected The selected block's layout.
 * @returns Rectangles in the workspace, in meters.
 */
export function chipObstacles(layout: ProgramLayout, selected: BlockLayout): Rect[] {
  const s = selected.bounds;
  const within = (a: Rect, b: Rect) => a.x >= b.x - EPS && a.y >= b.y - EPS && a.x + a.w <= b.x + b.w + EPS && a.y + a.h <= b.y + b.h + EPS;
  const blocks = layout.blocks.filter((o) => o !== selected && !within(o.bounds, s) && !within(s, o.bounds)).map((o) => o.bounds);
  const headers = layout.scripts.flatMap((h) => [h.text.rect, ...(h.button ? [h.button] : [])]);
  return [...blocks, ...headers];
}

/** How much two rectangles overlap, in square meters */
function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * The buttons beside a block: Label (if its kind has a label and it has none
 * yet) and Delete, in a row. The row goes where it covers the least of what
 * else is on show: above the block with its right ends together, else below
 * it, else to its right, else to its left, and failing all of those, on
 * whichever covers least. It is kept inside the room.
 *
 * @param b The block's layout.
 * @param size The smallest size of a thing to touch, which is the buttons' height.
 * @param scrollY How far the workspace is scrolled down.
 * @param frame The room the blocks have.
 * @param obstacles What to keep off, in the workspace: the other blocks and the script headers.
 */
export function chipButtons(b: BlockLayout, size: number, scrollY: number, frame: Frame, obstacles: Rect[] = []): ChipButton[] {
  const wanted = [...(b.parts.some((p) => p.captionParam) && !b.parts.some((p) => p.kind === PartKind.Caption) ? [{ action: ChipAction.Label, text: "Label" }] : []), { action: ChipAction.Delete, text: "Delete" }];
  const w = BUTTON_WIDTH * size;
  const total = wanted.length * w + (wanted.length - 1) * GAP;
  const bounds = { ...b.bounds, y: b.bounds.y - scrollY };
  const header = { ...(b.rows[0] ?? b.bounds) };
  const rightEdge = Math.min(bounds.x + bounds.w, frame.right);
  const clampX = (x: number) => Math.max(0, Math.min(x, frame.right - total));
  const clampY = (y: number) => Math.max(frame.top, Math.min(y, frame.bottom - size));
  const places = [
    { x: clampX(rightEdge - total), y: clampY(bounds.y - size - GAP) },
    { x: clampX(rightEdge - total), y: clampY(bounds.y + bounds.h + GAP) },
    { x: clampX(bounds.x + bounds.w + GAP), y: clampY(header.y - scrollY) },
    { x: clampX(bounds.x - total - GAP), y: clampY(header.y - scrollY) },
  ];
  const others = [...obstacles.map((o) => ({ ...o, y: o.y - scrollY })), bounds];
  const cost = (p: { x: number; y: number }) => others.reduce((sum, o) => sum + overlapArea({ x: p.x, y: p.y, w: total, h: size }, o), 0);
  let best = places[0];
  let least = cost(best);
  for (const p of places.slice(1)) {
    const c = cost(p);
    if (c < least - EPS) [best, least] = [p, c];
  }
  return wanted.map((c, i) => ({ ...c, rect: { x: best.x + i * (w + GAP), y: best.y, w, h: size } }));
}

/**
 * Which button, if any, is under a point.
 *
 * @param buttons The buttons of the bar.
 * @param p Where the pointer is on the screen, in meters.
 */
export function chipActionAt(buttons: ChipButton[], p: Point): ChipAction | undefined {
  return buttons.find((b) => rectContains(b.rect, p.x, p.y))?.action;
}
