import type { Checker } from "../assistant/assistant";
import { RunPurpose, RunStopped, TIME_LIMIT, type ShapeEngine, stoppedProblem } from "../engine";
import { type LocalModel, WebLlm } from "../llm";
import { Chat } from "../ui/chat";
import type { Project } from "./project";
import type { Runner } from "./runner";
import type { Settings } from "./settings";

/**
 * The assistant bar along the bottom of the page, wired to the project: what
 * the person asks is built with the same engine as the page, and what is
 * proposed replaces the blocks as one step that Undo takes back.
 */

/** What the assistant panel needs from the page. */
export interface AssistantPanelHost {
  engine: Pick<ShapeEngine, "run" | "ready">;
  project: Project;
  runner: Runner;
  settings: Settings;
  /** The page's layout changed (the bar was shown or hidden): place everything again. */
  relayout(): void;
}

/**
 * The assistant bar. Its methods use the panel they are called on, so to hand
 * one to code that calls it on its own, wrap it: `() => panel.show()`.
 */
export class AssistantPanel {
  /** The panel's page element and its way of reporting how tall it is */
  readonly chat: Chat;
  /** The model that runs on this computer, when the person chooses one. */
  private localModel: LocalModel = new WebLlm();

  /**
   * Make the assistant bar and add it to the page.
   *
   * @param host What it needs from the page.
   */
  constructor(private readonly host: AssistantPanelHost) {
    const { engine, project, runner, settings } = host;
    /**
     * What the assistant builds its changes with, to see if they work. The
     * change's Google fonts are asked for first, as for any build, and the build
     * is a `check` run, which edits to the program on screen do not end. A problem
     * that stopped the engine is a problem with the change.
     */
    const checker: Checker = async (p, f) => {
      await runner.requestFonts(p);
      return engine.run(p, f, RunPurpose.Check).catch((e) => {
        if (!(e instanceof RunStopped)) throw e;
        return { problem: stoppedProblem(e.why, Math.round(TIME_LIMIT / 1000), e.detail) };
      });
    };
    // It builds what the model proposes with the same engine as the page, and
    // applies it as one step that Undo takes back.
    const panel = this;
    this.chat = new Chat({
      get model() {
        return panel.localModel;
      },
      program: () => project.program(),
      problem: () => runner.problem(),
      files: () => project.files(),
      uiMode: () => settings.currentMode(),
      checker: () => (engine.ready() ? checker : undefined),
      apply: (next) => project.applyAsStep(next),
      undo: () => project.undo(),
    });
    document.body.appendChild(this.chat.element);
    this.show();
  }

  /** Show or hide the bar as the assistant switch says (the 3D view gets the room back). */
  show() {
    this.chat.element.style.display = this.host.settings.assistantOn() ? "" : "none";
    this.host.relayout();
  }

  /** Use this model that runs on this computer, instead of the one that downloads. */
  useModel(model: LocalModel) {
    this.localModel = model;
  }
}
