import { describe, expect, test } from "vitest";
import { ProjectEditorBridge } from "../src/cadfly/app/editorHost";
import type { Project } from "../src/cadfly/app/project";
import type { Runner } from "../src/cadfly/app/runner";
import type { Settings } from "../src/cadfly/app/settings";
import { BUILD, type Program } from "blockspression/src/language/types";
import { blk } from "./helpers/slotBlocks";

/**
 * What the page does when a block's own button is pressed in the editor: the
 * Make button on a `use` puts the script's blocks in its place as one step
 * that can be undone, and says why when it cannot.
 */

/**
 * A program with a script `plate` that has an input, and a build that uses it
 */
const sample = (values = "10"): Program => [
  { id: "s1", name: BUILD, blocks: [blk("u1", "use", { name: "plate", values })] },
  { id: "s2", name: "plate", inputs: "w", blocks: [blk("p1", "box", { name: "plate", w: "w", d: "w", h: "2" })] },
];

/**
 * The host over stand-ins for the project, the runner and the settings, with
 * what they were asked to do
 */
function setup(program: Program) {
  const log: string[] = [];
  const notices: string[] = [];
  let current = program;
  // cast: the host reads only these parts of the project, the runner and the settings
  const project = { program: () => current, record: () => log.push("record"), setProgram: (next: Program) => ((current = next), log.push("set")) } as unknown as Project;
  const runner = {} as unknown as Runner; // cast: the Make button does not use the runner
  const settings = {} as unknown as Settings; // cast: nor the settings
  const host = new ProjectEditorBridge({ project, runner, settings, notify: (m) => notices.push(m) });
  return { host, log, notices, program: () => current };
}


describe("the Make button on a use", () => {
  test("replaces the use with the script's blocks in one recorded step, and says so", () => {
    const t = setup(sample());
    t.host.pressButton("u1", "make");
    expect(t.log).toEqual(["record", "set"]);
    expect(t.program()[0].blocks.map((b) => b.kind)).toEqual(["set", "box"]);
    expect(t.notices).toHaveLength(1);
  });

  test("says which names were changed", () => {
    const p = sample();
    p[0].blocks.unshift(blk("v1", "set", { name: "w", value: "4" }));
    const t = setup(p);
    t.host.pressButton("u1", "make");
    expect(t.notices[0]).toContain("w is now w2");
  });

  test("a use that cannot be replaced changes nothing, records nothing, and says why", () => {
    const t = setup(sample("1, 2"));
    t.host.pressButton("u1", "make");
    expect(t.log).toEqual([]);
    expect(t.program()).toEqual(sample("1, 2"));
    expect(t.notices[0]).toMatch(/not replaced/);
  });
});
