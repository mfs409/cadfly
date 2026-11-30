import type { Kernel, MeshData, Solid, Vec3 } from "./kernel";

/**
 * Whether solids get in each other's way: how much two overlap, and how much a
 * solid that turns about a line overlaps one that stays still at each angle of
 * its swing. It knows nothing of blocks, so the same rule decides both when a
 * program's shapes are drawn red and when a joint is tested.
 */

/**
 * Two solids must overlap by more than this much volume (mm3) to count as
 * overlapping: faces that meet, or touch along a rounding error, are fine.
 */
export const OVERLAP_VOLUME = 1e-3;

/** The axis a solid turns about. */
export enum TurnAxis {
  /** The line runs along x. */
  X = "x",
  /** The line runs along y. */
  Y = "y",
  /** The line runs along z. */
  Z = "z",
}

/**
 * The axis that some text names. The text is what a drop-down holds, so it may
 * be anything.
 *
 * @param text The text.
 * @returns The axis it names, or undefined if it names none.
 */
export function turnAxisNamed(text: string): TurnAxis | undefined {
  return Object.values(TurnAxis).find((a) => a === text);
}

/** A turn about a line: which way the line runs, and a point it passes through */
export interface Swing {
  /** The direction of the line: along x, y or z */
  axis: TurnAxis;
  /** A point on the line */
  through: Vec3;
}

/**
 * How much two solids overlap (mm3). Solids whose boxes do not meet are not
 * intersected at all, so this is cheap for solids that are far apart.
 *
 * @param kernel The kernel to intersect with.
 * @param a One solid.
 * @param b The other.
 */
export function overlapVolume(kernel: Kernel, a: Solid, b: Solid): number {
  const p = a.bounds();
  const q = b.bounds();
  if ([0, 1, 2].some((k) => p.max[k] <= q.min[k] || q.max[k] <= p.min[k])) return 0;
  return kernel.intersect(a, b).volume();
}

/**
 * How far a solid is moved, once it has been turned about the origin, for the
 * whole to be a turn about a line: the turn takes the line's point to
 * somewhere else, and this brings it back. Nothing moves along the axis.
 *
 * @param swing The line to turn about.
 * @param degrees How far the turn is.
 */
export function turnOffset(swing: Swing, degrees: number): Vec3 {
  const axis = { x: 0, y: 1, z: 2 }[swing.axis];
  // the two other axes, in the order a turn takes the first towards the second
  const [i, j] = [[1, 2], [2, 0], [0, 1]][axis];
  const c = Math.cos((degrees * Math.PI) / 180);
  const s = Math.sin((degrees * Math.PI) / 180);
  const p = swing.through;
  const offset: Vec3 = [0, 0, 0];
  offset[i] = p[i] - (p[i] * c - p[j] * s);
  offset[j] = p[j] - (p[i] * s + p[j] * c);
  return offset;
}

/**
 * A solid turned about a line, counter-clockwise looking from the positive end
 * of the axis (the right-hand rule).
 *
 * @param kernel The kernel to place with.
 * @param solid The solid to turn.
 * @param swing The line to turn about.
 * @param degrees How far to turn.
 */
export function turnAbout(kernel: Kernel, solid: Solid, swing: Swing, degrees: number): Solid {
  if (!degrees) return solid;
  const rotation: Vec3 = [0, 0, 0];
  rotation[{ x: 0, y: 1, z: 2 }[swing.axis]] = degrees;
  return kernel.place(solid, { rotation, position: turnOffset(swing, degrees) });
}

/**
 * The angles to test a swing at: from one end of the range to the other,
 * both included, in whole degrees wherever the range allows it, and in at most
 * `MAX_STEPS` steps.
 *
 * @param from The first angle.
 * @param to The last angle (more than `from`).
 */
export function swingAngles(from: number, to: number): number[] {
  const step = Math.max(1, Math.ceil((to - from) / MAX_STEPS));
  const angles: number[] = [];
  for (let a = from; a < to; a += step) angles.push(a);
  angles.push(to);
  return angles;
}

/** A swing is tested at most this many angles */
export const MAX_STEPS = 90;

/** What a swing found at one angle */
export interface SwingStep {
  /** The angle (degrees) the moving solid was turned to */
  angle: number;
  /** How much the moving solid overlaps the still one there (mm3): 0 if it does not */
  overlap: number;
}

/**
 * Turn a solid about a line through a range of angles, and find how much it
 * overlaps the others, which stay still, at each one (their overlaps added up).
 * Overlap that is only a rounding error counts as none.
 *
 * @param kernel The kernel to work with.
 * @param stills The solids that stay where they are.
 * @param moving The solid that turns.
 * @param swing The line it turns about.
 * @param from The first angle (degrees).
 * @param to The last angle (more than `from`).
 */
export function sweepOverlap(kernel: Kernel, stills: Solid[], moving: Solid, swing: Swing, from: number, to: number): SwingStep[] {
  return swingAngles(from, to).map((angle) => {
    const turned = turnAbout(kernel, moving, swing, angle);
    const total = stills.reduce((sum, still) => {
      const volume = overlapVolume(kernel, still, turned);
      return sum + (volume > OVERLAP_VOLUME ? volume : 0);
    }, 0);
    return { angle, overlap: total };
  });
}

/**
 * The same sweep for solids that are only meshes (what the page has of them):
 * they are made into solids first.
 *
 * @param kernel The kernel to work with.
 * @param stills The meshes of the solids that stay where they are.
 * @param moving The mesh of the solid that turns.
 * @param swing The line it turns about.
 * @param from The first angle (degrees).
 * @param to The last angle (more than `from`).
 */
export function sweepOverlapOfMeshes(kernel: Kernel, stills: MeshData[], moving: MeshData, swing: Swing, from: number, to: number): SwingStep[] {
  return sweepOverlap(kernel, stills.map((m) => kernel.fromMesh(m)), kernel.fromMesh(moving), swing, from, to);
}
