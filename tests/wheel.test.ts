import { describe, expect, test, vi } from "vitest";
import { onWheel, wheelPixels } from "blockspression/src/ui/wheel";

describe("how far a wheel turn is", () => {
  test("a turn counted in pixels is left as it is", () => {
    expect(wheelPixels({ deltaY: 40, deltaMode: 0 }, 900)).toBe(40);
  });

  test("a turn counted in lines is a few pixels a line, so a notched wheel scrolls", () => {
    expect(wheelPixels({ deltaY: 3, deltaMode: 1 }, 900)).toBeGreaterThan(3);
  });

  test("a turn counted in pages is as tall as the canvas", () => {
    expect(wheelPixels({ deltaY: 1, deltaMode: 2 }, 900)).toBe(900);
    expect(wheelPixels({ deltaY: -2, deltaMode: 2 }, 600)).toBe(-1200);
  });

  test("up is negative", () => {
    expect(wheelPixels({ deltaY: -7, deltaMode: 0 }, 900)).toBeLessThan(0);
  });
});

describe("listening for the wheel over a canvas", () => {
  /** A canvas that is this many pixels wide and tall, at the page's corner. */
  function canvasOf(width: { px: number }) {
    let listener: ((e: unknown) => void) | undefined; // cast: the events are made by hand
    const canvas = {
      addEventListener: (_type: string, f: (e: unknown) => void) => void (listener = f),
      removeEventListener: () => void (listener = undefined),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: width.px, height: 400 }),
    } as unknown as HTMLCanvasElement; // cast: only what listening reaches
    const turn = (deltaY: number, preventDefault = vi.fn()) => listener?.({ clientX: 100, clientY: 50, deltaY, deltaMode: 0, preventDefault });
    return { canvas, turn, listening: () => listener !== undefined };
  }

  test("tells the handler the place and distance in meters, and keeps the page from scrolling when it was used", () => {
    const size = { px: 800 };
    const { canvas, turn } = canvasOf(size);
    const told: number[][] = [];
    onWheel(canvas, () => 8, (at, dy) => (told.push([at.x, at.y, dy]), true));
    const prevented = vi.fn();
    turn(200, prevented);
    expect(told).toEqual([[1, 0.5, 2]]);
    expect(prevented).toHaveBeenCalled();
  });

  test("leaves the page to scroll when the handler did not use the turn", () => {
    const { canvas, turn } = canvasOf({ px: 800 });
    onWheel(canvas, () => 8, () => false);
    const prevented = vi.fn();
    turn(200, prevented);
    expect(prevented).not.toHaveBeenCalled();
  });

  test("works in the canvas's size at the time of the turn, so a resized canvas is measured right", () => {
    const size = { px: 800 };
    const meters = { w: 8 };
    const { canvas, turn } = canvasOf(size);
    const told: number[][] = [];
    onWheel(canvas, () => meters.w, (at, dy) => (told.push([at.x, dy]), true));
    turn(100);
    // the window got half as wide, and the canvas shows half as many meters: a pixel is as long as it was
    size.px = 400;
    meters.w = 4;
    turn(100);
    expect(told).toEqual([[1, 1], [1, 1]]);
  });

  test("stops listening when told to", () => {
    const { canvas, listening } = canvasOf({ px: 800 });
    const stop = onWheel(canvas, () => 8, () => true);
    expect(listening()).toBe(true);
    stop();
    expect(listening()).toBe(false);
  });
});
