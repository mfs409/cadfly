import type { ExportChoice } from "../exportStl";
import type { ChatPageHooks, ChatView } from "../ui/chat";
import type { ReplyAction } from "../ui/chat/names";
import type { TestView } from "./view3d";
import type { ToastLook } from "../ui/wordlook";
import type { HelpTab } from "./helpText";

/**
 * What a page made of page elements may ask of the app, and what it may
 * know: the program's state as plain values, to show in its bars and
 * dialogs, and the actions its buttons do. The page never touches the
 * project, the runner or the editor itself.
 */

/** What the page's bars and dialogs show, as of now */
export interface Snapshot {
  /** Is there a step that Undo would take back? */
  canUndo: boolean;
  /** Is there a step that Redo would bring back? */
  canRedo: boolean;
  /** Would starting a new program throw something away? */
  canStartNew: boolean;
  /** Is there something in the program to save? */
  canSave: boolean;
  /** Is there a shape built that could be saved as an STL file? */
  canSaveStl: boolean;
  /** The name of the mode in force */
  mode: string;
  /** Did the address of the page set the mode, so that it cannot be changed? */
  modeLocked: boolean;
  /** Is a build going on that is taking long? */
  working: boolean;
  /** Has the 3D engine loaded? */
  engineReady: boolean;
  /** What is wrong with the program, if something is */
  problem: string | undefined;
  /** The line over the 3D view that says what was built */
  readout: string;
  /**
   * The message box: what the app says to the person (a notice, a problem, or
   * that a build is going on), if it says anything
   */
  toast: ToastLook | undefined;
  /** Are the places where solids overlap shown in the 3D view? */
  highlightOverlaps: boolean;
  /** How many blocks the program has */
  blocks: number;
  /**
   * What the assistant shows, or undefined if the page's address turned the
   * assistant off
   */
  chat: ChatView | undefined;
  /** What the Test panel says, and whether it is open */
  test: TestView;
  /**
   * The menu of the project's STL files, while an import block's file field has
   * it open
   */
  fileMenu: FileMenuView | undefined;
}

/** One STL file of the project, as the file menu lists it */
export interface FileEntry {
  /** The file's name, as it is in the project */
  name: string;
  /** How many triangles it has, as text */
  triangles: string;
  /** Its size in millimeters, as text */
  size: string;
  /** Does an import block use it, so that it cannot be removed? */
  used: boolean;
}

/** The file menu as plain data */
export interface FileMenuView {
  /** The project's STL files, in the order they are listed */
  files: FileEntry[];
  /** The file the field names now */
  current: string;
  /** Why the file that was chosen was no good, until something else is done */
  problem: string;
}

/** An example, as the page lists it */
export interface ExampleEntry {
  /**
   * The example's stable identifier, which replaceWithExample and addExample
   * take
   */
  id: string;
  /** The example's name, as the list shows it */
  name: string;
  /** What the example shows, in a sentence or two */
  description: string;
  /** The palette tab the example is listed under, or empty if it has none */
  tab: string;
  /**
   * The heading within its tab that the example is listed under, if it has one
   */
  section: string | undefined;
  /** Does it come with an explanation of how it works, which explainExample plays? */
  explainable: boolean;
}

/** A way to choose how many kinds of block to offer */
export interface ModeEntry {
  /** The mode's name, which setMode takes */
  name: string;
  /** What the mode offers, in a sentence or two */
  description: string;
  /** Is this the mode in force? */
  current: boolean;
}

/**
 * The palette as the mode offers it: its tabs, the tab showing, and the blocks
 * of that tab
 */
export interface PaletteView {
  /**
   * The palette's tabs, in order, each with its identifier, its label and its
   * color
   */
  tabs: { id: string; label: string; color: string }[];
  /**
   * The identifier of the tab showing, which may differ from the one asked for
   * if the mode hides that tab
   */
  category: string;
  /**
   * The blocks of the tab: a piece of a sketch or the like says what it goes in
   */
  blocks: { id: string; word: string; color: string; goesIn: string | undefined }[];
  /** Does the mode have scripts, so that a button makes a new one? */
  scripts: boolean;
}

/** What a page may do with the app */
export interface Controller {
  /**
   * Be told whenever anything that the page shows may have changed; returns a
   * way to stop.
   */
  subscribe(fn: () => void): () => void;
  /** What the page's bars and dialogs show now. */
  snapshot(): Snapshot;
  /** Take back the last step, if there is one. */
  undo(): void;
  /** Bring back the step that Undo took back, if there is one. */
  redo(): void;
  /**
   * Replace the program with a new empty one, asking first if that would throw
   * something away.
   */
  startNew(): void;
  /** Save the project as a file on this computer. */
  save(): void;
  /** The ending of a project's file name, which the file chooser offers */
  readonly projectExtension: string;
  /**
   * Open a project file that the person chose, in place of the program.
   */
  openFile(file: File): Promise<void>;
  /**
   * Save the shape as an STL file, in the way the person chose. The promise
   * ends when the file was given or when nothing could be saved, and never
   * rejects: what went wrong is said in the message box.
   */
  saveStl(choice: ExportChoice): Promise<void>;
  /** The examples the mode can show */
  examples(): ExampleEntry[];
  /**
   * Replace the program with the example that has this identifier, asking first
   * if that would throw something away.
   *
   * @returns True if the example replaced the program, and false if there is no
   *          such example or the person chose to keep the program.
   */
  replaceWithExample(id: string): boolean;
  /**
   * Replace the program with the example that has this identifier (asking
   * first, as replaceWithExample does), and play the guide that explains how it
   * works. The guide goes on while the person changes things, and ends when the
   * project is replaced.
   *
   * @returns True if the example replaced the program and has an explanation
   *          that is now playing.
   */
  explainExample(id: string): boolean;
  /** Add the example that has this identifier to the program. */
  addExample(id: string): void;
  /** The modes that can be chosen, and which is in force. */
  modes(): ModeEntry[];
  /**
   * Change to the mode of this name. This does nothing if the address of the
   * page set the mode.
   */
  setMode(name: string): void;
  /**
   * The help text in tabs, and the addresses of the tutorials and of where to get
   * support.
   */
  help(): { tabs: HelpTab[]; tutorialsUrl: string; supportUrl: string };
  /**
   * The palette's tabs and the blocks of the given tab, as the mode in force
   * offers them.
   */
  palette(category: string): PaletteView;
  /** Add an empty script at the end, and ready its name to be typed. */
  addScript(): void;
  /**
   * Say what the page does when a shape in the 3D view is tapped, just before
   * its block is selected: a page that shows one pane at a time brings the
   * blocks forward.
   */
  onShapeTapped(fn: () => void): void;
  /** Scroll the blocks to the one that has a problem. */
  showProblem(): void;
  /**
   * A block of the palette was tapped: it is added at the end of the program.
   */
  tapPalette(kind: string): void;
  /**
   * A block of the palette was pressed: the blocks' canvas follows the pointer
   * from here, and carries the block.
   */
  beginPaletteDrag(pointerId: number, kind: string, x: number, y: number): void;
  /**
   * Show a message in the message box (the status bar's text, in full, when
   * the person presses it).
   *
   * @param message What to say.
   */
  say(message: string): void;
  /**
   * The Fit button: frame the whole model in the 3D view, and say so if that
   * changed nothing the person can see.
   */
  fit(): void;
  /**
   * The Test button: open the Test panel, or take away the panel that is
   * showing (and, with it, the joint test).
   */
  toggleTest(): void;
  /** Turn on or off showing the places where solids overlap in the 3D view. */
  setHighlightOverlaps(on: boolean): void;
  /**
   * The assistant: open it, send what is typed, decide on a reply, and set up
   * the model.
   */
  readonly assistant: {
    /**
     * Open the assistant, or close it if it is open: what the button in the bar
     * does.
     */
    toggle(): void;
    /** Close the assistant. */
    close(): void;
    /** Send this as the prompt, or stop the request that is running. */
    submit(text: string): void;
    /** Go back to the set-up of the model and key. */
    openSettings(): void;
    /** Whether the person is looking over the steps that made the answer. */
    setReviewing(on: boolean): void;
    /** Press Apply, Reject or Undo on a reply. */
    pressReply(message: number, what: ReplyAction): void;
    /**
     * Keep what is typed in the prompt, for when the assistant is opened again.
     */
    setDraft(text: string): void;
    /**
     * Open or close a section of a message that shows how the answer was made.
     */
    toggleSection(message: number, section: number): void;
    /** The set-up of the model and key, which the set-up page changes. */
    readonly setup: {
      /** Choose where the model comes from. The choice is kept. */
      pickProvider(value: string): void;
      /** What is typed in the key box changed. */
      setKeyText(text: string): void;
      /** Whether the key is to be remembered on this computer changed. */
      setRemember(on: boolean): void;
      /** Choose a Google model. The choice is kept. */
      pickGeminiModel(id: string): void;
      /** Forget the key, wherever it is kept. */
      forgetKey(): void;
      /** Choose a model to run on this computer. The choice is kept. */
      pickLocal(id: string): void;
      /** Check the key with Google, and keep it if it works. */
      connect(): Promise<void>;
      /** Download the chosen local model if needed, and start it. */
      start(): Promise<void>;
      /** Remove the downloaded local model from this browser, after asking. */
      removeModel(): Promise<void>;
      /** Stop the download or the start of the local model. */
      cancel(): void;
    };
    /**
     * Say what the page does when the assistant asks it to scroll the
     * conversation or to focus the prompt.
     */
    onPage(hooks: ChatPageHooks): void;
  };
  /** The joint test */
  readonly jointTest: {
    /** Open the joint test (the Test panel's button). */
    open(): void;
    /** Close the Test panel and the joint test with it. */
    close(): void;
    /** The test's controls. */
    readonly actions: {
      /** A different solid moves, against the first of the others. */
      chooseMover(index: number): void;
      /** Move against another solid, or everything else. */
      setAgainst(value: string): void;
      /** Turn about a different axis, by the name the view gives it. */
      setAxis(name: string): void;
      /** Change where the line goes through: box 0 is x, 1 is y, 2 is z. */
      setThrough(index: number, text: string): void;
      /** Change the first angle. */
      setFrom(text: string): void;
      /** Change the last angle. */
      setTo(text: string): void;
      /** Sweep the moving solid through the range, measuring the overlap. */
      run(): void;
      /** Move the slider: turn the part to a step of the sweep. */
      setStep(step: number): void;
    };
  };
  /** The menu of the project's STL files that an import block's field opens */
  readonly fileMenu: {
    /** Use this file for the field, and close the menu. */
    pick(name: string): void;
    /** Take a file that nothing uses out of the project. */
    remove(name: string): void;
    /**
     * Add a file chosen from the file chooser to the project, and use it. A
     * file that is not a good STL file is said to be wrong, and the menu
     * stays.
     */
    importFile(file: File): Promise<void>;
    /** Close the menu. */
    close(): void;
  };
  /** Close the message box. */
  dismissToast(): void;
  /**
   * The person started or stopped pointing at the message box or reading it
   * with the keyboard: a notice stays up while that goes on.
   */
  holdToast(on: boolean): void;
  /** Stop the build that is going on. */
  stopBuild(): void;
  /**
   * Let go of everything the app holds (the engine, the 3D view, the watching
   * of dropped files), for good: the page is closing.
   */
  dispose(): void;
}
