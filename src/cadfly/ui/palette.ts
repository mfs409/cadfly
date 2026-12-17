import type { BlockSet } from "blockspression/src/language/commands";
import type { PaletteEntry } from "blockspression/src/language/definitions";
import { type ModeSpec, offeredEntries } from "blockspression/src/language/modes";
import { ScriptKind } from "blockspression/src/language/types";

/**
 * Which blocks the palette offers: the tabs a mode has blocks for, and the
 * blocks it offers, worked out from the mode alone.
 */

/**
 * A tab of the palette: the category it shows, what it is called, and its color
 */
export interface Tab {
  /** The category the tab shows. */
  id: string;
  /** The name written on the tab. */
  label: string;
  /** The theme token of the category's color, which its tab is marked with */
  token: string;
}

/**
 * The category whose tab shows a palette entry: the one the entry names, or
 * else the category of the block type it makes first.
 *
 * @param blockSet The block kinds.
 * @param entry The palette entry.
 */
export function tabOf(blockSet: BlockSet, entry: PaletteEntry): string {
  return entry.tab ?? blockSet.type(entry.variants[0])?.category ?? "";
}

/**
 * The tabs this mode has blocks for (one each, in the order of the categories),
 * the entries it offers, and the category to show: the one chosen if it has a
 * tab, and otherwise the first tab.
 *
 * @param blockSet The block kinds.
 * @param mode The mode in use, if any.
 * @param category The category that was showing.
 */
export function visibleTabs(blockSet: BlockSet, mode: ModeSpec | undefined, category: string): { tabs: Tab[]; offered: PaletteEntry[]; category: string } {
  const offered = offeredEntries(blockSet, mode);
  const tabs = blockSet.defs.categories.filter((c) => offered.some((e) => tabOf(blockSet, e) === c.id)).map((c) => ({ id: c.id, label: c.label, token: c.token }));
  const shown = tabs.length && !tabs.some((t) => t.id === category) ? tabs[0].id : category;
  return { tabs, offered, category: shown };
}

/**
 * Where a block that cannot be in a script has to go, as the palette says it
 * ("a solid"); undefined for a block that can be in a script. The control
 * blocks that take it among their own contents are not named.
 *
 * @param blockSet The block kinds.
 * @param entry The palette entry.
 */
export function goesIn(blockSet: BlockSet, entry: PaletteEntry): string | undefined {
  if (entry.variants.some((v) => blockSet.acceptsInScript(ScriptKind.Build, v))) return undefined;
  const words = [...new Set(entry.variants.flatMap((v) => blockSet.holdersOf(v)).filter((h) => h.category !== "code").map((h) => h.word))];
  return words.length ? `a ${words.join(" or a ")}` : "another block";
}
