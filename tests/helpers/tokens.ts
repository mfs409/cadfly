import type { Tokens } from "blockspression/src/ui/tokens";

/**
 * Reading the named values of a style sheet from its text, without a browser,
 * so that a test sees the values the style sheet has.
 */

/** Matches a `var(--name)` reference, with no fallback. */
const REFERENCE = /var\(\s*(--[\w-]+)\s*\)/g;

/** Matches a comment in CSS text. */
const COMMENT = /\/\*[\s\S]*?\*\//g;

/**
 * The text between the braces of the first `:root` rule in some CSS text,
 * with the comments taken out. Braces never appear inside a `:root` rule's
 * values, so the first closing brace ends it.
 *
 * @param css The text of a style sheet.
 */
function rootRule(css: string): string {
  const start = css.replace(COMMENT, "").match(/:root\s*\{([^}]*)\}/);
  if (!start) throw new Error("The style sheet has no :root rule.");
  return start[1];
}

/**
 * The custom properties of the `:root` rule of some CSS text, by name (with
 * the two dashes), written the way the browser reports them: a value that is
 * a `var(--other)` reference has the other's value in its place. Ordinary
 * properties of the rule are not included.
 *
 * @param css The text of a style sheet.
 * @returns The properties, by name.
 */
export function parseTokens(css: string): Map<string, string> {
  const raw = new Map<string, string>();
  for (const declaration of rootRule(css).split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const name = declaration.slice(0, colon).trim();
    if (name.startsWith("--")) raw.set(name, declaration.slice(colon + 1).trim());
  }
  const resolved = new Map<string, string>();
  const resolve = (name: string, chain: string[]): string => {
    const known = resolved.get(name);
    if (known !== undefined) return known;
    if (chain.includes(name)) throw new Error(`The token ${name} refers to itself.`);
    const text = raw.get(name);
    if (text === undefined) throw new Error(`The token ${name} is not defined.`);
    const value = text.replace(REFERENCE, (_, other: string) => resolve(other, [...chain, name]));
    resolved.set(name, value);
    return value;
  };
  for (const name of raw.keys()) resolve(name, []);
  return resolved;
}

/**
 * A reader of the tokens in some CSS text. It says so, by name, when a token
 * is asked for that the text does not define.
 *
 * @param css The text of a style sheet.
 */
export function tokensFromCss(css: string): Tokens {
  const all = parseTokens(css);
  return (name) => {
    const value = all.get(name);
    if (value === undefined) throw new Error(`The token ${name} is not defined.`);
    return value;
  };
}
