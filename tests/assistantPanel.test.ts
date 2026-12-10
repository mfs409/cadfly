// @vitest-environment happy-dom
import { beforeEach, describe, expect, test } from "vitest";
import { AssistantPanel } from "../src/cadfly/app/assistantPanel";
import { RunStopped, StopReason, type ShapeEngine } from "../src/cadfly/engine";
import type { RunSnapshot } from "../src/cadfly/snapshot";
import { createEmptyProgram } from "blockspression/src/language/program";

/**
 * What the assistant shows of a proposed change in the 3D view: a ghost of what
 * it builds, taken away when it cannot be built, and a failure that is not the
 * build being stopped is said to the person and never thrown.
 */

/** What the 3D view was told to show: a result, or nothing. */
let ghosts: (RunSnapshot | undefined)[];
/** What the person was told. */
let notices: string[];
/** What the engine does when it is asked to build a preview. */
let run: ShapeEngine["run"];

/** The assistant over an engine that does what the test says, and a page that records. */
function make(): AssistantPanel {
  return new AssistantPanel({
    engine: { run: (...a) => run(...a), ready: () => true },
    project: { files: () => ({}), program: () => createEmptyProgram() } as never, // cast: only the files and program are read
    runner: { requestFonts: async () => undefined } as never, // cast: only the fonts are asked for
    settings: { currentMode: () => undefined } as never, // cast: only the mode is read
    notify: (m) => void notices.push(m),
    showGhost: (r) => void ghosts.push(r),
    page: { changed: () => {}, scrollToEnd: () => {}, focusPrompt: () => {} },
  });
}

beforeEach(() => {
  ghosts = [];
  notices = [];
});

describe("previewing a proposed change", () => {
  test("shows what a change builds, and nothing when asked for nothing", async () => {
    const result = { shapes: [] } as unknown as RunSnapshot; // cast: the panel only passes the result on
    run = async () => result;
    const panel = make();
    await panel.preview(createEmptyProgram());
    expect(ghosts).toEqual([result]);
    await panel.preview(undefined);
    expect(ghosts.at(-1)).toBeUndefined();
  });

  test("a build that is stopped shows nothing and says nothing", async () => {
    run = async () => {
      throw new RunStopped(StopReason.Newer);
    };
    await make().preview(createEmptyProgram());
    expect(ghosts).toEqual([]);
    expect(notices).toEqual([]);
  });

  test("a build that fails takes the ghost away and tells the person, without throwing", async () => {
    run = async () => {
      throw new Error("kernel exploded");
    };
    await expect(make().preview(createEmptyProgram())).resolves.toBeUndefined();
    expect(ghosts).toEqual([undefined]);
    expect(notices[0]).toMatch(/kernel exploded/);
  });

  test("a build that fails after a newer preview was asked for changes nothing", async () => {
    let fail: (e: Error) => void = () => undefined;
    run = () => new Promise((_, reject) => (fail = reject));
    const panel = make();
    const slow = panel.preview(createEmptyProgram());
    await panel.preview(undefined);
    fail(new Error("late"));
    await slow;
    expect(notices).toEqual([]);
  });
});
