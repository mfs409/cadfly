import { describe, expect, test } from "vitest";
import { canvasMeters } from "blockspression/src/ui/canvaspoint";

/** Turning a position on the page into a place on the drawing, in meters. */

/** A stand-in canvas that sits at a place on the page with a size in pixels. */
function canvasAt(left: number, top: number, width: number): HTMLCanvasElement {
  // cast: only the rectangle is read from the canvas, so a bare object stands in for it
  return { getBoundingClientRect: () => ({ left, top, width }) } as unknown as HTMLCanvasElement;
}

describe("where the pointer is on the drawing", () => {
  test("the top left corner of the canvas is the origin", () => {
    expect(canvasMeters(canvasAt(40, 30, 800), 4, 40, 30)).toEqual({ x: 0, y: 0 });
  });

  test("a canvas 800 pixels wide that shows 4 meters has 200 pixels in a meter", () => {
    const p = canvasMeters(canvasAt(40, 30, 800), 4, 40 + 300, 30 + 100);
    expect(p.x).toBeCloseTo(1.5);
    expect(p.y).toBeCloseTo(0.5);
  });

  test("the same distance in pixels is fewer meters when the picture is stretched wider", () => {
    const narrow = canvasMeters(canvasAt(0, 0, 400), 4, 100, 100);
    const wide = canvasMeters(canvasAt(0, 0, 800), 4, 100, 100);
    expect(wide.x).toBeCloseTo(narrow.x / 2);
    expect(wide.y).toBeCloseTo(narrow.y / 2);
  });

  test("a pointer above or left of the canvas is at a negative place", () => {
    const p = canvasMeters(canvasAt(100, 100, 200), 2, 50, 90);
    expect(p.x).toBeLessThan(0);
    expect(p.y).toBeLessThan(0);
  });
});
