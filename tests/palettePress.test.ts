import { describe, expect, test } from "vitest";
import { HOLD_MS, Intent, SLOP, fingerIntent } from "../src/cadfly/web/palettePress";

/**
 * How a finger on a block of the palette becomes a drag or a scroll: held
 * still for a moment, or moved sideways, it carries the block; moved up or
 * down, it scrolls the palette.
 */

describe("a finger on a block", () => {
  test("that has not moved or been held long is still undecided", () => {
    expect(fingerIntent(0, 0, 0)).toBe(Intent.Wait);
    expect(fingerIntent(SLOP / 4, SLOP / 4, HOLD_MS - 1)).toBe(Intent.Wait);
  });

  test("that is held still for the hold time carries the block", () => {
    expect(fingerIntent(0, 0, HOLD_MS)).toBe(Intent.Drag);
  });

  test("that moves up or down scrolls the palette, however soon", () => {
    expect(fingerIntent(0, SLOP, 10)).toBe(Intent.Scroll);
    expect(fingerIntent(-3, -SLOP * 3, 10)).toBe(Intent.Scroll);
  });

  test("that moves sideways carries the block, however soon", () => {
    expect(fingerIntent(SLOP, 0, 10)).toBe(Intent.Drag);
    expect(fingerIntent(-SLOP * 3, 4, 10)).toBe(Intent.Drag);
  });

  test("that moved before the hold time is judged by the move, not by the time", () => {
    expect(fingerIntent(0, SLOP * 2, HOLD_MS * 2)).toBe(Intent.Scroll);
  });
});
