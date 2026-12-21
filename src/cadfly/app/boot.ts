import { AssistantPanel } from "./assistantPanel";
import { watchDrops } from "./dropFile";
import { FileMenu } from "./fileMenu";
import { openProjectFile } from "./openProjectFile";
import { ProjectEditorBridge } from "./editorHost";
import { ProjectActions } from "./projectActions";
import { Project } from "./project";
import { Runner } from "./runner";
import { Settings } from "./settings";
import { ToastBox } from "./toastBox";
import { View3d } from "./view3d";
import { SUPPORT_URL, TUTORIALS_URL, helpTabs } from "./helpText";
import type { Controller, Snapshot } from "./controller";
import type { ChatPageHost } from "../ui/chat";
import type { ReplyAction } from "../ui/chat/names";
import { RunPurpose, ShapeEngine, StopReason } from "../engine";
import type { ExportChoice } from "../exportStl";
import { wantsTestHandle } from "../address";
import { Walkthroughs } from "./walkthrough";
import { exampleById } from "../examples";
import { explanationOf } from "../examples/explain";
import type { LocalModel } from "../llm";
import { CAD_BLOCKS } from "../cad/definitions";
import { PROJECT_EXTENSION } from "blockspression/src/language/format";
import { allBlocks } from "blockspression/src/language/program";
import { Editor } from "blockspression/src/ui/editor";
import { goesIn, tabOf, visibleTabs } from "../ui/palette";
import { allowsScripts } from "blockspression/src/language/modes";
import { Surface } from "blockspression/src/ui/surface";
import { type Theme, themeFromTokens } from "blockspression/src/ui/theme";
import { type Tokens, pageTokens } from "blockspression/src/ui/tokens";
import { viewColorsFromTokens } from "../ui/view/colors";
import type { ToastLook } from "../ui/wordlook";

/**
 * The app for a page made of page elements: the project, the build runner, the
 * 3D engine and view, and the editor, on a canvas that holds only the blocks.
 * The page draws everything else (the bars, the palette, the dialogs) and reads
 * and changes the app through the controller this is.
 */

/**
 * How many pixels make a meter on the canvas of blocks, which fills its
 * element: the text on the blocks is as big as the window is wide (a meter for
 * each sixteenth of it, as it always was), kept between a size a tablet can
 * read and one that is not larger than it needs to be.
 */
const pixelsPerMeter = () => Math.min(140, Math.max(64, window.innerWidth / 16));

/** The app, as the page sees it. */
export class CadflyApp implements Controller {
  /** The ending of a project's file name, which the file chooser offers */
  readonly projectExtension = PROJECT_EXTENSION;
  /** The assistant's actions, which the page's buttons and set-up page call */
  readonly assistant: Controller["assistant"];
  /** The joint test's actions, which the Test panel's controls call */
  readonly jointTest: Controller["jointTest"];
  /**
   * The menu of the project's STL files, which an import block's field opens
   */
  readonly fileMenu: FileMenu;
  /** What is told when anything the page shows may have changed */
  private readonly listeners = new Set<() => void>();
  /** Builds the shapes, off the page's thread */
  private readonly engine = new ShapeEngine();
  /** What the message box says and when */
  private readonly toast: ToastBox;
  /** The 3D view */
  private readonly view: View3d;
  /** The colors of the canvas, and of the palette's tabs and blocks */
  private readonly theme: Theme;
  /** Builds the program whenever it changes */
  private readonly runner: Runner;
  /** The mode, and the choices that are kept */
  private readonly settings: Settings;
  /** The program, its history and its files */
  private readonly project: Project;
  /** What the project's buttons do */
  private readonly actions: ProjectActions;
  /** The assistant, wired to the project */
  private readonly assistantPanel: AssistantPanel;
  /** The block editor, once it exists */
  private editor: Editor | undefined;
  /** The canvas the blocks are drawn on */
  private readonly surface: Surface;
  /** What the message box shows now */
  private toastLook: ToastLook | undefined;
  /** What the page does when the assistant asks it for something */
  private pageHooks: Parameters<Controller["assistant"]["onPage"]>[0] | undefined;
  /** Stops watching for files dropped on the page */
  private readonly unwatchDrops: () => void;
  /** Plays the walkthrough that the address asks for */
  private readonly walkthroughs = new Walkthroughs({ notify: (message) => this.notify(message), workspace: () => this.editor });
  /** Has the app been disposed? */
  private disposed = false;

  /**
   * Start the app inside two elements of the page.
   *
   * @param canvasHost The element the canvas of blocks fills.
   * @param viewHost The element the 3D view fills.
   * @param fontUrl Where the font file is.
   */
  static async start(canvasHost: HTMLElement, viewHost: HTMLElement, fontUrl: string): Promise<CadflyApp> {
    const tokens = pageTokens();
    const theme = themeFromTokens(tokens, CAD_BLOCKS.defs.categories.map((c) => c.token));
    const surface = await Surface.create({ parent: canvasHost, background: theme.workspace, pixelsPerMeter }, fontUrl);
    return new CadflyApp(surface, viewHost, theme, tokens);
  }

  /**
   * Make the app. The parts are made in the order that they need each other:
   * what is handed to one part may ask another, but only once it is called.
   *
   * @param surface The canvas of blocks.
   * @param viewHost The element the 3D view fills.
   * @param theme The colors of the canvas.
   * @param tokens Reads the named values of the style sheet, which the 3D
   *               view's colors are made from.
   */
  private constructor(surface: Surface, viewHost: HTMLElement, theme: Theme, tokens: Tokens) {
    this.theme = theme;
    this.surface = surface;
    const emit = () => this.emit();
    const redraw = () => this.redraw();
    const notify = (message: string, isProblem?: boolean, undo?: boolean) => this.notify(message, isProblem, undo);
    this.toast = new ToastBox({
      facts: () => ({ working: this.runner.slow(), problem: this.runner.problem(), engineFailure: this.engine.failure(), engineReady: this.engine.ready() }),
      show: (look) => {
        this.toastLook = look;
        emit();
      },
    });
    this.view = new View3d({ sweep: (a, b, c, d, e) => this.engine.swing(a, b, c, d, e), say: notify, changed: emit, shapeTapped: (id) => this.shapeTapped(id) }, viewHost, viewColorsFromTokens(tokens));
    this.runner = new Runner({
      engine: this.engine,
      program: () => this.project.program(),
      files: () => this.project.files(),
      show: (result, problem) => this.view.show(result, problem),
      refresh: () => {
        redraw();
        this.toast.refresh();
      },
      refreshMessage: () => this.toast.refresh(),
    });
    // the box asks the runner what is going on whenever it is drawn, so it is first drawn once the runner exists
    this.toast.refresh();
    this.settings = new Settings({ program: () => this.project.program(), notify, forgetNotice: () => this.toast.forget(), redraw });
    this.project = new Project({
      schedule: () => this.runner.schedule(),
      filesReady: () => {
        this.runner.filesReady();
        this.runner.request();
      },
      reframe: () => this.view.reframe(),
      replaced: () => this.walkthroughs.projectReplaced(),
      redraw,
      clearNotice: () => this.toast.clear(),
      notify,
      loaded: () => this.settings.noteHiddenBlocks(),
    });
    this.actions = new ProjectActions({
      project: this.project,
      settings: this.settings,
      lastShapes: () => this.runner.lastShapes(),
      buildWithHidden: () => this.engine.run(this.project.program(), this.project.files(), RunPurpose.Export, true),
      problem: () => this.runner.problem(),
      notify,
    });
    /**
     * What the assistant asks of the page: the page itself, which is told what
     * to do
     */
    const page: ChatPageHost = {
      changed: emit,
      scrollToEnd: () => this.pageHooks?.scrollToEnd(),
      focusPrompt: () => this.pageHooks?.focusPrompt(),
    };
    this.assistantPanel = new AssistantPanel({
      engine: this.engine,
      project: this.project,
      runner: this.runner,
      settings: this.settings,
      notify,
      showGhost: (result) => this.view.showGhost(result),
      page,
    });
    this.fileMenu = new FileMenu({
      files: () => this.project.files(),
      setFiles: (next) => this.project.setFiles(next),
      inUse: () => new Set(allBlocks(this.project.program()).flatMap((b) => (b.kind === "import" && b.args.file ? [String(b.args.file)] : []))),
      notify,
      changed: emit,
    });
    const chat = this.assistantPanel.chat;
    this.assistant = {
      toggle: () => chat.toggleOpen(),
      close: () => chat.close(),
      submit: (text) => chat.submit(text),
      openSettings: () => chat.openSettings(),
      setReviewing: (on) => chat.setReviewing(on),
      pressReply: (message: number, what: ReplyAction) => chat.pressReply(message, what),
      setDraft: (text) => chat.setDraft(text),
      toggleSection: (message, section) => chat.toggleSection(message, section),
      setup: chat.setup(),
      onPage: (hooks) => (this.pageHooks = hooks),
    };
    this.jointTest = {
      open: () => (this.view.openJointTest(), emit()),
      close: () => (this.view.closeTest(), emit()),
      actions: this.view.joint,
    };
    this.unwatchDrops = watchDrops({ open: (file) => openProjectFile(file, { project: this.project, settings: this.settings, notify }), notify });
    this.editor = new Editor(
      new ProjectEditorBridge({ project: this.project, runner: this.runner, settings: this.settings, pickFile: (current, pick) => this.fileMenu.show(current, pick), notify }),
      surface,
      theme,
    );
    this.project.start();
    void this.walkthroughs.startFromAddress();
    // for browser checks: the page hands them the assistant only when the address says `?test=1`
    if (wantsTestHandle(location.search)) {
      (window as unknown as { __cadfly: unknown }).__cadfly = { setModel: (m: LocalModel) => this.assistantPanel.useModel(m), chat, fileMenu: this.fileMenu, editor: this.editor };
    }
    if (this.settings.lockedMode !== undefined) this.settings.noteHiddenBlocks();
  }

  /** Tell the page that something it shows may have changed. */
  private emit() {
    this.listeners.forEach((f) => f());
  }

  /**
   * The program or what it builds changed: draw the blocks again, and tell the
   * page.
   */
  private redraw() {
    this.editor?.update();
    this.emit();
  }

  /**
   * Say something to the person in the message box.
   *
   * @param message What to say.
   * @param isProblem Is it about something that went wrong?
   * @param undo Does it offer to take back what it says was done?
   */
  private notify(message: string, isProblem = false, undo = false) {
    this.redraw();
    this.toast.say(message, isProblem, undo);
  }

  /**
   * Be told whenever anything the page shows may have changed; returns a way to
   * stop being told.
   */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** What the page's bars and dialogs show now. */
  snapshot(): Snapshot {
    const { project, actions, settings, runner, engine, view } = this;
    return {
      canUndo: project.canUndo(),
      canRedo: project.canRedo(),
      canStartNew: actions.canStartNew(),
      canSave: actions.canSave(),
      canSaveStl: actions.canSaveStl(),
      mode: settings.modeName(),
      modeLocked: settings.lockedMode !== undefined,
      working: runner.slow(),
      engineReady: engine.ready(),
      problem: runner.problem()?.message,
      readout: view.readout() ?? "",
      toast: this.toastLook,
      highlightOverlaps: runner.highlightOverlaps(),
      blocks: project.program().reduce((n, s) => n + s.blocks.length, 0),
      chat: settings.assistantOn() ? this.assistantPanel.chat.view() : undefined,
      test: view.testView(),
      fileMenu: this.fileMenu.view(),
    };
  }

  /** Take back the last step, if there is one. */
  undo() {
    this.project.undo();
  }

  /** Bring back the step that Undo took back, if there is one. */
  redo() {
    this.project.redo();
  }

  /**
   * Replace the program with a new empty one, asking first if that would throw
   * something away.
   */
  startNew() {
    this.actions.startNew();
  }

  /** Save the project as a file on this computer. */
  save() {
    this.actions.save();
  }

  /**
   * Open a project file that the person chose, in place of the program.
   */
  openFile(file: File) {
    return this.actions.openFile(file);
  }

  /** Save the shape as an STL file, in the way the person chose. */
  saveStl(choice: ExportChoice) {
    return this.actions.saveStl(choice);
  }

  /** The examples the mode in force can show. */
  examples() {
    return this.actions.examples().map((e) => ({ id: e.id, name: e.name, description: e.description, tab: e.tab ?? "", section: e.section, explainable: e.explainable }));
  }

  /**
   * Replace the program with the example that has this identifier, asking first
   * if that would throw something away.
   */
  replaceWithExample(id: string) {
    return this.actions.replaceWithExample(id);
  }

  /**
   * Replace the program with the example that has this identifier and play
   * the guide that explains it.
   */
  explainExample(id: string) {
    const example = exampleById(id);
    const script = example && explanationOf(example, document.baseURI);
    if (!script || !this.actions.replaceWithExample(id)) return false;
    this.walkthroughs.explain(script);
    return true;
  }

  /** Add the example that has this identifier to the program. */
  addExample(id: string) {
    this.actions.addExample(id);
  }

  /** The modes that can be chosen, and which is in force. */
  modes() {
    return this.settings.modes();
  }

  /** Change to the mode of this name, unless the address of the page set it. */
  setMode(name: string) {
    this.settings.setMode(name);
  }

  /**
   * The help text, and the addresses of the tutorials and of where to get
   * support.
   */
  help() {
    return { tabs: helpTabs(), tutorialsUrl: TUTORIALS_URL, supportUrl: SUPPORT_URL };
  }

  /**
   * The palette's tabs and the blocks of the given tab, as the mode in force
   * offers them.
   */
  palette(category: string) {
    const shown = visibleTabs(CAD_BLOCKS, this.settings.currentMode(), category);
    return {
      tabs: shown.tabs.map((t) => ({ id: t.id, label: t.label, color: this.theme.kinds[t.token] })),
      category: shown.category,
      blocks: shown.offered.filter((e) => tabOf(CAD_BLOCKS, e) === shown.category).map((e) => ({ id: e.id, word: e.label, color: this.theme.kinds[CAD_BLOCKS.category(CAD_BLOCKS.type(e.variants[0])!.category)!.token], goesIn: goesIn(CAD_BLOCKS, e) })),
      scripts: allowsScripts(this.settings.currentMode()),
    };
  }

  /**
   * Add an empty script at the end, and ready its name to be typed. This does
   * nothing before the editor exists.
   */
  addScript() {
    this.editor?.addNewScript();
  }

  /** What the page does when a shape is tapped, before its block is selected */
  private shapeTappedHook: (() => void) | undefined;

  /**
   * Say what the page does when a shape in the 3D view is tapped.
   *
   * @param fn What to do.
   */
  onShapeTapped(fn: () => void) {
    this.shapeTappedHook = fn;
  }

  /**
   * A shape in the 3D view was tapped: the page is told, and once it has had
   * the blocks laid out again (which takes two frames if it had them hidden)
   * the block that made the shape is selected.
   *
   * @param id The block's id.
   */
  private shapeTapped(id: string) {
    this.shapeTappedHook?.();
    requestAnimationFrame(() => requestAnimationFrame(() => this.editor?.selectBlock(id)));
  }

  /**
   * Scroll the blocks to the one that has a problem. This does nothing before
   * the editor exists.
   */
  showProblem() {
    this.editor?.showProblem();
  }

  /** Add a block of this kind, from the palette, at the end of the program. */
  tapPalette(kind: string) {
    this.editor?.tapPalette(kind);
  }

  /**
   * Start dragging a new block of this kind from the palette, from where the
   * pointer is.
   */
  beginPaletteDrag(pointerId: number, kind: string, x: number, y: number) {
    this.editor?.beginPaletteDrag(pointerId, kind, x, y);
  }

  say(message: string) {
    this.notify(message);
  }

  fit() {
    this.view.fit();
  }

  toggleTest() {
    this.view.toggleTest();
  }

  /**
   * Turn on or off showing the places where solids overlap, and tell the page.
   */
  setHighlightOverlaps(on: boolean) {
    this.runner.setHighlightOverlaps(on);
    this.emit();
  }

  /** Close the message box. */
  dismissToast() {
    this.toast.dismiss();
  }

  /**
   * A notice stays up while the person points at the message box or reads it.
   */
  holdToast(on: boolean) {
    this.toast.hold(on);
  }

  /** Stop the build that is going on, as the person asked. */
  stopBuild() {
    this.engine.stop(StopReason.User);
  }

  /**
   * Let go of everything the app holds, for good: the editor's listeners, the
   * canvas, the engine's worker, the 3D view's renderer, the timer of the
   * message box and the watching of dropped files. The app cannot be used afterwards, and nothing is told to the page
   * any more.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.listeners.clear();
    this.unwatchDrops();
    this.walkthroughs.dispose();
    this.editor?.dispose();
    this.surface.dispose();
    this.toast.dispose();
    this.engine.dispose();
    this.view.dispose();
  }
}

/**
 * Start the app inside two elements of the page.
 *
 * @param canvasHost The element the canvas of blocks fills.
 * @param viewHost The element the 3D view fills.
 * @param fontUrl Where the font file is.
 * @returns What the page asks of the app.
 */
export function bootCadfly(canvasHost: HTMLElement, viewHost: HTMLElement, fontUrl: string): Promise<Controller> {
  return CadflyApp.start(canvasHost, viewHost, fontUrl);
}
