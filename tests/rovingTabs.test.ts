// @vitest-environment happy-dom
import { beforeEach, describe, expect, test } from "vitest";
import { rovingTabs } from "../src/cadfly/web/rovingTabs";

/**
 * The keys of a tab list: arrows, Home and End choose another tab and move the
 * focus to it, wrapping around, and other keys are left alone.
 */

/** The tab elements of the list on the page. */
let tabs: HTMLElement[];
/** The identifiers the keys chose, in order. */
let chosen: string[];
/** The handler under test, over three tabs. */
const handler = rovingTabs(
  () => ["a", "b", "c"],
  (id) => void chosen.push(id),
);

beforeEach(() => {
  document.body.innerHTML = '<div><button role="tab"></button><button role="tab"></button><button role="tab"></button></div>';
  tabs = [...document.querySelectorAll<HTMLElement>('[role="tab"]')];
  chosen = [];
});

/** Press a key on the tab with this index and say whether the key was handled. */
function press(key: string, index: number): boolean {
  const e = new KeyboardEvent("keydown", { key, cancelable: true });
  tabs[index].addEventListener("keydown", (ev) => handler(ev, index), { once: true });
  tabs[index].dispatchEvent(e);
  return e.defaultPrevented;
}

describe("the keys of a tab list", () => {
  test("the right arrow goes to the next tab and the left to the one before, wrapping around", () => {
    expect(press("ArrowRight", 0)).toBe(true);
    expect(chosen).toEqual(["b"]);
    expect(document.activeElement).toBe(tabs[1]);
    press("ArrowRight", 2);
    press("ArrowLeft", 0);
    expect(chosen).toEqual(["b", "a", "c"]);
  });

  test("Home goes to the first tab and End to the last", () => {
    press("End", 0);
    expect(document.activeElement).toBe(tabs[2]);
    press("Home", 2);
    expect(document.activeElement).toBe(tabs[0]);
    expect(chosen).toEqual(["c", "a"]);
  });

  test("any other key is left alone", () => {
    expect(press("a", 0)).toBe(false);
    expect(chosen).toEqual([]);
  });
});
