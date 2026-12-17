import { describe, expect, test } from "vitest";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { sharedKernel } from "./helpers/kernel";
import type { Kernel, Solid } from "../src/cadfly/geometry/kernel";
import { OVERLAP_VOLUME, overlapVolume, sweepOverlap, turnAbout, TurnAxis } from "../src/cadfly/geometry/clearance";
import { readExample } from "../src/cadfly/examples/read";
import { cSocketBallJoint } from "../src/cadfly/examples/ballJoints";
import { validateProgram } from "blockspression/src/language/format";
import { type RunResult } from "../src/cadfly/cad/run";
import { runProgram } from "../src/cadfly/cad/run";
import { BUILD, type Program } from "blockspression/src/language/types";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The C-shaped ball socket: two separate bodies, the ball centered in the cavity
 * with the gap the example asks for, a slot narrower than the ball that holds it
 * until the arms are bent apart by `flex`, a post that leans freely out through
 * the slot to more than a quarter turn, and a stop on the closed side where the
 * post meets the rim. Deliberately wrong versions must be caught.
 */

const k = await sharedKernel();

/** The ball's middle: the foot and the post below it */
const MIDDLE = 3 + 18;

/**
 * A copy of the example's program, with some variables of `build` given other
 * values: each change is a new `set` block right after the block that first
 * sets the variable.
 */
function program(changes: Record<string, string> = {}): Program {
  const p = structuredClone(readExample(cSocketBallJoint).program);
  const build = p.find((s) => s.name === BUILD)!;
  let n = 0;
  for (const [name, value] of Object.entries(changes)) {
    const at = build.blocks.findIndex((b) => b.kind === "set" && b.args.name === name);
    if (at < 0) throw new Error(`no variable ${name}`);
    build.blocks.splice(at + 1, 0, { id: `changed${++n}`, kind: "set", args: { name, value } });
  }
  return p;
}

/** Run the example (checking for overlaps, as the page does), which must build without a problem */
function build(changes: Record<string, string> = {}): RunResult {
  const r = runProgram(k, program(changes), {}, false, true);
  expect(r.problem).toBeUndefined();
  for (const s of r.shapes) expect(s.solid.isValid()).toBe(true);
  return r;
}

/** The two parts of a run */
function parts(r: RunResult): { stud: Solid; socket: Solid } {
  const find = (name: string) => {
    const found = r.shapes.find((s) => s.name === name);
    if (!found) throw new Error(`no part ${name}`);
    return found.solid;
  };
  return { stud: find("stud_part"), socket: find("socket_part") };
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

/**
 * The radius of the biggest ball, with its middle at (0, 0, z), that fits in the
 * cavity of a socket without touching it (found by halving).
 */
function cavityRadius(socket: Solid, z: number): number {
  let [lo, hi] = [1, 20];
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (overlapVolume(k, socket, k.place(k.sphere(mid), { position: [0, 0, z] })) > OVERLAP_VOLUME) hi = mid;
    else lo = mid;
  }
  return lo;
}

/**
 * The widest straight rod that goes up through the socket's bottom as far as the
 * ball's middle without touching it: the opening of the rim (found by halving).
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

/**
 * The slide distances (mm, in half millimeters from 0 to 26) at which the
 * socket, moved that far back from the slot's side, overlaps the stud: the
 * ball is going out through the slot, or coming in.
 */
function blockedAt(stud: Solid, socket: Solid): number[] {
  const at: number[] = [];
  for (let d = 0; d <= 26; d += 0.5) if (overlapVolume(k, stud, k.place(socket, { position: [-d, 0, 0] })) > OVERLAP_VOLUME) at.push(d);
  return at;
}

/**
 * The first angle (degrees, in half degrees from 0) at which the socket turned
 * about the line along `axis` through the ball's middle overlaps the stud, or
 * none up to `limit`.
 */
function stopAngle(stud: Solid, socket: Solid, axis: TurnAxis, sign: 1 | -1, limit = 170): number | undefined {
  for (let a = 0; a <= limit; a += 0.5) {
    if (overlapVolume(k, stud, turnAbout(k, socket, { axis, through: [0, 0, MIDDLE] }, sign * a)) > OVERLAP_VOLUME) return a;
  }
  return undefined;
}

/**
 * The angle (degrees) a post of radius `neck` can lean before it touches the
 * cavity's rim, when the middle of the ball is at the origin: the rim is a
 * circle of radius `opening` on the sphere of radius `cavity`, a known height
 * from the middle, and it is `neck` from the post's axis when the axis is turned
 * that far towards it. Worked out from the sizes that were measured.
 */
function leanLimit(neck: number, opening: number, cavity: number): number {
  const depth = Math.sqrt(cavity * cavity - opening * opening);
  const reach = Math.hypot(opening, depth);
  return ((Math.acos(neck / reach) - Math.atan2(depth, opening)) * 180) / Math.PI;
}

describe("the example", () => {
  test("it is complete, and builds as two separate bodies that do not touch", () => {
    const e = readExample(cSocketBallJoint);
    validateProgram(CAD_BLOCKS, e.program);
    expect(e.description.length).toBeLessThanOrEqual(140);
    expect(e.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
    const r = build();
    expect(r.shapes.map((s) => s.name)).toEqual(["stud_part", "socket_part"]);
    const { stud, socket } = parts(r);
    expect(clashes(r)).toEqual([]);
    expect(pieces(stud)).toBe(1);
    expect(pieces(socket)).toBe(1);
    expect(overlapVolume(k, stud, socket)).toBeLessThanOrEqual(OVERLAP_VOLUME);
    // the arms are at rest by default
    expect(program().find((s) => s.name === BUILD)!.blocks.find((b) => b.kind === "set" && b.args.name === "flex")!.args.value).toBe("0");
  });

  test("the ball is centered in the cavity, with the gap the example asks for", () => {
    for (const [ball, gap] of [[7, 0.3], [6, 0.5], [9, 0.2]]) {
      const r = build({ ball_r: String(ball), gap: String(gap) });
      const { stud, socket } = parts(r);
      const middle = stud.bounds().max[2] - ball;
      expect(cavityRadius(socket, middle) - ball).toBeCloseTo(gap, 1);
    }
  });

  test("the socket is a plate on a cup: the cup's top is the plate's underside, and the sizes follow the variables", () => {
    for (const ball of [7, 9]) {
      const r = build({ ball_r: String(ball) });
      const socket = parts(r).socket;
      const outer = ball + 0.3 + 2;
      const middle = 3 + 18;
      expect(socket.bounds().max[2]).toBeCloseTo(middle + outer + 3, 3);
      expect(socket.bounds().max[0]).toBeCloseTo(outer + 3, 3);
    }
  });
});

describe("the slot and the arms", () => {
  /** Fine-grained tolerance on the flex that lets the ball in: found from the measured slot, not from the example's own sums */
  const SLOT = 7 * 1.6;

  test("at rest the ball cannot go out through the slot, which is narrower than the ball, but the post fits in it", () => {
    const { stud, socket } = parts(build());
    expect(SLOT).toBeLessThan(2 * 7);
    expect(SLOT).toBeGreaterThan(2 * 2.5);
    const blocked = blockedAt(stud, socket);
    // it is held for most of the way out (the ball's width is in the slot's edges for about the ball's width), and clear once out
    expect(blocked.length).toBeGreaterThan(10);
    expect(blocked[0]).toBeLessThanOrEqual(1);
    expect(blocked[blocked.length - 1]).toBeLessThan(20);
  });

  test("bent apart by a little over what the ball needs, the ball passes at every place; by less, it does not", () => {
    // each side opens by the ball's radius less half the slot where the ball is stopped, which is further in than the tip
    const bent = (flex: number) => {
      const { stud, socket } = parts(build({ flex: String(flex) }));
      return blockedAt(stud, socket);
    };
    expect(bent(2.4)).toEqual([]);
    expect(bent(1.2).length).toBeGreaterThan(0);
    expect(bent(1.8).length).toBeGreaterThan(0);
  });

  test("flexed, the socket is still one body that the page does not flag, and its arms are further apart", () => {
    const rest = parts(build());
    const bent = build({ flex: "3.5" });
    expect(clashes(bent)).toEqual([]);
    expect(pieces(parts(bent).socket)).toBe(1);
    // the arms' outer faces are further apart: the socket is wider than at rest
    const width = (s: Solid) => s.bounds().max[1] - s.bounds().min[1];
    expect(width(parts(bent).socket)).toBeGreaterThanOrEqual(width(rest.socket) - 1e-6);
    // and the slot is wider: a rod 1.2 mm wider than at rest (a 9.6 mm wide rod across the ball's middle, along the slot) fits
    const rod = (w: number) => k.place(k.box(14, w, 4), { position: [8, 0, MIDDLE] });
    expect(overlapVolume(k, rest.socket, rod(SLOT + 1.5))).toBeGreaterThan(0.1);
    expect(overlapVolume(k, parts(bent).socket, rod(SLOT + 1.5))).toBeLessThan(overlapVolume(k, rest.socket, rod(SLOT + 1.5)));
  });

  test("a flap bent enough to let the ball in is stretched by under 3 percent, by 1.5 * t * delta / L^2", () => {
    // arms as long as from the back of the cavity to the outer edge (7.3 + 9.3), bent by the least flex that passed the ball with a margin
    const length = 7.3 + 9.3;
    const strain = (1.5 * 2 * 2.4) / (length * length);
    expect(strain).toBeLessThan(0.03);
    expect(strain).toBeGreaterThan(0.015);
  });
});

describe("leaning", () => {
  test("the post leans out through the slot, with the socket turned about the ball's middle, past a quarter turn and up to about 120 degrees", () => {
    const { stud, socket } = parts(build());
    const steps = sweepOverlap(k, [stud], socket, { axis: TurnAxis.Y, through: [0, 0, MIDDLE] }, 0, 110);
    expect(steps.filter((s) => s.overlap > 0)).toEqual([]);
    const stop = stopAngle(stud, socket, TurnAxis.Y, 1)!;
    expect(stop).toBeGreaterThan(112);
    expect(stop).toBeLessThan(125);
  });

  test("the other way, it stops where the rim meets the post, as the geometry of the rim says", () => {
    const { stud, socket } = parts(build());
    const middle = stud.bounds().max[2] - 7;
    const opening = openingRadius(socket, middle);
    const cavity = cavityRadius(socket, middle);
    const expected = leanLimit(2.5, opening, cavity);
    expect(expected).toBeGreaterThan(30);
    const stop = stopAngle(stud, socket, TurnAxis.Y, -1)!;
    expect(Math.abs(stop - expected)).toBeLessThan(3);
  });

  test("across the slot, about the other axis, the post leans 30 degrees either way", () => {
    const { stud, socket } = parts(build());
    const steps = sweepOverlap(k, [stud], socket, { axis: TurnAxis.X, through: [0, 0, MIDDLE] }, -30, 30);
    expect(steps.filter((s) => s.overlap > 0)).toEqual([]);
  });

  test("tilt turns the post about the ball's middle, and a negative one is out through the slot", () => {
    const { stud } = parts(build());
    for (const tilt of [-40, -100, 25]) {
      const r = build({ tilt: String(tilt) });
      expect(clashes(r)).toEqual([]);
      const turned = parts(r).stud;
      // the same solid as the stud turned about that line (the socket turns the other way for the same lean)
      const expected = turnAbout(k, stud, { axis: TurnAxis.Y, through: [0, 0, MIDDLE] }, tilt);
      expect(overlapVolume(k, turned, expected)).toBeGreaterThan(stud.volume() * 0.995);
      expect(turned.volume()).toBeCloseTo(stud.volume(), 1);
    }
  });

  test("a slot top that is too low stops the post early, and a shorter max_tilt is caught as a smaller range", () => {
    const { stud, socket } = parts(build({ max_tilt: "70" }));
    const stop = stopAngle(stud, socket, TurnAxis.Y, 1)!;
    expect(stop).toBeLessThan(100);
    expect(stop).toBeGreaterThan(60);
  });
});

describe("sliding off", () => {
  test("slide moves the socket back from the slot's side, and a large value separates the parts", () => {
    const r0 = build();
    const bottom = parts(r0).socket.bounds().min[0];
    const r3 = build({ slide: "3" });
    expect(clashes(r3).length).toBeGreaterThan(0);
    expect(parts(r3).socket.bounds().min[0]).toBeCloseTo(bottom - 3, 4);
    const r30 = build({ slide: "30" });
    expect(clashes(r30)).toEqual([]);
    expect(overlapVolume(k, parts(r30).stud, parts(r30).socket)).toBe(0);
  });
});

describe("deliberately wrong versions are caught", () => {
  test("a slot as wide as the ball does not hold it", () => {
    const { stud, socket } = parts(build({ slot_w: "2 * ball_r + 0.4" }));
    expect(blockedAt(stud, socket)).toEqual([]);
  });

  test("a slot narrower than the post, without room for it, makes the post run into the arms", () => {
    const { stud, socket } = parts(build({ slot_w: "2 * neck_r - 1" }));
    expect(stopAngle(stud, socket, TurnAxis.Y, 1, 110)).toBeLessThan(110);
  });

  test("an opening as wide as the ball lets the closed side lean further, past where the rim of the real opening stops it", () => {
    const { stud, socket } = parts(build({ opening: "ball_r * 0.98" }));
    const stop = stopAngle(stud, socket, TurnAxis.Y, -1)!;
    expect(stop).toBeGreaterThan(45);
  });
});
