/**
 * Where the pointer is on the canvas the blocks are drawn on, in the meters the
 * drawing is made in, from a position the page reports.
 */

/** A place on the screen, in meters */
export interface ScreenPoint {
  /** Distance from the left edge, in meters. */
  x: number;
  /** Distance from the top edge, in meters. */
  y: number;
}

/**
 * Turn a position on the page (CSS pixels) into a place on the screen (meters).
 *
 * @param canvas The canvas the blocks are drawn on.
 * @param screenWidth How many meters wide the canvas's whole picture is.
 * @param clientX The pointer's x on the page.
 * @param clientY The pointer's y on the page.
 */
export function canvasMeters(canvas: HTMLCanvasElement, screenWidth: number, clientX: number, clientY: number): ScreenPoint {
  const r = canvas.getBoundingClientRect();
  const perMeter = r.width / screenWidth;
  return { x: (clientX - r.left) / perMeter, y: (clientY - r.top) / perMeter };
}
