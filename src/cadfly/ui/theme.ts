import { BlockColor } from "../language/commands/types";
import { type Tokens, fullHex } from "./tokens";

/**
 * The colors of the parts of the interface that are drawn on the canvas, by
 * what they are for and not by where they are used. A part of the interface
 * asks the theme for its colors, so a different theme makes a different look
 * without changing any drawing code. A theme is made from the named values of
 * the style sheet, so no color is written in code. Colors are "#rrggbb", or
 * "#rrggbbaa" where they are see-through. The names of the colors are listed
 * once, here, and the style sheet says what each one is for.
 */

/**
 * The names of the colors of the blocks, the bars around them, and the
 * palette. The style sheet token of a name is `--block-` and the name in
 * lower case with dashes.
 */
export const BLOCK_COLOR_NAMES = [
  "words",
  "wordsSoft",
  "wordsFaded",
  "caption",
  "count",
  "dark",
  "chip",
  "chipLine",
  "quietFill",
  "quietLine",
  "quietDimFill",
  "quietDimLine",
  "scriptBuild",
  "scriptNamed",
  "scriptGlobal",
  "scriptPanelFill",
  "scriptPanelLine",
  "scriptWords",
  "frameLine",
  "frameFadedLine",
  "problem",
  "hollowFill",
  "hollowLine",
  "hullFill",
  "hullLine",
  "badgeFill",
  "infoFill",
  "infoLine",
  "switchOn",
  "switchOnLine",
  "switchOff",
  "switchOffLine",
  "switchOffInk",
  "removeFill",
  "removeLine",
  "stripWords",
  "snapFill",
  "snapLine",
  "wrapFill",
  "wrapLine",
  "newScriptFill",
  "newScriptLine",
  "hint",
  "trash",
  "trashHot",
  "trashLine",
  "trashHotLine",
] as const;

/**
 * The names of the colors of the box that is typed in. The style sheet token
 * of a name is `--field-` and the name in lower case with dashes.
 */
export const FIELD_COLOR_NAMES = [
  "fill",
  "edge",
  "text",
  "dim",
  "selection",
] as const;

/**
 * The names of the colors of the list that is chosen from. The style sheet
 * token of a name is `--list-` and the name in lower case with dashes.
 */
export const LIST_COLOR_NAMES = [
  "row",
  "rowChosen",
  "rowHot",
  "text",
  "textHot",
  "line",
  "bar",
] as const;

/**
 * The names of the colors of the small panel of information beside a button.
 * The style sheet token of a name is `--info-` and the name in lower case
 * with dashes.
 */
export const INFO_COLOR_NAMES = [
  "fill",
  "edge",
  "title",
  "words",
] as const;

/** The colors of the blocks, the bars around them, and the palette */
export type BlockColors = Record<(typeof BLOCK_COLOR_NAMES)[number], string>;

/** The colors of the box that is typed in, over the block it belongs to */
export type FieldColors = Record<(typeof FIELD_COLOR_NAMES)[number], string>;

/** The colors of the list that is chosen from */
export type ListColors = Record<(typeof LIST_COLOR_NAMES)[number], string>;

/** The colors of the small panel of information beside a button */
export type InfoColors = Record<(typeof INFO_COLOR_NAMES)[number], string>;

/** All the colors of the canvas */
export interface Theme {
  /** What the canvas is filled with, behind everything */
  workspace: string;
  /** The color of each kind of block, which is also its palette tab's */
  kinds: Record<BlockColor, string>;
  /** The colors of the blocks, the bars around them, and the palette */
  blocks: BlockColors;
  /** The colors of the box that is typed in */
  field: FieldColors;
  /** The colors of the list that is chosen from */
  list: ListColors;
  /** The colors of the small panel of information */
  info: InfoColors;
}

/**
 * The name of a color as a part of a token: lower case, with a dash before
 * each capital letter.
 */
export function tokenPart(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/**
 * The theme that the style sheet describes.
 *
 * @param read Reads a token of the style sheet by name.
 */
export function themeFromTokens(read: Tokens): Theme {
  const color = (name: string) => fullHex(read(name));
  // a faded block is drawn with its kind's color and a see-through suffix, which only works on a color that has none
  const opaqueColor = (name: string) => {
    const value = color(name);
    if (value.length !== 7) throw new Error(`The token ${name} must be an opaque color (#rrggbb), because a faded block adds transparency to it, but it is ${value}.`);
    return value;
  };
  const group = <N extends string>(prefix: string, names: readonly N[]) =>
    Object.fromEntries(names.map((name) => [name, color(`--${prefix}-${tokenPart(name)}`)])) as Record<N, string>;
  return {
    workspace: color("--workspace"),
    kinds: Object.fromEntries(Object.values(BlockColor).map((kind) => [kind, opaqueColor(`--cat-${kind}`)])) as Record<BlockColor, string>,
    blocks: group("block", BLOCK_COLOR_NAMES),
    field: group("field", FIELD_COLOR_NAMES),
    list: group("list", LIST_COLOR_NAMES),
    info: group("info", INFO_COLOR_NAMES),
  };
}
