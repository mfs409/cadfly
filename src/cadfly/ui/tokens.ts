/**
 * The named values of the style sheet: the custom properties of its `:root`
 * rule, which are where every color of the app is written. A part of the app
 * that draws asks a `Tokens` reader for a value by name, so that the one place
 * that names a color is the style sheet. In the browser the reader asks the
 * page's computed style.
 */

/** Reads the value of a named token, such as `--accent`. */
export type Tokens = (name: string) => string;

/**
 * A reader of the tokens of the page it runs in: the custom properties of the
 * root element, as the browser works them out. It needs a page.
 */
export function pageTokens(): Tokens {
  const style = getComputedStyle(document.documentElement);
  return (name) => {
    const value = style.getPropertyValue(name).trim();
    if (value === "") throw new Error(`The token ${name} is not defined.`);
    return value;
  };
}

/**
 * A color written out in full, as "#rrggbb" or "#rrggbbaa". The build of the
 * style sheet shortens a color where it can (six digits that are three pairs
 * become three digits), so a color that is read back from the page may be in
 * the short form, which is lengthened here. Anything that is not a hex color is
 * refused.
 *
 * @param color A color, as "#rgb", "#rgba", "#rrggbb" or "#rrggbbaa".
 */
export function fullHex(color: string): string {
  const hex = /^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.exec(color.trim());
  if (!hex) throw new Error(`"${color}" is not a color written in hex.`);
  const digits = hex[1].length <= 4 ? [...hex[1]].map((d) => d + d).join("") : hex[1];
  return `#${digits.toLowerCase()}`;
}

/**
 * A color as the number three.js takes. The part that says how see-through a
 * color is, if it has one, is dropped.
 *
 * @param color A color in hex, in the short form or the full one.
 */
export function colorNumber(color: string): number {
  return parseInt(fullHex(color).slice(1, 7), 16);
}
