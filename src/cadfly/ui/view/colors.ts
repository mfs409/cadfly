import { type Tokens, colorNumber } from "blockspression/src/ui/tokens";

/**
 * The colors of the 3D view, by what they are for. They are numbers, as the
 * drawing library takes them, and they are made from the named values of the
 * style sheet, so that no color is written in the code that draws.
 */

/** The colors of the 3D view */
export interface ViewColors {
  /** The background of the view, behind the grid */
  background: number;
  /** The grid's center lines */
  gridCenter: number;
  /** The grid's lines other than its center lines */
  gridLine: number;
  /**
   * The colors given to shapes, in turn. None is red: red is kept for a shape
   * that overlaps another (`clash`).
   */
  shapes: number[];
  /** The line a joint turns about */
  jointAxis: number;
  /** A shape that overlaps another */
  clash: number;
  /**
   * The shapes of a change that is only proposed, drawn see-through over what
   * is there
   */
  ghost: number;
  /** The lines drawn at the edges of a shape */
  edge: number;
  /** The boundary line of a flat shape or a sketch */
  sketchEdge: number;
  /** The edges of a piece of a flat shape */
  pieceEdge: number;
  /** The fill of a face mark */
  face: number;
  /** The outline of a face mark, and the tag behind a face's name */
  faceOutline: number;
  /** The fill of a face mark that has the problem */
  brokenFace: number;
  /** The outline of a face mark that has the problem */
  brokenFaceOutline: number;
  /** A corner's dot, and the ring round a corner's number */
  dot: number;
  /** The ring around a corner's dot */
  dotRing: number;
  /** The digits of a corner's number */
  tagInk: number;
  /**
   * The light parts of the marks: the fill of a number's disc, the words of a
   * face's name, and the ground of the stripes on the back of a face
   */
  markLight: number;
  /** The ambient light, and the sun */
  light: number;
}

/**
 * The colors of the 3D view that the style sheet describes.
 *
 * @param read Reads a token of the style sheet by name.
 */
export function viewColorsFromTokens(read: Tokens): ViewColors {
  const view = (name: string) => colorNumber(read(`--view3d-${name}`));
  return {
    background: view("background"),
    gridCenter: view("grid-center"),
    gridLine: view("grid-line"),
    shapes: [1, 2, 3, 4, 5, 6].map((i) => view(`shape-${i}`)),
    jointAxis: view("joint-axis"),
    clash: view("clash"),
    ghost: view("ghost"),
    edge: view("edge"),
    sketchEdge: view("sketch-edge"),
    pieceEdge: view("piece-edge"),
    face: view("face"),
    faceOutline: view("face-outline"),
    brokenFace: view("broken-face"),
    brokenFaceOutline: view("broken-face-outline"),
    dot: view("dot"),
    dotRing: view("dot-ring"),
    tagInk: view("tag-ink"),
    markLight: view("mark-light"),
    light: view("light"),
  };
}
