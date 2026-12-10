import type { Checker } from "../../assistant/assistant";
import type { BlockSet } from "blockspression/src/language/commands";
import type { AssistantDomain } from "../../assistant/domain";
import type { Problem, Program } from "blockspression/src/language/types";
import type { LocalModel } from "../../llm";
import type { ModeSpec } from "blockspression/src/language/modes";

/**
 * What the chat needs to know from the page it is in, may do to it, and asks
 * of it.
 */

/** What the chat needs to know from its host, and what it may do to it */
export interface ChatHost {
  /** The block kinds the assistant is told about and may use */
  readonly blockSet: BlockSet;
  /** What the assistant is told about the kind of program it changes */
  readonly domain: AssistantDomain;
  /** The model that runs on this computer, used when the person chooses it */
  model: LocalModel;
  /** The blocks as they are now */
  program(): Program;
  /** What is wrong with the program, from the latest build, if anything */
  problem(): Problem | undefined;
  /** Builds a program to see whether it works, once the 3D engine has loaded */
  checker(): Checker | undefined;
  /** Lines about the project, such as the files it has, that the assistant is told with the program */
  notes(): string[];
  /**
   * How much of each block the person is offered: the assistant may add only
   * those
   */
  uiMode(): ModeSpec | undefined;
  /** Replace the program, as one step that Undo takes back */
  apply(next: Program): void;
  /** Take back the last step */
  undo(): void;
  /**
   * A change is proposed and waits to be applied or rejected: show what it
   * would build. Called with `undefined` when that is no longer so (it was
   * applied, rejected or passed over, or the page closed).
   */
  preview?(proposed: Program | undefined): void;
}

/** What the chat asks of the chat panel, which is on the page only while the chat is open */
export interface ChatPageHooks {
  /** Scroll the conversation to its newest message */
  scrollToEnd(): void;
  /** Put the cursor in the prompt */
  focusPrompt(): void;
}

/** What the chat asks of the page it is shown in */
export interface ChatPageHost extends ChatPageHooks {
  /**
   * What the chat shows changed (it opened or closed, a message came): look
   * again
   */
  changed(): void;
}
