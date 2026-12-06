/**
 * The plain rules the drawing pools use: how a drawn thing sits with respect to
 * a clip rectangle, how big text is on screen, and how a color is split for the
 * graphics library. They are functions of numbers and text, so they can be
 * checked without a screen.
 */

/** A box on the screen, given by its edges, in pixels */
export interface Bounds {
  /** The left edge. */
  minX: number;
  /** The top edge (down is positive). */
  minY: number;
  /** The right edge. */
  maxX: number;
  /** The bottom edge. */
  maxY: number;
}

/** How a thing sits with respect to a clip rectangle */
export enum Placement {
  /** All of it is inside the rectangle, so it needs no clipping */
  Inside,
  /** Some of it is inside and some outside, so it has to be clipped */
  Crossing,
  /** None of it is inside the rectangle, so it is not drawn at all */
  Outside,
}

/**
 * How a thing sits with respect to a clip rectangle. A thing that only touches
 * the rectangle's edge is outside it.
 *
 * @param b The thing's box.
 * @param clip The clip rectangle, as a box.
 */
export function placement(b: Bounds, clip: Bounds): Placement {
  if (b.maxX <= clip.minX || b.minX >= clip.maxX || b.maxY <= clip.minY || b.minY >= clip.maxY) return Placement.Outside;
  if (b.minX >= clip.minX && b.maxX <= clip.maxX && b.minY >= clip.minY && b.maxY <= clip.maxY) return Placement.Inside;
  return Placement.Crossing;
}

/**
 * The box of a rectangle given as a corner and a size.
 *
 * @param r The rectangle.
 */
export const boundsOf = (r: { x: number; y: number; w: number; h: number }): Bounds => ({ minX: r.x, minY: r.y, maxX: r.x + r.w, maxY: r.y + r.h });

/**
 * How many pixels make a size of text of one unit: a text size of 75 is as many
 * pixels high as there are pixels in a meter, so that text keeps its size
 * beside the blocks when the window is made bigger or smaller.
 */
const TEXT_UNITS_PER_METER = 75;

/**
 * The least that text is, as a share of the size the drawing asks for, in
 * pixels: text of size 20 is never smaller than 16 pixels. Text does not keep
 * shrinking with the window, because a tablet is held close and small text is
 * hard to read on it; what is drawn from the width of its text (a chip, a
 * button, a line of words) simply grows, and the layout fits itself to that.
 */
const LEAST_SHARE = 0.8;

/** The smallest text there ever is, in pixels, whatever size is asked for */
const LEAST_PIXELS = 11;

/**
 * How big text is on screen, in pixels, as a whole number: it grows and shrinks
 * with the window, but not below the least that can be read.
 *
 * @param size The size the drawing asks for.
 * @param pixelsPerMeter How many pixels make a meter at the window's size.
 */
export function fontPixels(size: number, pixelsPerMeter: number): number {
  const scaled = Math.floor((size * pixelsPerMeter) / TEXT_UNITS_PER_METER);
  return Math.max(scaled, Math.round(size * LEAST_SHARE), LEAST_PIXELS);
}

/**
 * Split a "#rrggbb" or "#rrggbbaa" color into the color and how opaque it is,
 * as the graphics library wants them.
 *
 * @param color The color.
 */
export function splitColor(color: string): { color: string; alpha: number } {
  return color.length === 9 ? { color: color.slice(0, 7), alpha: parseInt(color.slice(7), 16) / 255 } : { color, alpha: 1 };
}

/**
 * How wide a line is on screen, in pixels: whole pixels, never thinner than
 * one, so that a line looks the same wherever it falls.
 *
 * @param meters The width in meters.
 * @param pixelsPerMeter How many pixels make a meter.
 */
export const linePixels = (meters: number, pixelsPerMeter: number): number => Math.max(1, Math.round(meters * pixelsPerMeter));
