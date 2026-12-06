import type { Turn } from "../../assistant/prompt";

/**
 * What the chat knows at any moment, as one record: what its page shows,
 * whether a request is running, and the conversation so far.
 */

/** What the page shows. */
export enum View {
  /** How to get a model */
  Setup = "setup",
  /** The conversation with the model */
  Conversation = "conversation",
}

/** Where the model comes from. */
export enum Provider {
  /** Google's Gemini, through the person's own key */
  Gemini = "gemini",
  /** A model running on this computer */
  Local = "local",
}

/**
 * The provider that some text names. The text is what the browser kept, or what
 * a drop-down holds, so it may be anything.
 *
 * @param text The text.
 * @returns The provider it names, or undefined if it names none.
 */
export function providerNamed(text: string | null | undefined): Provider | undefined {
  return Object.values(Provider).find((p) => p === text);
}

/** Whether a request is being answered */
export enum RequestKind {
  /** Nothing is being asked. */
  Idle = "idle",
  /** A request is being answered. */
  Working = "working",
}

/**
 * Whether a request is being answered; while it is, the way to stop it is kept
 * here
 */
export type RequestStatus = { kind: RequestKind.Idle } | { kind: RequestKind.Working; abort: AbortController };

/** The state of the chat */
export interface ChatState {
  /** What the panel shows when it is open */
  view: View;
  /** Is a request being answered right now? */
  request: RequestStatus;
  /**
   * The conversation so far, handed back to the assistant with each request so
   * a follow-up like "make it bigger" means something.
   */
  history: Turn[];
}

/**
 * A chat that is showing how to get a model, with nothing running and nothing
 * said
 */
export const newChatState = (): ChatState => ({ view: View.Setup, request: { kind: RequestKind.Idle }, history: [] });

/**
 * Is a request being answered right now?
 *
 * @param s The state.
 */
export const isWorking = (s: ChatState): boolean => s.request.kind === RequestKind.Working;
