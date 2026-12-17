import { describe, expect, test } from "vitest";
import { offeredEntries } from "blockspression/src/language/modes";
import { modeByName } from "../src/cadfly/cad/modes";
import { goesIn, tabOf, visibleTabs } from "../src/cadfly/ui/palette";
import { CAD_BLOCKS } from "../src/cadfly/cad/definitions";

/**
 * Which tabs the palette has and which blocks it offers, for a mode.
 */

/** The palette's tabs in the order that the person sees them, written out. */
const ORDER = ["shapes", "sketch", "code", "place", "combine"];

describe("the tabs a mode has", () => {
  const first = modeByName("First steps");

  test("a tab for each category the mode has a block in, and the first when the chosen one has none", () => {
    const { tabs, category } = visibleTabs(CAD_BLOCKS, first, "shapes");
    const ids = tabs.map((t) => t.id);
    // the tabs are exactly the tabs that the offered entries are in, with none twice
    expect(new Set(ids)).toEqual(new Set(offeredEntries(CAD_BLOCKS, first).map((e) => tabOf(CAD_BLOCKS, e))));
    expect(new Set(ids).size).toBe(ids.length);
    // and they keep the palette's order
    expect(ids).toEqual([...ids].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)));
    expect(category).toBe("shapes");
    const missing = ORDER.find((c) => !ids.includes(c))!; // a tab the mode has no block for
    expect(visibleTabs(CAD_BLOCKS, first, missing).category).toBe(tabs[0].id);
    expect(visibleTabs(CAD_BLOCKS, undefined, "sketch").category).toBe("sketch");
    expect(visibleTabs(CAD_BLOCKS, undefined, "sketch").tabs.map((t) => t.id)).toEqual(ORDER);
  });

  test("a tab is marked with the color token of its category", () => {
    const tabs = visibleTabs(CAD_BLOCKS, undefined, "shapes").tabs;
    expect(tabs.find((t) => t.id === "place")).toMatchObject({ label: "Modify", token: "cat-place" });
  });

  test("set and measure are in the Code tab, though their blocks are colored apart from it", () => {
    for (const id of ["set", "measure"]) {
      const entry = CAD_BLOCKS.entry(id)!;
      expect(tabOf(CAD_BLOCKS, entry), id).toBe("code");
      expect(CAD_BLOCKS.type(entry.variants[0])!.category, id).toBe("variables");
    }
  });

  test("the blocks offered are those the mode does not hide", () => {
    expect(visibleTabs(CAD_BLOCKS, undefined, "shapes").offered).toHaveLength(CAD_BLOCKS.palette.length);
    expect(visibleTabs(CAD_BLOCKS, first, "shapes").offered.map((e) => e.id).sort()).toEqual([...first!.blocks].sort());
  });

  test("a block that cannot be in a script says where it goes", () => {
    expect(goesIn(CAD_BLOCKS, CAD_BLOCKS.entry("box")!)).toBeUndefined();
    expect(goesIn(CAD_BLOCKS, CAD_BLOCKS.entry("point")!)).toBe("a polygon");
    expect(goesIn(CAD_BLOCKS, CAD_BLOCKS.entry("vertex")!)).toBe("a solid or a sweep");
    expect(goesIn(CAD_BLOCKS, CAD_BLOCKS.entry("face")!)).toBe("a solid");
  });
});
