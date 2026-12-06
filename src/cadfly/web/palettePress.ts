/**
 * How a press on a block of the palette becomes a drag or a scroll. A mouse or
 * a pen starts the drag at once. A finger might be scrolling the palette, so it
 * starts a drag only after it has been held still for a moment, or once it
 * moves sideways (the palette scrolls up and down, so a sideways move cannot
 * be a scroll). A finger that moves up or down is left to scroll the palette.
 */

/** How long (ms) a finger is held still on a block before the drag starts. */
export const HOLD_MS = 350;

/** How far (pixels) a finger may move before it counts as moving at all. */
export const SLOP = 8;

/** What a finger that is down on a block has done so far. */
export enum Intent {
  /** Nothing yet: keep waiting */
  Wait = "wait",
  /** It is a drag: the block is carried */
  Drag = "drag",
  /** It is a scroll: leave the palette to it */
  Scroll = "scroll",
}

/**
 * What a finger that is down on a block means.
 *
 * @param dx How far it moved sideways since it went down.
 * @param dy How far it moved up or down since it went down.
 * @param heldMs How long it has been down.
 */
export function fingerIntent(dx: number, dy: number, heldMs: number): Intent {
  if (Math.hypot(dx, dy) >= SLOP) return Math.abs(dx) > Math.abs(dy) ? Intent.Drag : Intent.Scroll;
  return heldMs >= HOLD_MS ? Intent.Drag : Intent.Wait;
}
