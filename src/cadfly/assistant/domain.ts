import type { CommandDef } from "blockspression/src/language/commands";
import type { Program } from "blockspression/src/language/types";
import type { Op } from "./ops";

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

/** What the opening instructions depend on. */
export interface OpeningContext {
  /** The commands the person is offered, which the model may use */
  offered: CommandDef[];
  /** Whether the person may use scripts other than the main one */
  scripts: boolean;
  /** Whether the model has a small window, so the words should be few */
  compact: boolean;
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

/** What the assistant is told about one kind of program. */
export interface AssistantDomain {
  /**
   * The instructions that come first: what the model does, how it answers, and
   * how programs of this kind work, ending with how blocks are written as
   * text. The assistant adds the list of blocks and of ops after it.
   *
   * @param context What the instructions depend on.
   * @returns The lines of text.
   */
  opening(context: OpeningContext): string[];
  /** Block text for the list of ops to use as samples. */
  samples: OpSamples;
  /** The advice that ends the instructions, about what to do with the ops. */
  closing: string;
  /** The examples the model is shown, each a request and a good reply. */
  examples: WorkedExample[];
}
