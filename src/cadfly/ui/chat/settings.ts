import type { ChatBackend } from "../../assistant/backend";
import { GEMINI_DEFAULT_MODEL, GeminiBackend } from "../../assistant/gemini";
import { LlmState, type LocalModel, MODELS, webGpuProblem } from "../../llm";
import { readSession, readStored, writeSession, writeStored } from "../storage";
import { describeFailure } from "./failure";
import { Provider, providerNamed } from "./state";

/**
 * Getting a model: from Google, through a key the person pastes, or one that
 * runs on this computer. This keeps the choices (which are kept in the browser:
 * the provider, the model, and the key for as long as the page is open unless
 * the person asks for it to be remembered on this computer), checks a key with
 * Google, downloads and starts a local model, and says what the set-up page
 * shows. It never touches the page: it is told what to change when something
 * does.
 */

// Where the choices are kept in the browser: the provider, the local model, the Google key and
// model. The key is kept for the visit, or between visits if the person asks.
/** The key under which the local model chosen is kept */
const MODEL_KEY = "cadfly.model";
/** The key under which the provider chosen is kept */
const PROVIDER_KEY = "cadfly.assistant";
/** The key under which the Google key is kept */
const GEMINI_KEY = "cadfly.geminiKey";
/** The key under which the Google model chosen is kept */
const GEMINI_MODEL_KEY = "cadfly.geminiModel";

/** The Google models to choose from, the first being the one that is tested */
const GEMINI_MODELS = [
  { id: GEMINI_DEFAULT_MODEL, label: "Gemini 3.1 Flash-Lite (cheapest; tested)" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite" },
];

/** Where a free key is got */
const KEY_ADDRESS = "https://aistudio.google.com/apikey";

/**
 * The two places a model can come from, as the person is asked to choose
 * between them
 */
const PROVIDERS = [
  { value: Provider.Gemini, label: "Google Gemini: fast, works on any computer, needs a free key" },
  { value: Provider.Local, label: "A model on this computer: private, needs a good graphics card (WebGPU)" },
];

/** What the set-up says first */
const INTRO = "Describe a shape in your own words and the blocks are built for you.";

/** What is said about what is sent to Google */
const GEMINI_PRIVACY = "What you type is sent to Google to be turned into blocks. Your key stays in this browser, is sent only to Google, and is not shared with anyone else. The free tier has limits, and Google may use free-tier requests to improve its products; a paid key avoids that.";

/** What is said about a model that runs on this computer */
const LOCAL_PRIVACY = "The model runs on this computer, so nothing you type is sent anywhere. It is a large download, and some computers and browsers cannot run it.";

/** How to find out why WebGPU is not there, and what to do */
const WEBGPU_HELP = "To check: open https://webgpureport.org in this browser; if it says no adapter, WebGPU is off here. In Chrome or Edge, open chrome://gpu and look for \"WebGPU\" (it should say Hardware accelerated). On Linux, try chrome://flags: turn on \"Unsafe WebGPU Support\" and \"Vulkan\", restart the browser, and check that your graphics driver supports Vulkan. Safari 26 and recent Firefox also work on supported machines.";

/**
 * What is said when a key is kept on this computer, and when it is kept only
 * for this visit
 */
const SAVED_ON_COMPUTER = "A key is saved on this computer. Paste a new one to replace it, or press Connect to use the saved one.";
/** What is said when a key is kept only for this visit */
const SAVED_FOR_VISIT = "A key is kept until this page is closed. Paste a new one to replace it, or press Connect to use it.";

/**
 * Keep a key: for this visit only, or on this computer if the person asked (and
 * forget it from the other place).
 *
 * @returns Did the browser keep it?
 */
function keepKey(key: string, remember: boolean): boolean {
  const kept = remember ? writeStored(GEMINI_KEY, key) : writeSession(GEMINI_KEY, key);
  (remember ? writeSession : writeStored)(GEMINI_KEY, "");
  return kept;
}

/** What the set-up tells the page */
export interface SettingsHooks {
  /**
   * What the set-up page says has changed: draw it again, and look again at
   * what the chat shows
   */
  changed(): void;
  /** Say something in the conversation */
  say(message: string): void;
}

/**
 * What the set-up page holds, as plain data: what to say, what is chosen, and
 * what can be done
 */
export interface SetupView {
  /** What the set-up says first */
  intro: string;
  /** Where the model comes from, as chosen now */
  provider: Provider;
  /** The places a model can come from, to choose between */
  providers: { value: Provider; label: string }[];
  /** What is wrong, said under the set-up (empty if nothing is) */
  problem: string;
  /** What the set-up shows for Google */
  gemini: {
    privacy: string;
    keyAddress: string;
    /** Says whether a key is kept, and for how long (empty if none is) */
    saved: string;
    keyText: string;
    remember: boolean;
    model: string;
    models: { id: string; label: string }[];
    checking: boolean;
    hasKey: boolean;
  };
  /** What the set-up shows for a model that runs on this computer */
  local: {
    /** Why a model cannot run on this computer (empty if one can) */
    noWebGpu: string;
    webGpuHelp: string;
    privacy: string;
    models: { id: string; label: string }[];
    choice: string;
    /**
     * The size of the download, and the memory it needs, and whether it is here
     * already
     */
    downloadNote: string;
    downloaded: boolean;
    busy: boolean;
    fraction: number;
    loadingText: string;
  };
}

/** What the download or start of a local model is doing */
interface Loading {
  /** Is a download or start going on? */
  on: boolean;
  /** How much of the download is done, from 0 to 1 */
  fraction: number;
  /** What is being done now, in words (empty if nothing has been said) */
  text: string;
}

/**
 * The set-up of the assistant's model.
 */
export class Settings {
  /** The model that runs on this computer */
  private get model(): LocalModel {
    return this.modelOf();
  }

  /**
   * The key as the browser keeps it for this visit, read once and then kept up
   * to date as it changes here, so that looking at it never reads storage
   */
  private visitKey = readSession(GEMINI_KEY);
  /** The key as the browser keeps it on this computer, kept like `visitKey` */
  private savedKey = readStored(GEMINI_KEY);
  /**
   * Counts the times the key or the provider was changed while a key was being
   * checked, so that a check that is overtaken is ignored when it ends
   */
  private generation = 0;
  /** Which provider is chosen */
  private chosenProvider: Provider;
  /** The connection to Google, once the key has been checked */
  private gemini: GeminiBackend | undefined;
  /**
   * Connect by itself when a saved key or a ready model is there? Turned off by
   * the gear, so that the set-up is shown.
   */
  private autoConnect = true;
  /** What is typed in the key box */
  private keyText = "";
  /** Is the key to be remembered on this computer? */
  private remember = this.savedKey !== "";
  /** The Google model chosen */
  private geminiModel = readStored(GEMINI_MODEL_KEY) || GEMINI_DEFAULT_MODEL;
  /** The local model chosen */
  private localChoice = readStored(MODEL_KEY) || MODELS[0].id;
  /** What is wrong, said under the set-up */
  private problem = "";
  /** Is the key being checked with Google? */
  private checking = false;
  /** What the download or start of the local model is doing */
  private loading: Loading = { on: false, fraction: 0, text: "" };
  /**
   * What is said about the local model chosen, and whether it is already
   * downloaded
   */
  private downloaded = false;
  /** Why a model cannot run on this computer (no WebGPU), if it cannot */
  private noWebGpu = "";

  /**
   * Make the set-up.
   *
   * @param modelOf The model that runs on this computer, asked each time (it
   *                can be swapped for another).
   * @param hooks What it tells the page.
   */
  constructor(
    private readonly modelOf: () => LocalModel,
    private readonly hooks: SettingsHooks,
  ) {
    this.chosenProvider = providerNamed(readStored(PROVIDER_KEY)) ?? Provider.Gemini;
    if (!GEMINI_MODELS.some((m) => m.id === this.geminiModel)) this.geminiModel = GEMINI_DEFAULT_MODEL;
    if (!MODELS.some((m) => m.id === this.localChoice)) this.localChoice = MODELS[0].id;
  }

  /** The backend to ask, and whether it is Google's (which has a budget) */
  backend(): { backend: ChatBackend; google: boolean } {
    return this.chosenProvider === Provider.Gemini && this.gemini ? { backend: this.gemini, google: true } : { backend: this.model, google: false };
  }

  /**
   * Is a model ready to be asked, and what it is called? A saved key makes a
   * connection by itself.
   */
  sync(): { ready: boolean; who: string } {
    if (this.autoConnect && this.chosenProvider === Provider.Gemini && !this.gemini && this.keptKey()) this.gemini = this.makeGemini(this.keptKey());
    const ready = this.autoConnect && (this.chosenProvider === Provider.Gemini ? !!this.gemini : this.model.state === LlmState.Ready);
    const who = this.chosenProvider === Provider.Gemini ? `${GEMINI_MODELS.find((m) => m.id === this.geminiModel)?.label.split(" (")[0] ?? "Gemini"}, via Google` : `${this.current().label}, running here`;
    return { ready, who };
  }

  /**
   * Look at what the chosen provider needs: whether a local model can run here
   * at all, and whether the chosen one is downloaded.
   */
  async showSetup() {
    if (this.chosenProvider !== Provider.Local) return;
    this.noWebGpu = (await webGpuProblem()) ?? "";
    await this.refreshChoice();
    this.hooks.changed();
  }

  /** Go back to the set-up: the saved key stays, and Connect uses it. */
  async reopen() {
    this.autoConnect = false;
    this.gemini = undefined;
    if (this.model.state !== LlmState.Idle) await this.model.stop();
    void this.showSetup();
    this.hooks.changed();
  }

  /**
   * Google would not take the key: forget it, and say why.
   *
   * @param why What to tell the person.
   */
  rejectKey(why: string) {
    this.forgetKeptKey();
    this.problem = why;
  }

  /** The key as it is kept now: for this visit, or on this computer */
  private keptKey(): string {
    return this.visitKey || this.savedKey;
  }

  /** Forget the key from both places, and the connection made with it. */
  private forgetKeptKey() {
    this.generation++;
    writeSession(GEMINI_KEY, "");
    writeStored(GEMINI_KEY, "");
    this.visitKey = "";
    this.savedKey = "";
    this.gemini = undefined;
  }

  /** The local model chosen */
  private current() {
    return MODELS.find((m) => m.id === this.localChoice) ?? MODELS[0];
  }

  /** Make the backend that asks Google, with this key and the model chosen. */
  private makeGemini(key: string): GeminiBackend {
    return new GeminiBackend({ apiKey: key, model: this.geminiModel });
  }

  /** Find out whether the local model chosen is already downloaded. */
  private async refreshChoice() {
    try {
      this.downloaded = await this.model.isDownloaded(this.current().id);
    } catch {
      this.downloaded = false;
    }
  }

  /**
   * Check the key (the typed one, or the saved one) with Google, and keep it if
   * it works. Nothing is kept if it does not.
   */
  async connect() {
    const key = this.keyText.trim() || this.keptKey();
    if (!key) {
      this.problem = "Paste your Google API key first.";
      this.hooks.changed();
      return;
    }
    this.problem = "";
    this.checking = true;
    this.hooks.changed();
    const candidate = this.makeGemini(key);
    const generation = ++this.generation;
    let keptKey = true;
    try {
      await candidate.check();
      // forgetting the key, or choosing another provider, meanwhile overtook this check: keep nothing
      if (generation !== this.generation) return;
      keptKey = keepKey(key, this.remember);
      this.visitKey = this.remember ? "" : key;
      this.savedKey = this.remember ? key : "";
      this.keyText = "";
      this.gemini = candidate;
      this.autoConnect = true;
    } catch (e) {
      if (generation !== this.generation) return;
      this.problem = describeFailure(e as Error);
    }
    this.checking = false;
    this.hooks.changed();
    // say so when the browser would not keep the key: it works, but only until this page is closed
    if (!keptKey) this.hooks.say("This browser would not keep the key, so it works only until this page is closed.");
  }

  /**
   * Download the chosen local model if it is not here yet, and start it,
   * showing the progress.
   */
  async start() {
    this.problem = "";
    this.loading = { on: true, fraction: 0, text: "" };
    this.hooks.changed();
    try {
      await this.model.load(this.localChoice, (fraction, text) => {
        this.loading = { on: true, fraction, text };
        this.hooks.changed();
      });
      this.autoConnect = true;
    } catch (e) {
      // giving up on the download is the doing of the person: it is not an error
      this.problem = (e as Error).name === "AbortError" ? "" : describeFailure(e as Error);
    }
    this.loading = { on: false, fraction: 0, text: "" };
    await this.refreshChoice();
    this.hooks.changed();
  }

  /** Remove the downloaded local model from this browser, after asking. */
  async removeModel() {
    if (!confirm(`Delete the downloaded ${this.current().label} from this browser? You can download it again later.`)) return;
    try {
      await this.model.remove(this.localChoice);
    } catch (e) {
      this.problem = `The downloaded model could not be removed: ${describeFailure(e as Error)}`;
    }
    await this.refreshChoice();
    this.hooks.changed();
  }

  /**
   * Choose where the model comes from. The choice is kept.
   *
   * @param value The provider's name.
   */
  pickProvider(value: string) {
    this.chosenProvider = providerNamed(value) ?? Provider.Gemini;
    writeStored(PROVIDER_KEY, this.chosenProvider);
    this.generation++;
    this.checking = false;
    this.problem = "";
    void this.showSetup();
    this.hooks.changed();
  }

  /** What is typed in the key box changed. */
  setKeyText(text: string) {
    this.keyText = text;
    this.hooks.changed();
  }

  /** Whether the key is to be remembered on this computer changed. */
  setRemember(on: boolean) {
    this.remember = on;
    this.hooks.changed();
  }

  /** Choose a Google model. The choice is kept. */
  pickGeminiModel(id: string) {
    this.geminiModel = id;
    writeStored(GEMINI_MODEL_KEY, id);
    this.hooks.changed();
  }

  /** Forget the key, wherever it is kept. */
  forgetKey() {
    this.forgetKeptKey();
    this.checking = false;
    this.hooks.changed();
  }

  /**
   * Choose a model to run on this computer (not while one is downloading). The
   * choice is kept.
   */
  pickLocal(id: string) {
    if (this.loading.on) return;
    this.localChoice = id;
    writeStored(MODEL_KEY, id);
    void this.refreshChoice().then(() => this.hooks.changed());
  }

  /** Stop the download or the start of the local model. */
  cancel() {
    void this.model.stop();
  }

  /** What the set-up page holds, as plain data. */
  view(): SetupView {
    const m = this.current();
    return {
      intro: INTRO,
      provider: this.chosenProvider,
      providers: PROVIDERS,
      problem: this.problem,
      gemini: {
        privacy: GEMINI_PRIVACY,
        keyAddress: KEY_ADDRESS,
        saved: this.savedKey ? SAVED_ON_COMPUTER : this.visitKey ? SAVED_FOR_VISIT : "",
        keyText: this.keyText,
        remember: this.remember,
        model: this.geminiModel,
        models: GEMINI_MODELS,
        checking: this.checking,
        hasKey: !!this.keptKey(),
      },
      local: {
        noWebGpu: this.noWebGpu,
        webGpuHelp: WEBGPU_HELP,
        privacy: LOCAL_PRIVACY,
        models: MODELS.map((x) => ({ id: x.id, label: `${x.label}: ${x.note}` })),
        choice: this.localChoice,
        downloadNote: `Download: ${m.download} (once). Needs about ${m.memory} of graphics memory.${this.downloaded ? " Already downloaded." : ""}`,
        downloaded: this.downloaded,
        busy: this.loading.on,
        fraction: this.loading.fraction,
        loadingText: this.loading.text || "Starting...",
      },
    };
  }
}
