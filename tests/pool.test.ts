// @vitest-environment happy-dom
import { CanvasTextMetrics, Container } from "pixi.js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { type Layer, PiecePool, ShapePool } from "blockspression/src/ui/pool";

/*
 * The pools that draw the editor: that a clip rectangle has one mask however
 * many things are cut off at it, and that pieces and masks are kept from one
 * drawing to the next, until many drawings in a row need far fewer than are
 * held, when the idle ones are destroyed.
 */

/** A place for pieces, 10 pixels to the meter. */
function layer(): Layer & { container: Container } {
  return { container: new Container(), pixelsPerMeter: () => 10, changed: () => undefined };
}

/** Draw this many plain boxes in a pool, as a drawing does. */
function drawBoxes(pool: PiecePool, n: number, extra = {}) {
  pool.begin();
  for (let i = 0; i < n; i++) pool.draw({ x: i * 0.1, y: 0, w: 0.5, h: 0.5, fill: "#ff0000", ...extra });
  pool.end();
}

beforeEach(() => {
  // there is no canvas to measure text on here, and clipped text is measured to be cut off
  vi.spyOn(CanvasTextMetrics, "measureText").mockReturnValue({ width: 20, height: 12 } as never); // cast: only the size of the text is read
});

afterEach(() => vi.restoreAllMocks());

describe("the masks of a drawing", () => {
  /** The masks that the pieces of a drawing are cut off with, each once. */
  const masks = (l: ReturnType<typeof layer>) => new Set(l.container.children.map((c) => c.mask).filter((m) => m !== null));

  test("a rectangle that several boxes are cut off at has one mask, whoever it is for", () => {
    const l = layer();
    const pool = new PiecePool(l, "#000000");
    pool.begin();
    // each box crosses the edge of the same clip rectangle
    for (let i = 0; i < 5; i++) pool.draw({ x: 0.5, y: 0.1 * i, w: 1, h: 0.05, fill: "#ff0000", clip: { x: 0, y: 0, w: 1, h: 1 } });
    pool.draw({ x: 0.5, y: 0.5, w: 1, h: 0.05, fill: "#ff0000", clip: { x: 0, y: 0, w: 2, h: 2 } });
    pool.end();
    expect(masks(l).size).toBe(2);
  });

  test("the same clip in the next drawing uses the mask that was made, not a new one", () => {
    const l = layer();
    const pool = new PiecePool(l, "#000000");
    const draw = () => {
      pool.begin();
      pool.draw({ x: 0.5, y: 0, w: 1, h: 0.5, fill: "#ff0000", clip: { x: 0, y: 0, w: 1, h: 1 } });
      pool.end();
    };
    draw();
    const before = l.container.children.length;
    draw();
    expect(l.container.children.length).toBe(before);
  });
});

describe("keeping and letting go of pieces", () => {
  test("pieces are kept for the next drawing, so a drawing the same size makes none", () => {
    const l = layer();
    const pool = new PiecePool(l, "#000000");
    drawBoxes(pool, 200);
    const made = l.container.children.length;
    for (let i = 0; i < 100; i++) drawBoxes(pool, 200);
    expect(l.container.children.length).toBe(made);
  });

  test("a few small drawings after a big one do not let pieces go, since the big one may come back", () => {
    const l = layer();
    const pool = new PiecePool(l, "#000000");
    drawBoxes(pool, 300);
    const made = l.container.children.length;
    for (let i = 0; i < 5; i++) drawBoxes(pool, 2);
    expect(l.container.children.length).toBe(made);
  });

  test("many small drawings in a row after a big one destroy the pieces that are not needed", () => {
    const l = layer();
    const pool = new PiecePool(l, "#000000");
    drawBoxes(pool, 300);
    const made = l.container.children.length;
    for (let i = 0; i < 60; i++) drawBoxes(pool, 2);
    expect(l.container.children.length).toBeLessThan(made / 2);
    // what is left still draws, and a big drawing makes what it needs again
    drawBoxes(pool, 300);
    expect(l.container.children.filter((c) => c.visible).length).toBeGreaterThanOrEqual(300);
  });

  test("a drawing that is big again in between starts the count over", () => {
    const l = layer();
    const pool = new PiecePool(l, "#000000");
    drawBoxes(pool, 300);
    const made = l.container.children.length;
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 20; i++) drawBoxes(pool, 2);
      drawBoxes(pool, 300);
    }
    expect(l.container.children.length).toBe(made);
  });

  test("polygons are let go of the same way", () => {
    const l = layer();
    const pool = new ShapePool(l);
    const draw = (n: number) => {
      pool.begin();
      for (let i = 0; i < n; i++) pool.draw({ points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], fill: "#00ff00" });
      pool.end();
    };
    draw(300);
    for (let i = 0; i < 60; i++) draw(1);
    expect(l.container.children.length).toBeLessThan(150);
  });
});
