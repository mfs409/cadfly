import { splitColor } from "./piecemath";

/**
 * The little pictures on buttons and switches, drawn as paths: an eye that is
 * open or shut, a power symbol, a trash can. Each is drawn in a square in the
 * middle of the box it is given, from lines and curves, so that it stays sharp
 * at any size.
 */

/** The pictures */
export enum Icon {
  /** An open eye: the block shows */
  Eye,
  /** An eye with a line through it: the block is hidden */
  EyeOff,
  /** A ring that is open at the top, with a bar down into the gap */
  Power,
  /** A can with a lid and a handle */
  Trash,
}

/** How a line is drawn */
export interface StrokeLook {
  /** The color of the line, "#rrggbb". */
  color: string;
  /** How opaque the line is, from 0 (not seen) to 1 (solid). */
  alpha: number;
  /** How wide the line is, in pixels. */
  width: number;
  /** How the ends of a line are finished. */
  cap: "round";
  /** How two lines that meet are joined. */
  join: "round";
}

/**
 * What an icon needs to draw on: the part of a graphics object that makes
 * paths. The graphics library's own object has all of it.
 */
export interface Pen {
  /** Start a new path at a point (in pixels). */
  moveTo(x: number, y: number): unknown;
  /** Draw a straight line from where the path is to a point (in pixels). */
  lineTo(x: number, y: number): unknown;
  /** Draw a curve to a point, pulled toward a control point (all in pixels). */
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): unknown;
  /** Draw an arc of a circle, from one angle to another (in radians). */
  arc(x: number, y: number, radius: number, start: number, end: number, counterclockwise?: boolean): unknown;
  /** Add a circle to the path, with its middle and radius in pixels. */
  circle(x: number, y: number, radius: number): unknown;
  /** Join the end of the path back to where it started. */
  closePath(): unknown;
  /** Draw the path as a line. */
  stroke(look: StrokeLook): unknown;
  /** Fill the path with a color. */
  fill(look: { color: string; alpha: number }): unknown;
}

/** How much of the smaller side of a box an icon fills */
const FILL = 0.62;

/**
 * Draw an icon in the middle of a box.
 *
 * @param pen What to draw on.
 * @param icon Which picture.
 * @param box Where the box is, in pixels.
 * @param color The color of the picture, "#rrggbb" or "#rrggbbaa".
 * @param width How wide its lines are, in pixels.
 */
export function drawIcon(pen: Pen, icon: Icon, box: { x: number; y: number; w: number; h: number }, color: string, width: number) {
  const half = (Math.min(box.w, box.h) * FILL) / 2;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  /**
   * A place in the picture, which goes from -1 to 1 across and down, as a place
   * in the box
   */
  const at = (u: number, v: number) => ({ x: cx + u * half, y: cy + v * half });
  const move = (u: number, v: number) => pen.moveTo(at(u, v).x, at(u, v).y);
  const line = (u: number, v: number) => pen.lineTo(at(u, v).x, at(u, v).y);
  const curve = (cu: number, cv: number, u: number, v: number) => pen.quadraticCurveTo(at(cu, cv).x, at(cu, cv).y, at(u, v).x, at(u, v).y);
  const { color: rgb, alpha } = splitColor(color);
  const stroke = () => pen.stroke({ color: rgb, alpha, width, cap: "round", join: "round" });
  const dot = (u: number, v: number, r: number) => pen.circle(at(u, v).x, at(u, v).y, r * half);

  switch (icon) {
    case Icon.Eye:
    case Icon.EyeOff: {
      // the almond: the upper lid and the lower lid, from corner to corner
      move(-1, 0);
      curve(0, -1.25, 1, 0);
      curve(0, 1.25, -1, 0);
      pen.closePath();
      stroke();
      // the iris
      dot(0, 0, 0.36);
      pen.fill({ color: rgb, alpha });
      if (icon === Icon.EyeOff) {
        // a line from corner to corner, across it all
        move(-0.9, -0.95);
        line(0.9, 0.95);
        stroke();
      }
      return;
    }
    case Icon.Power: {
      // a ring that is open at the top (from a little right of the top, all the way round to a little left of it) and a bar into the gap
      const c = at(0, 0.12);
      const r = 0.7 * half;
      const start = -Math.PI / 3;
      // the pen goes to where the arc begins first: an arc is joined by a line to wherever the pen was
      pen.moveTo(c.x + r * Math.cos(start), c.y + r * Math.sin(start));
      pen.arc(c.x, c.y, r, start, (4 * Math.PI) / 3);
      stroke();
      move(0, -0.95);
      line(0, -0.05);
      stroke();
      return;
    }
    case Icon.Trash: {
      // the lid, and a handle over it
      move(-0.85, -0.45);
      line(0.85, -0.45);
      stroke();
      move(-0.3, -0.45);
      line(-0.3, -0.85);
      line(0.3, -0.85);
      line(0.3, -0.45);
      stroke();
      // the body, a little narrower at the bottom
      move(-0.6, -0.3);
      line(-0.5, 0.9);
      line(0.5, 0.9);
      line(0.6, -0.3);
      stroke();
      // the slits
      for (const u of [-0.2, 0, 0.2]) {
        move(u, -0.05);
        line(u, 0.6);
      }
      stroke();
      return;
    }
  }
}
