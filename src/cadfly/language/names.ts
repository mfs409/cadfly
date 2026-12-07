import { RESERVED } from "../geometry/expr";

/**
 * The names a program is made of: what a variable or an input may be called,
 * and how a list of values or names is read from the text in a field.
 */

/** Variable names: letters, digits and _, starting with a letter */
export const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Split "a, max(1, 2), c" at the commas that are not inside brackets (an empty
 * text is no values at all)
 */
export function splitValues(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
    else if (text[i] === "," && depth === 0) {
      out.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(text.slice(start).trim());
  return out.length === 1 && out[0] === "" ? [] : out;
}

/**
 * The names in the `inputs` of a script: "w, h". Throws an Error, in words that
 * can be shown, for a text that is not a name, a reserved word, or a name used
 * twice.
 */
export function inputNames(text: string): string[] {
  const names = splitValues(text);
  names.forEach((n) => {
    if (!VARIABLE_NAME.test(n)) throw new Error(`"${n}" is not a name: use letters, digits and _, starting with a letter, separated by commas`);
    if (RESERVED.has(n)) throw new Error(`"${n}" cannot be an input name`);
  });
  if (new Set(names).size !== names.length) throw new Error("an input name is used twice");
  return names;
}
