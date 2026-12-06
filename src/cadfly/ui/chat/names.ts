/**
 * The fixed sets of names the conversation is made of, kept apart from what
 * uses them so that a page can use the same names to read the conversation.
 */

/** Which side said a message. */
export enum Speaker {
  /** The person */
  Me = "me",
  /** The assistant */
  Bot = "bot",
}

/** What is under a reply's words. */
export enum ReplyKind {
  /** Nothing */
  None = "none",
  /** A proposal waiting for the person to decide: Apply and Reject */
  Proposed = "proposed",
  /** An answer that was applied: Undo, or what became of it */
  Applied = "applied",
  /** Something to say where the buttons were */
  Note = "note",
}

/** What became of an answer that was applied. */
export enum Undone {
  /** It stands, and can be undone */
  No = "no",
  /** It was undone */
  Yes = "yes",
  /** The blocks changed since, so it can no longer be undone from here */
  Changed = "changed",
}

/** A button on a reply. */
export enum ReplyAction {
  /** Change the blocks as proposed */
  Apply = "apply",
  /** Leave the blocks alone */
  Reject = "reject",
  /** Take back what was applied */
  Undo = "undo",
}

/** How a line of a section that shows how an answer was made is said. */
export enum LineStyle {
  /** Plainly */
  Text = "text",
  /** As a small heading */
  Heading = "heading",
  /** As a note, in the quiet color */
  Note = "note",
  /** As a warning */
  Warning = "warning",
  /** As what the model was given or wrote */
  Code = "code",
}
