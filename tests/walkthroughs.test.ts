// @vitest-environment happy-dom
import { afterEach, describe, expect, test } from "vitest";
import { Walkthroughs, type Workspace } from "../src/cadfly/app/walkthrough";

/**
 * The guide that explains an example, in the app: it goes on until the project
 * is replaced, and it follows the workspace when it is drawn.
 */

/** The text of the guide that is on the page, which is empty when there is none. */
const onPage = () => document.body.textContent ?? "";

/** A stand-in for the block workspace that counts what it is asked. */
function workspace() {
  const asked = { where: 0, shown: 0 };
  let tell: (() => void) | undefined;
  const space: Workspace = {
    where: () => (asked.where++, undefined),
    show: () => void asked.shown++,
    onDrawn: (listener) => ((tell = listener), () => void (tell = undefined)),
  };
  return { space, asked, draw: () => tell?.(), watching: () => tell !== undefined };
}

let walks: Walkthroughs | undefined;
afterEach(() => void (walks?.dispose(), (walks = undefined)));

describe("explaining the project", () => {
  const script = { title: "t", guides: {}, steps: [{ say: "first words", point: "block:b1" }, { say: "second words" }] };

  test("puts the guide on the page, asks the workspace to show the first place, and takes the guide away when the project is replaced", () => {
    const w = workspace();
    walks = new Walkthroughs({ notify: () => undefined, workspace: () => w.space });
    walks.explain(script);
    expect(onPage()).toContain("first words");
    expect(w.asked.shown).toBe(1);
    expect(w.watching()).toBe(true);
    walks.projectReplaced();
    expect(onPage()).not.toContain("first words");
    expect(w.watching()).toBe(false);
  });

  test("goes on when the project is only changed, and follows the workspace each time it is drawn", () => {
    const w = workspace();
    walks = new Walkthroughs({ notify: () => undefined, workspace: () => w.space });
    walks.explain(script);
    const before = w.asked.where;
    w.draw();
    expect(w.asked.where).toBeGreaterThan(before);
    expect(onPage()).toContain("first words");
  });

  test("a second explanation takes the place of the first, and the app being taken away ends it", () => {
    const w = workspace();
    walks = new Walkthroughs({ notify: () => undefined, workspace: () => w.space });
    walks.explain(script);
    walks.explain({ ...script, steps: [{ say: "other words" }] });
    expect(onPage()).toContain("other words");
    expect(onPage()).not.toContain("first words");
    walks.dispose();
    expect(onPage()).not.toContain("other words");
  });
});
