import { describe, expect, test } from "vitest";
import { setScriptFold } from "blockspression/src/language/edit";
import type { Program, Script } from "blockspression/src/language/types";
import { type ProgramLayout, type Rect, layoutProgram, nearestSlot, newScriptMarker, scriptSlots } from "blockspression/src/ui/layout";
import { box } from "./helpers/slotBlocks";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";

/**
 * The places a moving script may be put down: the gaps between the scripts in
 * the flow, and the one after the last.
 */

/** Scripts of one block each, with the numbered ones folded. */
const scripts = (count: number, folded: number[] = []): Program => {
  const program: Program = Array.from({ length: count }, (_, i): Script => ({ id: `s${i + 1}`, name: i === 0 ? "build" : `n${i + 1}`, blocks: [box(`b${i + 1}`)] }));
  return folded.reduce((p, i) => setScriptFold(p, `s${i + 1}`, true), program);
};
const lay = (p: Program, width = 8): ProgramLayout => layoutProgram(CAD_BLOCKS, p, { x: 1, y: 2, width, measure: (t) => t.length * 0.1 });
const indexes = (l: ProgramLayout, moving: string) => scriptSlots(l, moving).map((s) => s.index);
const centerOf = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

describe("the places a script may be put down", () => {
  test("there is one before each script and one after the last, except the two that leave the script where it is", () => {
    const l = lay(scripts(4));
    expect(indexes(l, "s1")).toEqual([2, 3, 4]);
    expect(indexes(l, "s2")).toEqual([0, 3, 4]);
    expect(indexes(l, "s4")).toEqual([0, 1, 2]);
  });

  test("a program with one script has nowhere to move it, and neither does a script that is not there", () => {
    expect(scriptSlots(lay(scripts(1)), "s1")).toEqual([]);
    expect(scriptSlots(lay(scripts(3)), "nope")).toEqual([]);
  });

  test("a place at the start of a row is a bar above that script's frame, as wide as the frame", () => {
    const l = lay(scripts(3));
    const slot = scriptSlots(l, "s3").find((s) => s.index === 1)!;
    const frame = l.scripts[1].frame;
    expect(slot.marker.x).toBeCloseTo(frame.x);
    expect(slot.marker.w).toBeCloseTo(frame.w);
    expect(slot.marker.y + slot.marker.h).toBeLessThanOrEqual(frame.y);
    expect(slot.marker.h).toBeLessThan(slot.marker.w);
  });

  test("a place between two scripts of a row is a bar beside the one that follows, as tall as its frame", () => {
    const l = lay(scripts(3, [0, 1, 2]));
    expect(new Set(l.scripts.slice(0, 2).map((s) => s.frame.y)).size).toBe(1); // the first two share a row
    const slot = scriptSlots(l, "s3").find((s) => s.index === 1)!;
    const frame = l.scripts[1].frame;
    expect(slot.marker.x + slot.marker.w).toBeLessThanOrEqual(frame.x);
    expect(slot.marker.x).toBeGreaterThan(l.scripts[0].frame.x + l.scripts[0].frame.w);
    expect(slot.marker.h).toBeCloseTo(frame.h);
    expect(slot.marker.w).toBeLessThan(slot.marker.h);
  });

  test("the place at the end is under an expanded last script, and beside a folded one", () => {
    const under = lay(scripts(3));
    const end = scriptSlots(under, "s1").find((s) => s.index === 3)!.marker;
    const last = under.scripts[2].frame;
    expect(end.y).toBeGreaterThanOrEqual(last.y + last.h);
    const beside = lay(scripts(3, [2]));
    const endBeside = scriptSlots(beside, "s1").find((s) => s.index === 3)!.marker;
    const lastBeside = beside.scripts[2].frame;
    expect(endBeside.x).toBeGreaterThanOrEqual(lastBeside.x + lastBeside.w);
  });
});

describe("the place nearest a point", () => {
  test("a point on a bar is that bar's place", () => {
    const l = lay(scripts(4));
    for (const slot of scriptSlots(l, "s1")) expect(nearestSlot(l, "s1", centerOf(slot.marker))?.index).toBe(slot.index);
  });

  test("a point in the middle of an expanded script is nearest the bar above or below it, whichever is nearer", () => {
    const l = lay(scripts(4));
    const frame = l.scripts[1].frame;
    const x = frame.x + frame.w / 2;
    expect(nearestSlot(l, "s4", { x, y: frame.y + 0.1 })?.index).toBe(1);
    expect(nearestSlot(l, "s4", { x, y: frame.y + frame.h - 0.1 })?.index).toBe(2);
  });

  test("a point beside a folded script in a row is nearest the bar in the gap on that side", () => {
    const l = lay(scripts(3, [0, 1, 2]));
    const gap = scriptSlots(l, "s3").find((s) => s.index === 1)!.marker;
    expect(nearestSlot(l, "s3", { x: gap.x - 0.05, y: gap.y + gap.h / 2 })?.index).toBe(1);
  });

  test("a script with nowhere to go has no nearest place", () => {
    expect(nearestSlot(lay(scripts(1)), "s1", { x: 0, y: 0 })).toBeUndefined();
  });
});

describe("where a new script would start", () => {
  const lowest = (l: ProgramLayout) => Math.max(...l.scripts.map((x) => x.frame.y + x.frame.h), ...l.blocks.map((b) => b.bounds.y + b.bounds.h));

  test("under everything, as wide as the widest frame, from the left", () => {
    const l = lay(scripts(3));
    const m = newScriptMarker(l)!;
    expect(m.y).toBeGreaterThanOrEqual(lowest(l));
    expect(m.x).toBeCloseTo(Math.min(...l.scripts.map((x) => x.frame.x)));
    expect(m.x + m.w).toBeCloseTo(Math.max(...l.scripts.map((x) => x.frame.x + x.frame.w)));
  });

  test("under a folded last script too, because a new script is open and has a row of its own", () => {
    const l = lay(scripts(3, [1, 2]));
    expect(newScriptMarker(l)!.y).toBeGreaterThanOrEqual(lowest(l));
  });

  test("under the blocks of a program with one script, which has no frame", () => {
    const l = lay(scripts(1));
    expect(l.scripts).toEqual([]);
    const m = newScriptMarker(l)!;
    expect(m.y).toBeGreaterThanOrEqual(lowest(l));
    expect(m.w).toBeGreaterThan(0);
  });

  test("nowhere when there is nothing yet to put it under", () => {
    expect(newScriptMarker(lay([{ id: "s1", name: "build", blocks: [] }]))).toBeUndefined();
  });
});
