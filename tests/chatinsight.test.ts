import { describe, expect, test } from "vitest";
import type { AskResult, Try } from "../src/cadfly/assistant/assistant";
import { answerSection, insightSections, promptSection, triesSection } from "../src/cadfly/ui/chat/insight";
import { LineStyle } from "../src/cadfly/ui/chat/names";

/**
 * The sections under an assistant reply that show how the answer was made.
 * The results are written by hand, so every expected line comes from what was
 * put in.
 */

/** A request's result with the messages, tries and sizes given. */
function result(over: { tries: Try[]; usedTry?: number; messages?: AskResult["prompt"]["messages"]; trimmedExamples?: number }): AskResult {
  const messages = over.messages ?? [
    { role: "system", content: "RULES-TEXT" },
    { role: "user", content: "EXAMPLE-ASK" },
    { role: "assistant", content: "EXAMPLE-REPLY" },
    { role: "user", content: "EARLIER-ASK" },
    { role: "assistant", content: "EARLIER-REPLY" },
    { role: "user", content: "PROGRAM-AND-ASK" },
  ] as const;
  return {
    program: [],
    reply: "",
    changeLog: [],
    ops: [],
    ok: true,
    attempts: over.tries.length,
    history: [],
    prompt: { messages: [...messages], tokens: 6000, window: 12000, trimmed: { examples: over.trimmedExamples ?? 1, turns: 0, terseBlocks: 0 }, examplesOffered: 2 },
    tries: over.tries,
    usedTry: over.usedTry,
  };
}

/** All the words of a section, one string, for looking things up in. */
const words = (lines: { text: string }[]) => lines.map((l) => l.text).join("\n");

describe("what the AI saw", () => {
  const section = promptSection(result({ tries: [{ raw: "{}" }] }));

  test("it is closed until it is opened, and has everything the model was given", () => {
    expect(section.open).toBe(false);
    const all = words(section.lines);
    for (const given of ["RULES-TEXT", "EXAMPLE-ASK", "EXAMPLE-REPLY", "EARLIER-ASK", "EARLIER-REPLY", "PROGRAM-AND-ASK"]) expect(all, given).toContain(given);
  });

  test("it says how full the window is, with the sizes as numbers a person can read", () => {
    const note = section.lines.find((l) => l.style === LineStyle.Note)!;
    expect(note.text).toContain("6,000");
    expect(note.text).toContain("12,000");
    expect(note.text).toContain("50%");
  });

  test("the rules, the examples, the earlier turns and the last message each come under a heading, in that order", () => {
    const headings = section.lines.filter((l) => l.style === LineStyle.Heading).map((l) => l.text);
    expect(headings).toHaveLength(4);
    const at = (needle: string) => section.lines.findIndex((l) => l.text.includes(needle));
    expect(at("RULES-TEXT")).toBeLessThan(at("EXAMPLE-ASK"));
    expect(at("EXAMPLE-ASK")).toBeLessThan(at("EARLIER-ASK"));
    expect(at("EARLIER-ASK")).toBeLessThan(at("PROGRAM-AND-ASK"));
  });

  test("with no earlier turns the earlier-turns heading is left out", () => {
    const messages = [
      { role: "system", content: "RULES-TEXT" },
      { role: "user", content: "EXAMPLE-ASK" },
      { role: "assistant", content: "EXAMPLE-REPLY" },
      { role: "user", content: "PROGRAM-AND-ASK" },
    ] as const;
    const bare = promptSection(result({ tries: [{ raw: "{}" }], messages: [...messages] }));
    expect(bare.lines.filter((l) => l.style === LineStyle.Heading)).toHaveLength(3);
    expect(words(bare.lines)).not.toContain("EARLIER");
  });

  test("a prompt that is bigger than the window is shown as full, not over", () => {
    const over = result({ tries: [{ raw: "{}" }] });
    over.prompt.tokens = 30000;
    expect(promptSection(over).lines.find((l) => l.style === LineStyle.Note)!.text).toContain("100%");
  });
});

describe("what the AI wrote", () => {
  test("a JSON answer is shown spread over lines, and each block text line sits on a line of its own", () => {
    const raw = JSON.stringify({ reply: "done", blocks: "box\nsphere" });
    const section = answerSection(result({ tries: [{ raw }], usedTry: 0 }));
    const code = section.lines.filter((l) => l.style === LineStyle.Code).map((l) => l.text);
    expect(code.length).toBeGreaterThan(3);
    expect(code.some((t) => t.includes('"reply"') && t.includes("done"))).toBe(true);
    expect(code.some((t) => t.trim() === 'sphere"')).toBe(true);
  });

  test("an answer that is not JSON is shown as it was written", () => {
    const section = answerSection(result({ tries: [{ raw: "not json\nat all" }], usedTry: 0 }));
    expect(section.lines.filter((l) => l.style === LineStyle.Code).map((l) => l.text)).toEqual(["not json", "at all"]);
  });

  test("it shows the try the blocks came from, and warns when later tries were no use", () => {
    const tries: Try[] = [{ raw: "FIRST" }, { raw: "SECOND", problem: { kind: "answer", message: "bad" } }];
    const section = answerSection(result({ tries, usedTry: 0 }));
    const all = words(section.lines);
    expect(all).toContain("FIRST");
    expect(all).not.toContain("SECOND");
    expect(section.lines.some((l) => l.style === LineStyle.Warning)).toBe(true);
    const last = answerSection(result({ tries, usedTry: 1 }));
    expect(words(last.lines)).toContain("SECOND");
    expect(last.lines.some((l) => l.style === LineStyle.Warning)).toBe(false);
  });

  test("when no try could be used it shows the last one", () => {
    const section = answerSection(result({ tries: [{ raw: "ONE" }, { raw: "TWO" }] }));
    expect(words(section.lines)).toContain("TWO");
  });
});

describe("its tries", () => {
  test("there is nothing to say about one try that worked, or about no tries", () => {
    expect(triesSection(result({ tries: [{ raw: "{}" }] }))).toBeUndefined();
    expect(triesSection(result({ tries: [] }))).toBeUndefined();
  });

  test("one try that went wrong is shown, with what was wrong and what the model was told", () => {
    const section = triesSection(result({ tries: [{ raw: "BROKEN", problem: { kind: "ops", message: "no such block" }, feedback: "FIX-IT" }] }))!;
    expect(section.title).toContain("1");
    const all = words(section.lines);
    expect(all).toContain("BROKEN");
    expect(all).toContain("no such block");
    expect(all).toContain("FIX-IT");
    expect(section.lines.filter((l) => l.style === LineStyle.Warning).length).toBeGreaterThanOrEqual(2);
  });

  test("several tries are each shown in order, and the section counts them", () => {
    const section = triesSection(result({ tries: [{ raw: "ALPHA", problem: { kind: "run", message: "m" } }, { raw: "BETA" }] }))!;
    expect(section.title).toContain("2");
    const all = words(section.lines);
    expect(all.indexOf("ALPHA")).toBeLessThan(all.indexOf("BETA"));
    expect(section.open).toBe(false);
  });

  test("each kind of problem is told apart in words", () => {
    const said = (kind: "answer" | "ops" | "run") => words(triesSection(result({ tries: [{ raw: "x", problem: { kind, message: "MSG" } }] }))!.lines.filter((l) => l.style === LineStyle.Warning));
    expect(new Set([said("answer"), said("ops"), said("run")]).size).toBe(3);
  });
});

describe("all the sections", () => {
  test("a clean answer has what the AI saw and wrote, and a troubled one has its tries too", () => {
    expect(insightSections(result({ tries: [{ raw: "{}" }], usedTry: 0 })).map((s) => s.title)).toHaveLength(2);
    const troubled = insightSections(result({ tries: [{ raw: "a", problem: { kind: "answer", message: "m" } }, { raw: "b" }], usedTry: 1 }));
    expect(troubled).toHaveLength(3);
    expect(new Set(troubled.map((s) => s.title)).size).toBe(3);
  });
});
