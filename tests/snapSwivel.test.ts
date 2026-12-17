import { describe, expect, test } from "vitest";
import { BUILD, type Program } from "blockspression/src/language/types";
import { type RunResult, runProgram } from "../src/cadfly/cad/run";
import { OVERLAP_VOLUME, TurnAxis, overlapVolume, sweepOverlap, turnAbout } from "../src/cadfly/geometry/clearance";
import type { Solid } from "../src/cadfly/geometry/kernel";
import { readExample } from "../src/cadfly/examples/read";
import { snapSwivel } from "../src/cadfly/examples/joints";
import { sharedKernel } from "./helpers/kernel";

/**
 * The snap swivel: a block made with an inlay, holding a cup whose hole leads
 * to a wider chamber, and a slit pin with lugs that snap into the chamber and
 * turn there. The block is checked against the volume of what is left when the
 * bore is cut out, and the pin is checked for being held, for turning all the
 * way round, and for passing the hole when its halves are squeezed together.
 * Everything is built with the real geometry kernel.
 */

const k = await sharedKernel();

/** The measurements of the example's variables, as it sets them. */
const SIZE = { bodyH: 12, neck: 3, gap: 0.4, roof: 2, floor: 2, chamber: 7.5, footT: 3, hole: 3.4, footR: 4.2, chamberH: 3.8, slit: 2.2 };

/** The example, with some variables of `build` set to other values (each a new `set` right after the first one). */
function program(changes: Record<string, string> = {}): Program {
  const p = structuredClone(readExample(snapSwivel).program);
  const build = p.find((s) => s.name === BUILD)!;
  let n = 0;
  for (const [name, value] of Object.entries(changes)) {
    const at = build.blocks.findIndex((b) => b.kind === "set" && b.args.name === name);
    if (at < 0) throw new Error(`no variable ${name}`);
    build.blocks.splice(at + 1, 0, { id: `changed${++n}`, kind: "set", args: { name, value } });
  }
  return p;
}

/** Run the example with the overlap check the page does, which must build without a problem. */
function build(changes: Record<string, string> = {}): RunResult {
  const r = runProgram(k, program(changes), {}, false, true);
  expect(r.problem).toBeUndefined();
  for (const s of r.shapes) expect(s.solid.isValid()).toBe(true);
  return r;
}

/** The solid of the part with this name. */
function part(r: RunResult, name: string): Solid {
  const found = r.shapes.find((s) => s.name === name);
  if (!found) throw new Error(`no part ${name} in ${r.shapes.map((s) => s.name).join(", ")}`);
  return found.solid;
}

/** A solid with its bounding box's middle moved to a point. */
const centeredAt = (s: Solid, [x, y, z]: [number, number, number]): Solid => {
  const { min, max } = s.bounds();
  return k.place(s, { position: [x - (min[0] + max[0]) / 2, y - (min[1] + max[1]) / 2, z - (min[2] + max[2]) / 2] });
};

/** The volume of what block text builds, as the page builds it. */
function volumeOf(text: string): number {
  const r = runProgram(k, readExample({ id: "t", name: "t", description: "t", build: text }).program);
  expect(r.problem).toBeUndefined();
  return r.combined!.volume();
}

const HOST = "snap_swivel_host";
const PIN = "snap_swivel_pin";

describe("snap swivel", () => {
  test("it builds as two separate valid bodies that do not touch when the pin is snapped in", () => {
    const r = build();
    expect(r.shapes.map((s) => s.name)).toEqual([HOST, PIN]);
    expect(r.shapes.filter((s) => s.clash !== undefined)).toEqual([]);
    expect(overlapVolume(k, part(r, HOST), part(r, PIN))).toBeLessThanOrEqual(OVERLAP_VOLUME);
  });

  test("the block is its box with only the hole and the chamber taken out", () => {
    const host = part(build({ section: "0" }), HOST);
    // worked out from plain boxes and cylinders, not from the inlay
    const bore = volumeOf(`cylinder r=${SIZE.chamber} h=${SIZE.chamberH}`) + volumeOf(`cylinder r=${SIZE.hole} h=${SIZE.roof}`);
    expect(host.volume()).toBeCloseTo(volumeOf(`box w=40 d=40 h=${SIZE.bodyH}`) - bore, 2);
    expect(host.bounds().min[2]).toBeCloseTo(0, 5);
    expect(host.bounds().max[2]).toBeCloseTo(SIZE.bodyH, 5);
  });

  test("a hole through the roof leads to a chamber wider than the hole, with a floor under it", () => {
    const host = part(build({ section: "0" }), HOST);
    const cupBottom = SIZE.bodyH - (SIZE.floor + SIZE.chamberH + SIZE.roof);
    const chamberMiddle = cupBottom + SIZE.floor + SIZE.chamberH / 2;
    const roofMiddle = SIZE.bodyH - SIZE.roof / 2;
    /** A thin disc, for finding out whether there is material at a radius and height. */
    const probe = (x: number, z: number) => centeredAt(k.cylinder(0.4, 0.4, 0.4, 16), [x, 0, z]);
    // the chamber is empty out to nearly its wall, and the hole is empty only as far as its edge
    expect(overlapVolume(k, host, probe(SIZE.chamber - 1, chamberMiddle))).toBeLessThanOrEqual(OVERLAP_VOLUME);
    expect(overlapVolume(k, host, probe(SIZE.hole - 0.6, roofMiddle))).toBeLessThanOrEqual(OVERLAP_VOLUME);
    expect(overlapVolume(k, host, probe(SIZE.hole + 0.6, roofMiddle))).toBeGreaterThan(0.01);
    // the floor and the wall are there
    expect(overlapVolume(k, host, probe(0, cupBottom + SIZE.floor / 2))).toBeGreaterThan(0.01);
    expect(overlapVolume(k, host, probe(SIZE.chamber + 1, chamberMiddle))).toBeGreaterThan(0.01);
  });

  test("the pin is held: it has about a gap of play, and lifting it further makes its lugs hit the roof", () => {
    const [free, play, held] = ["0", String(SIZE.gap * 0.9), "1.5"].map((lift) => {
      const r = build({ section: "0", lift });
      return overlapVolume(k, part(r, HOST), part(r, PIN));
    });
    expect(free).toBeLessThanOrEqual(OVERLAP_VOLUME);
    expect(play).toBeLessThanOrEqual(OVERLAP_VOLUME);
    expect(held).toBeGreaterThan(0.5);
    // and the page marks the pin as clashing when it is posed like that
    expect(build({ lift: "1.5" }).shapes.some((s) => s.clash !== undefined)).toBe(true);
  });

  test("the pin turns all the way round without touching the block", () => {
    const r = build({ section: "0" });
    const steps = sweepOverlap(k, [part(r, HOST)], part(r, PIN), { axis: TurnAxis.Z, through: [0, 0, 0] }, 0, 360);
    expect(steps.length).toBeGreaterThan(20);
    expect(steps.filter((s) => s.overlap > 0)).toEqual([]);
  });

  test("the spin of the example turns the pin about its axis the way a turn about that line does", () => {
    const rest = part(build(), PIN);
    const turned = part(build({ spin: "90" }), PIN);
    const expected = turnAbout(k, rest, { axis: TurnAxis.Z, through: [0, 0, 0] }, 90);
    expect(overlapVolume(k, turned, expected)).toBeGreaterThan(rest.volume() * 0.995);
    // and a quarter turn is a different place for the slit, so it is not the pin at rest
    expect(overlapVolume(k, turned, rest)).toBeLessThan(rest.volume() * 0.95);
  });

  test("the lugs are too wide for the hole, but with the two halves squeezed together they pass it", () => {
    const pin = part(build({ section: "0" }), PIN);
    const footZ = SIZE.bodyH - (SIZE.floor + SIZE.chamberH + SIZE.roof) + SIZE.floor + SIZE.gap;
    // the tube of space outside the hole's radius, at the height of the lugs
    const outside = centeredAt(k.subtract(k.cylinder(30, 30, SIZE.footT), k.cylinder(SIZE.hole, SIZE.hole, SIZE.footT + 2)), [0, 0, footZ + SIZE.footT / 2]);
    expect(overlapVolume(k, pin, outside)).toBeGreaterThan(1);
    // the halves either side of the slit, each moved 1 mm toward the middle
    const half = (side: 1 | -1): Solid => {
      const cut = centeredAt(k.box(30, 30, 40), [side * 15, 0, footZ]);
      return k.place(k.intersect(pin, cut), { position: [-side * 1, 0, 0] });
    };
    const squeezed = k.union(half(1), half(-1));
    expect(overlapVolume(k, squeezed, outside)).toBeLessThanOrEqual(OVERLAP_VOLUME);
  });

  test("a chamber narrower than the lugs is caught: the lugs are in the wall, and the page marks it", () => {
    const r = runProgram(k, program({ chamber_r: "4", wall: "5" }), {}, false, true);
    expect(r.problem).toBeUndefined();
    expect(overlapVolume(k, part(r, HOST), part(r, PIN))).toBeGreaterThan(OVERLAP_VOLUME);
    expect(r.shapes.some((s) => s.clash !== undefined)).toBe(true);
  });
});
