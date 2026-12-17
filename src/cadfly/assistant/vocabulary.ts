import type { BlockSet } from "blockspression/src/language/commands";
import type { ModeSpec } from "blockspression/src/language/modes";
import type { Block } from "blockspression/src/language/types";

/**
 * The words block text is written in, and how they stand for a program. Block
 * text names a kind of block by its word and lists the fields it sets, and it
 * writes some slots of a block (the vertices of a solid, the else of an if) as
 * blocks of their own. A program keeps those in slots, so a layout says how the
 * two are turned into one another, and the rest of the assistant reads and
 * writes programs in slots only.
 */

/** What kind of thing a field of a kind of block holds, as far as block text goes */
export type TextFieldType =
  /** A number, or arithmetic using variables */
  | { kind: "expr" }
  /** The name of a variable */
  | { kind: "var" }
  /** An optional label for people to read */
  | { kind: "caption" }
  /** Free text; `suggestions` are offered while typing */
  | { kind: "text"; suggestions?: readonly string[] }
  /** The name of a file the project has */
  | { kind: "file" }
  /** One of a fixed list of values */
  | { kind: "choice"; options: readonly { value: string; label: string }[] }
  /** A tick that is on or off */
  | { kind: "flag" };

/** One field of a kind of block, as block text names it */
export interface TextField {
  /** The key of the field in a block's `args`, and its name in block text */
  id: string;
  /** Shown before the field, and what the field means to the model */
  label: string;
  /** What the field holds */
  type: TextFieldType;
  /** What a new block starts with: text for most fields, a boolean for a flag */
  default: string | boolean;
  /** In block text the value may come without its name, straight after the kind */
  positional?: boolean;
  /** The program shown to the model leaves the field out while it has its default */
  quiet?: boolean;
}

/** One kind of block, as block text names it */
export interface TextKind {
  /** The word the block starts with in block text, which is its kind */
  id: string;
  /** The word that a message calls the block by */
  word: string;
  /** The fields of the block, in order */
  params: readonly TextField[];
  /** The kinds of block that may be written inside it (none if it holds nothing) */
  inner?: readonly string[];
  /** The block makes a shape of its own, so it may be hidden */
  shape?: boolean;
  /** The block only reports on what is inside it, so it may not be hidden */
  observer?: boolean;
  /** The block changes what is inside it, so it may be switched off */
  modifier?: boolean;
  /** The block is a part of a bigger block, so it is not hidden on its own */
  piece?: boolean;
  /** The block is a fixed part of the block it is in: it cannot be wrapped, taken out or removed */
  automatic?: boolean;
}

/** The kinds of block that block text may name, in the order the model is told about them */
export interface TextVocabulary {
  /** Every kind, in order */
  readonly commands: readonly TextKind[];
  /**
   * The kind with this id, or undefined if there is none.
   *
   * @param id The id of the kind.
   */
  command(id: string): TextKind | undefined;
}

/**
 * A block as block text describes it, once it has an id: the older shape of a
 * block, which holds one list. The blocks that a slot is written as are in it as
 * blocks of their own, with ids made from the id of the block that has the slot.
 */
export interface TextBlock {
  /** Unique within the program, or made from the id of the block that has the slot for a block that stands for a slot */
  id: string;
  /** The kind of block: the word the line starts with */
  kind: string;
  /** The fields that are set, by id */
  args: Record<string, string | boolean>;
  /** The blocks written under this one */
  inner?: TextBlock[];
  /** Built, but left out of the picture, the export and the block around it (the eye) */
  hidden?: boolean;
  /** Switched off, so the shapes inside pass through (the power switch) */
  disabled?: boolean;
  /** Shows only its header in the editor */
  collapsed?: boolean;
}

/** A slot of a block: where blocks of block text are put in a program in slots */
export interface SlotPlace {
  /** The block type of the block that has the slot */
  kind: string;
  /** The slot */
  slotId: string;
}

/** How block text and a program in slots are turned into one another. */
export interface TextLayout {
  /**
   * The kind that block text writes a block type as: a `repeat` among points is
   * `repeat`, as it is among shapes.
   *
   * @param kind The block type.
   */
  textKind(kind: string): string;
  /**
   * The block as block text writes it, with the ids that the model is shown.
   *
   * @param block The block, in slots.
   */
  toText(block: Block): TextBlock;
  /**
   * The block in slots that a block of block text stands for, for the place it
   * is put in (a block's own type depends on it).
   *
   * @param node The block of block text.
   * @param parent The slot it is put in, or none for the top of a script.
   */
  fromText(node: TextBlock, parent?: SlotPlace): Block;
  /**
   * The slots of a block type that block text writes as blocks of their own,
   * each named like the slot.
   *
   * @param kind The block type.
   */
  pieces(kind: string): readonly string[];
  /**
   * The field of the block that says whether the block that stands for one of
   * its slots is shown, if there is one.
   *
   * @param kind The block type.
   * @param slotId The slot.
   */
  showField(kind: string, slotId: string): string | undefined;
  /**
   * The slot that a block written inside another one goes in, or none if the
   * block takes nothing written directly inside it.
   *
   * @param parent The block that is written around it.
   * @param child What is written inside it.
   */
  innerSlot(parent: Block, child: TextBlock): string | undefined;
  /**
   * The id of the block that stands for a slot of a block.
   *
   * @param blockId The id of the block that has the slot.
   * @param slotId The slot.
   */
  partId(blockId: string, slotId: string): string;
  /**
   * The block and the slot that the id of a block that stands for a slot
   * names, or undefined if the id is not one.
   *
   * @param id The id.
   */
  splitPartId(id: string): { blockId: string; slotId: string } | undefined;
}

/**
 * Everything the assistant needs to read, write and change a program in block
 * text: the words, the blocks in slots, and how the two go together.
 */
export interface TextBlockSet {
  /** The kinds of block block text names */
  readonly kinds: TextVocabulary;
  /** The block types of the program, with their slots */
  readonly blocks: BlockSet;
  /** How block text and the program are turned into one another */
  readonly layout: TextLayout;
}

/**
 * May a block of this kind be hidden (the eye)? Only a block that makes a shape
 * of its own can be: not one that sets a variable, one that only reports on what
 * is inside it, or a piece of a bigger block.
 *
 * @param def The kind of block.
 */
export function canHide(def: TextKind): boolean {
  return def.shape === true && !def.observer && !def.piece;
}

/**
 * May a block of this kind be switched off (the power switch)? Only a block
 * that changes what is inside it can be.
 *
 * @param def The kind of block.
 */
export function canDisable(def: TextKind): boolean {
  return def.modifier === true;
}

/**
 * Does the mode offer this kind of block? With no mode, every kind is offered.
 *
 * @param mode The mode in use, if any.
 * @param kind The kind of block, as block text writes it.
 */
export function offers(mode: ModeSpec | undefined, kind: string): boolean {
  return mode ? mode.blocks.includes(kind) : true;
}

/**
 * The kinds of block a mode offers, in the order the model is told about them.
 *
 * @param kinds The kinds of block.
 * @param mode The mode in use, if any.
 */
export function offeredKinds(kinds: TextVocabulary, mode: ModeSpec | undefined): string[] {
  return kinds.commands.filter((c) => offers(mode, c.id)).map((c) => c.id);
}
