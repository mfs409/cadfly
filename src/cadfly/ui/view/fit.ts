/**
 * What pressing Fit did, so that the person is told when it changed nothing
 * they can see: there was no model to frame, or the model was already framed as
 * it would be.
 */

/** What Fit did */
export enum FitResult {
  /** There was no model to frame */
  Nothing = "nothing",
  /** The camera moved to frame the model */
  Moved = "moved",
  /** The model was already framed that way, so nothing moved */
  Already = "already",
}

/** Three numbers: a place in the 3D view */
type Place = [number, number, number];

/**
 * Work out what Fit did.
 *
 * @param hasModel Is there a model to frame?
 * @param before Where the camera was and what it was looking at.
 * @param after Where it is to be, and what it is to look at.
 * @param distance How far the camera is to be from what it looks at: what a
 *                 move is measured against.
 */
export function fitResult(hasModel: boolean, before: { position: Place; target: Place }, after: { position: Place; target: Place }, distance: number): FitResult {
  if (!hasModel) return FitResult.Nothing;
  const apart = (a: Place, b: Place) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  // a move too small to see (a thousandth of the distance) is none
  const small = Math.max(distance, 1e-9) * 1e-3;
  return apart(before.position, after.position) <= small && apart(before.target, after.target) <= small ? FitResult.Already : FitResult.Moved;
}

/**
 * What to tell the person about what Fit did.
 *
 * @param result What it did.
 * @returns Words, or undefined when the view moved and says it for itself.
 */
export function fitMessage(result: FitResult): string | undefined {
  if (result === FitResult.Nothing) return "There is nothing to fit: no shape is showing yet.";
  if (result === FitResult.Already) return "The whole model is already in view.";
  return undefined;
}
