/**
 * The fixed sets of names the page's own state is made of: which page of its
 * own is open, and which of the blocks and the 3D view shows in a narrow
 * window.
 */

/** A page of its own that opens over the app, one at a time. */
export enum Page {
  /** The help */
  Help = "help",
  /** The examples */
  Examples = "examples",
  /** The choice of mode */
  Mode = "mode",
  /** The ways to save an STL */
  Stl = "stl",
}

/** In a narrow window there is room for one of these: which one shows. */
export enum Pane {
  /** The blocks */
  Blocks = "blocks",
  /** The 3D view */
  View = "view",
}
