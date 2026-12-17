import type { Kernel, Solid, Vec3 } from "./kernel";
import type { Axis, Side } from "./arrange";
import { Side as SideOf } from "./arrange";
import { SurfaceIndex } from "./raycast";
import { cross, dot, unit } from "./vec";

/**
 * Standing solids on a surface that is not flat: each solid is moved along a
 * line to where it meets the surface, and tipped so that it points away from
 * the surface there. The solids are never changed in place: each function
 * gives new ones.
 */

/** A turn, as a 3 by 3 matrix of rows: it is applied to a vector by multiplying it from the left */
type Turn = [Vec3, Vec3, Vec3];

/**
 * The shortest turn that takes one direction to another.
 *
 * @param from A direction of length 1.
 * @param to Another direction of length 1.
 * @returns The turn. When the directions are opposite, the turn is half a turn about an axis at right angles to them, since any would do.
 */
export function turnBetween(from: Vec3, to: Vec3): Turn {
  const c = dot(from, to);
  if (c > 1 - 1e-12) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  let axis: Vec3;
  let s: number;
  if (c < -1 + 1e-12) {
    // opposite: turn half a turn about any axis at right angles to `from`
    axis = unit(Math.abs(from[0]) < 0.9 ? cross(from, [1, 0, 0]) : cross(from, [0, 1, 0]));
    s = 0;
  } else {
    const v = cross(from, to);
    s = Math.hypot(...v);
    axis = unit(v);
  }
  // Rodrigues' formula for a turn by the angle whose cosine is c and sine is s about axis
  const [x, y, z] = axis;
  const t = 1 - c;
  return [
    [c + x * x * t, x * y * t - z * s, x * z * t + y * s],
    [y * x * t + z * s, c + y * y * t, y * z * t - x * s],
    [z * x * t - y * s, z * y * t + x * s, c + z * z * t],
  ];
}

/**
 * The three angles, in degrees, that give a turn when a solid is turned about
 * x, then y, then z (the order that `Placement.rotation` uses).
 *
 * @param m The turn.
 */
export function anglesOf(m: Turn): Vec3 {
  const deg = 180 / Math.PI;
  const sinY = -m[2][0];
  if (Math.abs(sinY) > 1 - 1e-9) {
    // pointing straight along x: the turns about x and z are the same turn, so all of it is given to x
    return [Math.atan2(-m[1][2], m[1][1]) * deg, Math.sign(sinY) * 90, 0];
  }
  return [Math.atan2(m[2][1], m[2][2]) * deg, Math.asin(sinY) * deg, Math.atan2(m[1][0], m[0][0]) * deg];
}

/**
 * Stand solids on a surface. Each solid is looked at from the side that the
 * rays come from: the middle of its two other dimensions says where on the
 * surface it goes, and its face toward the surface is the foot. A ray goes
 * from there toward the surface, and the solid is moved so that its foot is on
 * the place the ray meets, and turned about the foot so that the direction it
 * stood in (away from the surface, along the axis) becomes the direction the
 * surface faces there. A solid is not turned about that direction.
 *
 * @param k The kernel to make the moved copies with.
 * @param surface The solid whose surface is stood on (it stays where it is).
 * @param solids The solids to give moved copies of.
 * @param axis The axis the rays run along.
 * @param side Which end of the axis the rays start from: "high" for rays that go down onto the surface (and solids that stand up from it), "low" for rays that go up to it.
 * @param sink How far each solid is pushed into the surface, against the way it faces, in mm. A solid that only touches the surface (the flat bottom of a post on a curve) is not joined to it, so a little sink makes them one.
 * @returns The moved copies, in the order of `solids`; a solid whose ray misses the surface has none (undefined).
 */
export function standOnSurface(k: Kernel, surface: Solid, solids: Solid[], axis: Axis, side: Side, sink = 0): (Solid | undefined)[] {
  const index = new SurfaceIndex(surface.mesh());
  const reach = surface.bounds();
  const high = side === SideOf.High;
  const along: Vec3 = [0, 0, 0];
  along[axis] = high ? -1 : 1;
  const away: Vec3 = [0, 0, 0];
  away[axis] = high ? 1 : -1;
  return solids.map((solid) => {
    const { min, max } = solid.bounds();
    const foot: Vec3 = [0, 0, 0];
    for (let a = 0; a < 3; a++) foot[a] = a === axis ? (high ? min[a] : max[a]) : (min[a] + max[a]) / 2;
    // a ray starts a little beyond the surface's bounds, so that it starts outside the surface
    const origin: Vec3 = [foot[0], foot[1], foot[2]];
    origin[axis] = high ? reach.max[axis] + 1 : reach.min[axis] - 1;
    const hit = index.cast(origin, along);
    if (!hit) return undefined;
    const atFoot = k.place(solid, { position: [-foot[0], -foot[1], -foot[2]] });
    return k.place(atFoot, { rotation: anglesOf(turnBetween(away, hit.normal)), position: [hit.point[0] - hit.normal[0] * sink, hit.point[1] - hit.normal[1] * sink, hit.point[2] - hit.normal[2] * sink] });
  });
}

/** The most points a solid may have after its edges are cut for bending, so that a very fine cut on a big shape cannot stall the page */
const MAX_BENT_POINTS = 150_000;

/**
 * Bend solids to fit a surface. Every point of a solid is moved along the
 * axis to where it meets the surface, and kept the same height above it that
 * it had above the solid's foot (the face toward the surface, which ends up
 * on the surface). So a flat plate lies on a curve and takes its shape, where
 * `standOnSurface` would only tip it. The height is measured along the axis
 * and not along the surface's normal, which keeps the bend smooth, but a plate
 * is thinner than it was where the surface is steep.
 *
 * @param k The kernel to make the bent copies with.
 * @param surface The solid whose surface is lain on (it stays where it is).
 * @param solids The solids to give bent copies of.
 * @param axis The axis the rays run along.
 * @param side Which end of the axis the rays start from, as for `standOnSurface`.
 * @param sink How far each solid is pushed into the surface, in mm.
 * @param maxEdge The longest edge to leave in a solid before it is bent, in mm: the smaller, the smoother the bend.
 * @returns The bent copies, in the order of `solids`; one that is not all over the surface has none (undefined).
 * @throws An error if a solid has too many points once cut, or cannot be bent without folding over itself.
 */
export function conformToSurface(k: Kernel, surface: Solid, solids: Solid[], axis: Axis, side: Side, sink: number, maxEdge: number): (Solid | undefined)[] {
  const index = new SurfaceIndex(surface.mesh());
  const reach = surface.bounds();
  const high = side === SideOf.High;
  const along: Vec3 = [0, 0, 0];
  along[axis] = high ? -1 : 1;
  return solids.map((solid) => {
    const { min, max } = solid.bounds();
    const foot = high ? min[axis] : max[axis];
    // the size of the cut solid is worked out from the edge length, before it is made
    const spread = [0, 1, 2].map((a) => max[a] - min[a]);
    const area = 2 * (spread[0] * spread[1] + spread[1] * spread[2] + spread[0] * spread[2]);
    if (area / (maxEdge * maxEdge) > MAX_BENT_POINTS) throw new Error("the shape is too big to bend at this detail: use a larger edge length");
    let missed = false;
    const bent = k.warp(solid, maxEdge, (p) => {
      const origin: Vec3 = [p[0], p[1], p[2]];
      origin[axis] = high ? reach.max[axis] + 1 : reach.min[axis] - 1;
      const hit = index.cast(origin, along);
      if (!hit) {
        missed = true;
        return p;
      }
      const to: Vec3 = [hit.point[0], hit.point[1], hit.point[2]];
      // height above the foot, less the sink, on the far side of the surface from the rays
      to[axis] += (high ? 1 : -1) * (Math.abs(p[axis] - foot) - sink);
      return to;
    });
    return missed ? undefined : bent;
  });
}
