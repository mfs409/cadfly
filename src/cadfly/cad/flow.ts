/**
 * The blocks that set a variable, repeat what they hold or choose between two
 * branches, and the places they may be in. Among shapes they are one block
 * type each, and in a list of points (a polygon's points, a solid's vertices, a
 * sweep's path) each is a block type of its own, so that a list of points
 * holds only blocks that make points. This knows nothing of what any block
 * builds.
 */

/** The kinds of place a `set`, `repeat` or `if` may be in. */
export enum FlowContext {
  /** Among shapes, in a script or in a block that holds shapes */
  Shapes = "",
  /** In the list of points of a polygon */
  Points = "Point",
  /** In a list of vertices: a solid's, or a sweep's path */
  Vertices = "Vertex",
}

/** The kinds of block that make a list of points from a formula. */
export const FLOW = ["set", "repeat", "if"];

/**
 * The kind of a block of this kind in this place: a `set`, `repeat` or `if` in
 * a list of points is its own block type, and every other kind is one type.
 *
 * @param kind The kind a command has in the table.
 * @param context The place the block is in.
 */
export function variantOf(kind: string, context: FlowContext): string {
  return FLOW.includes(kind) ? `${kind}${context}` : kind;
}

/**
 * The kind a block type stands for in the table of commands: a `set`,
 * `repeat` or `if` for a place is the one command, and every other kind is its
 * own.
 *
 * @param kind The kind of a block.
 */
export function baseKind(kind: string): string {
  for (const context of [FlowContext.Points, FlowContext.Vertices]) {
    if (kind.endsWith(context) && kind.length > context.length && FLOW.includes(kind.slice(0, -context.length))) return kind.slice(0, -context.length);
  }
  return kind;
}
