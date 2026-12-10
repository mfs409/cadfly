import { beforeEach, describe, expect, test } from "vitest";
import { CAD_ASSISTANT, checkerFor } from "../src/cadfly/cad/assistant";
import { WORKED_EXAMPLES } from "../src/cadfly/cad/workedExamples";
import { sharedKernel } from "./helpers/kernel";
import type { Program } from "blockspression/src/language/types";
import { ReplyKind, Speaker, Undone } from "../src/cadfly/ui/chat/names";
import { Conversation, type Message } from "../src/cadfly/ui/chat/conversation";
import type { ChatHost } from "../src/cadfly/ui/chat/host";
import { type RequestParts, sendMessage, stopRequest } from "../src/cadfly/ui/chat/request";
import { type ChatState, RequestKind, isWorking, newChatState } from "../src/cadfly/ui/chat/state";
import { Mood } from "../src/cadfly/ui/wordlook";
import { ScriptedBackend } from "./helpers/scripted";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * Asking the model and showing what comes back: the messages that are added,
 * what a reply offers (Apply and Reject when answers are reviewed, Undo when
 * they are not), what is forgotten, and what happens when the request fails, is
 * stopped, or is for blocks that changed. The model is a script; the checking
 * of what it proposes is the real one.
 */

/** The geometry kernel the tests build and measure with. */
const k = await sharedKernel();

/** A model's reply as text: these operations and this message. */
// cast: a model's reply as text, with ops of any shape (some tests give it ones that are wrong)
const say = (ops: unknown[], reply = "done") => JSON.stringify({ ops, reply });
const [makePlate] = WORKED_EXAMPLES;

/** The program the host holds, which an applied reply replaces. */
let program: Program;
/** The programs the host was asked to apply, in order. */
let applied: Program[];
/** How many times the host was asked to undo. */
let undone: number;
/** The state of the chat that the request works on. */
let state: ChatState;
/** The conversation the request adds messages to. */
let conversation: Conversation;
/** How many times the conversation said it changed. */
let changes: number;
/** The text in the prompt box. */
let draft: string;
/** Whether replies are held for Apply or Reject. */
let review: boolean;
/** The reasons the settings were told that a key was no good. */
let keyRejected: string[];
/**
 * What the host was told to show faint in the 3D view, in order: a program, or
 * undefined for none
 */
let previews: (Program | undefined)[];

/**
 * What a request works with, over a script. `blocks` makes the checker ready or
 * not.
 */
function setup(replies: (string | (() => string))[], opts: { ready?: boolean } = {}) {
  const backend = new ScriptedBackend(replies);
  const host: ChatHost = {
    blockSet: BLOCKS,
    domain: CAD_ASSISTANT,
    model: {} as never, // cast: the request never touches the local model
    program: () => program,
    problem: () => undefined,
    checker: () => (opts.ready === false ? undefined : checkerFor(k)),
    notes: () => [],
    uiMode: () => undefined,
    apply: (next) => {
      applied.push(next);
      program = next;
    },
    undo: () => void undone++,
    preview: (proposed) => void previews.push(proposed),
  };
  const parts: RequestParts = {
    host,
    state,
    conversation,
    settings: { backend: () => ({ backend, google: false }), rejectKey: (why) => void keyRejected.push(why) },
    draft: () => draft,
    setDraft: (text) => void (draft = text),
    review: () => review,
    refreshView: () => undefined,
  };
  return { parts, backend };
}

beforeEach(() => {
  program = [];
  applied = [];
  undone = 0;
  state = newChatState();
  changes = 0;
  conversation = new Conversation(() => void changes++);
  draft = "";
  review = true;
  keyRejected = [];
  previews = [];
});

/** The newest message in the conversation. */
const last = (): Message => conversation.messages.at(-1)!;
/** Every message as "who: text", in order. */
const texts = () => conversation.messages.map((m) => `${m.who}: ${m.text}`);

describe("sending what is typed", () => {
  test("adds what was said and the reply, empties what was typed, and keeps the exchange for the model", async () => {
    const { parts } = setup([say(makePlate.ops, makePlate.reply)]);
    draft = "  a plate with four holes ";
    await sendMessage(parts);
    expect(texts()).toEqual(["me: a plate with four holes", `bot: ${makePlate.reply}`]);
    expect(draft).toBe("");
    expect(state.history.length).toBeGreaterThan(0);
    expect(isWorking(state)).toBe(false);
  });

  test("while it works, there is a Thinking... message and the request can be stopped", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { parts } = setup([() => say([])]);
    const real = parts.settings.backend().backend;
    parts.settings = { ...parts.settings, backend: () => ({ backend: { generate: async (r) => (await gate, real.generate(r)) }, google: false }) };
    draft = "a plate";
    const running = sendMessage(parts);
    expect(texts()).toEqual(["me: a plate", "bot: Thinking..."]);
    expect(last().mood).toBe(Mood.Muted);
    expect(isWorking(state)).toBe(true);
    release();
    await running;
    expect(texts()).not.toContain("bot: Thinking...");
  });

  test("does nothing with nothing typed, or while a request is running", async () => {
    const { parts, backend } = setup([say([])]);
    draft = "   ";
    await sendMessage(parts);
    expect(conversation.messages).toEqual([]);
    state.request = { kind: RequestKind.Working, abort: new AbortController() };
    draft = "a plate";
    await sendMessage(parts);
    expect(conversation.messages).toEqual([]);
    expect(backend.calls).toHaveLength(0);
    expect(draft).toBe("a plate");
  });

  test("says the 3D engine is still loading, and keeps what was typed", async () => {
    const { parts } = setup([say([])], { ready: false });
    draft = "a plate";
    await sendMessage(parts);
    expect(texts()).toEqual(["bot: The 3D engine is still loading. Try again in a moment."]);
    expect(last().mood).toBe(Mood.Muted);
    expect(draft).toBe("a plate");
  });

  test("tells whoever draws the page as the conversation changes", async () => {
    const { parts } = setup([say([])]);
    draft = "a plate";
    await sendMessage(parts);
    expect(changes).toBeGreaterThan(2);
  });
});

describe("showing a proposal in the 3D view", () => {
  const propose = async () => {
    const { parts } = setup([say(makePlate.ops, makePlate.reply), say([], "nothing more")]);
    draft = "a plate";
    await sendMessage(parts);
    return parts;
  };

  test("a proposal that waits to be applied is shown, and it is what Apply would make", async () => {
    await propose();
    const shown = previews.at(-1);
    expect(shown).toBeDefined();
    (last().reply as { apply(): void }).apply();
    expect(applied[0]).toBe(shown);
  });

  test("applying it takes the ghost away before the blocks change", async () => {
    await propose();
    (last().reply as { apply(): void }).apply();
    expect(previews.at(-1)).toBeUndefined();
  });

  test("rejecting it takes the ghost away", async () => {
    await propose();
    (last().reply as { reject(): void }).reject();
    expect(previews.at(-1)).toBeUndefined();
  });

  test("a proposal for blocks that changed since is not applied, and its ghost goes", async () => {
    await propose();
    program = [...program];
    (last().reply as { apply(): void }).apply();
    expect(previews.at(-1)).toBeUndefined();
  });

  test("asking again takes the ghost of the unanswered proposal away", async () => {
    const parts = await propose();
    draft = "and more";
    await sendMessage(parts);
    expect(previews.some((p) => p !== undefined)).toBe(true);
    expect(previews.at(-1)).toBeUndefined();
  });

  test("an answer that is applied at once is never shown as a ghost", async () => {
    review = false;
    const { parts } = setup([say(makePlate.ops, makePlate.reply)]);
    draft = "a plate";
    await sendMessage(parts);
    expect(previews.every((p) => p === undefined)).toBe(true);
  });
});

describe("a reply that changes the blocks, when answers are reviewed", () => {
  test("lists the changes and offers Apply and Reject, and the blocks have not changed", async () => {
    const { parts } = setup([say(makePlate.ops, makePlate.reply)]);
    draft = "a plate";
    await sendMessage(parts);
    expect(last().changes).toEqual(['added extrude "plate"']);
    expect(last().reply.kind).toBe(ReplyKind.Proposed);
    expect(applied).toEqual([]);
  });

  test("Apply makes the change as one step, and offers Undo", async () => {
    const { parts } = setup([say(makePlate.ops, makePlate.reply)]);
    draft = "a plate";
    await sendMessage(parts);
    const reply = last().reply;
    if (reply.kind !== ReplyKind.Proposed) throw new Error("not a proposal");
    reply.apply();
    expect(applied).toHaveLength(1);
    expect(last().reply).toMatchObject({ kind: ReplyKind.Applied, undone: Undone.No });
  });

  test("Undo takes the change back when the blocks are still as it made them, and says it did", async () => {
    const { parts } = setup([say(makePlate.ops, makePlate.reply)]);
    draft = "a plate";
    await sendMessage(parts);
    if (last().reply.kind !== ReplyKind.Proposed) throw new Error("not a proposal");
    (last().reply as { apply(): void }).apply();
    const reply = last().reply as Extract<Message["reply"], { kind: ReplyKind.Applied }>;
    reply.undo();
    expect(undone).toBe(1);
    expect(reply.undone).toBe("yes");
  });

  test("Undo refuses when the blocks have changed since, so that it does not take back something else", async () => {
    const { parts } = setup([say(makePlate.ops, makePlate.reply)]);
    draft = "a plate";
    await sendMessage(parts);
    (last().reply as { apply(): void }).apply();
    program = [...program]; // the person changed the blocks
    const reply = last().reply as Extract<Message["reply"], { kind: ReplyKind.Applied }>;
    reply.undo();
    expect(undone).toBe(0);
    expect(reply.undone).toBe("changed");
  });

  test("Reject leaves the blocks alone, says so, and forgets the exchange so the model is not shown what never happened", async () => {
    const { parts } = setup([say(makePlate.ops, makePlate.reply)]);
    draft = "a plate";
    await sendMessage(parts);
    expect(state.history.length).toBeGreaterThan(0);
    (last().reply as { reject(): void }).reject();
    expect(last().reply).toEqual({ kind: "note", text: "Rejected. Nothing changed." });
    expect(applied).toEqual([]);
    expect(state.history).toEqual([]);
  });

  test("an answer for blocks that have changed since is not applied, and is forgotten", async () => {
    const { parts } = setup([say(makePlate.ops, makePlate.reply)]);
    draft = "a plate";
    await sendMessage(parts);
    program = [...program]; // changed while the person read it
    (last().reply as { apply(): void }).apply();
    expect(applied).toEqual([]);
    expect(last().reply).toMatchObject({ kind: "note", text: expect.stringMatching(/blocks changed/) });
    expect(state.history).toEqual([]);
  });
});

describe("a reply that changes the blocks, when answers are not reviewed", () => {
  test("is applied at once, and offers Undo", async () => {
    review = false;
    const { parts } = setup([say(makePlate.ops, makePlate.reply)]);
    draft = "a plate";
    await sendMessage(parts);
    expect(applied).toHaveLength(1);
    expect(last().reply).toMatchObject({ kind: ReplyKind.Applied, undone: Undone.No });
  });
});

describe("a reply that changes nothing, and one that did not work", () => {
  test("a reply that changed nothing has no buttons, and is said plainly", async () => {
    const { parts } = setup([say([], "nothing to change")]);
    draft = "hello";
    await sendMessage(parts);
    expect(last()).toMatchObject({ text: "nothing to change", mood: Mood.Normal, reply: { kind: ReplyKind.None }, changes: [] });
  });

  test("an answer the model could not get right is said as an error, and what was typed is put back", async () => {
    const { parts } = setup(["nonsense", "nonsense", "nonsense", "nonsense"]);
    draft = "a plate";
    await sendMessage(parts);
    expect(last().mood).toBe(Mood.Error);
    expect(draft).toBe("a plate");
  });

  test("something typed meanwhile is not written over when the text is put back", async () => {
    const { parts } = setup(["nonsense", "nonsense", "nonsense", "nonsense"]);
    parts.settings = {
      ...parts.settings,
      backend: () => ({
        backend: {
          generate: async () => {
            draft = "something else"; // typed while it worked
            return "nonsense";
          },
        },
        google: false,
      }),
    };
    draft = "a plate";
    await sendMessage(parts);
    expect(draft).toBe("something else");
  });

  test("a request that fails says what went wrong in words the person can act on, and puts the text back", async () => {
    const { parts } = setup([]);
    draft = "a plate";
    await sendMessage(parts);
    expect(last().mood).toBe(Mood.Error);
    expect(last().text).toMatch(/Something went wrong/);
    expect(draft).toBe("a plate");
    expect(isWorking(state)).toBe(false);
  });

  test("a failure while the request is being prepared leaves the chat ready to ask again", async () => {
    const { parts } = setup([say([])]);
    draft = "make a plate";
    parts.host.program = () => {
      throw new Error("the blocks could not be read");
    };
    await sendMessage(parts);
    expect(isWorking(state)).toBe(false);
    expect(last().who).toBe(Speaker.Bot);
    expect(draft).toBe("make a plate");
  });

  test("a request that is stopped says so quietly, and puts the text back", async () => {
    const { parts } = setup([]);
    parts.settings = {
      ...parts.settings,
      backend: () => ({
        backend: {
          generate: async (r) => {
            stopRequest(state);
            if (r.signal?.aborted) throw new DOMException("aborted", "AbortError");
            return say([]);
          },
        },
        google: false,
      }),
    };
    draft = "a plate";
    await sendMessage(parts);
    expect(last()).toMatchObject({ text: "Stopped.", mood: Mood.Muted });
    expect(draft).toBe("a plate");
  });
});

describe("how the answer was made", () => {
  test("a reply has sections for what the AI saw and what it wrote, closed, with lines in them", async () => {
    const { parts } = setup([say(makePlate.ops, makePlate.reply)]);
    draft = "a plate";
    await sendMessage(parts);
    expect(last().sections.map((s) => s.title)).toEqual(["What the AI saw", "What the AI wrote"]);
    for (const s of last().sections) {
      expect(s.open).toBe(false);
      expect(s.lines.length).toBeGreaterThan(3);
    }
  });

  test("a section for the tries comes only when there was more than one or one went wrong", async () => {
    const { parts } = setup([say([{ op: "delete", block: "zz" }]), say(makePlate.ops, makePlate.reply)]);
    draft = "a plate";
    await sendMessage(parts);
    expect(last().sections.map((s) => s.title)).toContain("Its tries (2)");
    expect(last().sections.find((s) => s.title.startsWith("Its tries"))!.lines.some((l) => l.style === "warning")).toBe(true);
  });
});
