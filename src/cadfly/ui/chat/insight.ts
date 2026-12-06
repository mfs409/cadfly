import type { AskResult } from "../../assistant/assistant";
import { withCommas } from "../numbers";
import type { Line, Section } from "./conversation";
import { LineStyle } from "./names";

/**
 * The sections under an assistant reply that show how the answer was made: what
 * the model was given, what it wrote back, and how each try was checked. They
 * are for learning how the assistant works, so they only read the result of a
 * request and change nothing. They are lines of words, which the page shows
 * when a section is opened.
 */

/** The lines of a block of text, each as the kind of line given */
const linesOf = (text: string, style: LineStyle): Line[] => text.split("\n").map((t) => ({ text: t, style }));

/**
 * How far the lines of block text that continue in a string are indented when
 * the answer is shown as JSON, so that they sit under the text they continue
 */
const CONTINUATION_INDENT = " ".repeat(10);

/**
 * What the model was given. A model has no memory of its own between requests:
 * everything it knows about the program, the rules and what to do comes in this
 * one block of text, and it has to fit in a fixed window.
 *
 * @param out The result of the request.
 */
export function promptSection(out: AskResult): Section {
  const { messages, tokens, window, trimmed } = out.prompt;
  const system = messages[0].content;
  const last = messages[messages.length - 1].content;
  const shown = out.prompt.examplesOffered - trimmed.examples;
  const turns = Math.max(0, (messages.length - 2) / 2 - shown);
  const lines: Line[] = [
    { text: `About ${withCommas(tokens)} of ${withCommas(window)} tokens (a token is a piece of a word), which is ${Math.round(Math.min(1, tokens / window) * 100)}% of the window. The reply needs room in the window too, so the rest is kept free.`, style: LineStyle.Note },
    { text: "1. The rules (the same every time)", style: LineStyle.Heading },
    ...linesOf(system, LineStyle.Code),
    { text: `2. ${shown} worked example${shown === 1 ? "" : "s"}${trimmed.examples ? ` (${trimmed.examples} left out to make room)` : ""}: a request, and the answer wanted`, style: LineStyle.Heading },
    ...linesOf(messages.slice(1, 1 + shown * 2).map((m) => `${m.role === "user" ? "REQUEST" : "ANSWER"}\n${m.content}`).join("\n\n"), LineStyle.Code),
  ];
  if (turns > 0) lines.push({ text: `3. ${turns} earlier turn${turns === 1 ? "" : "s"} of this conversation`, style: LineStyle.Heading }, ...linesOf(messages.slice(1 + shown * 2, -1).map((m) => `${m.role === "user" ? "YOU" : "AI"}: ${m.content}`).join("\n"), LineStyle.Code));
  lines.push({ text: `${turns > 0 ? 4 : 3}. Your program, as the model reads it, and your request`, style: LineStyle.Heading }, ...linesOf(last, LineStyle.Code));
  return { title: "What the AI saw", open: false, lines };
}

/**
 * Exactly what the model wrote back: text, which our code then reads. It is the
 * try that the blocks came from (the last one that could be used), and the
 * section says so when later tries were no use.
 *
 * @param out The result of the request.
 */
export function answerSection(out: AskResult): Section {
  const index = out.usedTry ?? out.tries.length - 1;
  const raw = out.tries[index]?.raw ?? "";
  let shown = raw;
  try {
    shown = JSON.stringify(JSON.parse(raw), null, 2).replace(/\\n/g, `\n${CONTINUATION_INDENT}`); // show the lines of block text as lines
  } catch {
    // not JSON: show it as it is
  }
  const lines: Line[] = [{ text: "This is all the model produces: text. Our program reads it, checks it, and only then changes the blocks.", style: LineStyle.Note }];
  if (out.usedTry !== undefined && out.usedTry < out.tries.length - 1) lines.push({ text: `This is try ${out.usedTry + 1}. A later try could not be used, so this is the one the blocks came from.`, style: LineStyle.Warning });
  return { title: "What the AI wrote", open: false, lines: [...lines, ...linesOf(shown, LineStyle.Code)] };
}

/**
 * The tries, if there was more than one or one went wrong: how the answer was
 * checked, and what the model was told.
 *
 * @param out The result of the request.
 * @returns The section, or undefined when there is nothing to say (one try that
 *          worked).
 */
export function triesSection(out: AskResult): Section | undefined {
  if (out.tries.length === 0 || (out.tries.length === 1 && !out.tries[0].problem)) return undefined;
  const lines: Line[] = [{ text: "A model can write something that looks right and is not. So every answer is checked, and if it breaks a rule the model is told what was wrong and tries again.", style: LineStyle.Note }];
  out.tries.forEach((t, i) => {
    lines.push({ text: `Try ${i + 1}${t.problem ? ": it did not work" : ": it worked"}`, style: LineStyle.Heading }, ...linesOf(t.raw, LineStyle.Code));
    if (t.problem) lines.push({ text: `What was wrong (${{ answer: "the answer could not be read", ops: "an edit could not be made", run: "the blocks it made failed to run" }[t.problem.kind]}): ${t.problem.message}`, style: LineStyle.Warning });
    if (t.feedback) lines.push({ text: "What the model was told, so it could try again", style: LineStyle.Heading }, ...linesOf(t.feedback, LineStyle.Warning));
  });
  return { title: `Its tries (${out.tries.length})`, open: false, lines };
}

/**
 * All the sections for an answer: what the AI saw, what it wrote, and its tries
 * when there is something to say about them.
 *
 * @param out The result of the request.
 */
export function insightSections(out: AskResult): Section[] {
  const tries = triesSection(out);
  return [promptSection(out), answerSection(out), ...(tries ? [tries] : [])];
}
