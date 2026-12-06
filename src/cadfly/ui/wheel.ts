import { type ScreenPoint, canvasMeters } from "./canvaspoint";

/**
 * The mouse wheel (and a trackpad's two-finger scroll) for things drawn on the
 * canvas. The page's own wheel event is turned into what the drawing works in:
 * a place on the screen and a distance, both in meters.
 */

/** What a wheel turn is, as the page reports it. */
export interface WheelTurn {
  /** How far the wheel turned down, in the unit that `deltaMode` says. */
  deltaY: number;
  /** 0 for pixels, 1 for lines, 2 for pages */
  deltaMode: number;
}

/** How many pixels a line is, when a wheel reports turns in lines */
const LINE_PX = 16;

/**
 * How far a wheel turn is down, in pixels: a turn counted in lines is a few
 * pixels a line, and one counted in pages is as tall as the canvas.
 *
 * @param turn What the page reported.
 * @param pagePx How tall a page is, in pixels (the canvas's height).
 */
export function wheelPixels(turn: WheelTurn, pagePx: number): number {
  const scale = turn.deltaMode === 1 ? LINE_PX : turn.deltaMode === 2 ? pagePx : 1;
  return turn.deltaY * scale;
}

/**
 * Listen for the wheel over a canvas. The handler is told where the pointer is
 * and how far the wheel turned down (down is positive), in meters, and says
 * whether it used the turn: only then is the page kept from scrolling. The
 * canvas can change size, so how wide it is, in meters, is asked at every turn.
 *
 * @param canvas The canvas the blocks are drawn on.
 * @param screenWidth Asks how many meters wide the canvas's whole picture is
 *                    now.
 * @param handler Told the pointer's place and the distance; returns true if it
 *                used the turn.
 * @returns A function that stops listening.
 */
export function onWheel(canvas: HTMLCanvasElement, screenWidth: () => number, handler: (at: ScreenPoint, dy: number) => boolean): () => void {
  const listener = (e: WheelEvent) => {
    const r = canvas.getBoundingClientRect();
    const width = screenWidth();
    const perMeter = r.width / width;
    const at = canvasMeters(canvas, width, e.clientX, e.clientY);
    if (handler(at, wheelPixels(e, r.height) / perMeter)) e.preventDefault();
  };
  // not passive, or preventDefault could not keep the page from scrolling
  canvas.addEventListener("wheel", listener, { passive: false });
  return () => canvas.removeEventListener("wheel", listener);
}
