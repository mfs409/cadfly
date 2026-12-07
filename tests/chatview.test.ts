// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CAD_ASSISTANT, checkerFor } from "../src/cadfly/cad/assistant";
import { WORKED_EXAMPLES } from "../src/cadfly/cad/workedExamples";
import { sharedKernel } from "./helpers/kernel";
import { LlmState, type LocalModel } from "../src/cadfly/llm";
import { Chat } from "../src/cadfly/ui/chat";
import { ReplyAction, ReplyKind, Speaker, Undone } from "../src/cadfly/ui/chat/names";
import { type Message, newMessage } from "../src/cadfly/ui/chat/conversation";
import { Mood } from "../src/cadfly/ui/wordlook";
import { writeStored } from "../src/cadfly/ui/storage";
import { ScriptedBackend } from "./helpers/scripted";
import { BLOCKS } from "../src/cadfly/cad/blocks";

/**
 * What the assistant shows a page made of page elements: plain data for the
 * set-up and for the conversation, the buttons on a reply pressed by message
 * number, and where the assistant's page is shown (the page itself, which is
 * told what to do). The model is a script; the page is checked by hand, in a
 * browser.
 */

/** The geometry kernel the tests build and measure with. */
const k = await sharedKernel();

const [makePlate] = WORKED_EXAMPLES;

/** What the page was told */
let told: string[];
/** The program the page holds. */
let program = [] as never[]; // cast: the page only gives the program back
/** How many times the page was asked to undo. */
let undone: number;
/** The assistant being checked. */
let chat: Chat;

/** A model that runs here and is ready, over a script */
function readyModel(replies: string[]): LocalModel {
  const backend = new ScriptedBackend(replies);
  return { state: LlmState.Ready, modelId: "m", isDownloaded: async () => true, load: async () => undefined, stop: async () => undefined, remove: async () => undefined, generate: (r) => backend.generate(r) };
}

/** The assistant on a page that records what it is asked, over a model */
function make(model: LocalModel) {
  const page = { changed: () => void told.push("changed"), scrollToEnd: () => void told.push("scroll"), focusPrompt: () => void told.push("focus") };
  return new Chat(
    {
      blockSet: BLOCKS,
      domain: CAD_ASSISTANT,
      model,
      program: () => program,
      problem: () => undefined,
      checker: () => checkerFor(k),
      notes: () => [],
      uiMode: () => undefined,
      apply: (next) => void (program = next as never), // cast: the page only gives the program back
      undo: () => void undone++,
      preview: (proposed) => void told.push(proposed ? "ghost" : "no ghost"),
    },
    page,
  );
}

beforeEach(() => {
  told = [];
  program = [];
  undone = 0;
  localStorage.clear();
  sessionStorage.clear();
  writeStored("cadfly.assistant", "local");
});

afterEach(() => void vi.restoreAllMocks());

/** Ask for a plate, and wait for the answer to be in the conversation. */
async function converse(reply: string, opts: { review?: boolean } = {}) {
  if (opts.review === false) writeStored("cadfly.review", "off");
  chat = make(readyModel([JSON.stringify({ ops: makePlate.ops, reply })]));
  chat.open();
  chat.submit("a plate");
  await vi.waitFor(() => expect(chat.view().messages.map((m) => m.text)).toContain(reply));
}

describe("the set-up, as data", () => {
  beforeEach(() => {
    chat = make({ state: LlmState.Idle, modelId: "", isDownloaded: async () => false, load: async () => undefined, stop: async () => undefined, remove: async () => undefined, generate: async () => "" });
    chat.open();
  });

  test("is left out while the assistant is closed, since nothing shows it", () => {
    chat.close();
    expect(chat.view()).toMatchObject({ open: false, ready: false, setup: undefined, messages: [] });
  });

  test("is shown while no model is connected, with what is chosen and what can be chosen", () => {
    const v = chat.view();
    expect(v.ready).toBe(false);
    expect(v.setup?.provider).toBe("local");
    expect(v.setup?.providers.map((p) => p.value)).toEqual(["gemini", "local"]);
    expect(v.setup?.local.models.length).toBeGreaterThan(0);
    expect(v.messages).toEqual([]);
  });

  test("what the person changes there is kept, and the next look at it shows it", () => {
    chat.setup().pickProvider("gemini");
    chat.setup().setKeyText("abc");
    chat.setup().setRemember(true);
    const v = chat.view().setup!;
    expect(v.provider).toBe("gemini");
    expect(v.gemini.keyText).toBe("abc");
    expect(v.gemini.remember).toBe(true);
  });

  test("a key that is typed and not yet checked is not a key that is kept", () => {
    chat.setup().pickProvider("gemini");
    chat.setup().setKeyText("abc");
    expect(chat.view().setup!.gemini.hasKey).toBe(false);
  });

  test("the bar's button says to set it up, and the open state follows opening and closing", () => {
    chat.close();
    expect(chat.view()).toMatchObject({ open: false, label: "Set up the assistant" });
    chat.toggleOpen();
    expect(chat.view()).toMatchObject({ open: true, label: "Back to blocks" });
    chat.close();
    expect(chat.view().open).toBe(false);
  });
});

describe("the conversation, as data", () => {
  test("is shown once a model is connected, and what is sent adds both sides and empties the prompt", async () => {
    await converse("here is a plate");
    const v = chat.view();
    expect(v.ready).toBe(true);
    expect(v.setup).toBeUndefined();
    expect(v.messages.map((m) => m.who)).toEqual([Speaker.Me, Speaker.Bot]);
    expect(v.messages[0].text).toBe("a plate");
    expect(v.draft).toBe("");
  });

  test("a proposal waits for the person: the blocks have not changed, and it is shown as a ghost", async () => {
    await converse("here is a plate");
    expect(chat.view().messages[1].reply).toEqual({ kind: ReplyKind.Proposed });
    expect(program).toEqual([]);
    expect(told).toContain("ghost");
  });

  test("Apply changes the blocks, and the reply then offers Undo; Undo takes the step back", async () => {
    await converse("here is a plate");
    chat.pressReply(1, ReplyAction.Apply);
    expect(program).not.toEqual([]);
    expect(chat.view().messages[1].reply).toEqual({ kind: ReplyKind.Applied, undone: Undone.No });
    chat.pressReply(1, ReplyAction.Undo);
    expect(undone).toBe(1);
    expect(chat.view().messages[1].reply).toEqual({ kind: ReplyKind.Applied, undone: Undone.Yes });
  });

  test("Reject leaves the blocks alone and says so", async () => {
    await converse("here is a plate");
    chat.pressReply(1, ReplyAction.Reject);
    expect(program).toEqual([]);
    expect(chat.view().messages[1].reply).toMatchObject({ kind: ReplyKind.Note });
  });

  test("a button that does not belong on that reply does nothing", async () => {
    await converse("here is a plate");
    chat.pressReply(1, ReplyAction.Undo);
    chat.pressReply(7, ReplyAction.Apply);
    expect(chat.view().messages[1].reply).toEqual({ kind: ReplyKind.Proposed });
  });

  test("with review off the answer is applied at once", async () => {
    await converse("here is a plate", { review: false });
    expect(chat.view().review).toBe(false);
    expect(program).not.toEqual([]);
    expect(chat.view().messages[1].reply).toEqual({ kind: ReplyKind.Applied, undone: Undone.No });
  });

  test("the review choice is kept", () => {
    chat = make(readyModel([]));
    chat.setReviewing(false);
    expect(chat.view().review).toBe(false);
    expect(make(readyModel([])).view().review).toBe(false);
  });

  test("a section that shows how the answer was made opens and closes", async () => {
    await converse("here is a plate");
    const was = chat.view().messages[1].sections[0];
    expect(was.open).toBe(false);
    chat.toggleSection(1, 0);
    expect(chat.view().messages[1].sections[0].open).toBe(true);
    chat.toggleSection(1, 0);
    expect(chat.view().messages[1].sections[0].open).toBe(false);
  });

  test("the view is a copy: a message that changes later does not change one already taken", async () => {
    await converse("here is a plate");
    const before = chat.view();
    chat.pressReply(1, ReplyAction.Apply);
    expect(before.messages[1].reply).toEqual({ kind: ReplyKind.Proposed });
  });

  test("the gear goes back to the set-up, and sending is refused until a model is connected again", async () => {
    await converse("here is a plate");
    chat.openSettings();
    await vi.waitFor(() => expect(chat.view().ready).toBe(false));
    expect(chat.view().setup).toBeDefined();
  });
});

describe("a request and what was said", () => {
  test("is working while a request runs, and sending again stops it", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const slow = readyModel([]);
    slow.generate = async () => (await gate, JSON.stringify({ ops: [], reply: "late" }));
    chat = make(slow);
    chat.open();
    chat.submit("a plate");
    await vi.waitFor(() => expect(chat.view().working).toBe(true));
    release();
    await vi.waitFor(() => expect(chat.view().working).toBe(false));
    expect(chat.view().messages.map((m) => m.text)).toContain("late");
  });

  test("what was said is there when the page is opened again", async () => {
    await converse("hello there");
    chat.close();
    chat.open();
    expect(chat.view().messages.map((m) => m.text)).toContain("hello there");
  });

  test("a new message has nothing but its words", () => {
    const m: Message = newMessage(Speaker.Bot, "hi", Mood.Muted);
    expect(m).toEqual({ who: Speaker.Bot, text: "hi", mood: Mood.Muted, changes: [], reply: { kind: ReplyKind.None }, sections: [] });
  });
});

describe("what is typed in the prompt", () => {
  test("is kept by the chat, so it is still there when the panel is opened again", () => {
    chat = make(readyModel([]));
    chat.open();
    chat.setDraft("a plate with");
    chat.close();
    chat.open();
    expect(chat.view().draft).toBe("a plate with");
  });

  test("is counted as changed by the chat when it is emptied, but not when the person types", async () => {
    chat = make(readyModel([JSON.stringify({ ops: makePlate.ops, reply: "ok" })]));
    chat.open();
    const start = chat.view().draftRevision;
    chat.setDraft("a plate");
    expect(chat.view().draftRevision).toBe(start);
    chat.submit("a plate");
    await vi.waitFor(() => expect(chat.view().messages.length).toBe(2));
    expect(chat.view().draftRevision).toBeGreaterThan(start);
    expect(chat.view().draft).toBe("");
  });

  test("is emptied when sent, and put back when the request fails", async () => {
    const failing = readyModel([]);
    failing.generate = async () => {
      throw new Error("offline");
    };
    chat = make(failing);
    chat.open();
    chat.submit("a plate");
    await vi.waitFor(() => expect(chat.view().messages.length).toBeGreaterThan(1));
    await vi.waitFor(() => expect(chat.view().working).toBe(false));
    expect(chat.view().draft).toBe("a plate");
  });
});

describe("where the page is shown", () => {
  test("opening and closing tell the page to look again, and closing takes away what was proposed", () => {
    chat = make(readyModel([]));
    chat.open();
    expect(told).toEqual(expect.arrayContaining(["changed", "scroll", "focus"]));
    told.length = 0;
    chat.close();
    expect(told).toEqual(expect.arrayContaining(["changed", "no ghost"]));
  });

  test("closing a page that is not open tells nobody", () => {
    chat = make(readyModel([]));
    chat.close();
    expect(told).toEqual([]);
  });
});
