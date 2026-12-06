import { Mood } from "../wordlook";
import { LineStyle, ReplyKind, Speaker, Undone } from "./names";

/**
 * The conversation with the assistant as plain data: each message, yours or the
 * assistant's, with the changes it made, the buttons on its reply, the problem
 * it found, and the sections that show how the answer was made.
 */

/**
 * What is under a reply's words: nothing, the buttons of a proposal, the Undo
 * of an answer that was applied, or a note
 */
export type Reply =
  | { kind: ReplyKind.None }
  /** A proposal waiting for the person to decide */
  | { kind: ReplyKind.Proposed; apply(): void; reject(): void }
  /**
   * An answer that was applied: it can be undone, if the blocks are still as it
   * made them
   */
  | { kind: ReplyKind.Applied; undone: Undone; undo(): void }
  /**
   * Something to say where the buttons were (rejected, or too late to apply)
   */
  | { kind: ReplyKind.Note; text: string };

/** One line of a section that shows how an answer was made */
export interface Line {
  /** What the line says */
  text: string;
  /**
   * How it is said: plain, a small heading, a note in the quiet color, a
   * warning, or what the model was given or wrote
   */
  style: LineStyle;
}

/** A heading that opens and closes, with lines under it when it is open */
export interface Section {
  /** The words of the heading */
  title: string;
  /** Is the section open, so that its lines show? */
  open: boolean;
  /** The lines shown when the section is open */
  lines: Line[];
}

/** One message in the conversation */
export interface Message {
  /** Which side said it */
  who: Speaker;
  /** What it says */
  text: string;
  /** How it is said: plainly, or quietly (thinking, stopped), or as an error */
  mood: Mood;
  /** What the reply changed, one line each */
  changes: string[];
  /** What a reply that proposes or applies a change offers */
  reply: Reply;
  /** What is wrong with the blocks after the change, if anything */
  problem?: string;
  /** How the answer was made */
  sections: Section[];
}

/** A message with nothing but what it says */
export const newMessage = (who: Message["who"], text: string, mood = Mood.Normal): Message => ({ who, text, mood, changes: [], reply: { kind: ReplyKind.None }, sections: [] });

/**
 * The messages of a conversation, and a way to be told when they change so that
 * the page is drawn again. A request adds a message, and changes it as the
 * answer comes in.
 */
export class Conversation {
  /** The messages, oldest first */
  readonly messages: Message[] = [];

  /**
   * Make a conversation.
   *
   * @param onChange Told when a message is added, removed or changed.
   */
  constructor(private readonly onChange: () => void) {}

  /**
   * Add a message at the end.
   *
   * @param message The message.
   * @returns The message, so that it can be changed later.
   */
  add(message: Message): Message {
    this.messages.push(message);
    this.onChange();
    return message;
  }

  /**
   * Take a message out (a "Thinking..." that has been answered).
   *
   * @param message The message.
   */
  remove(message: Message) {
    const at = this.messages.indexOf(message);
    if (at >= 0) this.messages.splice(at, 1);
    this.onChange();
  }

  /** Something about a message changed: tell whoever draws it. */
  changed() {
    this.onChange();
  }
}
