import type { Program } from "blockspression/src/language/types";

/**
 * What an example is, and how one is written down. An example is written as
 * block text (the same text the assistant reads and writes), one piece of text
 * for each script, with `#` lines for the notes that explain it; a reader turns
 * that into the program.
 */

/**
 * One step of the explanation that goes with an example: what the guide says,
 * and what it points at. The explanation is about how the example works, not
 * how to build it, so it names the variables and the blocks and not the values
 * that a person may change.
 */
export interface ExplainStep {
  /** What the guide says, as plain text */
  say: string;
  /**
   * What it points at, if anything: `block:name`, `group:name`, `field:name.param`
   * or `script:name`, where the name is what a block is called (a shape's
   * name, or a variable's), `kind#2` for the second block of that kind in the
   * example, or the block's id. A script is its name, or `globals` for the one
   * with no name. A name with no such kind is a place on the page.
   */
  point?: string;
}

/** A program to start from: each one is a complete, working design. */
export interface Example {
  /** What names the example for good: lowercase words joined by dashes, which never changes even if its name does */
  id: string;
  /** What the example is called in the list of examples */
  name: string;
  /** What the example shows, in a sentence or two */
  description: string;
  /** The scripts of the example, in slots */
  program: Program;
  /** The steps that explain how it works, if it has an explanation */
  explain?: ExplainStep[];
}

/** One script of an example, as block text. */
export interface ScriptText {
  /** The script's name (none for a global script, `BUILD` for the one that builds) */
  name?: string;
  /** The names of its inputs, like "x, y" (none by default) */
  inputs?: string;
  /** Whether the script is shown closed, so that only its header takes room (not closed by default) */
  collapsed?: boolean;
  /** Its blocks as block text: one block per line, blocks inside another indented under it, `#` for notes */
  text: string;
}

/** What every example is made of, whichever way its scripts are written. */
interface ExampleHeader {
  /** What names the example for good: lowercase words joined by dashes */
  id: string;
  /** What the example is called in the list of examples */
  name: string;
  /** What the example shows, in a sentence or two */
  description: string;
  /** The steps that explain how it works, if it has an explanation */
  explain?: ExplainStep[];
}

/**
 * An example as it is written: the header, and either the block text of
 * `build` (when that is all there is) or the text of every script, in order.
 */
export type ExampleSpec = ExampleHeader & ({ build: string; scripts?: undefined } | { scripts: ScriptText[]; build?: undefined });
