import { describe, expect, test } from "vitest";
import { sharedKernel } from "./helpers/kernel";
import { Side } from "../src/cadfly/geometry/arrange";
import type { Vec3 } from "../src/cadfly/geometry/kernel";
import { anglesOf, conformToSurface, standOnSurface, turnBetween } from "../src/cadfly/geometry/surface";

/**
 * Standing solids on a surface: the turn that takes one direction to another,
 * the three angles that make it, and a post stood on a ball, a slope and a flat
 * plate with the real kernel.
 */

/** The geometry kernel the shapes are made with. */
const k = await sharedKernel();

/** A vector turned by a matrix. */
const apply = (m: Vec3[], v: Vec3): Vec3 => [0, 1, 2].map((r) => m[r][0] * v[0] + m[r][1] * v[1] + m[r][2] * v[2]) as Vec3; // cast: map over three rows gives three numbers

/** Compare two vectors to a few decimals. */
const close = (got: Vec3, want: Vec3) => want.forEach((v, i) => expect(got[i]).toBeCloseTo(v, 6));

describe("the turn between two directions", () => {
  test.each([
    [[0, 0, 1], [1, 0, 0]],
    [[0, 0, 1], [0, 0, -1]],
    [[0, 0, 1], [0, 0, 1]],
    [[1, 0, 0], [0, 1, 0]],
    [[0, 0, 1], [0.6, 0, 0.8]],
    [[0, 1, 0], [-0.48, -0.6, 0.64]],
  ] as Vec3[][])("takes %j to %j", (from, to) => {
    close(apply(turnBetween(from, to), from), to);
  });

  test("the angles of a turn, applied x then y then z, take the direction to the same place", () => {
    const rad = Math.PI / 180;
    for (const [from, to] of [[[0, 0, 1], [0.6, 0, 0.8]], [[0, 0, 1], [0, 0.8, 0.6]], [[0, 0, 1], [0.3, 0.4, Math.sqrt(0.75)]], [[0, 0, 1], [1, 0, 0]], [[0, 0, 1], [0, 0, -1]]] as Vec3[][]) {
      const [a, b, c] = anglesOf(turnBetween(from, to)).map((d) => d * rad);
      const rx = (v: Vec3): Vec3 => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
      const ry = (v: Vec3): Vec3 => [v[0] * Math.cos(b) + v[2] * Math.sin(b), v[1], -v[0] * Math.sin(b) + v[2] * Math.cos(b)];
      const rz = (v: Vec3): Vec3 => [v[0] * Math.cos(c) - v[1] * Math.sin(c), v[0] * Math.sin(c) + v[1] * Math.cos(c), v[2]];
      close(rz(ry(rx(from))), to);
    }
  });
});

describe("standing on a surface", () => {
  /** A thin post, 2 mm across and 10 mm tall, centered on x and y at the origin and sitting on z = 0. */
  const post = (x: number, y: number) => k.place(k.box(2, 2, 10), { position: [x, y, 5] });

  test("a post stands on a flat plate with its foot on the top, not turned", () => {
    const plate = k.box(40, 40, 4); // top at z = 2
    const [stood] = standOnSurface(k, plate, [post(5, -6)], 2, Side.High);
    const { min, max } = stood!.bounds();
    expect(min[2]).toBeCloseTo(2, 6);
    expect(max[2]).toBeCloseTo(12, 6);
    expect(min[0]).toBeCloseTo(4, 6);
    expect(max[1]).toBeCloseTo(-5, 6);
  });

  test("a post leans out along a slope's normal, with its foot on the slope", () => {
    // a wedge whose slope is the plane z = x + 40 (45 degrees), facing (-1, 0, 1) / sqrt 2: at x = 0 it is 40 mm up
    const wedge = k.hull([[-40, -20, 0], [40, -20, 0], [40, -20, 80], [-40, 20, 0], [40, 20, 0], [40, 20, 80]]);
    const [stood] = standOnSurface(k, wedge, [post(0, 0)], 2, Side.High);
    expect(stood).toBeDefined();
    const { min, max } = stood!.bounds();
    // the middle of the post is 5 mm from its foot, along the normal: 3.54 mm to the side of it and 3.54 mm above it
    const middle = [0, 1, 2].map((a) => (min[a] + max[a]) / 2);
    expect(middle[0]).toBeCloseTo(-5 * Math.SQRT1_2, 1);
    expect(middle[1]).toBeCloseTo(0, 6);
    expect(middle[2]).toBeCloseTo(40 + 5 * Math.SQRT1_2, 1);
  });

  test("posts on a ball point away from its center, wherever they stand", () => {
    const ball = k.sphere(20, 96);
    const spots: [number, number][] = [[0, 0], [10, 0], [0, -12], [-8, 8]];
    const stood = standOnSurface(k, ball, spots.map(([x, y]) => post(x, y)), 2, Side.High);
    stood.forEach((s, i) => {
      expect(s).toBeDefined();
      const { min, max } = s!.bounds();
      const middle = [0, 1, 2].map((a) => (min[a] + max[a]) / 2);
      // the post's middle is 5 mm from its foot along the normal: it is 25 mm from the center
      expect(Math.hypot(...middle)).toBeGreaterThan(24.5);
      expect(Math.hypot(...middle)).toBeLessThan(25.1);
      // and over the spot it was put at: leaning away from the center toward the side of the spot
      const [x, y] = spots[i];
      if (x !== 0) expect(Math.sign(middle[0])).toBe(Math.sign(x));
      if (y !== 0) expect(Math.sign(middle[1])).toBe(Math.sign(y));
    });
  });

  test("a sink pushes a post into the surface against its normal", () => {
    const plate = k.box(40, 40, 4);
    const [flush, sunk] = [0, 1.5].map((sink) => standOnSurface(k, plate, [post(0, 0)], 2, Side.High, sink)[0]!);
    expect(flush.bounds().min[2]).toBeCloseTo(2, 6);
    expect(sunk.bounds().min[2]).toBeCloseTo(0.5, 6);
    expect(sunk.bounds().max[2]).toBeCloseTo(10.5, 6);
    // the sunk post is one piece with the plate, and the flush one only touches it
    expect(k.union(plate, sunk).volume()).toBeCloseTo(plate.volume() + sunk.volume() - 4 * 1.5, 6);
  });

  test("a post that is not over the surface has none", () => {
    const plate = k.box(10, 10, 2);
    const [off, on] = standOnSurface(k, plate, [post(30, 0), post(0, 0)], 2, Side.High);
    expect(off).toBeUndefined();
    expect(on).toBeDefined();
  });

  test("from the low side, rays go up, and the posts hang down from the underside", () => {
    const plate = k.box(40, 40, 4); // bottom at z = -2
    const [hung] = standOnSurface(k, plate, [post(0, 0)], 2, Side.Low);
    const { min, max } = hung!.bounds();
    expect(max[2]).toBeCloseTo(-2, 6);
    expect(min[2]).toBeCloseTo(-12, 6);
  });

  test("rays along x stand a post on the side of a plate", () => {
    const plate = k.box(4, 40, 40); // the face toward +x is at x = 2
    const [stuck] = standOnSurface(k, plate, [k.place(k.box(10, 2, 2), { position: [5, 3, 4] })], 0, Side.High);
    const { min, max } = stuck!.bounds();
    expect(min[0]).toBeCloseTo(2, 6);
    expect(max[0]).toBeCloseTo(12, 6);
  });
});

describe("bending to fit a surface", () => {
  /** A plate 30 mm long, 10 wide and 2 thick, 60 mm above the origin. */
  const plate = () => k.place(k.box(30, 10, 2), { position: [0, 0, 60] });
  const ball = () => k.sphere(40, 128);

  test("a plate bends over a ball, so that its edges follow the surface down", () => {
    const [bent] = conformToSurface(k, ball(), [plate()], 2, Side.High, 0, 1);
    const { min, max } = bent!.bounds();
    // the middle of the plate is on the top of the ball, 2 mm thick; its far corners are where the ball is lower
    expect(max[2]).toBeCloseTo(42, 0);
    expect(min[2]).toBeCloseTo(Math.sqrt(40 * 40 - 15 * 15 - 5 * 5), 0);
    // a tipped plate stays flat and floats at its edges, which the bent one does not
    const [flat] = standOnSurface(k, ball(), [plate()], 2, Side.High, 0);
    expect(flat!.bounds().min[2]).toBeGreaterThan(min[2] + 2);
    expect(bent!.isValid()).toBe(true);
    // the plate keeps about its volume (it is a little thinner where the ball slopes)
    expect(bent!.volume()).toBeGreaterThan(0.97 * 30 * 10 * 2);
    expect(bent!.volume()).toBeLessThan(1.001 * 30 * 10 * 2);
  });

  test("a sink presses it into the surface", () => {
    const [bent] = conformToSurface(k, ball(), [plate()], 2, Side.High, 0.5, 1);
    expect(bent!.bounds().max[2]).toBeCloseTo(41.5, 0);
    // the bent plate overlaps the ball by about its footprint times the sink
    const overlap = bent!.volume() + ball().volume() - k.union(bent!, ball()).volume();
    expect(overlap).toBeGreaterThan(0.8 * 30 * 10 * 0.5);
    expect(overlap).toBeLessThan(1.2 * 30 * 10 * 0.5);
  });

  test("a plate that is not all over the surface has none", () => {
    const wide = k.place(k.box(100, 10, 2), { position: [0, 0, 60] });
    expect(conformToSurface(k, ball(), [wide], 2, Side.High, 0, 2)[0]).toBeUndefined();
  });

  test("refuses an edge length so small that the shape would have too many points", () => {
    expect(() => conformToSurface(k, ball(), [plate()], 2, Side.High, 0, 0.01)).toThrow("too big to bend");
  });

  test("a rib lies along a hydrofoil, where a tipped rib touches only in the middle", () => {
    // a symmetric foil section, 100 mm of chord and 12 percent thick, 40 mm across: the surface a rib must follow
    const section: Vec3[] = [];
    for (let i = 0; i <= 40; i++) {
      const x = i / 40;
      const half = 5 * 0.12 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4) * 100;
      for (const y of [-20, 20]) section.push([x * 100 - 50, y, half], [x * 100 - 50, y, -half]);
    }
    const foil = k.hull(section);
    const rib = () => k.place(k.box(60, 1.5, 8), { position: [10, 0, 20] });
    /** How much of a rib is inside the foil. */
    const buried = (s: ReturnType<typeof rib>) => s.volume() + foil.volume() - k.union(s, foil).volume();
    const [bent] = conformToSurface(k, foil, [rib()], 2, Side.High, 0.5, 1);
    const [tipped] = standOnSurface(k, foil, [rib()], 2, Side.High, 0.5);
    expect(bent).toBeDefined();
    // pressed 0.5 mm into the surface along its whole length of 60 mm and 1.5 mm across
    expect(buried(bent!)).toBeGreaterThan(0.8 * 60 * 1.5 * 0.5);
    // the tipped rib is only that deep in the middle, where the foil is flat under it
    expect(buried(tipped!)).toBeLessThan(0.7 * buried(bent!));
  });
});
