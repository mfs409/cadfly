import type { ModeSpec } from "blockspression/src/language/modes";
import type { Program } from "blockspression/src/language/types";
import type { Op } from "./ops";
import type { TextBlockSet } from "./vocabulary";

/**
 * What the assistant must be told about the kind of program it is changing.
 * The assistant itself knows blocks, ops and how to ask a model; a domain
 * supplies the words and examples that are about what the blocks are for.
 */

/** One worked example. The tests apply every one. */
export interface WorkedExample {
  /** The program the request is made against */
  program: Program;
  /** The request */
  user: string;
  /** The ops a good model replies with */
  ops: Op[];
  /** What a good model says to the person */
  reply: string;
}

/** What the list of blocks depends on. */
export interface CatalogContext {
  /** Which blocks the person is offered, which the model may use (all of them if there is no mode) */
  mode: ModeSpec | undefined;
  /** Whether the model has a small window, so the words should be few */
  compact: boolean;
}

/** What the opening instructions depend on. */
export interface OpeningContext extends CatalogContext {
  /** Whether the person may use scripts other than the main one */
  scripts: boolean;
}

/**
 * Block text, written in the domain's own blocks, that the list of ops shows as
 * samples. Each is block text as the model must write it.
 */
export interface OpSamples {
  /** A block that holds another, with one inside it, added at the end */
  nested: string;
  /** Blocks for a new script that uses its inputs */
  inScript: string;
  /** A single block added after another */
  leaf: string;
  /** A single block added inside a holder */
  insideLeaf: string;
  /** The words of a holder block that wraps others, with its fields */
  holder: string;
  /** Blocks that go inside a new holder, after the ones it wraps */
  within: string;
}

/** What the assistant is told about one kind of program, besides its words. */
export interface AssistantDomain extends TextBlockSet {
  /**
   * The instructions that come first: what the model does, how it answers, and
   * how programs of this kind work, ending with how blocks are written as
   * text. The assistant adds the list of blocks and of ops after it.
   *
   * @param context What the instructions depend on.
   * @returns The lines of text.
   */
  opening(context: OpeningContext): string[];
  /**
   * The list of the blocks the model may use, one line for each, with its
   * fields and what it means.
   *
   * @param context Which blocks are offered, and how much room there is.
   * @returns The lines of text.
   */
  catalog(context: CatalogContext): string[];
  /** Block text for the list of ops to use as samples. */
  samples: OpSamples;
  /** The advice that ends the instructions, about what to do with the ops. */
  closing: string;
  /** The examples the model is shown, each a request and a good reply. */
  examples: WorkedExample[];
}
