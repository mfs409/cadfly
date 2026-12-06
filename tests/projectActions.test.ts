import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Project } from "../src/cadfly/app/project";
import { ProjectActions } from "../src/cadfly/app/projectActions";
import { Settings } from "../src/cadfly/app/settings";
import { EXAMPLES } from "../src/cadfly/examples";
import { sharedKernel } from "./helpers/kernel";
import { runProgram } from "../src/cadfly/language/run";
import { snapshotOf } from "../src/cadfly/snapshot";
import { createEmptyProgram } from "../src/cadfly/language/program";
import { blk } from "./helpers/blocks";
import { oneScript } from "./helpers/script-helpers";

/**
 * What the project's buttons do, apart from how they are shown: starting a new
 * program, what is worth saving, opening examples (only those the mode can
 * show) in place of the project or added to it, and what happens when there is
 * no STL to save. The project and the settings are real; the page's storage,
 * address and questions are stand-ins.
 */

/** The geometry kernel the shapes to save are built with. */
const kernel = await sharedKernel();

/** What the page's storage holds, by key. */
let stored: Map<string, string>;
/** The messages shown to the person. */
let notices: string[];

beforeEach(() => {
  stored = new Map();
  notices = [];
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
  vi.stubGlobal("location", { search: "", href: "https://app.example/cadfly/", origin: "https://app.example", pathname: "/cadfly/", hash: "" });
  vi.stubGlobal("window", { history: { replaceState: () => {} } });
  vi.stubGlobal("confirm", () => true);
});

afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 20)); // let the project finish what it started before the page it ran in is taken away
  vi.unstubAllGlobals();
});

/** The actions over a real project and real settings, with nothing built. */
function setup(options: { lastShapes?: () => ReturnType<typeof snapshotOf> | undefined } = {}) {
  const notify = (message: string) => void notices.push(message);
  const project = new Project({ schedule: () => {}, filesReady: () => {}, reframe: () => {}, redraw: () => {}, clearNotice: () => {}, notify, loaded: () => {} });
  const settings = new Settings({ program: () => project.program(), notify, forgetNotice: () => {}, redraw: () => {} });
  const actions = new ProjectActions({ project, settings, lastShapes: options.lastShapes ?? (() => undefined), buildWithHidden: () => Promise.reject(new Error("no build")), problem: () => undefined, notify });
  return { project, settings, actions };
}

describe("starting new and saving", () => {
  test("an empty project has nothing to start over from and nothing to save", () => {
    const { actions } = setup();
    expect(actions.canStartNew()).toBe(false);
    expect(actions.canSave()).toBe(false);
  });

  test("a project with blocks has both, and a new program empties it", () => {
    const { project, actions } = setup();
    project.change(oneScript([blk("b1", "box", { w: "10", d: "10", h: "10" })]));
    expect(actions.canStartNew()).toBe(true);
    expect(actions.canSave()).toBe(true);
    actions.startNew();
    expect(project.program()).toEqual(createEmptyProgram());
  });

  test("there is no STL to save before something is built", () => {
    const { actions } = setup();
    expect(actions.canSaveStl()).toBe(false);
  });
});

describe("the examples", () => {
  test("a mode that hides blocks is offered fewer examples than the mode that has them all", () => {
    const { settings, actions } = setup();
    settings.setMode("First steps");
    const few = actions.examples().length;
    settings.setMode("Everything");
    const all = actions.examples().length;
    expect(few).toBeGreaterThan(0);
    expect(all).toBeGreaterThan(few);
    expect(all).toBe(EXAMPLES.length);
  });

  test("opening one replaces the project with it, and says what it shows", () => {
    const { project, settings, actions } = setup();
    settings.setMode("Everything");
    const example = EXAMPLES[0];
    actions.replaceWithExample(example.id);
    expect(project.program()).toEqual(example.program);
    expect(notices).toContain(example.description);
  });

  test("adding one is a step that undo takes back", () => {
    const { project, settings, actions } = setup();
    settings.setMode("Everything");
    const mine = oneScript([blk("mine", "box", { w: "5", d: "5", h: "5" })]);
    project.change(mine);
    actions.addExample(EXAMPLES[0].id);
    expect(project.program()).not.toEqual(mine);
    project.undo();
    expect(project.program()).toEqual(mine);
  });

  test("opening one says whether it replaced the project, and not when the person chose to keep it", () => {
    const { project, settings, actions } = setup();
    settings.setMode("Everything");
    project.change(oneScript([blk("mine", "box", { w: "5", d: "5", h: "5" })]));
    vi.stubGlobal("confirm", () => false);
    expect(actions.replaceWithExample(EXAMPLES[0].id)).toBe(false);
    expect(project.program()).not.toEqual(EXAMPLES[0].program);
    vi.stubGlobal("confirm", () => true);
    expect(actions.replaceWithExample(EXAMPLES[0].id)).toBe(true);
    expect(actions.replaceWithExample("no-such-example")).toBe(false);
  });

  test("an example that does not exist changes nothing", () => {
    const { project, actions } = setup();
    actions.replaceWithExample("no-such-example");
    actions.addExample("no-such-example");
    expect(project.program()).toEqual(createEmptyProgram());
    expect(notices).toEqual([]);
  });
});

describe("saving an STL", () => {
  test("says so when there is nothing to save", async () => {
    const { actions } = setup();
    await actions.saveStl({ separate: false, withHidden: false });
    expect(notices).toEqual(["There is nothing to save."]);
  });

  test("says so, and does not throw, when the browser will not start the download", async () => {
    const shapes = snapshotOf(runProgram(kernel, oneScript([blk("b", "box", { w: "10", d: "10", h: "10" })]), {}, false), false);
    vi.stubGlobal("document", { createElement: () => ({ click: () => {}, style: {} }) });
    vi.stubGlobal("URL", { createObjectURL: () => { throw new Error("no room for the file"); }, revokeObjectURL: () => {} });
    const { actions } = setup({ lastShapes: () => shapes });
    await actions.saveStl({ separate: false, withHidden: false });
    expect(notices.at(-1)).toMatch(/could not be saved: no room for the file/);
  });

  test("says so when the build with the hidden shapes does not work, and saves nothing", async () => {
    const { actions } = setup();
    await actions.saveStl({ separate: false, withHidden: true });
    expect(notices[0]).toMatch(/did not work/);
  });
});
