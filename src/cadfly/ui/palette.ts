import type { BlockColor, BlockSet, CommandDef } from "blockspression/src/language/commands";
import { Category } from "blockspression/src/language/types";
import { type ModeSpec, offers } from "blockspression/src/language/modes";

/**
 * Which blocks the palette offers: the tabs a mode has blocks for, and the
 * blocks it offers, worked out from the mode alone.
 */

/** The palette's tabs, in order, with what each is called */
export const CATEGORIES: { id: Category; label: string }[] = [
  { id: Category.Shapes, label: "Shapes" },
  { id: Category.Sketch, label: "Sketch" },
  { id: Category.Code, label: "Code" },
  { id: Category.Place, label: "Modify" },
  { id: Category.Combine, label: "Combine" },
];

/**
 * The category that this text names, as the page gives it, or undefined if it
 * names none.
 *
 * @param text The category's name.
 */
export function categoryNamed(text: string): Category | undefined {
  return Object.values(Category).find((c) => c === text);
}

/**
 * A tab of the palette: the category it shows, what it is called, and its color
 */
export interface Tab {
  /** The category the tab shows. */
  id: Category;
  /** The name written on the tab. */
  label: string;
  /**
   * The kind of color of the category's blocks, which its tab is marked with
   */
  color: BlockColor;
}

/**
 * The tabs this mode has blocks for (one each, in the palette's order), the
 * blocks it offers, and the category to show: the one chosen if it has a tab,
 * and otherwise the first tab.
 *
 * @param blockSet The block kinds.
 * @param mode The mode in use, if any.
 * @param category The category that was showing.
 */
export function visibleTabs(blockSet: BlockSet, mode: ModeSpec | undefined, category: Category): { tabs: Tab[]; offered: CommandDef[]; category: Category } {
  const offered = blockSet.commands.filter((d) => offers(mode, d.id));
  const tabs = CATEGORIES.filter((c) => offered.some((d) => d.category === c.id)).map((c) => ({ ...c, color: blockSet.categoryColor(c.id) }));
  const shown = tabs.length && !tabs.some((c) => c.id === category) ? tabs[0].id : category;
  return { tabs, offered, category: shown };
}
