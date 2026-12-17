import { describe, expect, test } from "vitest";
import { BUILD, type Program } from "blockspression/src/language/types";
import { type RunResult, runProgram } from "../src/cadfly/cad/run";
import { OVERLAP_VOLUME, overlapVolume } from "../src/cadfly/geometry/clearance";
import type { Solid } from "../src/cadfly/geometry/kernel";
import { readExample } from "../src/cadfly/examples/read";
import { snapPin } from "../src/cadfly/examples/joints";
import { sharedKernel } from "./helpers/kernel";

/**
 * The snap pin: the plate and the pin do not touch when the pin is pushed home,
 * the barb is held by the plate, and, with the pin's two halves squeezed
 * together, the barb passes the hole, which the unsqueezed barb cannot. Built
 * with the real geometry kernel.
 */

const k = await sharedKernel();

/** The example with `lift` set to a value. */
function build(lift: string): RunResult {
  const p: Program = structuredClone(readExample(snapPin).program);
  const build = p.find((s) => s.name === BUILD)!;
  const at = build.blocks.findIndex((b) => b.kind === "set" && b.args.name === "lift");
  build.blocks.splice(at + 1, 0, { id: "changed", kind: "set", args: { name: "lift", value: lift } });
  const r = runProgram(k, p, {}, false, true);
  expect(r.problem).toBeUndefined();
  return r;
}

/** The solid of the part with this name. */
const part = (r: RunResult, name: string): Solid => r.shapes.find((s) => s.name === name)!.solid;

/** A solid with its bounding box's middle moved to a point. */
const centeredAt = (s: Solid, [x, y, z]: [number, number, number]): Solid => {
  const { min, max } = s.bounds();
  return k.place(s, { position: [x - (min[0] + max[0]) / 2, y - (min[1] + max[1]) / 2, z - (min[2] + max[2]) / 2] });
};

describe("snap pin", () => {
  test("pushed home it does not touch the plate, and a little play is allowed", () => {
    for (const lift of ["0", "0.3"]) {
      const r = build(lift);
      expect(r.shapes.filter((s) => s.clash !== undefined), lift).toEqual([]);
      expect(overlapVolume(k, part(r, "plate"), part(r, "snap_pin"))).toBeLessThanOrEqual(OVERLAP_VOLUME);
    }
  });

  test("the plate holds it: lifting the pin until the barb meets the plate's underside makes them overlap", () => {
    const r = build("1.5");
    expect(overlapVolume(k, part(r, "plate"), part(r, "snap_pin"))).toBeGreaterThan(0.5);
  });

  test("the barb is too wide for the hole, but with the halves squeezed together it passes", () => {
    const pin = part(build("0"), "snap_pin");
    // the tube of space outside the hole (radius 3 + 0.2), at the height of the barb (z from -4 to -1)
    const outside = centeredAt(k.subtract(k.cylinder(30, 30, 3), k.cylinder(3.2, 3.2, 5)), [0, 0, -2.5]);
    expect(overlapVolume(k, pin, outside)).toBeGreaterThan(0.5);
    // each half of the barb (below the head, where the slit is), moved 1.1 toward the middle (the slit is 2.4 wide)
    const half = (side: 1 | -1): Solid => k.place(k.intersect(pin, centeredAt(k.box(30, 30, 5), [side * 15, 0, -2.5])), { position: [-side * 1.1, 0, 0] });
    expect(overlapVolume(k, half(1), half(-1))).toBeLessThanOrEqual(OVERLAP_VOLUME);
    expect(overlapVolume(k, k.union(half(1), half(-1)), outside)).toBeLessThanOrEqual(OVERLAP_VOLUME);
  });
});
