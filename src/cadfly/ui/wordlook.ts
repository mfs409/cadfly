

/**
 * How words and messages look: the feeling that words are colored to say, and
 * what the message box says and how it is styled.
 */

/* The feeling of words */

/** What words are colored to say */
export enum Mood {
  /** Words that say nothing special. */
  Normal = "normal",
  /** A quiet note, which should not draw the eye. */
  Muted = "muted",
  /** Words that say all is well. */
  Good = "good",
  /** Words that say care is needed. */
  Warning = "warning",
  /** Words that say that something is wrong. */
  Error = "error",
}

/* The message box */

/** What the box says, and how it looks */
export interface ToastLook {
  /** The words */
  text: string;
  /** Is it about a problem (red), and not news (blue)? */
  problem: boolean;
  /** Is there a Stop button, because a build is going on? */
  stop: boolean;
  /** Is there an Undo button, because the notice says something was done? */
  undo: boolean;
}
