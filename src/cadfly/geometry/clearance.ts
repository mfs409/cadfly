import type { Kernel, Solid } from "./kernel";

/**
 * Whether solids get in each other's way: how much two overlap. It knows
 * nothing of blocks, so the same rule decides when a program's shapes are drawn
 * red.
 */

/**
 * Two solids must overlap by more than this much volume (mm3) to count as
 * overlapping: faces that meet, or touch along a rounding error, are fine.
 */
export const OVERLAP_VOLUME = 1e-3;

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
