import { describe, expect, test } from "vitest";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";
import { sharedKernel } from "./helpers/kernel";
import type { Kernel, Solid } from "../src/cadfly/geometry/kernel";
import { OVERLAP_VOLUME, overlapVolume, sweepOverlap, turnAbout, TurnAxis } from "../src/cadfly/geometry/clearance";
import { readExample } from "../src/cadfly/examples/read";
import { ballAndSocket } from "../src/cadfly/examples/joints";
import type { ExampleSpec } from "../src/cadfly/examples/types";
import { validateProgram } from "blockspression/src/language/format";
import { type RunResult } from "../src/cadfly/cad/run";
import { runProgram } from "../src/cadfly/cad/run";
import { BUILD, type Program } from "blockspression/src/language/types";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * The "Ball and socket" example: a print bed with one ball part and four
 * sockets whose gaps are `gap_step` apart, each marked with pits. The ball and
 * socket are functions (`ball_part` and `socket_part`), so a joint is also made
 * here by calling them with sizes of the test's choosing and putting the ball
 * in the socket. Each socket is one body, its opening is narrower than the
 * ball and widens as a cone so the neck leans on the cavity's rim, six slits
 * make long flaps, and the angle the neck can lean is what the rim's measured
 * sizes say. The test also has deliberately wrong versions, which must be
 * caught.
 */

const k = await sharedKernel();

/** The ball's radius, the neck's radius, the wall, the gaps of the four sockets and the step between them, as the example sets them */
const [BALL, NECK, WALL, STEP] = [6, 2, 2, 0.1];
const GAPS = [0.1, 0.2, 0.3, 0.4];

/** The volume of one round pit that `tag` cuts (radius 0.8, 0.6 deep), as the kernel makes it */
const PIT = Math.PI * 0.8 * 0.8 * 0.6;

/** The example, built as it is laid out for printing (with variables of `build` given other values, if asked) */
function printed(changes: Record<string, string> = {}): RunResult {
  const p = structuredClone(readExample(ballAndSocket).program);
  const build = p.find((s) => s.name === BUILD)!;
  let n = 0;
  for (const [name, value] of Object.entries(changes)) {
    const at = build.blocks.findIndex((b) => b.kind === "set" && b.args.name === name);
    if (at < 0) throw new Error(`no variable ${name}`);
    build.blocks.splice(at + 1, 0, { id: `changed${++n}`, kind: "set", args: { name, value } });
  }
  const r = runProgram(k, p, {}, false, true);
  expect(r.problem).toBeUndefined();
  return r;
}

/**
 * A program with the example's scripts and a `build` of its own: the ball part
 * and the socket part are called with these sizes and put together, the ball
 * upside down so its neck comes out of the socket's opening.
 */
function jointProgram(sizes: { ball?: number; neck_r?: number; gap?: number; socket?: number }): Program {
  const ball = sizes.ball ?? BALL;
  const socketBall = sizes.socket ?? BALL;
  const gap = sizes.gap ?? 0.3;
  // the socket's middle is a floor (the wall) and the cavity above its bottom, and the ball's is r + 2 + neck (10) above its foot
  const middle = WALL + socketBall + gap;
  const spec: ExampleSpec = {
    id: ballAndSocket.id,
    name: ballAndSocket.name,
    description: ballAndSocket.description,
    scripts: [
      {
        name: BUILD,
        text: `
          use name=socket_part values="${socketBall}, ${gap}, ${WALL}, 6, 1, 6, 0"
          transform rx=180 z=${middle + ball + 2 + 10}
            use name=ball_part values="${ball}, ${sizes.neck_r ?? NECK}, 10"
        `,
      },
      ...(ballAndSocket.scripts ?? []).filter((s) => s.name !== BUILD),
    ],
  };
  return structuredClone(readExample(spec).program);
}

/** The two parts of a joint with the ball in the socket, with these sizes */
function joint(sizes: Parameters<typeof jointProgram>[0] = {}) {
  const r = runProgram(k, jointProgram(sizes), {}, false, true);
  expect(r.problem).toBeUndefined();
  for (const s of r.shapes) expect(s.solid.isValid()).toBe(true);
  return { r, ball: r.shapes.find((s) => s.name === "ball_part")!.solid, socket: r.shapes.find((s) => s.name === "socket_part")!.solid };
}

/** A solid's separate pieces, from the left (least x) to the right: its triangles, joined where they share a corner, make one group for each piece */
function pieces(solid: Solid): Solid[] {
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
  const triangles: [number, number, number][] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [idOf(indices[t]), idOf(indices[t + 1]), idOf(indices[t + 2])];
    parent[find(a)] = find(b);
    parent[find(b)] = find(c);
    triangles.push([a, b, c]);
  }
  const groups = new Map<number, number[]>();
  for (const [a, b, c] of triangles) groups.set(find(a), [...(groups.get(find(a)) ?? []), a, b, c]);
  const where = new Map<number, [number, number, number]>();
  for (let p = 0; p < indices.length; p++) where.set(idOf(indices[p]), [positions[3 * indices[p]], positions[3 * indices[p] + 1], positions[3 * indices[p] + 2]]);
  const made = [...groups.values()].map((corners) => {
    const verts = new Float32Array(corners.length * 3);
    corners.forEach((c, i) => verts.set(where.get(c)!, 3 * i));
    return k.fromMesh({ positions: verts, indices: Uint32Array.from(corners.map((_, i) => i)) });
  });
  return made.sort((a, b) => a.bounds().min[0] - b.bounds().min[0]);
}

/**
 * The radius of the biggest ball, with its middle at `center`, that fits in the
 * cavity of a socket without touching it (found by halving).
 */
function cavityRadius(socket: Solid, center: [number, number, number]): number {
  let [lo, hi] = [1, 20];
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (overlapVolume(k, socket, k.place(k.sphere(mid), { position: center })) > OVERLAP_VOLUME) hi = mid;
    else lo = mid;
  }
  return lo;
}

/**
 * The radius of the socket's opening: the widest straight rod that goes up
 * from the ball's middle through the top of the socket without touching it
 * (found by halving).
 */
function openingRadius(socket: Solid, centerZ: number): number {
  const top = socket.bounds().max[2];
  let [lo, hi] = [0.5, 20];
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const rod = k.place(k.cylinder(mid, mid, top + 5 - centerZ, 96), { position: [0, 0, (centerZ + top + 5) / 2] });
    if (overlapVolume(k, socket, rod) > OVERLAP_VOLUME) hi = mid;
    else lo = mid;
  }
  return lo;
}

/**
 * The angle (degrees) a neck of radius `neck` can lean about the ball's
 * middle before it touches the cavity's rim, a circle of radius `opening`
 * that is on the sphere of radius `cavity`: the rim is `height` above the
 * middle, and it is a distance of `neck` from the neck's axis when the axis is
 * turned that far towards it. Worked out from sizes that were measured.
 */
function leanLimit(neck: number, opening: number, cavity: number): number {
  const height = Math.sqrt(cavity * cavity - opening * opening);
  return ((Math.acos(neck / Math.hypot(opening, height)) - Math.atan2(height, opening)) * 180) / Math.PI;
}

/** The ball's middle in a joint: its lowest point is a radius below it */
const centerOf = (ball: Solid, radius = BALL): number => ball.bounds().min[2] + radius;

/** The first whole angle at which the ball part, turned about the line along `axis` through the ball's middle, overlaps the socket (none up to 60) */
function stopAngle(ball: Solid, socket: Solid, axis: TurnAxis, sign: 1 | -1, center: number): number | undefined {
  for (let a = 0; a <= 60; a++) {
    if (overlapVolume(k, socket, turnAbout(k, ball, { axis, through: [0, 0, center] }, sign * a)) > OVERLAP_VOLUME) return a;
  }
  return undefined;
}

/** The heights (mm above the seat) at which the ball part, lifted off in whole millimeters from far above, overlaps the socket */
function blockedAt(sizes: Parameters<typeof jointProgram>[0] = {}): number[] {
  const { ball, socket } = joint(sizes);
  const at: number[] = [];
  for (let lift = 14; lift >= 0; lift--) {
    if (overlapVolume(k, socket, k.place(ball, { position: [0, 0, lift] })) > OVERLAP_VOLUME) at.push(lift);
  }
  return at;
}

describe("the print layout", () => {
  test("the example is complete", () => {
    const e = readExample(ballAndSocket);
    validateProgram(CAD_BLOCKS, e.program);
    expect(e.id).toBe("ball-and-socket");
    expect(e.name).toBe("Ball and socket");
    expect(e.description.length).toBeLessThanOrEqual(140);
  });

  test("it is one ball part and four sockets, five separate bodies, lying on the bed and clear of each other", () => {
    const r = printed();
    expect(r.shapes.map((s) => s.name)).toEqual(["ball_part", "socket_part"]);
    expect(r.shapes.filter((s) => s.clash !== undefined)).toEqual([]);
    const bodies = pieces(r.shapes[0].solid).concat(pieces(r.shapes[1].solid));
    expect(bodies).toHaveLength(5);
    for (const b of bodies) {
      expect(b.isValid()).toBe(true);
      expect(b.bounds().min[2]).toBeCloseTo(0, 3);
    }
    // from the left: the ball part, then the sockets in the order of their pits
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) expect(overlapVolume(k, bodies[i], bodies[j])).toBeLessThanOrEqual(OVERLAP_VOLUME);
    for (let i = 0; i + 1 < bodies.length; i++) expect(bodies[i].bounds().max[0]).toBeLessThan(bodies[i + 1].bounds().min[0]);
  });

  test("the sockets' gaps are 0.1 mm apart, as measured from their cavities, and a step in the example moves them", () => {
    const sockets = pieces(printed().shapes[1].solid);
    const radii = sockets.map((s) => {
      const [lo, hi] = [s.bounds().min, s.bounds().max];
      return cavityRadius(s, [(lo[0] + hi[0]) / 2, 0, 0]);
    });
    expect(radii).toHaveLength(4);
    // the sphere is put where the cavity's middle is for the gap each socket should have: any other gap would put it off the middle and shrink the radius
    const measured = sockets.map((s, i) => {
      const [lo, hi] = [s.bounds().min, s.bounds().max];
      return cavityRadius(s, [(lo[0] + hi[0]) / 2, 0, WALL + BALL + GAPS[i]]) - BALL;
    });
    measured.forEach((gap, i) => expect(gap).toBeCloseTo(GAPS[i], 1));
    for (let i = 1; i < 4; i++) expect(measured[i] - measured[i - 1]).toBeCloseTo(STEP, 1);
    const wider = pieces(printed({ gap_step: "0.2" }).shapes[1].solid);
    const last = wider[3];
    const [lo, hi] = [last.bounds().min, last.bounds().max];
    expect(cavityRadius(last, [(lo[0] + hi[0]) / 2, 0, WALL + BALL + 0.7]) - BALL).toBeCloseTo(0.7, 1);
  });

  test("socket n has n round pits in its bottom: its volume is what a socket with none has, less n pits", () => {
    const sockets = pieces(printed().shapes[1].solid);
    GAPS.forEach((gap, i) => {
      const bare = runProgram(k, jointProgram({ gap }), {}, false, false).shapes.find((s) => s.name === "socket_part")!.solid;
      // parts far from the origin are held in 32-bit numbers, which lose about one part in ten thousand
      expect(Math.abs(bare.volume() - (i + 1) * PIT - sockets[i].volume())).toBeLessThan(1);
    });
  });
});

describe("ball and socket", () => {
  test("pushed together they are two bodies that do not touch, with the neck out of the socket's top", () => {
    const { r, ball, socket } = joint();
    expect(r.shapes.filter((s) => s.clash !== undefined)).toEqual([]);
    expect(pieces(ball)).toHaveLength(1);
    expect(pieces(socket)).toHaveLength(1);
    expect(overlapVolume(k, ball, socket)).toBeLessThanOrEqual(OVERLAP_VOLUME);
    expect(ball.bounds().max[2]).toBeGreaterThan(socket.bounds().max[2] + 5);
  });

  test("the socket is held on: its opening is narrower than the ball, and the ball is a gap from the cavity all round", () => {
    const { ball, socket } = joint();
    const center = centerOf(ball);
    const opening = openingRadius(socket, center);
    expect(opening).toBeLessThan(BALL * 0.95);
    expect(opening).toBeGreaterThan(NECK);
    // so the rim has to bend open by under a millimeter to let the ball in
    expect(BALL - opening).toBeGreaterThan(0.3);
    expect(BALL - opening).toBeLessThan(1);
    expect(cavityRadius(socket, [0, 0, center]) - BALL).toBeCloseTo(0.3, 1);
    // the cavity is centered on the ball: a ball a little smaller than the cavity fits at the ball's middle and not off to one side
    expect(overlapVolume(k, socket, k.place(k.sphere(BALL + 0.3 - 0.05), { position: [0, 0, center] }))).toBeLessThanOrEqual(OVERLAP_VOLUME);
    expect(overlapVolume(k, socket, k.place(k.sphere(BALL + 0.3 - 0.05), { position: [0.2, 0, center] }))).toBeGreaterThan(OVERLAP_VOLUME);
  });

  test("at rest the ball cannot be lifted out: the rim is in its way", () => {
    expect(blockedAt().length).toBeGreaterThan(3);
  });

  test("the socket has six slits about a millimeter wide, none in the planes the neck leans in", () => {
    const { ball, socket } = joint();
    const center = centerOf(ball);
    // a tiny cube in the middle of the wall, round the socket in steps of 2 degrees: the angles where it meets nothing are the slits
    const radius = BALL + 0.3 + WALL / 2;
    const free: number[] = [];
    for (let deg = 0; deg < 360; deg += 2) {
      const [x, y] = [radius * Math.cos((deg * Math.PI) / 180), radius * Math.sin((deg * Math.PI) / 180)];
      if (overlapVolume(k, socket, k.place(k.box(0.2, 0.2, 0.2), { position: [x, y, center] })) <= OVERLAP_VOLUME) free.push(deg);
    }
    // runs of free angles, joined across 0 degrees
    const runs = free.filter((d, i) => i === 0 || d - free[i - 1] > 2).length;
    expect(runs - (free.includes(0) && free.includes(358) ? 1 : 0)).toBe(6);
    // each run is about a millimeter wide at that radius (1 mm is 7.9 degrees), and none is at 0, 90, 180 or 270 degrees
    expect(free.length * 2).toBeGreaterThan(6 * 4);
    expect(free.length * 2).toBeLessThan(6 * 12);
    for (const a of [0, 90, 180, 270]) expect(free.includes(a)).toBe(false);
  });

  test("the slits run from the top to below the ball's middle, so the flaps are long, and a flap bent open is stretched by under 3 percent", () => {
    const { ball, socket } = joint();
    const center = centerOf(ball);
    // at a slit's angle (15 degrees), a thin probe in the middle of the wall meets nothing from the top down to 5 mm below the middle, and meets the body below
    const probe = (z: number) => k.place(k.box(0.5, 0.5, 0.2), { position: [(BALL + 0.3 + WALL / 2) * Math.cos(Math.PI / 12), (BALL + 0.3 + WALL / 2) * Math.sin(Math.PI / 12), z] });
    for (const dz of [3, 0, -3, -5]) expect(overlapVolume(k, socket, probe(center + dz))).toBeLessThanOrEqual(OVERLAP_VOLUME);
    expect(overlapVolume(k, socket, probe(center - 7))).toBeGreaterThan(OVERLAP_VOLUME);
    // a flap is as long as from the foot of the slits (6 below the middle) to the rim, and bent by what the ball needs: 1.5 * t * delta / L^2
    const opening = openingRadius(socket, center);
    const rim = Math.sqrt(cavityRadius(socket, [0, 0, center]) ** 2 - opening ** 2);
    const length = 6 + rim;
    const delta = BALL - opening + 0.1;
    const strain = (1.5 * WALL * delta) / (length * length);
    expect(strain).toBeLessThan(0.03);
    expect(strain).toBeGreaterThan(0.01);
  });

  test("the neck leans freely to 35 degrees about x and y, either way, and the angle it stops at is what the rim's measured sizes say", () => {
    const { ball, socket } = joint();
    const center = centerOf(ball);
    for (const axis of [TurnAxis.X, TurnAxis.Y]) {
      const steps = sweepOverlap(k, [socket], ball, { axis, through: [0, 0, center] }, -35, 35);
      expect(steps.filter((s) => s.overlap > 0)).toEqual([]);
    }
    const expected = leanLimit(NECK, openingRadius(socket, center), cavityRadius(socket, [0, 0, center]));
    expect(expected).toBeGreaterThan(35);
    for (const axis of [TurnAxis.X, TurnAxis.Y]) {
      for (const sign of [1, -1] as const) {
        const stop = stopAngle(ball, socket, axis, sign, center)!;
        expect(Math.abs(stop - expected)).toBeLessThan(3);
      }
    }
  });

  test("the opening is a wide cone, so the neck never touches the socket's top edge, even tilted well past the rim's stop", () => {
    const { ball, socket } = joint();
    const center = centerOf(ball);
    // a thin slice of the socket near its top face: the neck, which has stopped at the rim, is nowhere near it
    const top = socket.bounds().max[2];
    const topRing = k.place(k.cylinder(15, 15, 0.3, 64), { position: [0, 0, top - 0.3] });
    const edge = k.intersect(socket, topRing);
    for (const a of [20, 30, 36]) expect(overlapVolume(k, edge, turnAbout(k, ball, { axis: TurnAxis.Y, through: [0, 0, center] }, a))).toBeLessThanOrEqual(OVERLAP_VOLUME);
    // the top face is where the opening is widest: wider than the ball's neck by a lot, and the cavity's rim is much lower
    expect(top - center).toBeLessThan(BALL + 0.3 + WALL);
  });
});

describe("wrong designs are caught", () => {
  test("a ball smaller than the socket's opening is held by nothing: it can be lifted out at every height", () => {
    expect(blockedAt({ ball: 5 })).toEqual([]);
  });

  test("a neck that is too thick is caught: it meets the rim long before 35 degrees", () => {
    const { ball, socket } = joint({ neck_r: 4.5 });
    const center = centerOf(ball);
    const steps = sweepOverlap(k, [socket], ball, { axis: TurnAxis.Y, through: [0, 0, center] }, -35, 35);
    expect(steps.filter((s) => s.overlap > 0).length).toBeGreaterThan(10);
    expect(stopAngle(ball, socket, TurnAxis.Y, 1, center)!).toBeLessThan(25);
  });

  test("a ball bigger than the socket is caught: the parts overlap even when pushed together", () => {
    const { r, ball, socket } = joint({ ball: 7 });
    expect(overlapVolume(k, ball, socket)).toBeGreaterThan(OVERLAP_VOLUME);
    expect(r.shapes.filter((s) => s.clash !== undefined).length).toBeGreaterThan(0);
  });
});
