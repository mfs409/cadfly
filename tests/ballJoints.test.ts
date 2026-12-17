import { describe, expect, test } from "vitest";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { sharedKernel } from "./helpers/kernel";
import type { Kernel, Solid } from "../src/cadfly/geometry/kernel";
import { OVERLAP_VOLUME, type Swing, overlapVolume, sweepOverlap, turnAbout, TurnAxis } from "../src/cadfly/geometry/clearance";
import { readExample } from "../src/cadfly/examples/read";
import * as joints from "../src/cadfly/examples/ballJoints";
import type { ExampleSpec } from "../src/cadfly/examples/types";
import { validateProgram } from "blockspression/src/language/format";
import { type RunResult } from "../src/cadfly/cad/run";
import { runProgram } from "../src/cadfly/cad/run";
import { BUILD, type Program } from "blockspression/src/language/types";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The two snap-together ball joints (the ball stud mount and the limited ball
 * joint): each builds as two separate bodies, the ball sits in its socket with
 * the gap the example asks for, the opening is narrower than the ball so the
 * socket is held on, the sizes are what the formulas say, and the post stops
 * where the geometry of the socket's rim says it must. The socket's six flaps
 * are at rest at a `flex` of 0, where the ball cannot pass the rim, and bent
 * by `flex` they let it pass at every height. Each example also has
 * deliberately wrong versions, which must be caught.
 */

const k = await sharedKernel();

/** The examples by id */
// the file also holds the C-shaped socket, which has its own tests (it has a slot, no six flaps)
const BY_ID = new Map<string, ExampleSpec>(Object.values(joints).filter((spec) => spec.id !== joints.cSocketBallJoint.id).map((spec) => [spec.id, spec]));

/**
 * A copy of the example's program, with some variables of `build` given other
 * values: each change is a new `set` block right after the block that first
 * sets the variable, so the value may use the variable's own earlier value, and
 * the blocks in between see the old one.
 */
function program(id: string, changes: Record<string, string> = {}): Program {
  const p = structuredClone(readExample(BY_ID.get(id)!).program);
  const build = p.find((s) => s.name === BUILD)!;
  let n = 0;
  for (const [name, value] of Object.entries(changes)) {
    const at = build.blocks.findIndex((b) => b.kind === "set" && b.args.name === name);
    if (at < 0) throw new Error(`no variable ${name}`);
    build.blocks.splice(at + 1, 0, { id: `changed${++n}`, kind: "set", args: { name, value } });
  }
  return p;
}

/** Run an example (checking for overlaps, as the page does), which must build without a problem */
function build(id: string, changes: Record<string, string> = {}): RunResult {
  const r = runProgram(k, program(id, changes), {}, false, true);
  expect(r.problem).toBeUndefined();
  for (const s of r.shapes) expect(s.solid.isValid()).toBe(true);
  return r;
}

/** The solid of the part with this name in a run */
function part(r: RunResult, name: string): Solid {
  const found = r.shapes.find((s) => s.name === name);
  if (!found) throw new Error(`no part ${name} in ${r.shapes.map((s) => s.name).join(", ")}`);
  return found.solid;
}

/** The parts that the page's own check marked as overlapping an earlier one */
const clashes = (r: RunResult) => r.shapes.filter((s) => s.clash !== undefined).map((s) => `${s.name} overlaps ${s.clash}`);

/** How many separate pieces a solid is made of: its triangles, joined where they share a corner, make this many groups */
function pieces(solid: Solid): number {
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

/** The solid moved straight up by some millimeters */
const lifted = (s: Solid, by: number): Solid => k.place(s, { position: [0, 0, by] });

/**
 * The radius of the biggest ball, with its middle at (0, 0, z), that fits in
 * the cavity of a socket without touching it: probes of growing size are
 * tried, and the last that overlaps nothing is found by halving.
 */
function cavityRadius(socket: Solid, z: number): number {
  let [lo, hi] = [1, 20];
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const probe = k.place(k.sphere(mid), { position: [0, 0, z] });
    if (overlapVolume(k, socket, probe) > OVERLAP_VOLUME) hi = mid;
    else lo = mid;
  }
  return lo;
}

/**
 * The radius of the socket's opening: the widest straight rod that goes up
 * through the socket's bottom, as far as the ball's middle, without touching
 * it (found by halving).
 */
function openingRadius(socket: Solid, centerZ: number): number {
  const bottom = socket.bounds().min[2];
  let [lo, hi] = [0.5, 20];
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const rod = k.place(k.cylinder(mid, mid, centerZ - bottom + 5, 96), { position: [0, 0, (bottom - 5 + centerZ) / 2] });
    if (overlapVolume(k, socket, rod) > OVERLAP_VOLUME) hi = mid;
    else lo = mid;
  }
  return lo;
}

/** The apart values (mm) at which the ball and socket overlap as the socket is lifted off in steps of half a millimeter */
function lockedAt(stud: Solid, socket: Solid): number[] {
  const at: number[] = [];
  for (let a = 0; a <= 30; a += 0.5) if (overlapVolume(k, stud, lifted(socket, a)) > OVERLAP_VOLUME) at.push(a);
  return at;
}

/**
 * The first angle (degrees, in half degrees from 0) at which a solid turned
 * about the line along `axis` through the ball's middle overlaps the other, or
 * none up to 60 degrees.
 */
function stopAngle(still: Solid, moving: Solid, axis: TurnAxis, centerZ: number, sign: 1 | -1): number | undefined {
  for (let a = 0; a <= 60; a += 0.5) {
    if (overlapVolume(k, still, turnAbout(k, moving, { axis, through: [0, 0, centerZ] }, sign * a)) > OVERLAP_VOLUME) return a;
  }
  return undefined;
}

/**
 * The angle (degrees) a post of radius `neck` can lean before it touches the
 * cavity's rim, when the middle of the ball is at the origin: the rim is a
 * circle of radius `opening` on the sphere of radius `cavity`, so it is a
 * known height from the middle, and it is a distance of `neck` from the post's
 * axis when the axis is turned that far towards it. Worked out from the sizes
 * that were measured, not from the example's own sums.
 */
function leanLimit(neck: number, opening: number, cavity: number): number {
  const depth = Math.sqrt(cavity * cavity - opening * opening);
  const reach = Math.hypot(opening, depth);
  return ((Math.acos(neck / reach) - Math.atan2(depth, opening)) * 180) / Math.PI;
}

/**
 * The volume of the socket without its plate: a ring of wall, found by adding
 * up thin slices. Its outside is a cone from the rim's level up to the middle
 * (a lip below the rim, where it is as wide as the opening's cone is there plus
 * 0.8, or `outer` if that is less) and then a cylinder of radius `outer` up to
 * `outer`; the cavity is a sphere of radius `cavity` with its middle at 0,
 * and below its rim (which is where it is `opening` wide) the opening is a cone
 * that widens by `cone` degrees from the axis. `slits` slits `slit` wide are
 * cut from the bottom up to `slitTop`.
 */
function socketVolume(outer: number, cavity: number, opening: number, cone: number, slit: number, slits: number, slitTop: number): number {
  const rim = Math.sqrt(cavity * cavity - opening * opening);
  const bottom = rim + 1;
  const spread = Math.tan((cone * Math.PI) / 180);
  const smallest = Math.min(outer, opening + (bottom - rim) * spread + 0.8);
  const steps = 4000;
  const dz = (outer + bottom) / steps;
  let volume = 0;
  for (let i = 0; i < steps; i++) {
    const z = -bottom + (i + 0.5) * dz;
    const out = z < 0 ? smallest + ((outer - smallest) * (z + bottom)) / bottom : outer;
    const inner = z < -rim ? opening + (-rim - z) * spread : z < cavity ? Math.sqrt(cavity * cavity - z * z) : 0;
    let area = Math.PI * (out * out - inner * inner);
    if (z <= slitTop) area -= slits * slit * (out - inner);
    volume += area * dz;
  }
  return volume;
}

describe("both joints", () => {
  test("there is one example for each id, and each is complete", () => {
    expect([...BY_ID.keys()].sort()).toEqual(["ball-stud-mount", "limited-ball-joint"]);
    for (const spec of BY_ID.values()) {
      const e = readExample(spec);
      validateProgram(CAD_BLOCKS, e.program);
      expect(e.name.length).toBeGreaterThan(0);
      expect(e.description.length).toBeGreaterThan(0);
      expect(e.description.length).toBeLessThanOrEqual(140);
      expect(e.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
    }
  });

  test("each is two separate bodies that build without a problem and do not touch when snapped on", () => {
    for (const id of BY_ID.keys()) {
      const r = build(id);
      expect(r.shapes.map((s) => s.name)).toEqual(["stud_part", "socket_part"]);
      expect(clashes(r)).toEqual([]);
      expect(pieces(part(r, "stud_part"))).toBe(1);
      expect(pieces(part(r, "socket_part"))).toBe(1);
      expect(overlapVolume(k, part(r, "stud_part"), part(r, "socket_part"))).toBeLessThanOrEqual(OVERLAP_VOLUME);
      // the flaps are at rest by default
      expect(program(id).find((sc) => sc.name === BUILD)!.blocks.find((b) => b.kind === "set" && b.args.name === "flex")!.args.value).toBe("0");
    }
  });

  test("the ball is centered in the cavity, with the gap the example asks for all round", () => {
    for (const [id, ball, gap] of [["ball-stud-mount", 7, 0.3], ["ball-stud-mount", 6, 0.5], ["limited-ball-joint", 8, 0.3], ["limited-ball-joint", 9, 0.2]] as const) {
      const r = build(id, { ball_r: String(ball), gap: String(gap) });
      const stud = part(r, "stud_part");
      // the ball's top is its radius above its middle, which is also the middle of the cavity
      const middle = stud.bounds().max[2] - ball;
      expect(cavityRadius(part(r, "socket_part"), middle) - ball).toBeCloseTo(gap, 1);
    }
  });

  test("the socket is held on: the opening is narrower than the ball, and lifting it off makes the rim run into the ball", () => {
    for (const id of BY_ID.keys()) {
      const r = build(id);
      const [stud, socket] = [part(r, "stud_part"), part(r, "socket_part")];
      const ball = id === "ball-stud-mount" ? 7 : 8;
      const middle = stud.bounds().max[2] - ball;
      const opening = openingRadius(socket, middle);
      expect(opening).toBeLessThan(ball * 0.95);
      // but wide enough for the post, which is why they do not touch when snapped on
      expect(opening).toBeGreaterThan(id === "ball-stud-mount" ? 2.5 : 3);
      const held = lockedAt(stud, socket);
      // it goes on, the rim is in the ball for some of the lift, and then it is clear for good
      expect(held.length).toBeGreaterThan(4);
      expect(held[0]).toBeGreaterThan(0);
      expect(held[held.length - 1]).toBeLessThan(20);
      expect(lockedAt(stud, lifted(socket, 0)).includes(0)).toBe(false);
    }
  });

  test("apart lifts the socket straight off along the post, and a large value separates the parts", () => {
    for (const id of BY_ID.keys()) {
      const r0 = build(id);
      const [stud0, socket0] = [part(r0, "stud_part"), part(r0, "socket_part")];
      const bottom = socket0.bounds().min[2];
      // 3 mm up, the rim is in the ball: the page's check marks the clash
      const r3 = build(id, { apart: "3" });
      expect(clashes(r3).length).toBeGreaterThan(0);
      expect(part(r3, "socket_part").bounds().min[2]).toBeCloseTo(bottom + 3, 4);
      const r30 = build(id, { apart: "30" });
      expect(clashes(r30)).toEqual([]);
      expect(part(r30, "socket_part").bounds().min[2]).toBeCloseTo(bottom + 30, 4);
      expect(part(r30, "socket_part").bounds().min[2]).toBeGreaterThan(stud0.bounds().max[2]);
      expect(overlapVolume(k, part(r30, "stud_part"), part(r30, "socket_part"))).toBe(0);
    }
  });
});

describe("snapping on, with the flaps bent by flex", () => {
  /** The ball's radius in each example */
  const BALLS: Record<string, number> = { "ball-stud-mount": 7, "limited-ball-joint": 8 };

  /** The lifts (mm, whole, from far above to seated) at which a socket flexed by `flex` overlaps the stud, as the socket is brought down onto the ball */
  function blockedAt(id: string, flex: number): number[] {
    const r = build(id, { flex: String(flex) });
    const [stud, socket] = [part(r, "stud_part"), part(r, "socket_part")];
    const at: number[] = [];
    for (let a = 14; a >= 0; a--) if (overlapVolume(k, stud, lifted(socket, a)) > OVERLAP_VOLUME) at.push(a);
    return at;
  }

  /** How far the rim has to open for the ball to pass: the ball's radius less the opening, measured */
  function interference(id: string): number {
    const r = build(id);
    const stud = part(r, "stud_part");
    const middle = stud.bounds().max[2] - BALLS[id];
    return BALLS[id] - openingRadius(part(r, "socket_part"), middle);
  }

  test("at rest the ball cannot pass, and with flex a little over the interference it passes at every height", () => {
    for (const id of BY_ID.keys()) {
      const need = interference(id);
      expect(need).toBeGreaterThan(0.3);
      expect(blockedAt(id, 0).length).toBeGreaterThan(3);
      expect(blockedAt(id, need * 1.25)).toEqual([]);
      // a rim that opens by less than the interference cannot let the ball by
      expect(blockedAt(id, need * 0.8).length).toBeGreaterThan(0);
    }
  });

  test("flexed, the socket is still one body that the page does not flag, and its flaps open the rim by about flex", () => {
    for (const id of BY_ID.keys()) {
      const need = interference(id);
      const rest = build(id);
      const middle = part(rest, "stud_part").bounds().max[2] - BALLS[id];
      const base = openingRadius(part(rest, "socket_part"), middle);
      const bent = build(id, { flex: String(need * 1.5) });
      expect(clashes(bent)).toEqual([]);
      expect(pieces(part(bent, "socket_part"))).toBe(1);
      const grown = openingRadius(part(bent, "socket_part"), middle) - base;
      expect(grown).toBeGreaterThan(need * 1.5 * 0.8);
      expect(grown).toBeLessThan(need * 1.5 * 1.05);
    }
  });

  test("a flap bent enough to let the ball in is stretched by under 3 percent, by 1.5 * t * delta / L^2", () => {
    for (const [id, slitTop, wall] of [["ball-stud-mount", 7, 2], ["limited-ball-joint", 8.5, 2]] as const) {
      const r = build(id);
      const socket = part(r, "socket_part");
      const middle = part(r, "stud_part").bounds().max[2] - BALLS[id];
      const opening = openingRadius(socket, middle);
      const rim = Math.sqrt(cavityRadius(socket, middle) ** 2 - opening ** 2);
      // a flap is as long as from the foot of the slits to the rim
      const strain = (1.5 * wall * 1.2 * (BALLS[id] - opening)) / (slitTop + rim) ** 2;
      expect(strain).toBeLessThan(0.03);
      expect(strain).toBeGreaterThan(0.015);
    }
  });
});

describe("ball stud mount", () => {
  /** The ball's middle: the plate and the post below it */
  const MIDDLE = 3 + 16;
  const swing: Swing = { axis: TurnAxis.Y, through: [0, 0, MIDDLE] };

  test("the stud is a round plate with four holes and a post with a ball, and the socket plate has four holes and a socket", () => {
    const r = build("ball-stud-mount");
    const [stud, socket] = [part(r, "stud_part"), part(r, "socket_part")];
    const [ball, neck, post, plate] = [7, 2.5, 16, 3];
    const width = 2 * (ball + 0.3 + 2) + 10;
    // the stud stands on the ground and is a ball above the plate
    expect(stud.bounds().min[2]).toBeCloseTo(0, 5);
    expect(stud.bounds().max[2]).toBeCloseTo(plate + post + ball, 3);
    expect(stud.bounds().max[0]).toBeCloseTo(width / 2, 1);
    // the plate (with four holes), the post up to where it meets the ball, and the ball
    const base = Math.PI * (width / 2) ** 2 * plate - 4 * Math.PI * 1.6 ** 2 * plate;
    const rod = Math.PI * neck ** 2 * (post - Math.sqrt(ball ** 2 - neck ** 2));
    const expected = base + rod + (4 / 3) * Math.PI * ball ** 3;
    expect(stud.volume()).toBeGreaterThan(expected * 0.98);
    expect(stud.volume()).toBeLessThan(expected * 1.02);
    // the socket plate is square, and sits on top of the socket
    const cavity = ball + 0.3;
    const bounds = socket.bounds();
    expect(bounds.max[0] - bounds.min[0]).toBeCloseTo(width, 1);
    expect(bounds.max[2]).toBeCloseTo(MIDDLE + cavity + 2 + plate, 3);
    // the socket ends a lip (1 mm) below the rim, where the cavity is as wide as the opening (0.88 of the ball's radius)
    const opening = ball * 0.88;
    const rim = Math.sqrt(cavity ** 2 - opening ** 2);
    expect(bounds.min[2]).toBeCloseTo(MIDDLE - rim - 1, 3);
    // the ring of wall with the cavity and six slits taken out, and a plate with four holes added on top (which also covers the top half millimeter of the wall)
    const wall = socketVolume(cavity + 2, cavity, opening, 60, 1, 6, 7);
    const slab = width * width * (plate + 0.5) - 4 * Math.PI * 1.6 ** 2 * (plate + 0.5) - Math.PI * (cavity + 2) ** 2 * 0.5;
    expect(socket.volume()).toBeGreaterThan((wall + slab) * 0.97);
    expect(socket.volume()).toBeLessThan((wall + slab) * 1.03);
  });

  test("both plates have four holes you can see through", () => {
    const r = build("ball-stud-mount");
    // a thin rod through each hole's place meets nothing, and the plate beside it is there
    const width = 2 * (7 + 0.3 + 2) + 10;
    const rod = (x: number, y: number, z: number) => k.place(k.cylinder(0.5, 0.5, 0.4, 16), { position: [x, y, z] });
    for (const [name, at, level] of [["stud_part", width / 3 / Math.SQRT2, 1.5], ["socket_part", width / 2 - 4, 19 + 7.3 + 2 + 1.5]] as const) {
      const solid = part(r, name);
      for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
        expect(overlapVolume(k, solid, rod(sx * at, sy * at, level))).toBeLessThanOrEqual(OVERLAP_VOLUME);
      }
      // beside the holes, the plate is solid
      expect(overlapVolume(k, solid, rod(at, 0, level))).toBeGreaterThan(0.1);
    }
  });

  test("the socket plate tilts about the ball's middle and never touches the stud from -35 to 35 degrees, about either axis", () => {
    const r = build("ball-stud-mount");
    const [stud, socket] = [part(r, "stud_part"), part(r, "socket_part")];
    for (const axis of [TurnAxis.Y, TurnAxis.X]) {
      const steps = sweepOverlap(k, [stud], socket, { axis, through: [0, 0, MIDDLE] }, -35, 35);
      expect(steps.filter((s) => s.overlap > 0)).toEqual([]);
    }
  });

  test("the tilt of the example turns the socket about the ball's middle the way a turn about that line does", () => {
    const socket = part(build("ball-stud-mount"), "socket_part");
    for (const tilt of [-25, 12, 28]) {
      const r = build("ball-stud-mount", { tilt: String(tilt) });
      expect(clashes(r)).toEqual([]);
      const turned = part(r, "socket_part");
      const expected = turnAbout(k, socket, swing, tilt);
      // the same solid: it overlaps itself over almost all of its volume
      expect(overlapVolume(k, turned, expected)).toBeGreaterThan(socket.volume() * 0.995);
      expect(turned.volume()).toBeCloseTo(socket.volume(), 1);
      // and the cavity is still centered on the ball
      const middle = k.place(k.sphere(7.3 - 0.1), { position: [0, 0, MIDDLE] });
      expect(overlapVolume(k, turned, middle)).toBeLessThanOrEqual(OVERLAP_VOLUME);
    }
  });

  test("it stops leaning where the cavity's rim meets the post, which is past 35 degrees", () => {
    const r = build("ball-stud-mount");
    const [stud, socket] = [part(r, "stud_part"), part(r, "socket_part")];
    const opening = openingRadius(socket, MIDDLE);
    const expected = leanLimit(2.5, opening, cavityRadius(socket, MIDDLE));
    expect(expected).toBeGreaterThan(35);
    for (const axis of [TurnAxis.Y, TurnAxis.X]) {
      for (const sign of [1, -1] as const) {
        const stop = stopAngle(stud, socket, axis, MIDDLE, sign)!;
        expect(Math.abs(stop - expected)).toBeLessThan(3);
      }
    }
  });

  test("a bigger ball, post or wall still gives a mount that works across the sweep", () => {
    for (const changes of [{ ball_r: "9", post: "20" } as Record<string, string>, { neck_r: "2", wall: "3" }, { ball_r: "5", neck_r: "1.5", post: "12" }]) {
      const r = build("ball-stud-mount", changes);
      expect(clashes(r)).toEqual([]);
      const [stud, socket] = [part(r, "stud_part"), part(r, "socket_part")];
      const middle = stud.bounds().max[2] - Number(changes.ball_r ?? 7);
      const steps = sweepOverlap(k, [stud], socket, { axis: TurnAxis.Y, through: [0, 0, middle] }, -25, 25);
      expect(steps.filter((s) => s.overlap > 0)).toEqual([]);
      expect(lockedAt(stud, socket).length).toBeGreaterThan(2);
    }
  });

  test("a post that is too thick is caught: it hits the opening long before 30 degrees", () => {
    const r = build("ball-stud-mount", { neck_r: "5" });
    const steps = sweepOverlap(k, [part(r, "stud_part")], part(r, "socket_part"), swing, -30, 30);
    expect(steps.filter((s) => s.overlap > 0).length).toBeGreaterThan(10);
    // and the page marks it when it is posed there
    expect(clashes(build("ball-stud-mount", { neck_r: "5", tilt: "25" })).length).toBeGreaterThan(0);
  });

  test("an opening too small for the post is caught: the parts overlap even when snapped on", () => {
    const r = build("ball-stud-mount", { opening: "ball_r * 0.3" });
    expect(overlapVolume(k, part(r, "stud_part"), part(r, "socket_part"))).toBeGreaterThan(OVERLAP_VOLUME);
    expect(clashes(r).length).toBeGreaterThan(0);
  });

  test("an opening wider than the ball is caught: nothing holds the socket on", () => {
    const r = build("ball-stud-mount", { opening: "ball_r * 1.02" });
    expect(lockedAt(part(r, "stud_part"), part(r, "socket_part"))).toEqual([]);
  });
});

describe("limited ball joint", () => {
  /** The ball's middle: the foot and the post below it */
  const MIDDLE = 3 + 16;

  /** The built parts at a size of the stop, and the angle they stop at (about y), found by turning the post in half degrees */
  function stopOf(maxTilt: number, axis: TurnAxis = TurnAxis.Y, sign: 1 | -1 = 1): number | undefined {
    const r = build("limited-ball-joint", { max_tilt: String(maxTilt) });
    return stopAngle(part(r, "socket_part"), part(r, "stud_part"), axis, MIDDLE, sign);
  }

  test("the stud is a foot, a post and a ball, and the socket is a ring with a cavity, an opening that widens below the rim and six slits", () => {
    const r = build("limited-ball-joint");
    const [stud, socket] = [part(r, "stud_part"), part(r, "socket_part")];
    const [ball, neck, post, foot] = [8, 3, 16, 3];
    expect(stud.bounds().min[2]).toBeCloseTo(0, 5);
    expect(stud.bounds().max[2]).toBeCloseTo(MIDDLE + ball, 3);
    expect(stud.bounds().max[0]).toBeCloseTo(ball + 4, 1);
    const expected = Math.PI * (ball + 4) ** 2 * foot + Math.PI * neck ** 2 * (post - Math.sqrt(ball ** 2 - neck ** 2)) + (4 / 3) * Math.PI * ball ** 3;
    expect(stud.volume()).toBeGreaterThan(expected * 0.98);
    expect(stud.volume()).toBeLessThan(expected * 1.02);
    const cavity = ball + 0.3;
    const outer = cavity + 2;
    const bounds = socket.bounds();
    expect(bounds.max[2]).toBeCloseTo(MIDDLE + outer, 3);
    expect(bounds.max[0] - bounds.min[0]).toBeCloseTo(2 * outer, 1);
    // the socket ends a lip (1 mm) below the rim, which is on the cavity, as wide as the opening that was measured
    const opening = openingRadius(socket, MIDDLE);
    const rim = MIDDLE - bounds.min[2] - 1;
    expect(Math.hypot(opening, rim)).toBeCloseTo(cavity, 1);
    const expectedVolume = socketVolume(outer, cavity, opening, 60, 1, 6, 8.5);
    expect(socket.volume()).toBeGreaterThan(expectedVolume * 0.97);
    expect(socket.volume()).toBeLessThan(expectedVolume * 1.03);
  });

  test("the post leans freely to just under max_tilt and meets the edge just over it, whichever way it leans", () => {
    const r = build("limited-ball-joint");
    const [stud, socket] = [part(r, "stud_part"), part(r, "socket_part")];
    for (const axis of [TurnAxis.Y, TurnAxis.X]) {
      const free = sweepOverlap(k, [socket], stud, { axis, through: [0, 0, MIDDLE] }, -28.5, 28.5);
      expect(free.filter((s) => s.overlap > 0)).toEqual([]);
      for (const sign of [1, -1] as const) {
        const over = turnAbout(k, stud, { axis, through: [0, 0, MIDDLE] }, sign * 33);
        expect(overlapVolume(k, socket, over)).toBeGreaterThan(OVERLAP_VOLUME);
      }
    }
  });

  test("the angle it stops at is what the measured edge says: the edge circle is one neck away from the post's axis", () => {
    for (const maxTilt of [20, 30, 40]) {
      const r = build("limited-ball-joint", { max_tilt: String(maxTilt) });
      const [stud, socket] = [part(r, "stud_part"), part(r, "socket_part")];
      const opening = openingRadius(socket, MIDDLE);
      const fromGeometry = leanLimit(3, opening, cavityRadius(socket, MIDDLE));
      const stop = stopAngle(socket, stud, TurnAxis.Y, MIDDLE, 1)!;
      expect(Math.abs(fromGeometry - maxTilt)).toBeLessThan(3);
      expect(Math.abs(stop - fromGeometry)).toBeLessThan(3);
      expect(Math.abs(stop - maxTilt)).toBeLessThan(3);
      // the opening stays narrower than the ball (8 mm) for all of them
      expect(opening).toBeLessThan(8 * 0.95);
    }
  });

  test("it stops at the same angle either way and about the other axis", () => {
    const stops = [stopOf(30, TurnAxis.Y, 1), stopOf(30, TurnAxis.Y, -1), stopOf(30, TurnAxis.X, 1), stopOf(30, TurnAxis.X, -1)] as number[]; // cast: each stop exists, as the sweeps above show
    for (const s of stops) expect(Math.abs(s - 30)).toBeLessThan(3);
    expect(Math.max(...stops) - Math.min(...stops)).toBeLessThanOrEqual(2);
  });

  test("the tilt of the example leans the post about the ball's middle, and the page marks it only past the stop", () => {
    const r0 = build("limited-ball-joint");
    const stud0 = part(r0, "stud_part");
    for (const tilt of [-28, 15, 28]) {
      const r = build("limited-ball-joint", { tilt: String(tilt) });
      expect(clashes(r)).toEqual([]);
      const leaned = part(r, "stud_part");
      expect(overlapVolume(k, leaned, turnAbout(k, stud0, { axis: TurnAxis.Y, through: [0, 0, MIDDLE] }, tilt))).toBeGreaterThan(stud0.volume() * 0.995);
      // the ball has not moved: its top is still a radius above the middle
      expect(leaned.bounds().max[2]).toBeCloseTo(MIDDLE + 8, 1);
    }
    for (const tilt of [-36, 36]) expect(clashes(build("limited-ball-joint", { tilt: String(tilt) })).length).toBeGreaterThan(0);
  });

  test("a bigger ball or wall still gives a joint that is held and stops where max_tilt says", () => {
    for (const changes of [{ ball_r: "10", neck_r: "4" } as Record<string, string>, { wall: "4", max_tilt: "25" }]) {
      const r = build("limited-ball-joint", changes);
      const [stud, socket] = [part(r, "stud_part"), part(r, "socket_part")];
      const maxTilt = Number(changes.max_tilt ?? 30);
      expect(lockedAt(stud, socket).length).toBeGreaterThan(2);
      const stop = stopAngle(socket, stud, TurnAxis.Y, MIDDLE, 1)!;
      expect(Math.abs(stop - maxTilt)).toBeLessThan(3);
    }
  });

  test("an opening that is too small is caught: the post meets the rim long before max_tilt", () => {
    const r = build("limited-ball-joint", { opening: "cavity * 0.55" });
    const stop = stopAngle(part(r, "socket_part"), part(r, "stud_part"), TurnAxis.Y, MIDDLE, 1);
    expect(stop).toBeDefined();
    expect(stop!).toBeLessThan(15);
  });

  test("an opening wider than the ball is caught: nothing holds the socket on", () => {
    const r = build("limited-ball-joint", { opening: "cavity * 0.98" });
    expect(lockedAt(part(r, "stud_part"), part(r, "socket_part"))).toEqual([]);
  });
});
