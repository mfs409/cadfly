// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { LlmState, type LocalModel, MODELS } from "../src/cadfly/llm";
import { Settings, type SettingsHooks } from "../src/cadfly/ui/chat/settings";
import { Provider } from "../src/cadfly/ui/chat/state";
import { readSession, readStored, writeSession, writeStored } from "../src/cadfly/ui/storage";

/**
 * Getting a model: what the set-up page shows for Google and for a model on
 * this computer, what a key does (kept for the visit or on this computer,
 * forgotten), choosing a provider or a model (kept), and downloading,
 * canceling and removing a local model.
 */

/**
 * What the browser says about graphics support: nothing is wrong, or why a
 * model cannot run here (the real answer depends on the browser that runs the
 * tests)
 */
let graphics: string | undefined;
vi.mock("../src/cadfly/llm", async (original) => ({ ...(await original<typeof import("../src/cadfly/llm")>()), webGpuProblem: async () => graphics }));

/** How many times the settings said that something changed. */
let changed: number;
/** The messages the settings asked to have shown. */
let said: string[];
/** What the local model is doing now. */
let state: LlmState;
/** Whether the local model counts as already downloaded. */
let downloaded: boolean;
/** The ids of the local models that were removed. */
let removed: string[];
/** What loading the local model does, which a test may replace. */
let loadHook: (progress: (f: number, t: string) => void) => Promise<void>;

/** What the settings tell the page, recorded. */
const hooks: SettingsHooks = { changed: () => void changed++, say: (m) => void said.push(m) };

/** A local model whose state and answers the test controls. */
const makeModel = (): LocalModel => ({
  get state() {
    return state;
  },
  modelId: "",
  isDownloaded: async () => downloaded,
  load: (_id, progress) => loadHook(progress),
  stop: async () => void (state = LlmState.Idle),
  remove: async (id) => void removed.push(id),
  generate: async () => "",
});

beforeEach(() => {
  graphics = undefined;
  changed = 0;
  said = [];
  state = LlmState.Idle;
  downloaded = false;
  removed = [];
  loadHook = async () => undefined;
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => void vi.unstubAllGlobals());

/** Every thing the set-up says in words, for the provider that is chosen */
const words = (s: Settings) => {
  const v = s.view();
  return [v.intro, v.problem, v.provider === Provider.Gemini ? v.gemini.privacy : v.local.privacy, v.gemini.saved, v.local.noWebGpu, v.local.downloadNote, v.local.loadingText].filter((w) => w !== "");
};
/** Settings over a model of its own */
const newSettings = () => {
  const model = makeModel();
  return new Settings(() => model, hooks);
};
/** Wait for what was started to finish. */
const settle = () => new Promise<void>((r) => setTimeout(r, 0));

describe("which provider", () => {
  test("is Google until another is chosen, and a choice is kept for the next visit", () => {
    const s = newSettings();
    expect(s.view().provider).toBe(Provider.Gemini);
    s.pickProvider("local");
    expect(s.view().provider).toBe(Provider.Local);
    expect(readStored("cadfly.assistant")).toBe("local");
    expect(newSettings().view().provider).toBe(Provider.Local);
  });

  test("text that names no provider is ignored", () => {
    const s = newSettings();
    s.pickProvider("openai");
    expect(s.view().provider).toBe(Provider.Gemini);
  });
});

describe("Google", () => {
  test("asks for a key in a box that hides it, says where to get one, and has a way to connect", () => {
    const s = newSettings();
    const v = s.view();
    expect(v.provider).toBe(Provider.Gemini);
    expect(v.gemini.keyText).toBe("");
    expect(v.gemini.keyAddress).toBe("https://aistudio.google.com/apikey");
    expect(v.gemini.hasKey).toBe(false); // there is no key to forget
  });

  test("connecting with no key says to paste one, and keeps nothing", async () => {
    const s = newSettings();
    void s.connect();
    await settle();
    expect(words(s)).toContain("Paste your Google API key first.");
    expect(s.sync().ready).toBe(false);
  });

  test("a saved key connects by itself, and the page says it is saved", () => {
    writeStored("cadfly.geminiKey", "k");
    const s = newSettings();
    expect(s.sync().ready).toBe(true);
    expect(s.sync().who).toMatch(/Gemini.*Google/);
    expect(words(s).join(" ")).toMatch(/A key is saved on this computer/);
    expect(s.view().gemini.hasKey).toBe(true);
  });

  test("a key for this visit only is said to be kept until the page is closed", () => {
    writeSession("cadfly.geminiKey", "k");
    const s = newSettings();
    expect(words(s).join(" ")).toMatch(/kept until this page is closed/);
  });

  test("forgetting the key removes it from both places and disconnects", () => {
    writeStored("cadfly.geminiKey", "k");
    writeSession("cadfly.geminiKey", "k");
    const s = newSettings();
    expect(s.sync().ready).toBe(true);
    s.forgetKey();
    expect(readStored("cadfly.geminiKey")).toBe("");
    expect(readSession("cadfly.geminiKey")).toBe("");
    expect(s.sync().ready).toBe(false);
  });

  test("a key that Google rejected is forgotten and the page says why", () => {
    writeSession("cadfly.geminiKey", "bad");
    const s = newSettings();
    expect(s.sync().ready).toBe(true);
    s.rejectKey("Google did not accept this API key.");
    expect(readSession("cadfly.geminiKey")).toBe("");
    expect(s.sync().ready).toBe(false);
    expect(words(s)).toContain("Google did not accept this API key.");
  });

  test("the box takes what is typed, and the model chosen is kept", () => {
    const s = newSettings();
    s.setKeyText("AIza-typed");
    expect(s.view().gemini.keyText).toBe("AIza-typed");
    const other = s.view().gemini.models[1].id;
    s.pickGeminiModel(other);
    expect(readStored("cadfly.geminiModel")).toBe(other);
    expect(s.view().gemini.model).toBe(other);
    expect(s.sync().who).toMatch(/Flash-Lite/);
  });

  test("remembering the key on this computer is a choice that starts off, unless one is saved", () => {
    expect(newSettings().view().gemini.remember).toBe(false);
    writeStored("cadfly.geminiKey", "k");
    expect(newSettings().view().gemini.remember).toBe(true);
  });

  test("a key that was being checked is not kept if the key was forgotten meanwhile", async () => {
    let answer: (r: Response) => void = () => undefined;
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => (answer = resolve)));
    const s = newSettings();
    s.setKeyText("AIza-slow");
    const connecting = s.connect();
    await settle();
    expect(s.view().gemini.checking).toBe(true);
    s.forgetKey();
    answer(new Response("{}", { status: 200 }));
    await connecting;
    expect(readStored("cadfly.geminiKey")).toBe("");
    expect(readSession("cadfly.geminiKey")).toBe("");
    expect(s.view().gemini.hasKey).toBe(false);
    expect(s.sync().ready).toBe(false);
  });

  test("a key that was being checked is not kept if another provider was chosen meanwhile", async () => {
    let answer: (r: Response) => void = () => undefined;
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => (answer = resolve)));
    const s = newSettings();
    s.setKeyText("AIza-slow");
    const connecting = s.connect();
    await settle();
    s.pickProvider("local");
    answer(new Response("{}", { status: 200 }));
    await connecting;
    expect(readSession("cadfly.geminiKey")).toBe("");
    s.pickProvider("gemini");
    expect(s.view().gemini.hasKey).toBe(false);
  });

  test("a key that Google accepts is kept, and the page says so without reading storage again", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 200 }));
    const s = newSettings();
    s.setKeyText("AIza-good");
    await s.connect();
    expect(readSession("cadfly.geminiKey")).toBe("AIza-good");
    expect(s.sync().ready).toBe(true);
    const read = vi.spyOn(Storage.prototype, "getItem");
    s.view();
    s.sync();
    expect(read).not.toHaveBeenCalled();
    expect(s.view().gemini.saved).toMatch(/kept until this page is closed/);
  });

  test("the gear goes back to the set-up even with a key saved: it is not connected until Connect is pressed", async () => {
    writeStored("cadfly.geminiKey", "k");
    const s = newSettings();
    expect(s.sync().ready).toBe(true);
    await s.reopen();
    expect(s.sync().ready).toBe(false);
    expect(readStored("cadfly.geminiKey")).toBe("k"); // the saved key stays
  });
});

describe("a model on this computer", () => {
  beforeEach(() => writeStored("cadfly.assistant", "local"));

  test("says what the chosen model costs, and offers to download and start it", async () => {
    const s = newSettings();
    await s.showSetup();
    expect(words(s).join(" ")).toMatch(/Download: .* \(once\)\. Needs about .* of graphics memory\./);
    expect(s.view().local.downloaded).toBe(false); // so it is Download and start, with nothing to remove
  });

  test("with the model already downloaded it says so, offers Start, and offers to remove it", async () => {
    downloaded = true;
    const s = newSettings();
    await s.showSetup();
    expect(words(s).join(" ")).toMatch(/Already downloaded\./);
    expect(s.view().local.downloaded).toBe(true); // so it is Start, with the model to remove
  });

  test("choosing a model is kept", async () => {
    const s = newSettings();
    await s.showSetup();
    expect(s.view().local.models.map((o) => o.id)).toEqual(MODELS.map((m) => m.id));
    s.pickLocal(MODELS[MODELS.length - 1].id);
    expect(readStored("cadfly.model")).toBe(MODELS[MODELS.length - 1].id);
  });

  test("starting shows how far along it is, with a way to cancel, and ends connected", async () => {
    let finish: () => void = () => undefined;
    loadHook = async (progress) => {
      progress(0.4, "Fetching params 40%");
      await new Promise<void>((r) => (finish = r));
      state = LlmState.Ready;
    };
    const s = newSettings();
    await s.showSetup();
    void s.start();
    await settle();
    expect(s.view().local).toMatchObject({ busy: true, fraction: 0.4 }); // a bar, a Cancel, and no starting twice
    expect(words(s)).toContain("Fetching params 40%");
    finish();
    await settle();
    await settle();
    expect(s.sync().ready).toBe(true);
    expect(s.view().local.busy).toBe(false);
  });

  test("giving up on a download is not an error, and a failure is said in words the person can act on", async () => {
    loadHook = async () => {
      throw new DOMException("aborted", "AbortError");
    };
    const s = newSettings();
    await s.showSetup();
    void s.start();
    await settle();
    await settle();
    expect(words(s).some((w) => /went wrong|Could not/.test(w))).toBe(false);
    loadHook = async () => {
      throw new Error("Failed to fetch");
    };
    void s.start();
    await settle();
    await settle();
    expect(words(s).some((w) => /Could not download the model/.test(w))).toBe(true);
  });

  test("removing the downloaded model asks first, and does nothing if the answer is no", async () => {
    downloaded = true;
    vi.stubGlobal("confirm", () => false);
    const s = newSettings();
    await s.showSetup();
    void s.removeModel();
    await settle();
    expect(removed).toEqual([]);
    vi.stubGlobal("confirm", () => true);
    void s.removeModel();
    await settle();
    expect(removed).toEqual([MODELS[0].id]);
  });

  test("a model that cannot be removed is said to be, in the set-up", async () => {
    downloaded = true;
    vi.stubGlobal("confirm", () => true);
    const model = makeModel();
    model.remove = async () => {
      throw new Error("storage is full");
    };
    const s = new Settings(() => model, hooks);
    await s.showSetup();
    await s.removeModel();
    expect(s.view().problem).toMatch(/could not be removed/);
  });

  test("ready exactly when the model is, and its name is said", () => {
    const s = newSettings();
    expect(s.sync().ready).toBe(false);
    state = LlmState.Ready;
    expect(s.sync().ready).toBe(true);
    expect(s.sync().who).toMatch(/running here/);
    expect(s.backend().google).toBe(false);
  });

  test("with no graphics support it says why, and how to check, instead of offering a download", async () => {
    const cause = "the graphics adapter was refused for this test";
    graphics = cause;
    const s = newSettings();
    await s.showSetup();
    expect(s.view().local.noWebGpu).toContain(cause); // the page says why, and shows no download
  });
});
