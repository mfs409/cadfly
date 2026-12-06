/**
 * Small helpers for building page elements without a framework: a function
 * that makes an element, and where something is on the page.
 */

/**
 * Make a DOM element.
 *
 * @param tag The kind of element, such as "div" or "button".
 * @param css Its style, as the text of a `style` attribute (default: none).
 * @param text What it says, as plain text, not HTML (default: nothing).
 * @returns The new element, not attached to the page yet.
 */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, css = "", text = "") {
  const e = document.createElement(tag);
  if (css) e.style.cssText = css;
  if (text) e.textContent = text;
  return e;
}

/** Where on the page (in CSS pixels) a rectangle is */
export interface PageRect {
  /** How far the rectangle is from the left edge of the page. */
  left: number;
  /** How far the rectangle is from the top edge of the page. */
  top: number;
  /** How wide the rectangle is. */
  width: number;
  /** How tall the rectangle is. */
  height: number;
}
