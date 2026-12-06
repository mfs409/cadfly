/**
 * What the assistant needs from a model: messages in, an answer out. Anything
 * that can do that, whether a model in the browser, a hosted one, or a script
 * that answers from a list, can stand in.
 */

/** A message to or from the model */
export interface ChatMessage {
  /** Who wrote it: the rules, the person, or the model. */
  role: "system" | "user" | "assistant";
  /** What it says. */
  content: string;
}

/** One call to a model. */
export interface GenerateRequest {
  /** The conversation so far, rules first. */
  messages: ChatMessage[];
  /** The JSON Schema the answer must match; a backend that can enforce it should */
  schema: object;
  /** The most the model may write */
  maxTokens: number;
  /** Cancels the call. */
  signal?: AbortSignal;
}

/** Anything that can turn messages into an answer: the answer's text (JSON, matching the schema). */
export interface ChatBackend {
  /**
   * Ask the model and give back its answer's text.
   *
   * @param request The messages, the schema and the limit.
   */
  generate(request: GenerateRequest): Promise<string>;
}
