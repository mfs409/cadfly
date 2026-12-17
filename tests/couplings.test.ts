import { describe, expect, test } from "vitest";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import * as couplings from "../src/cadfly/examples/couplings";
import { readExample } from "../src/cadfly/examples/read";
import type { ExampleSpec } from "../src/cadfly/examples/types";
import { OVERLAP_VOLUME, overlapVolume } from "../src/cadfly/geometry/clearance";
import type { Kernel, Solid, Vec3 } from "../src/cadfly/geometry/kernel";
import { sharedKernel } from "./helpers/kernel";
import { validateProgram } from "blockspression/src/language/format";
import { type RunResult } from "../src/cadfly/cad/run";
import { runProgram } from "../src/cadfly/cad/run";
import { BUILD, type Program } from "blockspression/src/language/types";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The coupling examples: each builds as the separate bodies it is meant to be,
 * the shaft sits in its bore with the clearance the example says, the parts
 * that turn together never overlap at any turn, and the parts that must line
 * up do. Designs that are deliberately wrong are built too, to show the checks
 * can fail. Everything is built with the real geometry kernel.
 */

const k = await sharedKernel();

/** The examples of the file, as they are written */
const SPECS: ExampleSpec[] = Object.values(couplings);

/** The example with this id, with some of the variables of `build` given other values (as text) */
function programOf(id: string, values: Record<string, string | number> = {}): Program {
  const spec = SPECS.find((s) => s.id === id);
  if (!spec) throw new Error(`no example ${id}`);
  const program = structuredClone(readExample(spec).program);
  const build = program.find((s) => s.name === BUILD)!;
  for (const [name, value] of Object.entries(values)) {
    const found = build.blocks.find((b) => b.kind === "set" && b.args.name === name);
    if (!found) throw new Error(`no variable ${name}`);
    found.args.value = String(value);
  }
  return program;
}

/** Build an example with the overlap check on, and some variables changed */
function build(id: string, values: Record<string, string | number> = {}): RunResult {
  const r = runProgram(k, programOf(id, values), {}, false, true);
  expect(r.problem, `${id} ${JSON.stringify(values)}`).toBeUndefined();
  expect(r.combined!.isValid()).toBe(true);
  return r;
}

/** The part with this name */
function part(r: RunResult, name: string): Solid {
  const found = r.shapes.find((s) => s.name === name);
  if (!found) throw new Error(`no part ${name} in ${r.shapes.map((s) => s.name).join(", ")}`);
  return found.solid;
}

/** The parts that were marked as overlapping an earlier one, as "name overlaps other" */
const clashes = (r: RunResult) => r.shapes.filter((s) => s.clash !== undefined).map((s) => `${s.name} overlaps ${s.clash}`);

/** The names of the parts */
const names = (r: RunResult) => r.shapes.map((s) => s.name);

/** How many separate bodies a solid is made of: its triangles, joined where they share a corner, make this many groups */
function bodies(solid: Solid): number {
  const { positions, indices } = solid.mesh();
  const corner = new Map<string, number>();
  const parent: number[] = [];
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const idOf = (p: number) => {
    const key = [0, 1, 2].map((d) => positions[3 * p + d].toFixed(3)).join(",");
    if (!corner.has(key)) {
      corner.set(key, parent.length);
      parent.push(parent.length);
    }
    return corner.get(key)!;
  };
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [idOf(indices[t]), idOf(indices[t + 1]), idOf(indices[t + 2])];
    parent[find(a)] = find(b);
    parent[find(b)] = find(c);
  }
  return new Set(parent.map((_, i) => find(i))).size;
}

/** The bounds of a solid, as [minx, miny, minz, maxx, maxy, maxz] */
function box6(s: Solid): number[] {
  const { min, max } = s.bounds();
  return [...min, ...max];
}

/** The numbers from `from` to `to` (both included), `step` apart */
const range = (from: number, to: number, step: number) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

/** A box that stands from `z` (the kernel's boxes are centered on the origin), with its middle at x and y */
const block = (w: number, d: number, h: number, x: number, y: number, z: number) => k.place(k.box(w, d, h), { position: [x, y, z + h / 2] });

/** A cylinder that stands from `z` (the kernel's cylinders are centered on the origin), 128 sides */
const rod = (r: number, h: number, z: number) => k.place(k.cylinder(r, r, h, 128), { position: [0, 0, z + h / 2] });

/** A solid moved by this much */
const slid = (s: Solid, by: Vec3) => k.place(s, { position: by });

/** A solid turned about the z axis, which every shaft here lies along, by this many degrees */
const turned = (s: Solid, degrees: number) => k.place(s, { rotation: [0, 0, degrees] });

/** How much two solids overlap, counting rounding errors as none */
const overlap = (a: Solid, b: Solid) => {
  const v = overlapVolume(k, a, b);
  return v > OVERLAP_VOLUME ? v : 0;
};

/**
 * Check that moving `shaft` in each of the four sideways directions by less
 * than the clearance leaves it clear of `bore`, and by more than the clearance
 * runs it into it: so the room it has on that side is the clearance, to within
 * the fractions given.
 */
function expectRoom(bore: Solid, shaft: Solid, clearance: number, directions: [number, number][], less = 0.8, more = 1.3) {
  for (const [dx, dy] of directions) {
    expect(overlap(bore, slid(shaft, [dx * clearance * less, dy * clearance * less, 0])), `${dx},${dy} by less than the clearance`).toBe(0);
    expect(overlap(bore, slid(shaft, [dx * clearance * more, dy * clearance * more, 0])), `${dx},${dy} by more than the clearance`).toBeGreaterThan(0);
  }
}

/** The four sideways directions */
const SIDES: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * The volume of a part inside a box that its disc entirely covers, between two
 * heights: what the part has in that slab, apart from its round outside, so
 * that the shape of a hole can be measured without the round outside.
 */
function slabVolume(part: Solid, half: number, z0: number, z1: number): number {
  return k.intersect(part, block(2 * half, 2 * half, z1 - z0, 0, 0, z0)).volume();
}

/** The area of a circle of this radius, less the part of it beyond a flat this far from the center */
const dArea = (r: number, flat: number) => Math.PI * r * r - (r * r * Math.acos(flat / r) - flat * Math.sqrt(r * r - flat * flat));

/** The area of a regular hexagon whose flats are this far apart */
const hexArea = (acrossFlats: number) => (Math.sqrt(3) / 2) * acrossFlats * acrossFlats;

/** A prism with a regular hexagon as its ends, flats this far apart, one vertex on the x axis, standing from z = 0 */
function hexPrism(acrossFlats: number, height: number): Solid {
  const r = acrossFlats / 2 / Math.cos(Math.PI / 6);
  const corners = range(0, 5, 1).map((i): [number, number] => [r * Math.cos((i * Math.PI) / 3), r * Math.sin((i * Math.PI) / 3)]);
  return k.extrudeFlat(k.flat([corners]), height);
}

/** A ring about the z axis between two radii, standing from `z`, `height` tall */
const ring = (inner: number, outer: number, z: number, height: number) => k.subtract(rod(outer, height, z), rod(inner, height + 2, z - 1));

describe("every coupling example", () => {
  test("is written as a valid example with its id, and a short description", () => {
    expect(SPECS.map((s) => s.id).sort()).toEqual(
      ["d-shaft-hub", "flexible-helical-coupler", "hex-shaft-coupler", "jaw-coupling", "keyed-hub", "oldham-coupling", "set-screw-hub", "spline-coupling"],
    );
    for (const spec of SPECS) {
      expect(spec.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(spec.name.length).toBeGreaterThan(0);
      expect(spec.description.length).toBeGreaterThan(20);
      expect(spec.description.length).toBeLessThanOrEqual(140);
      validateProgram(CAD_BLOCKS, structuredClone(readExample(spec).program));
    }
  });

  test("has snake_case variables, a clearance, and a turn", () => {
    for (const spec of SPECS) {
      const variables = structuredClone(readExample(spec).program).find((s) => s.name === BUILD)!.blocks.filter((b) => b.kind === "set").map((b) => String(b.args.name));
      for (const name of variables) expect(name, spec.id).toMatch(/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/);
      expect(variables, spec.id).toContain("clearance");
      expect(variables, spec.id).toContain("turn");
    }
  });

  test("builds with nothing wrong, as separate bodies that do not overlap", () => {
    const parts: Record<string, string[]> = {
      "d-shaft-hub": ["hub", "shaft"],
      "hex-shaft-coupler": ["coupler", "lower shaft", "upper shaft"],
      "keyed-hub": ["shaft", "hub", "key"],
      "set-screw-hub": ["hub", "shaft"],
      "spline-coupling": ["shaft", "hub"],
      "oldham-coupling": ["lower hub", "disc", "upper hub"],
      "jaw-coupling": ["lower hub", "upper hub", "spider"],
      "flexible-helical-coupler": ["coupler", "lower shaft", "upper shaft"],
    };
    for (const spec of SPECS) {
      const r = build(spec.id);
      expect(names(r), spec.id).toEqual(parts[spec.id]);
      expect(clashes(r), spec.id).toEqual([]);
      expect(bodies(r.combined!), spec.id).toBe(parts[spec.id].length);
    }
  });

  test("with a negative clearance (parts too big for their holes) is caught as overlapping", () => {
    for (const spec of SPECS) {
      const r = build(spec.id, { clearance: -0.2 });
      expect(clashes(r).length, spec.id).toBeGreaterThan(0);
    }
  });
});

describe("D-shaft hub", () => {
  test("the shaft has the D's flat distance, and the bore has the room all round", () => {
    const r = build("d-shaft-hub");
    // across the round: the 5 mm diameter; across the flat: 4.5 mm from the far side to the flat
    const [x0, y0, , x1, y1] = box6(part(r, "shaft"));
    expect([x1 - x0, y1 - y0]).toEqual([expect.closeTo(4.5, 3), expect.closeTo(5, 3)]);
    expect(x1).toBeCloseTo(2, 3);
    expectRoom(part(r, "hub"), part(r, "shaft"), 0.1, SIDES);
  });

  test("the bore is the D of the shaft grown by the clearance: its area is a D", () => {
    // the bore of radius 2.6 cut by a flat 2.1 from the center, and a flat 0.2 deeper would be a different D
    const r = build("d-shaft-hub");
    const hubLevel = slabVolume(part(r, "hub"), 5.5, 2, 12);
    const wanted = 121 - dArea(2.6, 2.1);
    expect(hubLevel / 10 / wanted).toBeCloseTo(1, 2);
    expect(Math.abs(hubLevel / 10 - (121 - dArea(2.6, 1.9)))).toBeGreaterThan(0.3);
  });

  test("fits the hub at 0 degrees, and not a hub turned about the shaft by 90, 180 or 270", () => {
    const r = build("d-shaft-hub");
    for (const degrees of [0, 360]) expect(overlap(turned(part(r, "hub"), degrees), part(r, "shaft")), `${degrees}`).toBe(0);
    for (const degrees of [90, 180, 270, 45]) expect(overlap(turned(part(r, "hub"), degrees), part(r, "shaft")), `${degrees}`).toBeGreaterThan(0);
  });

  test("turns as a whole: the flat follows turn, and the parts never overlap at any turn", () => {
    for (const turn of range(0, 360, 30)) expect(clashes(build("d-shaft-hub", { turn })), `${turn}`).toEqual([]);
    // turned 90 degrees, the flat is at the top (+y) instead of at +x
    const shaft = part(build("d-shaft-hub", { turn: 90 }), "shaft");
    expect(shaft.bounds().max[1]).toBeCloseTo(2, 3);
    expect(shaft.bounds().max[0]).toBeCloseTo(2.5, 2);
  });

  test("a bigger flat distance or clearance still builds, and a bore with no flat does not hold the shaft's flat", () => {
    expect(clashes(build("d-shaft-hub", { clearance: 0.3, flat_distance: 4.2 }))).toEqual([]);
    // a flat distance of 5 is a round shaft: its bore is round, and the real D shaft would turn in it
    const wrong = build("d-shaft-hub");
    const roundBore = k.subtract(rod(8, 14, 0), rod(2.6, 16, -1));
    expect(overlap(roundBore, part(wrong, "shaft"))).toBe(0);
    expect(overlap(turned(roundBore, 90), part(wrong, "shaft"))).toBe(0);
    // so the D hub is the one that holds it: the round bore does not
    expect(overlap(turned(part(wrong, "hub"), 90), part(wrong, "shaft"))).toBeGreaterThan(0);
  });
});

describe("hex shaft coupler", () => {
  test("each hex shaft is 6 mm across the flats and sits in its bore with the clearance on the flats", () => {
    const r = build("hex-shaft-coupler");
    for (const name of ["lower shaft", "upper shaft"]) {
      const [x0, y0, , x1, y1] = box6(part(r, name));
      // flats at the sides (y), points at the ends (x): across the points is the flats / cos 30
      expect(y1 - y0).toBeCloseTo(6, 3);
      expect(x1 - x0).toBeCloseTo(6 / Math.cos(Math.PI / 6), 3);
      expectRoom(part(r, "coupler"), part(r, name), 0.1, [[0, 1], [0, -1]]);
    }
  });

  test("both bores are hexagons 6.2 mm across the flats, as measured on the coupler", () => {
    const r = build("hex-shaft-coupler");
    // low in the coupler, and high in it: the box is solid but for the bore
    for (const [z0, z1] of [[2, 12], [20, 30]]) {
      const area = 144 - slabVolume(part(r, "coupler"), 6, z0, z1) / (z1 - z0);
      expect(area / hexArea(6.2)).toBeCloseTo(1, 3);
    }
    // between the bores there is a web, with no hole through it
    const web = slabVolume(part(r, "coupler"), 6, 14.5, 17.5) / 3;
    expect(web).toBeCloseTo(144, 3);
  });

  test("a shaft fits at every sixth of a turn and at no angle between", () => {
    const r = build("hex-shaft-coupler");
    for (const degrees of [0, 60, 120, 180, 300]) expect(overlap(turned(part(r, "coupler"), degrees), part(r, "lower shaft")), `${degrees}`).toBe(0);
    for (const degrees of [30, 90, 45, 15]) expect(overlap(turned(part(r, "coupler"), degrees), part(r, "lower shaft")), `${degrees}`).toBeGreaterThan(0);
  });

  test("the shafts stop short of the web and of each other, and nothing overlaps at any turn", () => {
    const r = build("hex-shaft-coupler");
    expect(part(r, "lower shaft").bounds().max[2]).toBeLessThan(14);
    expect(part(r, "upper shaft").bounds().min[2]).toBeGreaterThan(18);
    for (const turn of range(0, 360, 30)) expect(clashes(build("hex-shaft-coupler", { turn })), `${turn}`).toEqual([]);
  });

  test("a larger hex across the flats makes bigger bores, and a bore too small for the shaft is caught", () => {
    const wide = build("hex-shaft-coupler", { flats: 8 });
    expect(clashes(wide)).toEqual([]);
    expect(part(wide, "lower shaft").bounds().max[1]).toBeCloseTo(4, 3);
    // a shaft turned a twelfth of a turn does not fit the bore
    expect(overlap(part(wide, "coupler"), turned(part(wide, "lower shaft"), 30))).toBeGreaterThan(0);
  });
});

describe("keyed hub", () => {
  test("the key is 2 mm square and 10 mm long, in the seat and the keyway", () => {
    const r = build("keyed-hub");
    const [x0, y0, z0, x1, y1, z1] = box6(part(r, "key"));
    expect([x1 - x0, y1 - y0, z1 - z0]).toEqual([expect.closeTo(2, 3), expect.closeTo(2, 3), expect.closeTo(10, 3)]);
    // 1.2 mm deep seat in an 8 mm shaft: the floor is at x = 2.8, and the key is a clearance above it
    expect(x0).toBeCloseTo(2.9, 3);
    expect(x1).toBeCloseTo(4.9, 3);
  });

  test("the key has the clearance at the seat's floor and sides and at the top of the keyway", () => {
    const r = build("keyed-hub");
    const key = part(r, "key");
    // sideways: the seat and the keyway are each a clearance wider than the key on each side
    for (const [dy, less, more] of [[1, 0.08, 0.13], [-1, 0.08, 0.13]]) {
      expect(overlap(part(r, "shaft"), slid(key, [0, dy * less, 0]))).toBe(0);
      expect(overlap(part(r, "hub"), slid(key, [0, dy * less, 0]))).toBe(0);
      expect(overlap(part(r, "shaft"), slid(key, [0, dy * more, 0])) + overlap(part(r, "hub"), slid(key, [0, dy * more, 0]))).toBeGreaterThan(0);
    }
    // down into the seat's floor, and up into the roof of the keyway
    expect(overlap(part(r, "shaft"), slid(key, [-0.08, 0, 0]))).toBe(0);
    expect(overlap(part(r, "shaft"), slid(key, [-0.13, 0, 0]))).toBeGreaterThan(0);
    expect(overlap(part(r, "hub"), slid(key, [0.08, 0, 0]))).toBe(0);
    expect(overlap(part(r, "hub"), slid(key, [0.13, 0, 0]))).toBeGreaterThan(0);
  });

  test("the shaft has the clearance in the bore", () => {
    const r = build("keyed-hub");
    expectRoom(part(r, "hub"), part(r, "shaft"), 0.1, [[-1, 0], [0, 1], [0, -1]]);
  });

  test("the key locks the hub to the shaft: turning either one against the key runs into it", () => {
    const r = build("keyed-hub");
    expect(overlap(part(r, "key"), turned(part(r, "shaft"), 10))).toBeGreaterThan(0);
    expect(overlap(part(r, "key"), turned(part(r, "hub"), 10))).toBeGreaterThan(0);
    expect(overlap(part(r, "key"), turned(part(r, "hub"), -10))).toBeGreaterThan(0);
    // with no key the hub turns freely about the shaft
    expect(overlap(part(r, "shaft"), turned(part(r, "hub"), 10))).toBe(0);
  });

  test("the keyway is as wide as the key and the clearances, measured on the hub", () => {
    const r = build("keyed-hub");
    // inside the hub's bore, the hub lacks a slot of 2.2 wide, reaching to 5.0 along x
    const slice = k.intersect(part(r, "hub"), block(1, 4, 10, 4.55, 0, 2));
    const full = block(1, 4, 10, 4.55, 0, 2).volume();
    // from x = 4.05 to 5.05: the bore (radius 4.1) cuts the corner, the slot takes 2.2 of the 4 across to x = 5.0
    expect(slice.volume()).toBeLessThan(full - 2.2 * 0.9 * 10);
    expect(slice.volume()).toBeGreaterThan(full - 2.2 * 1.0 * 10 - 6);
  });

  test("never overlaps at any turn", () => {
    for (const turn of range(0, 360, 45)) expect(clashes(build("keyed-hub", { turn })), `${turn}`).toEqual([]);
  });
});

describe("set-screw hub", () => {
  test("the shaft sits in the bore with the clearance", () => {
    const r = build("set-screw-hub");
    expectRoom(part(r, "hub"), part(r, "shaft"), 0.1, SIDES);
    expect(part(r, "shaft").bounds().max[0]).toBeCloseTo(2.5, 2);
  });

  test("an M3 screw passes through the radial hole, and an M4 does not", () => {
    const r = build("set-screw-hub");
    // along x at half the height of the hub (16 mm), from the shaft out
    const screw = (d: number) => k.place(k.cylinder(d / 2, d / 2, 12, 64), { rotation: [0, 90, 0], position: [8.5, 0, 8] });
    expect(overlap(part(r, "hub"), screw(3))).toBe(0);
    expect(overlap(part(r, "hub"), screw(4))).toBeGreaterThan(0);
    // and the screw is above the nut trap's channel, not through the top of the hub
    expect(overlap(part(r, "hub"), k.place(screw(3), { position: [0, 0, 2] }))).toBeGreaterThan(0);
  });

  test("an M3 nut (5.5 across the flats, 2.4 thick) lies in the pocket, and drops in from the top", () => {
    const r = build("set-screw-hub");
    // the nut's axis is along x, its flats are above and below (z), and it is 1.5 mm out from the bore
    const nut = k.place(hexPrism(5.5, 2.4), { rotation: [0, 90, 0], position: [4.2, 0, 8] });
    expect(overlap(part(r, "hub"), nut)).toBe(0);
    // a nut up to the top of the hub and beyond is still in the way of nothing: it drops straight in
    for (const z of range(8, 20, 1)) expect(overlap(part(r, "hub"), slid(nut, [0, 0, z - 8])), `${z}`).toBe(0);
    // but it does not slide out sideways, or through the bore wall
    expect(overlap(part(r, "hub"), slid(nut, [0, 1, 0]))).toBeGreaterThan(0);
    expect(overlap(part(r, "hub"), slid(nut, [-1.5, 0, 0]))).toBeGreaterThan(0);
    // and a nut 7 mm across does not fit
    expect(overlap(part(r, "hub"), k.place(hexPrism(7, 2.4), { rotation: [0, 90, 0], position: [4.2, 0, 8] }))).toBeGreaterThan(0);
  });

  test("the pocket and the hole are on one side of the hub only, so the other side is solid", () => {
    const r = build("set-screw-hub");
    const back = k.intersect(part(r, "hub"), block(6, 8, 14, -7, 0, 1));
    const wholeBack = k.intersect(rod(9, 16, 0), block(6, 8, 14, -7, 0, 1));
    expect(back.volume() / wholeBack.volume()).toBeGreaterThan(0.99);
  });

  test("never overlaps at any turn", () => {
    for (const turn of range(0, 360, 45)) expect(clashes(build("set-screw-hub", { turn })), `${turn}`).toEqual([]);
  });
});

describe("spline coupling", () => {
  test("the shaft has as many teeth as teeth says: a ring through them breaks into that many arcs", () => {
    for (const teeth of [3, 6, 9, 12]) {
      const r = build("spline-coupling", { teeth });
      // the root is at 4 and the tips at 5: a ring from 4.4 to 4.6 is cut by every tooth
      expect(bodies(k.intersect(part(r, "shaft"), ring(4.4, 4.6, -6, 30))), `${teeth} teeth`).toBe(teeth);
    }
  });

  test("the hub has as many grooves: the hub material at that radius is that many arcs", () => {
    for (const teeth of [4, 6, 8]) {
      const r = build("spline-coupling", { teeth });
      expect(bodies(k.intersect(part(r, "hub"), ring(4.4, 4.6, 0, 14))), `${teeth} teeth`).toBe(teeth);
    }
  });

  test("the shaft reaches the root radius 4 and the tips at 5, and is as long as it says", () => {
    const r = build("spline-coupling");
    const [x0, y0, z0, x1, y1, z1] = box6(part(r, "shaft"));
    // six teeth, one at 0 degrees: the tip is at 5 along x, and a tip is at 60 degrees, so at 5 * sin(60) along y
    // (a tooth is a trapezoid, so its tip is flat, and its corners are a little under 5 from the middle)
    expect(x1).toBeGreaterThan(4.85);
    expect(x1).toBeLessThanOrEqual(5);
    expect(x0).toBeCloseTo(-x1, 3);
    expect(y1).toBeGreaterThan(4.6);
    expect(y1).toBeLessThanOrEqual(5);
    expect(y0).toBeCloseTo(-y1, 3);
    expect([z0, z1]).toEqual([expect.closeTo(-5, 3), expect.closeTo(19, 3)]);
    // inside the root the shaft is solid right through
    const core = k.intersect(part(r, "shaft"), rod(3.8, 10, 0)).volume();
    expect(core / rod(3.8, 10, 0).volume()).toBeCloseTo(1, 3);
  });

  test("the shaft has room in the hub, a little under the clearance in the worst direction", () => {
    const r = build("spline-coupling");
    // sliding by half the clearance is clear, and by twice the clearance runs into a tooth
    expectRoom(part(r, "hub"), part(r, "shaft"), 0.2, SIDES, 0.5, 2);
  });

  test("the shaft fits at every whole tooth, and not between them or the slightest bit round", () => {
    const r = build("spline-coupling");
    for (const degrees of [0, 60, 120, 240, 360]) expect(overlap(turned(part(r, "hub"), degrees), part(r, "shaft")), `${degrees}`).toBe(0);
    expect(overlap(turned(part(r, "hub"), 0.5), part(r, "shaft"))).toBe(0);
    for (const degrees of [8, 15, 30, 45]) expect(overlap(turned(part(r, "hub"), degrees), part(r, "shaft")), `${degrees}`).toBeGreaterThan(0);
    // eight teeth are 45 degrees apart: 45 fits, 22.5 does not
    const eight = build("spline-coupling", { teeth: 8 });
    expect(overlap(turned(part(eight, "hub"), 45), part(eight, "shaft"))).toBe(0);
    expect(overlap(turned(part(eight, "hub"), 22.5), part(eight, "shaft"))).toBeGreaterThan(0);
  });

  test("a shaft with another number of teeth does not fit the hub", () => {
    const six = build("spline-coupling");
    const eight = build("spline-coupling", { teeth: 8 });
    expect(overlap(part(six, "hub"), part(eight, "shaft"))).toBeGreaterThan(0);
  });

  test("builds with any number of teeth from 3 to 12 and never overlaps at any turn", () => {
    for (const teeth of range(3, 12, 1)) expect(clashes(build("spline-coupling", { teeth })), `${teeth}`).toEqual([]);
    for (const turn of range(0, 360, 30)) expect(clashes(build("spline-coupling", { turn })), `${turn}`).toEqual([]);
  });
});

describe("Oldham coupling", () => {
  test("is a lower hub, a floating disc and an upper hub, apart from each other", () => {
    const r = build("oldham-coupling");
    expect(names(r)).toEqual(["lower hub", "disc", "upper hub"]);
    expect(bodies(r.combined!)).toBe(3);
    // the disc is between the plates: above the lower plate (5 mm) and below the upper
    const disc = part(r, "disc").bounds();
    expect(disc.min[2]).toBeGreaterThan(part(r, "lower hub").bounds().max[2] - 8 + 0.3);
    expect(disc.max[2]).toBeLessThan(part(r, "upper hub").bounds().max[2]);
  });

  test("never overlaps through a whole turn, whether the shafts line up or are off by up to 3.5 mm", () => {
    for (const offset of [0, 2, 3.5]) {
      for (const turn of range(0, 360, 15)) expect(clashes(build("oldham-coupling", { offset, turn })), `offset ${offset} turn ${turn}`).toEqual([]);
    }
  });

  test("the disc's center is where the two tongues cross, so it follows the turn with the shafts off line", () => {
    const offset = 2;
    for (const turn of [0, 30, 60, 90, 135, 200, 300]) {
      const r = build("oldham-coupling", { offset, turn });
      const d = part(r, "disc").bounds();
      const center = [(d.min[0] + d.max[0]) / 2, (d.min[1] + d.max[1]) / 2];
      // the lower tongue runs from the origin at `turn` degrees, the upper from (offset, 0) at a right angle to it:
      // the center is on the first, and it is on the second when its offset from (offset, 0) is at a right angle to that tongue
      const along = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
      expect(center[0] * along[1] - center[1] * along[0], `turn ${turn}`).toBeCloseTo(0, 1);
      expect((center[0] - offset) * along[0] + center[1] * along[1], `turn ${turn}`).toBeCloseTo(0, 1);
    }
  });

  test("with the shafts in line the disc stays centered", () => {
    const d = part(build("oldham-coupling", { offset: 0, turn: 77 }), "disc").bounds();
    expect((d.min[0] + d.max[0]) / 2).toBeCloseTo(0, 3);
    expect((d.min[1] + d.max[1]) / 2).toBeCloseTo(0, 3);
  });

  test("the tongues have the clearance in the slots, and the disc has it above and below", () => {
    // the hubs and the disc are built with the disc where the tongues put it
    const r = build("oldham-coupling", { offset: 0 });
    const disc = part(r, "disc");
    // along their slots the tongues slide freely; across them there are 0.4 mm
    expect(overlap(part(r, "lower hub"), slid(disc, [5, 0, 0]))).toBe(0);
    expect(overlap(part(r, "upper hub"), slid(disc, [0, 5, 0]))).toBe(0);
    for (const dy of [0.35, -0.35]) expect(overlap(part(r, "lower hub"), slid(disc, [0, dy, 0])), `lower ${dy}`).toBe(0);
    for (const dy of [0.45, -0.45]) expect(overlap(part(r, "lower hub"), slid(disc, [0, dy, 0])), `lower ${dy}`).toBeGreaterThan(0);
    for (const dx of [0.35, -0.35]) expect(overlap(part(r, "upper hub"), slid(disc, [dx, 0, 0])), `upper ${dx}`).toBe(0);
    for (const dx of [0.45, -0.45]) expect(overlap(part(r, "upper hub"), slid(disc, [dx, 0, 0])), `upper ${dx}`).toBeGreaterThan(0);
    // up and down: 0.4 either way before touching a plate (the tongues' tips are clear by the same amount)
    expect(overlap(part(r, "lower hub"), slid(disc, [0, 0, -0.35]))).toBe(0);
    expect(overlap(part(r, "lower hub"), slid(disc, [0, 0, -0.45]))).toBeGreaterThan(0);
    expect(overlap(part(r, "upper hub"), slid(disc, [0, 0, 0.35]))).toBe(0);
    expect(overlap(part(r, "upper hub"), slid(disc, [0, 0, 0.45]))).toBeGreaterThan(0);
  });

  test("a disc held at the middle while the shafts are off line is caught", () => {
    const r = build("oldham-coupling", { offset: 2, disc_x: 0, disc_y: 0 });
    expect(clashes(r).length).toBeGreaterThan(0);
  });

  test("the disc does not turn with the hubs when the slots are not crossed", () => {
    // a disc turned a quarter turn from where its slots should be runs into the tongues
    const r = build("oldham-coupling", { offset: 0 });
    expect(overlap(turned(part(r, "disc"), 90), part(r, "lower hub"))).toBeGreaterThan(0);
    expect(overlap(turned(part(r, "disc"), 180), part(r, "lower hub"))).toBe(0);
  });
});

describe("jaw coupling", () => {
  test("is two hubs and a spider, which are three separate bodies", () => {
    const r = build("jaw-coupling");
    expect(names(r)).toEqual(["lower hub", "upper hub", "spider"]);
    expect(bodies(r.combined!)).toBe(3);
  });

  test("each hub has `jaws` fingers and the spider a lobe in each gap: twice as many", () => {
    for (const jaws of [3, 4, 5]) {
      const r = build("jaw-coupling", { jaws });
      // between the radii 9 and 12, and at the height of the fingers
      expect(bodies(k.intersect(part(r, "lower hub"), ring(9, 12, 4.5, 5))), `lower ${jaws}`).toBe(jaws);
      expect(bodies(k.intersect(part(r, "upper hub"), ring(9, 12, 5, 5))), `upper ${jaws}`).toBe(jaws);
      expect(bodies(k.intersect(part(r, "spider"), ring(9, 12, 4, 7))), `spider ${jaws}`).toBe(2 * jaws);
    }
  });

  test("the fingers of the two hubs alternate: put side by side, they would collide", () => {
    const r = build("jaw-coupling");
    expect(overlap(turned(part(r, "upper hub"), 60), part(r, "lower hub"))).toBeGreaterThan(0);
    expect(overlap(turned(part(r, "upper hub"), 120), part(r, "lower hub"))).toBe(0);
  });

  test("the spider has the clearance at the sides of the fingers", () => {
    // turning the spider by the clearance as an angle at the fingers' inner radius (7) just touches; by less it is clear, by more it overlaps
    const r = build("jaw-coupling");
    const angle = ((0.4 / 7) * 180) / Math.PI;
    for (const sign of [1, -1]) {
      const clear = turned(part(r, "spider"), sign * angle * 0.8);
      expect(overlap(part(r, "lower hub"), clear) + overlap(part(r, "upper hub"), clear), `${sign} less`).toBe(0);
      const hit = turned(part(r, "spider"), sign * angle * 1.5);
      expect(overlap(part(r, "lower hub"), hit) + overlap(part(r, "upper hub"), hit), `${sign} more`).toBeGreaterThan(0);
    }
  });

  test("the spider is clear of the plates above and below, by the clearance", () => {
    const r = build("jaw-coupling");
    expect(overlap(part(r, "lower hub"), slid(part(r, "spider"), [0, 0, -0.35]))).toBe(0);
    expect(overlap(part(r, "lower hub"), slid(part(r, "spider"), [0, 0, -0.45]))).toBeGreaterThan(0);
    expect(overlap(part(r, "upper hub"), slid(part(r, "spider"), [0, 0, 0.35]))).toBe(0);
    expect(overlap(part(r, "upper hub"), slid(part(r, "spider"), [0, 0, 0.45]))).toBeGreaterThan(0);
  });

  test("never overlaps at any turn, with 3, 4 or 5 jaws", () => {
    for (const jaws of [3, 4, 5]) {
      for (const turn of [0, 25, 90, 200]) expect(clashes(build("jaw-coupling", { jaws, turn })), `${jaws} jaws turn ${turn}`).toEqual([]);
    }
  });
});

describe("flexible helical coupler", () => {
  test("is one coupler with a 5 mm shaft in each end, with the clearance in each bore", () => {
    const r = build("flexible-helical-coupler");
    for (const name of ["lower shaft", "upper shaft"]) expectRoom(part(r, "coupler"), part(r, name), 0.1, SIDES);
    expect(bodies(part(r, "coupler"))).toBe(1);
    // the shafts stop in the bores, short of the slits: 12 deep, each
    expect(part(r, "lower shaft").bounds().max[2]).toBeLessThan(12);
    expect(part(r, "upper shaft").bounds().min[2]).toBeGreaterThan(part(r, "coupler").bounds().max[2] - 12);
  });

  test("between the slits there are whole rings, and in a slit the cylinder is cut off by a flat", () => {
    const r = build("flexible-helical-coupler");
    const coupler = part(r, "coupler");
    // the slits start at 14 and are 3 apart, 1.5 tall, centered in their 3 mm: the first is from 14.75 to 16.25
    const ringVolume = slabVolume(coupler, 9, 14.1, 14.6) / 0.5;
    const slitVolume = slabVolume(coupler, 9, 15, 16) / 1;
    // the cylinder's area as measured by a slab of it with no slit (within a polygon's error)
    const full = k.intersect(coupler, block(18.2, 18.2, 0.5, 0, 0, 14.1)).volume() / 0.5;
    expect(ringVolume).toBeCloseTo(full, 3);
    // the web left standing is 11 mm of the 18, so the cut-off segment lies beyond y = 2
    const segment = 81 * Math.acos(2 / 9) - 2 * Math.sqrt(77);
    expect(slitVolume / full).toBeCloseTo(1 - segment / full, 2);
    // the first slit's flat is at y = 2, and the cylinder's top there is that flat
    expect(k.intersect(coupler, block(30, 30, 0.5, 0, 0, 15.25)).bounds().max[1]).toBeCloseTo(2, 3);
  });

  test("each slit is turned from the one below it: the flat of the second is not at y = 2", () => {
    const r = build("flexible-helical-coupler");
    const second = k.intersect(part(r, "coupler"), block(30, 30, 0.5, 0, 0, 18.25)).bounds();
    // turned 60 degrees, its flat leaves the +y tip of the cylinder untouched
    expect(second.max[1]).toBeGreaterThan(4);
    const same = build("flexible-helical-coupler", { step: 0 });
    expect(k.intersect(part(same, "coupler"), block(30, 30, 0.5, 0, 0, 18.25)).bounds().max[1]).toBeCloseTo(2, 3);
  });

  test("more slits make a longer coupler", () => {
    const six = build("flexible-helical-coupler", { slits: 6 }).shapes[0].solid.bounds();
    const ten = build("flexible-helical-coupler", { slits: 10 }).shapes[0].solid.bounds();
    expect(ten.max[2] - six.max[2]).toBeCloseTo(12, 3);
  });

  test("never overlaps at any turn", () => {
    for (const turn of range(0, 360, 45)) expect(clashes(build("flexible-helical-coupler", { turn })), `${turn}`).toEqual([]);
  });
});
