import { describe, expect, test } from "vitest";
import { FitResult, fitMessage, fitResult } from "../src/cadfly/ui/view/fit";

/**
 * What Fit did, and what the person is told about it: nothing to frame, already
 * framed, or moved (which shows for itself).
 */

/** A camera looking at the middle, from a distance. */
const here = { position: [10, 10, 10] as [number, number, number], target: [0, 0, 0] as [number, number, number] };

describe("what Fit did", () => {
  test("with no model, nothing", () => {
    expect(fitResult(false, here, here, 20)).toBe(FitResult.Nothing);
  });

  test("when the camera is already where it would go, it was already framed", () => {
    expect(fitResult(true, here, structuredClone(here), 20)).toBe(FitResult.Already);
  });

  test("a move too small to see is no move, and a move that can be seen is one", () => {
    const tiny = { position: [10.005, 10, 10] as [number, number, number], target: here.target };
    expect(fitResult(true, here, tiny, 20)).toBe(FitResult.Already);
    const seen = { position: [12, 10, 10] as [number, number, number], target: here.target };
    expect(fitResult(true, here, seen, 20)).toBe(FitResult.Moved);
  });

  test("moving what it looks at is a move, even with the camera where it was", () => {
    expect(fitResult(true, here, { position: here.position, target: [3, 0, 0] }, 20)).toBe(FitResult.Moved);
  });

  test("a model so small that the distance is nearly nothing still tells a move from none", () => {
    const close = { position: [0.001, 0, 0] as [number, number, number], target: [0, 0, 0] as [number, number, number] };
    expect(fitResult(true, close, structuredClone(close), 0)).toBe(FitResult.Already);
    expect(fitResult(true, close, { position: [0.002, 0, 0], target: [0, 0, 0] }, 0)).toBe(FitResult.Moved);
  });
});

describe("what the person is told", () => {
  test("that there is nothing to fit, or that it already fits; and nothing when the view moved", () => {
    expect(fitMessage(FitResult.Nothing)).toMatch(/nothing to fit/);
    expect(fitMessage(FitResult.Already)).toMatch(/already in view/);
    expect(fitMessage(FitResult.Moved)).toBeUndefined();
  });
});
