// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ToastBox } from "../src/cadfly/app/toastBox";
import type { ToastLook } from "../src/cadfly/ui/wordlook";

/**
 * The message box's state: what it hands to what draws it, dismissing,
 * stopping, and a notice that goes away after a while.
 */

/** What the page knows that decides what the box says. */
let facts = { working: false, problem: undefined as { message: string } | undefined, engineFailure: "", engineReady: true };
/** What the box showed, in order; undefined means nothing shown. */
let shown: (ToastLook | undefined)[];
/** How many times the box asked for the build to stop. */
/** The message box being checked. */
let box: ToastBox;

beforeEach(() => {
  vi.useFakeTimers();
  facts = { working: false, problem: undefined, engineFailure: "", engineReady: true };
  shown = [];
  box = new ToastBox({
    facts: () => facts as never, // cast: only the facts the rules read are needed
    show: (look) => void shown.push(look),
  });
});

afterEach(() => void vi.useRealTimers());

describe("the message box", () => {
  test("shows nothing until there is something to say, and says it when it is told", () => {
    box.refresh();
    expect(shown.at(-1)).toBeUndefined();
    box.say("Saved.");
    expect(shown.at(-1)).toEqual({ text: "Saved.", problem: false, stop: false, undo: false });
    box.say("Deleted a block.", false, true);
    expect(shown.at(-1)).toEqual({ text: "Deleted a block.", problem: false, stop: false, undo: true });
  });

  test("a problem is shown with a warning sign and marked as a problem", () => {
    facts.problem = { message: "a block is wrong" };
    box.refresh();
    expect(shown.at(-1)).toEqual({ text: "⚠ a block is wrong", problem: true, stop: false, undo: false });
  });

  test("a build that is going on shows with a Stop button", () => {
    facts.working = true;
    box.refresh();
    expect(shown.at(-1)).toMatchObject({ text: "Working on it...", stop: true });
  });

  test("dismissing takes it away, and it stays away while the same words are said", () => {
    facts.problem = { message: "wrong" };
    box.refresh();
    box.dismiss();
    expect(shown.at(-1)).toBeUndefined();
    box.refresh();
    expect(shown.at(-1)).toBeUndefined();
  });

  test("a notice goes away by itself after a few seconds, and a later notice is shown again", () => {
    box.refresh();
    box.say("Saved.");
    expect(shown.at(-1)).toBeDefined();
    vi.advanceTimersByTime(20000);
    expect(shown.at(-1)).toBeUndefined();
    box.say("Saved.");
    expect(shown.at(-1)).toBeDefined();
  });

  test("a notice about something that went wrong stays until it is dismissed", () => {
    box.say("The STL could not be saved.", true);
    expect(shown.at(-1)).toEqual({ text: "⚠ The STL could not be saved.", problem: true, stop: false, undo: false });
    vi.advanceTimersByTime(600000);
    expect(shown.at(-1)).toBeDefined();
    box.dismiss();
    expect(shown.at(-1)).toBeUndefined();
  });

  test("a notice that is cleared goes at once, and one that is forgotten is not drawn but is gone", () => {
    box.refresh();
    box.say("one");
    box.clear();
    expect(shown.at(-1)).toBeUndefined();
    box.say("two");
    const before = shown.length;
    box.forget();
    expect(shown.length).toBe(before);
    box.refresh();
    expect(shown.at(-1)).toBeUndefined();
  });

  test("a timer does not outlive a notice that was replaced", () => {
    box.refresh();
    box.say("a");
    vi.advanceTimersByTime(5000);
    box.say("b");
    vi.advanceTimersByTime(5000);
    expect(shown.at(-1)).toMatchObject({ text: "b" }); // "a"'s timer did not take "b" away
    vi.advanceTimersByTime(5000);
    expect(shown.at(-1)).toBeUndefined();
  });

  test("a notice stays up while it is held, and its seconds start again when it is let go", () => {
    box.say("Saved.");
    box.hold(true);
    vi.advanceTimersByTime(60000);
    expect(shown.at(-1)).toMatchObject({ text: "Saved." });
    box.hold(false);
    vi.advanceTimersByTime(5000);
    expect(shown.at(-1)).toMatchObject({ text: "Saved." });
    vi.advanceTimersByTime(5000);
    expect(shown.at(-1)).toBeUndefined();
  });

  test("a box that was held and then taken away does not keep the next notice up", () => {
    box.say("one");
    box.hold(true);
    box.clear(); // the box vanishes under the pointer, so no one tells it the pointer left
    box.say("two");
    vi.advanceTimersByTime(20000);
    expect(shown.at(-1)).toBeUndefined();
  });

  test("after it is disposed no timer is left to take a notice away", () => {
    box.say("Saved.");
    box.dispose();
    const before = shown.length;
    vi.advanceTimersByTime(20000);
    expect(shown.length).toBe(before);
  });
});
