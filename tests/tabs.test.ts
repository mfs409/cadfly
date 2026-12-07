import { describe, expect, test } from "vitest";
import { commandById } from "../src/cadfly/language/commands";
import { COMMANDS } from "../src/cadfly/cad/blocks";
import { modeByName, offeredKinds } from "../src/cadfly/language/modes";
import { Category } from "../src/cadfly/language/types";
import { CATEGORIES, categoryNamed, visibleTabs } from "../src/cadfly/ui/palette";

/**
 * Which tabs the palette has and which blocks it offers, for a mode.
 */

describe("the tabs a mode has", () => {
  const first = modeByName("First steps");

  test("a tab for each category the mode has a block in, and the first when the chosen one has none", () => {
    const { tabs, category } = visibleTabs(first, Category.Shapes);
    const ids = tabs.map((t) => t.id);
    // the tabs are exactly the categories that the offered blocks are in, with none twice
    expect(new Set(ids)).toEqual(new Set(offeredKinds(first).map((kind) => commandById(kind)!.category)));
    expect(new Set(ids).size).toBe(ids.length);
    // and they keep the palette's order, which is written out here
    const order = ["shapes", "sketch", "code", "place", "combine"];
    expect(ids).toEqual([...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
    expect(category).toBe(Category.Shapes);
    const missing = CATEGORIES.find((c) => !ids.includes(c.id))!; // a category the mode has no block in
    expect(visibleTabs(first, missing.id).category).toBe(tabs[0].id);
    expect(visibleTabs(undefined, Category.Sketch).category).toBe(Category.Sketch);
    expect(visibleTabs(undefined, Category.Sketch).tabs).toHaveLength(CATEGORIES.length);
  });

  test("a category is found by the name the page gives it, and a name that is none finds nothing", () => {
    expect(categoryNamed("place")).toBe(Category.Place);
    expect(categoryNamed("nonsense")).toBeUndefined();
  });

  test("the blocks offered are those the mode does not hide", () => {
    expect(visibleTabs(undefined, Category.Shapes).offered).toHaveLength(COMMANDS.length);
    expect(visibleTabs(first, Category.Shapes).offered.map((d) => d.id).sort()).toEqual([...offeredKinds(first)].sort());
  });
});
