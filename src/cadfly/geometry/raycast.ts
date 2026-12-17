import type { MeshData, Vec3 } from "./kernel";
import { cross, dot, sub, unit } from "./vec";

/**
 * Finding where a ray meets a surface made of triangles. The triangles are
 * kept in a tree of boxes, so that a ray looks only at the few triangles near
 * its path, however many there are. It knows nothing of blocks.
 */

/** The most triangles that a box of the tree holds without being split */
const LEAF_SIZE = 4;

/** A ray must travel at least this far before a triangle counts as hit, so that a ray that starts on a surface does not hit it again (mm) */
const MIN_DISTANCE = 1e-9;

/** How close to parallel a ray and a triangle may be (the dot product of the ray and the triangle's normal, scaled) before the ray is said to miss it */
const PARALLEL = 1e-12;

/** Where a ray met a surface */
export interface SurfaceHit {
  /** How far along the ray the hit is, in mm. */
  distance: number;
  /** Where the surface is. */
  point: Vec3;
  /** The way the surface faces at the hit: a vector of length 1 that points out of the solid, whichever side the ray came from. */
  normal: Vec3;
  /** Which triangle was hit, numbered from 0 as in the mesh. */
  triangle: number;
}

/** A surface that rays can be cast at */
export class SurfaceIndex {
  /** The corners of every triangle: nine numbers for each one, in the order of the mesh. */
  private readonly corners: Float64Array;
  /** The triangles, in the order the tree holds them: a box of the tree owns a run of this list. */
  private readonly order: Uint32Array;
  /** The least corner of each box of the tree: three numbers for each box. */
  private readonly lows: Float64Array;
  /** The greatest corner of each box of the tree: three numbers for each box. */
  private readonly highs: Float64Array;
  /** For a box that has been split, the number of its second half (its first half is the box after it); for a box that holds triangles, minus one. */
  private readonly second: Int32Array;
  /** For a box that holds triangles, where its run in `order` starts; otherwise unused. */
  private readonly start: Uint32Array;
  /** For a box that holds triangles, how many are in its run; otherwise zero. */
  private readonly count: Uint32Array;
  /** How many boxes the tree has. */
  private boxes = 0;

  /**
   * Build the tree for a surface.
   *
   * @param mesh The surface. The triangles' corners go counter-clockwise seen from outside the solid, which is what `normal` of a hit is worked out from.
   */
  constructor(mesh: MeshData) {
    const n = mesh.indices.length / 3;
    this.corners = new Float64Array(n * 9);
    const centers = new Float64Array(n * 3);
    for (let t = 0; t < n; t++) {
      for (let c = 0; c < 3; c++) {
        for (let a = 0; a < 3; a++) {
          const value = mesh.positions[mesh.indices[t * 3 + c] * 3 + a];
          this.corners[t * 9 + c * 3 + a] = value;
          centers[t * 3 + a] += value / 3;
        }
      }
    }
    this.order = Uint32Array.from({ length: n }, (_, i) => i);
    // a tree of n triangles has fewer than 2n boxes
    const room = Math.max(1, 2 * n);
    this.lows = new Float64Array(room * 3);
    this.highs = new Float64Array(room * 3);
    this.second = new Int32Array(room);
    this.start = new Uint32Array(room);
    this.count = new Uint32Array(room);
    if (n > 0) this.build(0, n, centers);
  }

  /** How many triangles the surface has. */
  get triangles(): number {
    return this.corners.length / 9;
  }

  /**
   * The first place a ray meets the surface.
   *
   * @param origin Where the ray starts.
   * @param direction Which way it goes, which need not be of length 1 but may not be zero.
   * @param maxDistance How far it may go, in mm (default: without limit).
   * @returns The nearest hit, or undefined if the ray misses. A ray that starts inside a solid hits its surface from inside.
   * @throws An error if the direction is zero.
   */
  cast(origin: Vec3, direction: Vec3, maxDistance = Infinity): SurfaceHit | undefined {
    const length = Math.hypot(...direction);
    if (!(length > 0)) throw new Error("a ray needs a direction");
    const dir = unit(direction);
    const inverse = dir.map((d) => (d === 0 ? Infinity : 1 / d));
    let best = maxDistance;
    let bestTriangle = -1;
    if (this.boxes === 0) return undefined;
    const stack = [0];
    for (let box = stack.pop(); box !== undefined; box = stack.pop()) {
      if (!this.entered(box, origin, inverse, best)) continue;
      if (this.second[box] < 0) {
        const end = this.start[box] + this.count[box];
        for (let i = this.start[box]; i < end; i++) {
          const t = this.order[i];
          const at = this.meets(t, origin, dir);
          if (at !== undefined && at < best) {
            best = at;
            bestTriangle = t;
          }
        }
      } else {
        stack.push(this.second[box], box + 1);
      }
    }
    if (bestTriangle < 0) return undefined;
    const c = this.corners;
    const o = bestTriangle * 9;
    const a: Vec3 = [c[o], c[o + 1], c[o + 2]];
    const b: Vec3 = [c[o + 3], c[o + 4], c[o + 5]];
    const d: Vec3 = [c[o + 6], c[o + 7], c[o + 8]];
    return { distance: best, point: [origin[0] + dir[0] * best, origin[1] + dir[1] * best, origin[2] + dir[2] * best], normal: unit(cross(sub(b, a), sub(d, a))), triangle: bestTriangle };
  }

  /**
   * Make the box of the tree for a run of triangles, and the boxes under it.
   *
   * @param from Where the run starts in `order`.
   * @param to Where it ends (not included).
   * @param centers The middle of every triangle, by triangle number.
   * @returns The number of the box.
   */
  private build(from: number, to: number, centers: Float64Array): number {
    const box = this.boxes++;
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++) {
      for (let k = 0; k < 9; k++) {
        const value = this.corners[this.order[i] * 9 + k];
        low[k % 3] = Math.min(low[k % 3], value);
        high[k % 3] = Math.max(high[k % 3], value);
      }
    }
    this.lows.set(low, box * 3);
    this.highs.set(high, box * 3);
    if (to - from <= LEAF_SIZE) {
      this.second[box] = -1;
      this.start[box] = from;
      this.count[box] = to - from;
      return box;
    }
    // split across the longest side, at the middle triangle
    const axis = [0, 1, 2].reduce((best, a) => (high[a] - low[a] > high[best] - low[best] ? a : best), 0);
    const run = Array.from(this.order.subarray(from, to)).sort((p, q) => centers[p * 3 + axis] - centers[q * 3 + axis]);
    this.order.set(run, from);
    const middle = (from + to) >> 1;
    this.build(from, middle, centers);
    this.second[box] = this.build(middle, to, centers);
    return box;
  }

  /**
   * Does a ray reach a box of the tree, before it has gone as far as the best hit so far?
   *
   * @param box The number of the box.
   * @param origin Where the ray starts.
   * @param inverse One over each part of the ray's direction.
   * @param limit How far the ray may go.
   */
  private entered(box: number, origin: Vec3, inverse: number[], limit: number): boolean {
    let near = 0;
    let far = limit;
    for (let a = 0; a < 3; a++) {
      let t0 = (this.lows[box * 3 + a] - origin[a]) * inverse[a];
      let t1 = (this.highs[box * 3 + a] - origin[a]) * inverse[a];
      // a ray parallel to a side, starting outside it, gives 0 * infinity
      if (Number.isNaN(t0)) t0 = origin[a] < this.lows[box * 3 + a] ? Infinity : -Infinity;
      if (Number.isNaN(t1)) t1 = origin[a] > this.highs[box * 3 + a] ? Infinity : -Infinity;
      if (t0 > t1) [t0, t1] = [t1, t0];
      near = Math.max(near, t0);
      far = Math.min(far, t1);
      if (near > far) return false;
    }
    return true;
  }

  /**
   * How far along a ray a triangle is met, from either side.
   *
   * @param t The triangle.
   * @param origin Where the ray starts.
   * @param dir Which way it goes, of length 1.
   * @returns The distance, or undefined if the ray misses it or runs parallel to it.
   */
  private meets(t: number, origin: Vec3, dir: Vec3): number | undefined {
    const c = this.corners;
    const o = t * 9;
    const e1: Vec3 = [c[o + 3] - c[o], c[o + 4] - c[o + 1], c[o + 5] - c[o + 2]];
    const e2: Vec3 = [c[o + 6] - c[o], c[o + 7] - c[o + 1], c[o + 8] - c[o + 2]];
    const p = cross(dir, e2);
    const det = dot(e1, p);
    if (Math.abs(det) < PARALLEL * Math.hypot(...e1) * Math.hypot(...e2)) return undefined;
    const s: Vec3 = [origin[0] - c[o], origin[1] - c[o + 1], origin[2] - c[o + 2]];
    const u = dot(s, p) / det;
    if (u < 0 || u > 1) return undefined;
    const q = cross(s, e1);
    const v = dot(dir, q) / det;
    if (v < 0 || u + v > 1) return undefined;
    const distance = dot(e2, q) / det;
    return distance > MIN_DISTANCE ? distance : undefined;
  }
}
