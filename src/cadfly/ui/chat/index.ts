import { Mood } from "../wordlook";
import { readStored, writeStored } from "../storage";
import { Conversation, type Line, type Message, type Section, newMessage } from "./conversation";
import type { ChatHost, ChatPageHost } from "./host";
import { ReplyAction, ReplyKind, Speaker, Undone } from "./names";
import { sendMessage, stopRequest } from "./request";
import { Settings, type SetupView } from "./settings";
import { type ChatState, View, isWorking, newChatState } from "./state";

/**
 * The assistant: a panel over the blocks that opens from the Ask button in the
 * bar along the bottom (which then says how to go back). It owns the
 * conversation: what the person typed, what came back,
 * the Apply, Reject and Undo buttons on a reply, and the set-up that comes
 * first, which is a Google key or the download of a model that runs on this
 * computer. What the page shows is given out as plain data, for the page to
 * draw, and the page calls the assistant's actions; the assistant calls the
 * host it is given. It keeps the person's choices (provider, model, whether to
 * review answers) in the browser, and the key for as long as the page is open
 * unless the person asks for it to be remembered on this computer.
 */

export type { ChatHost, ChatPageHooks, ChatPageHost } from "./host";
export { describeFailure } from "./failure";

/**
 * Where the choice of whether answers are reviewed first is kept in the browser
 */
const REVIEW_KEY = "cadfly.review";

/**
 * One message of the conversation, as plain data for a page made of page
 * elements
 */
export interface MessageView {
  /** Which side said it */
  who: Speaker;
  /** What it says */
  text: string;
  /** How it is said: plainly, quietly, or as an error */
  mood: Mood;
  /** What the reply changed, one line each */
  changes: string[];
  /**
   * What is under the words: nothing, Apply and Reject, an Undo (or that it was
   * undone, or that the blocks changed since), or a note
   */
  reply: { kind: ReplyKind.None } | { kind: ReplyKind.Proposed } | { kind: ReplyKind.Applied; undone: Undone } | { kind: ReplyKind.Note; text: string };
  /** What is wrong with the blocks after the change, if anything */
  problem?: string;
  /** How the answer was made, as sections that open and close */
  sections: { title: string; open: boolean; lines: Line[] }[];
}

/** What the assistant shows, as plain data for a page made of page elements */
export interface ChatView {
  /** Is the page open? */
  open: boolean;
  /** What the button that opens or closes it says */
  label: string;
  /** Is a model connected? */
  ready: boolean;
  /** What the connected model is called */
  who: string;
  /** Is a request being answered? */
  working: boolean;
  /** Are answers reviewed before the blocks change? */
  review: boolean;
  /** The conversation so far, oldest first */
  messages: MessageView[];
  /** The set-up, shown while no model is connected */
  setup: SetupView | undefined;
  /** What is typed in the prompt, as of the last time the page looked */
  draft: string;
  /**
   * Counts the times the chat itself changed what is typed (it is emptied when
   * sent and put back when a send fails), so that the page knows to take the
   * draft again; what the person types is not counted.
   */
  draftRevision: number;
}

/**
 * The assistant. Its methods use the chat they are called on, so to hand one to
 * code that calls it on its own, wrap it: `() => chat.open()`.
 */
export class Chat {
  /** What the chat has done: what its page shows and the request in progress */
  private readonly state: ChatState = newChatState();
  /** The messages */
  private readonly conversation: Conversation;
  /** The set-up of the model */
  private readonly settings: Settings;
  /** What is typed in the prompt */
  private draft = "";
  /** How many times the chat itself changed the draft */
  private draftRevision = 0;
  /** Are answers reviewed before the blocks change? */
  private review = readStored(REVIEW_KEY) !== "off";
  /** Is the page open? */
  private opened = false;

  /**
   * Make the assistant.
   *
   * @param host What the chat needs to know and may do.
   * @param page What the chat asks of the page it is shown in.
   */
  constructor(
    private readonly host: ChatHost,
    private readonly page: ChatPageHost,
  ) {
    this.conversation = new Conversation(() => this.redraw());
    this.settings = new Settings(() => host.model, { changed: () => this.afterSettings(), say: (message) => this.conversation.add(newMessage(Speaker.Bot, message, Mood.Muted)) });
  }

  /** Is the page open? */
  isOpen(): boolean {
    return this.opened;
  }

  /** Is a model connected, so that the page shows the conversation? */
  ready(): boolean {
    return this.settings.sync().ready;
  }

  /**
   * What the bar's button says: go back to the blocks while the page is open,
   * and otherwise ask the assistant, or set it up first.
   */
  barLabel(): string {
    if (this.isOpen()) return "Back to blocks";
    return this.ready() ? "Ask the assistant" : "Set up the assistant";
  }

  /**
   * Open the page, ready to type in (the conversation, or how to get a model)
   * and showing the newest message.
   */
  open() {
    this.opened = true;
    this.page.changed();
    this.state.view = this.ready() ? View.Conversation : View.Setup;
    if (this.state.view === View.Conversation) {
      this.page.scrollToEnd();
      this.page.focusPrompt();
    } else void this.settings.showSetup();
  }

  /** Open the page, or close it if it is open: what the bar's button does. */
  toggleOpen() {
    if (this.isOpen()) this.close();
    else this.open();
  }

  /** Close the page. What was said stays. */
  close() {
    if (!this.opened) return;
    this.opened = false;
    this.page.changed();
    // the blocks are back: a proposal that was not applied is not shown over them
    this.host.preview?.(undefined);
  }

  /**
   * What the assistant shows now, as plain data (a copy: the messages go on
   * changing as answers come in). While the assistant is closed only the
   * summary (the label, whether it is ready) is filled in, because nothing
   * shows the messages or the set-up, and this is made at every change of the
   * page.
   */
  view(): ChatView {
    const ready = this.settings.sync();
    const conversing = ready.ready;
    const open = this.isOpen();
    this.state.view = conversing ? View.Conversation : View.Setup;
    return {
      open,
      label: this.barLabel(),
      ready: conversing,
      who: ready.who,
      working: isWorking(this.state),
      review: this.review,
      messages: open ? this.conversation.messages.map(messageView) : [],
      setup: conversing || !open ? undefined : this.settings.view(),
      draft: this.draft,
      draftRevision: this.draftRevision,
    };
  }

  /**
   * The set-up of the model, for the page to change what is chosen and to
   * connect.
   */
  setup(): Settings {
    return this.settings;
  }

  /**
   * Keep what is typed in the prompt, so that it is still there when the panel
   * is opened again.
   *
   * @param text What is typed now.
   */
  setDraft(text: string) {
    this.draft = text;
  }

  /**
   * Send this as the prompt, or stop the request that is running (the text is
   * then ignored).
   *
   * @param text What was typed.
   */
  submit(text: string) {
    this.draft = text;
    this.send();
  }

  /** Go back to the set-up of the model and key, as the gear does. */
  openSettings() {
    if (!isWorking(this.state)) void this.settings.reopen().then(() => this.afterSettings());
  }

  /** Choose whether answers are reviewed before the blocks change. */
  setReviewing(on: boolean) {
    this.setReview(on);
  }

  /**
   * Press Apply, Reject or Undo on a reply.
   *
   * @param index Which message.
   * @param what The button.
   */
  pressReply(index: number, what: ReplyAction) {
    const r = this.conversation.messages[index]?.reply;
    if (!r) return;
    if (what === ReplyAction.Apply && r.kind === ReplyKind.Proposed) r.apply();
    else if (what === ReplyAction.Reject && r.kind === ReplyKind.Proposed) r.reject();
    else if (what === ReplyAction.Undo && r.kind === ReplyKind.Applied) r.undo();
    else return;
    this.conversation.changed();
  }

  /**
   * Open or close a section of a message that shows how the answer was made.
   *
   * @param index Which message.
   * @param section Which section of it.
   */
  toggleSection(index: number, section: number) {
    const s = this.conversation.messages[index]?.sections[section];
    if (s) this.toggle(s);
  }

  /** Draw the page again, and show the newest message. */
  private redraw() {
    this.page.changed();
    if (this.opened) this.page.scrollToEnd();
  }

  /**
   * The set-up changed what it says: look again at whether a model is
   * connected, and draw.
   */
  private afterSettings() {
    const ready = this.settings.sync().ready;
    const was = this.state.view;
    this.state.view = ready ? View.Conversation : View.Setup;
    this.page.changed();
    // a model has just been connected: the conversation is ready to be typed in
    if (this.opened && was === View.Setup && ready) this.page.focusPrompt();
  }

  /** Send what is typed, or stop the request that is running. */
  private send() {
    if (isWorking(this.state)) stopRequest(this.state);
    else void sendMessage(this.parts());
  }

  /** What a request works with */
  private parts() {
    return {
      host: this.host,
      state: this.state,
      settings: this.settings,
      conversation: this.conversation,
      draft: () => this.draft,
      setDraft: (text: string) => {
        this.draft = text;
        this.draftRevision++;
        this.page.changed();
      },
      review: () => this.review,
      refreshView: () => this.afterSettings(),
    };
  }

  /** A section's heading was pressed: open it or close it. */
  private toggle(section: Section) {
    section.open = !section.open;
    this.page.changed();
  }

  /**
   * Remember whether answers are reviewed before they are applied (the setting
   * is kept only when it is turned off).
   */
  private setReview(on: boolean) {
    this.review = on;
    writeStored(REVIEW_KEY, on ? "" : "off");
    this.page.changed();
  }
}

/**
 * A message as plain data, with what the buttons on its reply do left out.
 *
 * @param m The message.
 */
function messageView(m: Message): MessageView {
  const r = m.reply;
  const reply: MessageView["reply"] = r.kind === ReplyKind.Applied ? { kind: ReplyKind.Applied, undone: r.undone } : r.kind === ReplyKind.Note ? { kind: ReplyKind.Note, text: r.text } : { kind: r.kind };
  return { who: m.who, text: m.text, mood: m.mood, changes: [...m.changes], reply, problem: m.problem, sections: m.sections.map((s) => ({ title: s.title, open: s.open, lines: s.lines })) };
}
