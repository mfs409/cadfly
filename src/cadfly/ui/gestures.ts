import type { Point } from "../language/types";

/**
 * What a finger or the mouse does on the canvas, as the six things the editor
 * reacts to: going down, moving far enough to be a drag, moving on in a drag, a
 * drag ending, a touch that never became a drag coming up, and a touch being
 * taken away. It watches one pointer at a time (the first to go down), so a
 * second finger does not confuse a drag in progress, and a pointer whose end
 * was lost is given up when the next one goes down.
 */

/** What the editor is told. Places are in the meters the drawing is made in. */
export interface GestureHandlers {
  /** A pointer went down at this place. */
  down(p: Point): void;
  /** The pointer moved far enough to be a drag; this is where it is now. */
  panStart(p: Point): void;
  /** The pointer moved on in a drag. */
  panMove(p: Point): void;
  /** The drag ended here. */
  panStop(p: Point): void;
  /** The pointer came up here, without ever having been a drag. */
  up(p: Point): void;
  /**
   * The pointer was taken away (by the system, for another use of the touch, or
   * because the page lost it) or its end was lost: whatever it was doing is
   * given up, and nothing is answered or put down.
   */
  cancel(): void;
}

/**
 * How far a pointer has to move, in CSS pixels, before a touch is a drag and
 * not a press
 */
export const PAN_START_PX = 10;

/**
 * Works out which of the six a stream of pointer events is. It knows nothing
 * about the page: it is told where the pointer is, in CSS pixels, and tells the
 * editor where it is, in meters.
 */
export class GestureRecognizer {
  /** The pointer being followed, if one is down */
  private pointer: number | undefined;
  /** Where it went down, in CSS pixels */
  private start: { x: number; y: number } = { x: 0, y: 0 };
  /** Has it moved far enough to be a drag? */
  private panning = false;

  /**
   * Make a recognizer.
   *
   * @param handlers What to tell.
   * @param toMeters Turns a place on the page (CSS pixels) into a place on the
   *                 screen (meters).
   */
  constructor(
    private readonly handlers: GestureHandlers,
    private readonly toMeters: (x: number, y: number) => Point,
  ) {}

  /**
   * A pointer went down. One that was still held is given up first: a pointer
   * goes down only after the one before it came up, so its end was lost (the
   * page was hidden in the middle of a drag, say), and waiting for it would
   * leave the editor dead.
   */
  pointerDown(id: number, x: number, y: number) {
    if (this.pointer !== undefined) this.pointerCancel(this.pointer);
    this.pointer = id;
    this.start = { x, y };
    this.panning = false;
    this.handlers.down(this.toMeters(x, y));
  }

  /** A pointer moved. */
  pointerMove(id: number, x: number, y: number) {
    if (id !== this.pointer) return;
    const p = this.toMeters(x, y);
    if (!this.panning) {
      if (Math.hypot(x - this.start.x, y - this.start.y) <= PAN_START_PX) return;
      this.panning = true;
      this.handlers.panStart(p);
    }
    this.handlers.panMove(p);
  }

  /** A pointer came up. */
  pointerUp(id: number, x: number, y: number) {
    if (id !== this.pointer) return;
    this.pointer = undefined;
    const p = this.toMeters(x, y);
    if (this.panning) this.handlers.panStop(p);
    else this.handlers.up(p);
    this.panning = false;
  }

  /**
   * A pointer was taken away (by the system, for another use of the touch), or
   * the page lost hold of it. What it was doing is given up, with no tap and no
   * drop.
   */
  pointerCancel(id: number) {
    if (id !== this.pointer) return;
    this.pointer = undefined;
    this.panning = false;
    this.handlers.cancel();
  }
}

/** What listening to the pointer on a canvas gives back */
export interface Gestures {
  /** Stop listening. */
  stop(): void;
  /**
   * Follow a pointer that went down elsewhere on the page, as if it had gone
   * down on the canvas.
   */
  adopt(pointerId: number, x: number, y: number): void;
}

/**
 * Follow the mouse or a finger on a canvas. The pointer is kept until it comes
 * up, even if it leaves the canvas.
 *
 * @param canvas The canvas.
 * @param toMeters Turns a place on the page (CSS pixels) into a place on the
 *                 screen (meters).
 * @param handlers What to tell.
 * @returns A way to stop listening, and a way to take over a pointer that went
 *          down somewhere else on the page (a button of a palette that is a
 *          page element): from then on it is followed as if it had gone down on
 *          the canvas.
 */
export function onGestures(canvas: HTMLCanvasElement, toMeters: (x: number, y: number) => Point, handlers: GestureHandlers): Gestures {
  const recognizer = new GestureRecognizer(handlers, toMeters);
  const down = (e: PointerEvent) => {
    // only the main button of a mouse, and the first of several fingers
    if (e.button !== 0 || !e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    recognizer.pointerDown(e.pointerId, e.clientX, e.clientY);
  };
  const move = (e: PointerEvent) => recognizer.pointerMove(e.pointerId, e.clientX, e.clientY);
  const up = (e: PointerEvent) => recognizer.pointerUp(e.pointerId, e.clientX, e.clientY);
  // the end of a pointer that was taken away has no place worth using (it may be 0, 0)
  const cancel = (e: PointerEvent) => recognizer.pointerCancel(e.pointerId);
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", cancel);
  // the capture is let go of after every pointer comes up (when the pointer is no longer followed, so this does nothing), and also when the page loses it some other way, which is an end that no other event reports
  canvas.addEventListener("lostpointercapture", cancel);
  return {
    stop: () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", cancel);
      canvas.removeEventListener("lostpointercapture", cancel);
    },
    // a pointer that went down on another element can be given to the canvas, which then gets its moves and its end
    adopt: (pointerId, x, y) => {
      canvas.setPointerCapture(pointerId);
      recognizer.pointerDown(pointerId, x, y);
    },
  };
}
