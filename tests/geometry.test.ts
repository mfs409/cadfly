import { describe, expect, test } from "vitest";
import { fullFrame, inWorkspace, overTrash, trashRect, workArea } from "blockspression/src/ui/editor/geometry";
import { TEST_FRAME } from "./helpers/frame";

/**
 * Where the program is in the room the blocks have, and what is over what: the
 * room is all of the canvas, and the program has the width of it less a margin
 * each side. And where the trash is while something is carried.
 */

describe("the room the program has", () => {
  test("is the whole width of the room, less a margin each side", () => {
    const w = workArea(TEST_FRAME);
    expect(w.x).toBeCloseTo(0.25);
    expect(w.x + w.width).toBeCloseTo(TEST_FRAME.right - 0.25);
  });

  test("starts under the top of the room", () => {
    expect(workArea(TEST_FRAME).y).toBeGreaterThan(TEST_FRAME.top);
  });

  test("follows where the room ends: a wider room gives the program more", () => {
    const wide = { ...TEST_FRAME, right: 14 };
    expect(workArea(wide).width - workArea(TEST_FRAME).width).toBeCloseTo(14 - TEST_FRAME.right);
  });
});

describe("what is over the program", () => {
  test("the whole room is the program, up to its edges", () => {
    expect(inWorkspace({ x: 1, y: 4 }, TEST_FRAME)).toBe(true);
    expect(inWorkspace({ x: 0, y: 4 }, TEST_FRAME)).toBe(true);
  });

  test("the program ends where the room does", () => {
    expect(inWorkspace({ x: TEST_FRAME.right + 0.1, y: 4 }, TEST_FRAME)).toBe(false);
    expect(inWorkspace({ x: 4, y: TEST_FRAME.top - 0.1 }, TEST_FRAME)).toBe(false);
    expect(inWorkspace({ x: 4, y: TEST_FRAME.bottom + 0.1 }, TEST_FRAME)).toBe(false);
  });
});

describe("the trash", () => {
  const size = 0.37;

  test("is a strip two touches wide down the right edge of the program's room, nearly as tall as the room", () => {
    const r = trashRect(size, TEST_FRAME);
    expect(r.w).toBeCloseTo(2 * size);
    // a little space is left between it and the edge of the room, where the 3D view is
    expect(r.x + r.w).toBeLessThan(TEST_FRAME.right);
    expect(r.x + r.w).toBeGreaterThan(TEST_FRAME.right - 0.5);
    expect(r.y).toBeGreaterThan(TEST_FRAME.top);
    expect(r.y + r.h).toBeLessThan(TEST_FRAME.bottom);
    expect(r.h).toBeGreaterThan((TEST_FRAME.bottom - TEST_FRAME.top) * 0.8);
    expect(r.x).toBeGreaterThan(TEST_FRAME.right / 2);
  });

  test("a point in it is over it at any height, and one a little to its left is too, to make it easy to hit", () => {
    const r = trashRect(size, TEST_FRAME);
    for (const y of [TEST_FRAME.top + 0.01, r.y + r.h / 2, TEST_FRAME.bottom - 0.01]) expect(overTrash({ x: r.x + r.w / 2, y }, size, TEST_FRAME)).toBe(true);
    expect(overTrash({ x: TEST_FRAME.right - 0.01, y: r.y + r.h / 2 }, size, TEST_FRAME)).toBe(true);
    expect(overTrash({ x: r.x - 0.1, y: r.y + r.h / 2 }, size, TEST_FRAME)).toBe(true);
  });

  test("a point well to the left of it, or outside the room's height, is not over it", () => {
    const r = trashRect(size, TEST_FRAME);
    expect(overTrash({ x: r.x - 1, y: r.y + r.h / 2 }, size, TEST_FRAME)).toBe(false);
    expect(overTrash({ x: 2, y: 2 }, size, TEST_FRAME)).toBe(false);
    expect(overTrash({ x: r.x + 0.1, y: TEST_FRAME.top - 0.5 }, size, TEST_FRAME)).toBe(false);
    expect(overTrash({ x: r.x + 0.1, y: TEST_FRAME.bottom + 0.5 }, size, TEST_FRAME)).toBe(false);
  });

  test("a bigger trash is a wider strip that stays on the same edge", () => {
    const small = trashRect(0.37, TEST_FRAME);
    const big = trashRect(0.6, TEST_FRAME);
    expect(big.w).toBeGreaterThan(small.w);
    expect(big.x + big.w).toBeCloseTo(small.x + small.w);
    expect(big.h).toBeCloseTo(small.h);
  });
});

describe("a canvas that holds only the blocks", () => {
  test("gives them all of it: nothing above, below or beside", () => {
    const f = fullFrame(10, 6);
    expect(f).toEqual({ width: 10, height: 6, top: 0, bottom: 6, right: 10 });
    expect(workArea(f).width).toBeCloseTo(9.5);
    expect(workArea(f).y).toBeLessThan(1);
    expect(inWorkspace({ x: 5, y: 0.1 }, f)).toBe(true);
    expect(inWorkspace({ x: 5, y: 6.1 }, f)).toBe(false);
    expect(trashRect(0.5, f).h).toBeGreaterThan(5);
    expect(overTrash({ x: 9.5, y: 5.5 }, 0.5, f)).toBe(true);
  });
});
