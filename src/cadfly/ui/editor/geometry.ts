import type { ZIndex } from "../pool";
import type { Point } from "../../language/types";

/**
 * Where things go in the room the blocks have, and the other fixed sizes the
 * editor is built from: the room's margins, how close a drag has to be to
 * things, and the stacking of what is drawn.
 */

/** The room at each side of the program in the workspace, in meters */
const WORK_MARGIN = 0.25;

/**
 * The room the blocks have, in meters: all of the canvas, which the page gives
 * to the blocks alone (the bars, the palette and the 3D view are page elements
 * beside it).
 */
export interface Frame {
  /** How wide the canvas is */
  width: number;
  /** How tall the canvas is */
  height: number;
  /** Where the room begins, from the top of the canvas */
  top: number;
  /** Where the room ends, from the top of the canvas */
  bottom: number;
  /** Where the room ends, from the left of the canvas */
  right: number;
}

/**
 * The frame of a canvas: all of it.
 *
 * @param width How wide the canvas is, in meters.
 * @param height How tall the canvas is, in meters.
 */
export const fullFrame = (width: number, height: number): Frame => ({ width, height, top: 0, bottom: height, right: width });

/**
 * Where the program starts, and how wide it may get, in the scrolling
 * workspace.
 *
 * @param frame The room the blocks have.
 */
export const workArea = (frame: Frame) => {
  // below the top of the room there is a line for a script's header, then the first block
  return { x: WORK_MARGIN, y: frame.top + 0.65, width: frame.right - 2 * WORK_MARGIN };
};

/** The size of the text on blocks */
export const TEXT_SIZE = 20;
/**
 * The size of the text in the chips of a script's header (its name and its
 * inputs), which is smaller than the text of the blocks
 */
export const SCRIPT_CHIP_TEXT_SIZE = TEXT_SIZE - 3;
/** A dragged block snaps to a drop point this close to its top left corner */
export const SNAP = 0.9;
/**
 * How close (in meters) a drag has to be to the top or bottom edge of the
 * workspace for the view to scroll along with it, as time passes
 */
export const EDGE_ZONE = 0.4;
/**
 * How fast the view scrolls (in meters per second) when the pointer is right at
 * the top or bottom edge. Scrolling is slower the nearer the pointer is to the
 * inner side of the edge zone, and stops outside it.
 */
export const EDGE_SPEED = 5;
/**
 * Where the top left of a block taken from the palette is, relative to the
 * pointer, so the pointer holds it near its middle
 */
export const PALETTE_GRAB = { dx: -0.6, dy: -0.28 };
/**
 * How far below the last thing the workspace can be scrolled, so there is room
 * to drop blocks under it
 */
export const ROOM_BELOW = 1.2;
/**
 * How to scroll a rectangle into sight: the room to leave above and below it,
 * and where it goes when the view has to move
 */
export interface RevealHow {
  /** The room to leave above and below the rectangle, in meters. */
  margin: { top: number; bottom: number };
  /**
   * How far below the top of the view the rectangle goes when the view has to
   * move, in meters.
   */
  lead: number;
}

/**
 * How close to the top and bottom of the view a field has to be before it is
 * scrolled into sight, and how far below the top it is then put
 */
export const FIELD_REVEAL: RevealHow = { margin: { top: 0.3, bottom: 0.6 }, lead: 1.5 };
/**
 * The same for the block with a problem, which is only scrolled to when it is
 * out of sight altogether
 */
export const PROBLEM_REVEAL: RevealHow = { margin: { top: 0, bottom: 0 }, lead: 1 };
/**
 * The smallest size, in CSS pixels, that a thing to touch is given: a button or
 * field drawn smaller than this has a larger area to touch it by, where there
 * is room. It is about 9 mm on a tablet screen, which is what a fingertip
 * needs.
 */
export const MIN_TARGET_PX = 44;

/**
 * A stacking order the pools accept. It only has -4 to 4 (anything else is
 * brought into that range), and a carried block with a power switch asks for 5.
 *
 * @param n The order wanted.
 */
export const zIndex = (n: number) => Math.max(-4, Math.min(4, n)) as ZIndex;

/**
 * Is this point over the part of the canvas that shows the program?
 *
 * @param p The point, in meters.
 * @param frame The room the blocks have.
 */
export const inWorkspace = (p: Point, frame: Frame) => p.x >= 0 && p.x <= frame.right && p.y >= frame.top && p.y <= frame.bottom;

/**
 * How far past the trash's edge the pointer is still over it, in meters, so
 * that it is easy to hit
 */
const TRASH_REACH = 0.15;

/**
 * Where the trash is while something is carried: a strip down the whole right
 * edge of the program's room, two touches wide, so that blocks are thrown away
 * by carrying them to the right, wherever they are. It is drawn a margin in
 * from the room's edges, so that it does not touch the 3D view beside it.
 *
 * @param size How big a thing to touch is: the strip is twice as wide.
 * @param frame The room the blocks have.
 */
export const trashRect = (size: number, frame: Frame) => ({ x: frame.right - WORK_MARGIN - 2 * size, y: frame.top + WORK_MARGIN, w: 2 * size, h: frame.bottom - frame.top - 2 * WORK_MARGIN });

/**
 * Is this point over the trash (or within a little of it)? Anywhere in the
 * room's height counts, and so does the margin to the room's edge, since the
 * trash is as tall as the room.
 *
 * @param p The point, in meters.
 * @param size How big a thing to touch is.
 * @param frame The room the blocks have.
 */
export function overTrash(p: Point, size: number, frame: Frame): boolean {
  const r = trashRect(size, frame);
  return p.x >= r.x - TRASH_REACH && p.x <= frame.right && p.y >= frame.top && p.y <= frame.bottom;
}
