import { describe, expect, test } from "vitest";
import { sharedKernel } from "./helpers/kernel";
import type { MeshData, Vec3 } from "../src/cadfly/geometry/kernel";
import { SurfaceIndex } from "../src/cadfly/geometry/raycast";

/**
 * Casting rays at a surface: the nearest hit, the way the surface faces there,
 * misses, rays that start inside, and a tree of boxes that finds the same
 * triangle as looking at every triangle would.
 */

/** The geometry kernel the surfaces are made with. */
const k = await sharedKernel();

/** The surface of a box centered on the origin. */
const box = (w: number, d: number, h: number) => new SurfaceIndex(k.box(w, d, h).mesh());

/** Compare two vectors to a few decimals. */
const close = (got: Vec3 | undefined, want: Vec3) => {
  expect(got).toBeDefined();
  want.forEach((v, i) => expect(got![i]).toBeCloseTo(v, 6));
};

describe("a ray at a box", () => {
  // x from -10 to 10, y from -5 to 5, z from -3 to 3
  const b = box(20, 10, 6);

  test("hits the top from above, where the distance and the normal say", () => {
    const hit = b.cast([3, 2, 20], [0, 0, -1]);
    expect(hit?.distance).toBeCloseTo(17, 9);
    close(hit?.point, [3, 2, 3]);
    close(hit?.normal, [0, 0, 1]);
  });

  test("hits the side from the side, and the end from the end", () => {
    close(b.cast([-50, 1, 0], [1, 0, 0])?.normal, [-1, 0, 0]);
    close(b.cast([-50, 1, 0], [1, 0, 0])?.point, [-10, 1, 0]);
    close(b.cast([0, 50, 0], [0, -1, 0])?.normal, [0, 1, 0]);
  });

  test("does not need the direction to be of length 1", () => {
    expect(b.cast([0, 0, 20], [0, 0, -7])?.distance).toBeCloseTo(17, 9);
  });

  test("hits the near face first, and its normal faces out even when the ray comes from inside", () => {
    expect(b.cast([0, 0, 20], [0, 0, -1])?.point[2]).toBeCloseTo(3, 9);
    const inside = b.cast([0, 0, 0], [0, 0, 1]);
    expect(inside?.distance).toBeCloseTo(3, 9);
    close(inside?.normal, [0, 0, 1]);
  });

  test("misses when it goes past, or away, or is too short", () => {
    expect(b.cast([30, 0, 20], [0, 0, -1])).toBeUndefined();
    expect(b.cast([0, 0, 20], [0, 0, 1])).toBeUndefined();
    expect(b.cast([0, 0, 20], [0, 0, -1], 10)).toBeUndefined();
    expect(b.cast([0, 0, 20], [0, 0, -1], 17.5)?.distance).toBeCloseTo(17, 9);
  });

  test("a ray along the top face, or starting on the surface and going away, does not hit it", () => {
    expect(b.cast([-50, 0, 3], [1, 0, 0])).toBeUndefined();
    expect(b.cast([0, 0, 3], [0, 0, 1])).toBeUndefined();
  });

  test("refuses a ray with no direction", () => {
    expect(() => b.cast([0, 0, 0], [0, 0, 0])).toThrow("direction");
  });
});

describe("a ray at a curved surface", () => {
  test("hits a sphere close to where its radius says, with the normal pointing out from the center", () => {
    const s = new SurfaceIndex(k.sphere(10, 64).mesh());
    for (const direction of [[1, 0, 0], [0, 1, 1], [-1, 2, 3], [0.3, -0.4, -0.5]] as Vec3[]) {
      const length = Math.hypot(...direction);
      const from = direction.map((d) => (-d / length) * 40) as Vec3; // cast: map keeps the three numbers
      const hit = s.cast(from, direction);
      expect(hit).toBeDefined();
      // the corners of the triangles are on the sphere, and the middles are a little inside it
      expect(Math.hypot(...hit!.point)).toBeGreaterThan(9.9);
      expect(Math.hypot(...hit!.point)).toBeLessThanOrEqual(10 + 1e-6);
      const outward = hit!.point.map((p) => p / Math.hypot(...hit!.point));
      const dot = outward.reduce((sum, o, i) => sum + o * hit!.normal[i], 0);
      expect(dot).toBeGreaterThan(0.99);
    }
  });
});

describe("the tree of boxes", () => {
  /** The hit that looking at every triangle in turn finds, worked out another way: where the ray meets the triangle's plane, and whether that point is on the inner side of all three edges. */
  function bruteForce(mesh: MeshData, origin: Vec3, dir: Vec3): number | undefined {
    const minus = (p: number[], q: number[]) => p.map((v, i) => v - q[i]);
    const dotOf = (p: number[], q: number[]) => p.reduce((sum, v, i) => sum + v * q[i], 0);
    const crossOf = (p: number[], q: number[]) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    let best: number | undefined;
    for (let t = 0; t < mesh.indices.length / 3; t++) {
      const [a, b, c] = [0, 1, 2].map((i) => Array.from(mesh.positions.subarray(mesh.indices[t * 3 + i] * 3, mesh.indices[t * 3 + i] * 3 + 3)));
      const normal = crossOf(minus(b, a), minus(c, a));
      const along = dotOf(dir, normal);
      if (Math.abs(along) < 1e-12) continue;
      const s = dotOf(minus(a, origin), normal) / along;
      if (!(s > 1e-9) || (best !== undefined && s >= best)) continue;
      const point = origin.map((o, i) => o + dir[i] * s);
      const inside = [[a, b], [b, c], [c, a]].every(([from, to]) => dotOf(crossOf(minus(to, from), minus(point, from)), normal) >= 0);
      if (inside) best = s;
    }
    return best;
  }

  test("finds the same distance as looking at every triangle, for many rays at a part with many triangles", () => {
    const part = k.union(k.subtract(k.sphere(12, 48), k.place(k.cylinder(4, 4, 40, 24), { position: [0, 0, -20] })), k.place(k.box(30, 6, 6), { position: [0, 0, 14] }));
    const mesh = part.mesh();
    expect(mesh.indices.length / 3).toBeGreaterThan(1000);
    const index = new SurfaceIndex(mesh);
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    let hits = 0;
    for (let i = 0; i < 300; i++) {
      // from a point far off, toward a point somewhere in the part
      const from: Vec3 = [random() * 60, random() * 60, random() * 60];
      const target: Vec3 = [random() * 12, random() * 12, random() * 12];
      const dir: Vec3 = [target[0] - from[0], target[1] - from[1], target[2] - from[2]];
      const length = Math.hypot(...dir);
      const got = index.cast(from, dir)?.distance;
      const want = bruteForce(mesh, from, dir.map((d) => d / length) as Vec3); // cast: map keeps the three numbers
      if (want === undefined) expect(got).toBeUndefined();
      else expect(got).toBeCloseTo(want, 6);
      if (got !== undefined) hits++;
    }
    // the check means nothing if almost nothing was hit
    expect(hits).toBeGreaterThan(100);
  });

  test("a surface with no triangles is missed by every ray", () => {
    const empty = new SurfaceIndex({ positions: new Float32Array(0), indices: new Uint32Array(0) });
    expect(empty.triangles).toBe(0);
    expect(empty.cast([0, 0, 0], [0, 0, 1])).toBeUndefined();
  });
});
