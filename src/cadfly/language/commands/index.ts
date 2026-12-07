/**
 * What the rest of the block language needs to know about the kinds of block:
 * the set of them and how to look one up, the types that say what one is, and
 * the lists of kinds that the editing rules are written against.
 */

export { BlockSet, blankBlock, blockWith, commandById } from "./lookup";
export { BlockColor, FLAT_SHAPES, MAX_BUILT_BLOCKS, POINT_HOLDERS, POINT_LIST_FLOW, SHAPES, canDisable, canHide } from "./types";
export type { CommandDef } from "./types";
