/**
 * The keys of a tab list, shared by every list of tabs on the page: the arrow
 * keys, Home and End move to another tab, wrapping around at the ends, and
 * only the tab that is chosen is in the tab order. Down, if the list is told
 * where to go, goes into what the tab shows.
 */

/**
 * Make the key handler for a tab list.
 *
 * @param ids The identifiers of the tabs, in order, asked at each key.
 * @param choose Called with the identifier of the tab that the key moved to.
 * @param into Called with the tab when Down is pressed on it, to put the
 *             keyboard in what the tab shows.
 * @returns A handler for a tab's key press, given the tab's index.
 */
export function rovingTabs(ids: () => string[], choose: (id: string) => void, into?: (tab: HTMLElement) => void) {
  return (e: KeyboardEvent, index: number) => {
    if (e.key === "ArrowDown" && into) {
      e.preventDefault();
      into(e.currentTarget as HTMLElement);
      return;
    }
    const all = ids();
    const n = all.length;
    const next = e.key === "ArrowRight" ? index + 1 : e.key === "ArrowLeft" ? index - 1 : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : undefined;
    if (next === undefined || n === 0) return;
    e.preventDefault();
    const to = (next + n) % n;
    choose(all[to]);
    (e.currentTarget as HTMLElement).parentElement!.querySelectorAll<HTMLElement>('[role="tab"]')[to].focus();
  };
}
