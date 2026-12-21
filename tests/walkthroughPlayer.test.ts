// @vitest-environment happy-dom
import { afterEach, describe, expect, test } from "vitest";
import { WalkthroughPlayer } from "blockspression/src/ui/walkthrough/player";
import { readWalkthrough } from "blockspression/src/ui/walkthrough/script";

/**
 * The guide over the page, asking the page to bring into sight what a step
 * points at.
 */

/** The script of three steps, the first and the last pointing at something. */
const script = readWalkthrough(JSON.stringify({ title: "t", steps: [{ say: "one", point: "a" }, { say: "two" }, { say: "three", point: "b" }] }), "https://example.com/t.json");

/** Press the button of the guide with this label. */
function press(label: string) {
  const button = [...document.body.querySelectorAll("button")].find((b) => b.textContent === label);
  if (!button) throw new Error(`no button ${label}`);
  button.click();
}

let player: WalkthroughPlayer | undefined;
afterEach(() => void (player?.dispose(), (player = undefined)));

describe("a step that points at something", () => {
  test("asks the page to bring it into sight once, when the step begins, and a step that points at nothing asks nothing", () => {
    const asked: string[] = [];
    player = new WalkthroughPlayer(script, { locate: () => undefined, reveal: (name) => void asked.push(name) });
    expect(asked).toEqual(["a"]);
    player.refresh();
    expect(asked).toEqual(["a"]);
    press("Next");
    expect(asked).toEqual(["a"]);
    press("Next");
    expect(asked).toEqual(["a", "b"]);
    press("Back");
    press("Back");
    expect(asked).toEqual(["a", "b", "a"]);
  });

  test("works with a page that cannot bring things into sight", () => {
    player = new WalkthroughPlayer(script, { locate: () => undefined });
    press("Next");
    expect(document.body.textContent).toContain("two");
  });
});
