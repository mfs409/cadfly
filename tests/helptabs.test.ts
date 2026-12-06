import { describe, expect, test } from "vitest";
import { HELP, HelpTabId, SHORTCUTS, helpTabs } from "../src/cadfly/app/helpText";

/**
 * How the help is divided into tabs: every section is on one, no tab is empty,
 * and the keyboard tab lists the shortcuts.
 */

describe("the help's tabs", () => {
  test("every section is on exactly one tab, and nothing is lost or repeated", () => {
    const onTabs = helpTabs().flatMap((t) => t.sections);
    expect(onTabs).toHaveLength(HELP.length);
    expect(new Set(onTabs)).toEqual(new Set(HELP));
  });

  test("each tab has something to read, and the keyboard's is the shortcuts", () => {
    for (const t of helpTabs()) {
      expect(t.label).not.toBe("");
      expect(t.sections.length + t.shortcuts.length).toBeGreaterThan(0);
    }
    const keyboard = helpTabs().find((t) => t.id === HelpTabId.Keyboard)!;
    expect(keyboard.shortcuts).toEqual(SHORTCUTS);
    expect(helpTabs().filter((t) => t.id !== HelpTabId.Keyboard).every((t) => t.shortcuts.length === 0)).toBe(true);
  });

  test("a shortcut says what keys and what happens, and no two use the same keys", () => {
    for (const s of SHORTCUTS) expect(`${s.keys}${s.does}`.trim()).not.toBe("");
    expect(new Set(SHORTCUTS.map((s) => s.keys)).size).toBe(SHORTCUTS.length);
  });
});
