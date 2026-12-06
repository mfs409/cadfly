import type { PageRect } from "../dom";
import type { Rect } from "../layout";

/**
 * The invisible element that a field or a list keeps on the page, over the
 * thing it belongs to. The canvas has no keyboard and no focus of its own, so
 * the keys go to this element, and a phone scrolls to it and puts its keyboard
 * and an input method's window beside it. It is really there, but cannot be
 * seen or touched.
 */

/** What a field or a list needs from the page it is in */
export interface PopupHost {
  /** Something about the field or the list changed: draw it again. */
  changed(): void;
  /** Where a rectangle in the workspace (meters) is on the page, in CSS pixels */
  pageRect(r: Rect): PageRect;
}

/**
 * The style that makes an element invisible and out of the way of touches,
 * while keeping it on the page where it can have the focus. The element is
 * placed over its field, so it is also given a place by `placeOver`.
 */
export const HIDDEN_STYLE = "position:fixed;z-index:1000;box-sizing:border-box;opacity:0;pointer-events:none;border:0;outline:0;padding:0;margin:0;background:none;white-space:pre;resize:none;overflow:hidden";

/**
 * Put an invisible element where its field is, in case the workspace has
 * scrolled or been laid out again. Does nothing while the field has no place.
 *
 * @param element The invisible element.
 * @param host The page, which says where a rectangle is on it.
 * @param rect Where the field is in the workspace (meters), if it is anywhere.
 */
export function placeOver(element: HTMLElement, host: PopupHost, rect: Rect | undefined) {
  if (!rect) return;
  const at = host.pageRect(rect);
  element.style.left = `${at.left}px`;
  element.style.top = `${at.top}px`;
  element.style.width = `${Math.max(at.width, 1)}px`;
  element.style.height = `${at.height}px`;
}
