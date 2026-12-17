import { describe, expect, test } from "vitest";
import { Placement, boundsOf, fontPixels, linePixels, placement, splitColor } from "blockspression/src/ui/piecemath";

describe("how a thing sits with respect to a clip rectangle", () => {
  const room = boundsOf({ x: 10, y: 20, w: 100, h: 50 });

  test("a thing wholly inside needs no clipping", () => {
    expect(placement({ minX: 12, minY: 22, maxX: 50, maxY: 40 }, room)).toBe(Placement.Inside);
  });

  test("a thing that fills the rectangle exactly is inside it", () => {
    expect(placement(room, room)).toBe(Placement.Inside);
  });

  test("a thing across an edge, or around the rectangle, is clipped", () => {
    expect(placement({ minX: 0, minY: 30, maxX: 30, maxY: 40 }, room)).toBe(Placement.Crossing);
    expect(placement({ minX: 50, minY: 60, maxX: 70, maxY: 90 }, room)).toBe(Placement.Crossing);
    expect(placement({ minX: 0, minY: 0, maxX: 500, maxY: 500 }, room)).toBe(Placement.Crossing);
  });

  test("a thing wholly outside is not drawn, and one that only touches an edge is outside", () => {
    expect(placement({ minX: 200, minY: 30, maxX: 220, maxY: 40 }, room)).toBe(Placement.Outside);
    expect(placement({ minX: 0, minY: 0, maxX: 50, maxY: 20 }, room)).toBe(Placement.Outside);
    expect(placement({ minX: 110, minY: 30, maxX: 130, maxY: 40 }, room)).toBe(Placement.Outside);
  });
});

describe("how big text is", () => {
  test("a size of the number of units in a meter is as many pixels high as a meter has pixels", () => {
    expect(fontPixels(75, 120)).toBe(120);
  });

  test("it grows and shrinks with the window, in whole pixels", () => {
    expect(fontPixels(20, 120)).toBe(32);
    expect(fontPixels(20, 60)).toBe(16);
    expect(fontPixels(20, 100)).toBe(26); // 26.67 rounded down
  });

  test("it stops shrinking with the window at the least that can be read: four fifths of the size asked for, and never under 11 pixels", () => {
    // a window 800 pixels wide has 50 pixels to a meter: body text would be 13, toolbar text 10 and a hint 8
    expect(fontPixels(20, 50)).toBe(16);
    expect(fontPixels(16, 50)).toBe(13);
    expect(fontPixels(12, 50)).toBe(11);
    expect(fontPixels(1, 10)).toBe(11);
  });

  test("a window that is big enough is not affected by the least", () => {
    expect(fontPixels(20, 80)).toBe(21);
    expect(fontPixels(16, 80)).toBe(17);
    expect(fontPixels(12, 80)).toBe(12);
  });

  test("text never shrinks as the window grows, and never grows as it shrinks", () => {
    let last = 0;
    for (let ppm = 20; ppm <= 140; ppm += 5) {
      const now = fontPixels(20, ppm);
      expect(now).toBeGreaterThanOrEqual(last);
      last = now;
    }
  });
});

describe("colors and lines", () => {
  test("a color with no opacity is opaque, and one with opacity says how much", () => {
    expect(splitColor("#336699")).toEqual({ color: "#336699", alpha: 1 });
    expect(splitColor("#33669980")).toEqual({ color: "#336699", alpha: 128 / 255 });
    expect(splitColor("#00000000").alpha).toBe(0);
  });

  test("a line is a whole number of pixels, and never thinner than one", () => {
    expect(linePixels(0.02, 120)).toBe(2);
    expect(linePixels(0.005, 120)).toBe(1);
    expect(linePixels(0.04, 100)).toBe(4);
  });
});
