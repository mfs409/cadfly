import { type AskResult, type AssistantState, type Checker, ask } from "../../assistant/assistant";
import type { ChatBackend } from "../../assistant/backend";
import { GEMINI_BUDGET, GeminiError, GeminiErrorKind } from "../../assistant/gemini";
import { answerSchema } from "../../assistant/schema";
import { Mood } from "../wordlook";
import { isStale } from "../rules";
import { type Conversation, type Message, newMessage } from "./conversation";
import { describeFailure } from "./failure";
import type { ChatHost } from "./host";
import { insightSections } from "./insight";
import { type ChatState, RequestKind, isWorking } from "./state";
import { ReplyKind, Speaker, Undone } from "./names";

/**
 * Asking: sending what is typed to the model and showing what comes back, with
 * Apply and Reject when answers are reviewed first, and an Undo when they are
 * not. It keeps the conversation, forgets answers that were not applied, and
 * never applies an answer over blocks that changed after it was asked for.
 */

/**
 * What a model that enforces the schema as it writes is given (Google's service
 * uses its own copy of it)
 */
const LOCAL_SCHEMA = answerSchema();

/**
 * What the person is told when the blocks changed after an answer was made for
 * them, so it cannot be applied
 */
const STALE_MESSAGE = "The blocks changed since this was proposed, so it was not applied. Ask again.";

/** What a request needs of the model's set-up */
export interface RequestSettings {
  /** The backend to ask, and whether it is Google's */
  backend(): { backend: ChatBackend; google: boolean };
  /** The key was not accepted: forget it and say why */
  rejectKey(why: string): void;
}

/** The parts of the chat that a request reads and writes */
export interface RequestParts {
  /** What the chat needs to know from the page, and may do to it */
  host: ChatHost;
  /** What the chat is doing now */
  state: ChatState;
  /** The model's set-up, which says what to ask */
  settings: RequestSettings;
  /** The messages, to which the request adds its answer */
  conversation: Conversation;
  /** What is typed now */
  draft(): string;
  /**
   * Set what is typed (and what the text area shows), as when it has been sent
   * or is put back
   */
  setDraft(text: string): void;
  /** Are answers reviewed before they are applied? */
  review(): boolean;
  /**
   * Look again at what the page shows (a model that cannot be used was found,
   * say)
   */
  refreshView(): void;
}

/**
 * Put what the answer says and offers into a message: its changes, what is
 * wrong with the result if anything, the buttons for Apply and Reject when
 * answers are reviewed first (otherwise it is applied and has an Undo), and how
 * the answer was made. An answer that is not applied (rejected, or refused
 * because the blocks changed) is taken out of the conversation the model is
 * shown, so it is not later shown something that never happened.
 */
function describeAnswer(parts: RequestParts, message: Message, out: AskResult, before: ReturnType<ChatHost["program"]>) {
  const { host, state, conversation } = parts;
  message.changes = out.changeLog;
  if (out.problem) message.problem = out.problem.message;
  message.sections = insightSections(out);
  if (!out.changeLog.length) return;
  /**
   * The exchange this answer added to the conversation (a failed request adds
   * none).
   */
  const turn = out.ok ? out.history[out.history.length - 1] : undefined;
  /** Take this answer out of what the model is shown: it was not applied. */
  const forgetTurn = () => {
    if (turn) state.history = state.history.filter((t) => t !== turn);
  };
  const applied = out.program;
  /**
   * Make the change, and offer to take it back (only if nothing has changed
   * since: otherwise Undo here would take back something else)
   */
  const applyNow = () => {
    host.preview?.(undefined);
    host.apply(applied);
    const reply: Extract<Message["reply"], { kind: ReplyKind.Applied }> = {
      kind: ReplyKind.Applied,
      undone: Undone.No,
      undo: () => {
        // Undo only if the blocks are still the ones this change made.
        if (host.program() !== applied) {
          reply.undone = Undone.Changed;
          return;
        }
        host.undo();
        reply.undone = Undone.Yes;
      },
    };
    message.reply = reply;
    conversation.changed();
  };
  /**
   * Apply the answer, but only if the blocks are still the ones it was made
   * for.
   */
  const applyIfCurrent = () => {
    if (isStale(before, host.program())) {
      host.preview?.(undefined);
      forgetTurn();
      message.reply = { kind: ReplyKind.Note, text: STALE_MESSAGE };
      conversation.changed();
    } else applyNow();
  };
  if (!parts.review()) applyIfCurrent();
  else {
    // the blocks have not changed yet: this is only what the AI proposes, and it is shown faint in the 3D view
    host.preview?.(applied);
    message.reply = {
      kind: ReplyKind.Proposed,
      apply: applyIfCurrent,
      reject: () => {
        host.preview?.(undefined);
        forgetTurn();
        message.reply = { kind: ReplyKind.Note, text: "Rejected. Nothing changed." };
      },
    };
  }
}

/**
 * Send what is typed to the model and show the reply. The reply says what
 * changed, with Apply and Reject when answers are reviewed first (otherwise it
 * is applied and has an Undo), what is wrong with the result if anything, and
 * the details of how the answer was made. Does nothing while a request is
 * running or if nothing is typed. A key that Google will not accept is
 * forgotten. If the request fails or is stopped, what was typed is put back so
 * it can be sent again or changed.
 *
 * @param parts The parts of the chat this works on.
 */
export async function sendMessage(parts: RequestParts) {
  const { host, state, settings, conversation } = parts;
  const text = parts.draft().trim();
  const checker: Checker | undefined = host.checker();
  if (!text || isWorking(state)) return;
  if (!checker) {
    conversation.add(newMessage(Speaker.Bot, "The 3D engine is still loading. Try again in a moment.", Mood.Muted));
    return;
  }
  parts.setDraft("");
  // what an earlier answer proposed is no longer what is shown
  host.preview?.(undefined);
  /** Put what was typed back, unless something else has been typed since. */
  const restoreText = () => {
    if (!parts.draft()) parts.setDraft(text);
  };
  conversation.add(newMessage(Speaker.Me, text));
  const waiting = conversation.add(newMessage(Speaker.Bot, "Thinking...", Mood.Muted));
  const abort = new AbortController();
  state.request = { kind: RequestKind.Working, abort };
  conversation.changed();
  try {
    const before = host.program();
    const assistantState: AssistantState = { blockSet: host.blockSet, program: before, problem: host.problem(), history: state.history, files: host.files(), mode: host.uiMode() };
    const { backend, google } = settings.backend();
    const out = await ask(backend, checker, assistantState, text, { signal: abort.signal, schema: LOCAL_SCHEMA, ...(google ? { budget: GEMINI_BUDGET } : {}) });
    state.history = out.history;
    conversation.remove(waiting);
    const message = conversation.add(newMessage(Speaker.Bot, out.reply, out.ok ? Mood.Normal : Mood.Error));
    if (!out.ok) restoreText();
    describeAnswer(parts, message, out, before);
  } catch (e) {
    conversation.remove(waiting);
    restoreText();
    if ((e as Error).name === "AbortError") conversation.add(newMessage(Speaker.Bot, "Stopped.", Mood.Muted));
    else {
      conversation.add(newMessage(Speaker.Bot, describeFailure(e as Error), Mood.Error));
      // a key Google does not accept is no use: forget it and go back to the settings
      if (e instanceof GeminiError && e.kind === GeminiErrorKind.BadKey) {
        settings.rejectKey(describeFailure(e as Error));
        parts.refreshView();
      }
    }
  } finally {
    state.request = { kind: RequestKind.Idle };
    conversation.changed();
  }
}

/**
 * Stop the request that is running, if one is.
 *
 * @param state The state of the chat.
 */
export function stopRequest(state: ChatState) {
  if (state.request.kind === RequestKind.Working) state.request.abort.abort();
}
