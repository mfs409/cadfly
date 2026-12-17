import type { Flat, Solid } from "../geometry/kernel";

/**
 * What a running program builds: a solid, or a flat shape in its own u, v
 * plane. These are results of running a program, which the block language
 * itself knows nothing about.
 */

/**
 * A flat shape: 2D, in its own u,v plane. A block like rectangle or circle
 * builds one, and a block like extrude or revolve turns one into a solid.
 */
export interface FlatPiece {
  /** Tells a flat shape from a solid */
  kind: "flat";
  /** The shape itself */
  flat: Flat;
  /** Is it a hole, to be cut out of the flat shapes beside it */
  hole?: boolean;
  /**
   * The shapes that were put together to make `flat`, lowest first (a
   * rectangle with a circle in the middle: two), so the view can draw each
   * one's outline, which the joined shape does not show. Always has at least
   * one entry: when `flat` is a single piece, the list is just `[flat]`.
   */
  pieces: Flat[];
}

/**
 * What a block can build: a solid (3D), or a flat shape (2D, in its own u,v
 * plane)
 */
export type Shape = Solid | FlatPiece;

/** Is this shape a flat one (and not a solid)? */
export function isFlat(s: Shape): s is FlatPiece {
  return (s as FlatPiece).kind === "flat";
}
