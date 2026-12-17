// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { InfoPanel, type InfoRequest } from "blockspression/src/ui/editor/info";

/**
 * How the panel of information behaves: it opens with what it was given, one at
 * a time, and goes at the next key.
 */

/** How often the panel asked to be drawn again. */
let changes = 0;
/** The panel being checked. */
let panel: InfoPanel;
/** The rectangle of the button the panel belongs to. */
const RECT = { x: 1, y: 2, w: 0.4, h: 0.4 };
/** A request to show two lines under this title. */
const request = (title = "plate"): InfoRequest => ({ title, lines: ["a", "b"], where: () => RECT });

beforeEach(() => {
  changes = 0;
  panel = new InfoPanel({ changed: () => void changes++ });
});

afterEach(() => panel.close());

describe("the panel of information", () => {
  test("shows what it was given, and where its button is", () => {
    panel.open(request());
    expect(panel.isOpen()).toBe(true);
    expect(panel.view()).toMatchObject({ title: "plate", lines: ["a", "b"] });
    expect(panel.view()!.where()).toBe(RECT);
  });

  test("is told when its button is gone, and a panel that is not open is not", () => {
    expect(panel.hasLostAnchor()).toBe(false);
    let rect: typeof RECT | undefined = RECT;
    panel.open({ title: "plate", lines: [], where: () => rect });
    expect(panel.hasLostAnchor()).toBe(false);
    rect = undefined;
    expect(panel.hasLostAnchor()).toBe(true);
  });

  test("has nothing to show when it is closed", () => {
    expect(panel.view()).toBeUndefined();
    expect(panel.isOpen()).toBe(false);
  });

  test("asks to be drawn again when it opens and when it closes", () => {
    panel.open(request());
    expect(changes).toBe(1);
    panel.close();
    expect(changes).toBe(2);
    panel.close();
    expect(changes).toBe(2); // closing a closed panel is nothing
  });

  test("a key anywhere closes it", () => {
    panel.open(request());
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(panel.isOpen()).toBe(false);
  });

  test("opening another replaces it, and a key closes the one that is open", () => {
    panel.open(request("first"));
    panel.open(request("second"));
    expect(panel.view()!.title).toBe("second");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(panel.isOpen()).toBe(false);
  });

  test("a key after it is closed does nothing more", () => {
    panel.open(request());
    panel.close();
    const before = changes;
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(changes).toBe(before);
  });
});
