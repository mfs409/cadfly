import type { Point } from "../../language/types";
import type { ProgramLayout, Rect } from "./types";

/**
 * The places a script that is being moved may be put down: the gaps between
 * the scripts, and one at the end. A place is a position in the program's
 * list of scripts, and a bar that shows where in the flow of frames it is.
 */

/** How thick the bar that marks a place is (meters) */
const MARKER_THICKNESS = 0.1;

/** How far a bar is from the frame it stands beside (meters) */
const MARKER_OFFSET = 0.02;

/** A place a script may be put down. */
export interface ScriptSlot {
  /**
   * The position among the scripts as they are now that the script would be
   * put at: 0 is before the first, and the number of scripts is after the last.
   */
  index: number;
  /** The bar that shows the place, in the workspace. */
  marker: Rect;
}

/**
 * Is a frame in the same row as another? Frames of one row start at the same
 * height.
 *
 * @param a One frame.
 * @param b The other.
 */
function sameRow(a: Rect, b: Rect): boolean {
  return Math.abs(a.y - b.y) < 1e-6;
}

/**
 * The places a script may be put down, other than the ones that would leave it
 * where it is. A place in the middle of a row is marked by a bar standing
 * beside the frame that would follow it; a place at the start of a row, by a
 * bar above that frame; the place at the end, by a bar beside or under the last
 * frame, as the flow would continue.
 *
 * A layout whose scripts do not all have headers (one script of a block or
 * two) has nothing to move, and no places.
 *
 * @param layout The layout of the program, whose scripts are in the program's
 *               order.
 * @param movingId The id of the script that is being moved.
 * @returns The places, from the first to the last.
 */
export function scriptSlots(layout: ProgramLayout, movingId: string): ScriptSlot[] {
  const { scripts } = layout;
  const moving = scripts.findIndex((s) => s.scriptId === movingId);
  if (moving < 0 || scripts.length < 2) return [];
  const slots: ScriptSlot[] = [];
  scripts.forEach((s, index) => {
    const f = s.frame;
    const before = scripts[index - 1];
    const marker: Rect =
      before && sameRow(before.frame, f)
        ? { x: f.x - MARKER_OFFSET - MARKER_THICKNESS, y: f.y, w: MARKER_THICKNESS, h: f.h }
        : { x: f.x, y: f.y - MARKER_OFFSET - MARKER_THICKNESS, w: f.w, h: MARKER_THICKNESS };
    slots.push({ index, marker });
  });
  const last = scripts[scripts.length - 1];
  const f = last.frame;
  slots.push({
    index: scripts.length,
    marker: last.collapsed
      ? { x: f.x + f.w + MARKER_OFFSET, y: f.y, w: MARKER_THICKNESS, h: f.h }
      : { x: f.x, y: f.y + f.h + MARKER_OFFSET, w: f.w, h: MARKER_THICKNESS },
  });
  // putting a script just before or just after itself changes nothing
  return slots.filter((s) => s.index !== moving && s.index !== moving + 1);
}

/**
 * The bar that shows where a new script would start: under everything, because
 * a new script is open and has a row of its own.
 *
 * @param layout The layout of the program.
 * @returns The bar, or none when there is nothing yet to put it under.
 */
export function newScriptMarker(layout: ProgramLayout): Rect | undefined {
  const rects = [...layout.blocks.map((b) => b.bounds), ...layout.scripts.map((s) => s.frame)];
  if (!rects.length) return undefined;
  const x = Math.min(...rects.map((r) => r.x));
  const right = Math.max(...rects.map((r) => r.x + r.w));
  return { x, y: layout.bottom + MARKER_OFFSET, w: right - x, h: MARKER_THICKNESS };
}

/**
 * How far a point is from a rectangle (0 inside it).
 *
 * @param r The rectangle.
 * @param p The point.
 */
function distanceTo(r: Rect, p: Point): number {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

/**
 * The place a script that is being moved would be put at if it were put down
 * at a point: the one whose bar is nearest, the earlier one when two are as
 * near.
 *
 * @param layout The layout of the program.
 * @param movingId The id of the script that is being moved.
 * @param p The point, in the workspace.
 * @returns The place, or none when the script has nowhere else to go.
 */
export function nearestSlot(layout: ProgramLayout, movingId: string, p: Point): ScriptSlot | undefined {
  let best: ScriptSlot | undefined;
  let bestDistance = Infinity;
  for (const slot of scriptSlots(layout, movingId)) {
    const d = distanceTo(slot.marker, p);
    if (d < bestDistance) {
      best = slot;
      bestDistance = d;
    }
  }
  return best;
}
