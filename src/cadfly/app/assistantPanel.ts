import { BLOCKS } from "../cad/blocks";
import { CAD_ASSISTANT, stlNotes } from "../cad/assistant";
import type { Program } from "blockspression/src/language/types";
import type { Checker } from "../assistant/assistant";
import { RunPurpose, RunStopped, type BuildingEngine, stoppedProblem } from "../engine";
import { type LocalModel, WebLlm } from "../llm";
import { Chat, type ChatPageHost } from "../ui/chat";
import type { RunSnapshot } from "../snapshot";
import type { Project } from "./project";
import type { Runner } from "./runner";
import type { Settings } from "./settings";

/**
 * The assistant, wired to the project: what the person asks is built with the
 * same engine as the page, and what is proposed replaces the blocks as one step
 * that Undo takes back. The page shows the conversation over the blocks, and
 * the button in the bar along the bottom opens and closes it.
 */

/** What the assistant panel needs from the page. */
export interface AssistantPanelHost {
  /** The engine that builds what the assistant proposes, as the page builds. */
  engine: BuildingEngine;
  /** The project whose program the assistant reads and changes */
  project: Project;
  /** The runner, which knows the program's problem and what fonts are loaded */
  runner: Runner;
  /** The settings, which say what mode is in force */
  settings: Settings;
  /** Say something to the person. */
  notify(message: string, isProblem?: boolean): void;
  /**
   * Show what a proposed change builds, faint in the 3D view, or take it away.
   */
  showGhost(result: RunSnapshot | undefined): void;
  /** What the assistant asks of the page it is shown in */
  page: ChatPageHost;
}

/**
 * The assistant. Its methods use the panel they are called on, so to hand
 * one to code that calls it on its own, wrap it: `(p) => panel.preview(p)`.
 */
export class AssistantPanel {
  /** The conversation, which the page shows over the blocks */
  readonly chat: Chat;
  /** The model that runs on this computer, when the person chooses one. */
  private localModel: LocalModel = new WebLlm();

  /**
   * Make the assistant.
   *
   * @param host What it needs from the page.
   */
  constructor(private readonly host: AssistantPanelHost) {
    const { engine, project, runner, settings } = host;
    /**
     * What the assistant builds its changes with, to see if they work. The
     * change's Google fonts are asked for first, as for any build, and the
     * build is a `check` run, which edits to the program on screen do not end.
     * A problem that stopped the engine is a problem with the change.
     */
    const checker: Checker = async (p) => {
      await runner.requestFonts(p);
      return engine.run(p, project.files(), RunPurpose.Check).catch((e) => {
        if (!(e instanceof RunStopped)) throw e;
        return { problem: stoppedProblem(e.why, e.detail) };
      });
    };
    // It builds what the model proposes with the same engine as the page, and
    // applies it as one step that Undo takes back.
    const panel = this;
    this.chat = new Chat(
      {
        get model() {
          return panel.localModel;
        },
        blockSet: BLOCKS,
        domain: CAD_ASSISTANT,
        program: () => project.program(),
        problem: () => runner.problem(),
        notes: () => stlNotes(project.files()),
        uiMode: () => settings.currentMode(),
        checker: () => (engine.ready() ? checker : undefined),
        apply: (next) => project.applyAsStep(next),
        preview: (proposed) => void panel.preview(proposed),
        undo: () => project.undo(),
      },
      host.page,
    );
  }

  /**
   * Which preview is the latest asked for, so that a build that is slow and has
   * been passed over is not shown
   */
  private previewing = 0;

  /**
   * Show what a proposed change builds, faint in the 3D view, built with the
   * same engine as the page. A proposal that cannot be built shows nothing: its
   * problem is in the reply. A build that fails for another reason takes the
   * ghost away and says so.
   *
   * @param proposed The program the change gives, or `undefined` to show
   *                 nothing.
   */
  async preview(proposed: Program | undefined) {
    const mine = ++this.previewing;
    if (!proposed) return this.host.showGhost(undefined);
    const { engine, project, runner } = this.host;
    try {
      await runner.requestFonts(proposed);
      const result = await engine.run(proposed, project.files(), RunPurpose.Check);
      if (mine === this.previewing && !result.problem) this.host.showGhost(result);
    } catch (e) {
      if (e instanceof RunStopped || mine !== this.previewing) return;
      this.host.showGhost(undefined);
      this.host.notify(`The proposed change could not be previewed: ${(e as Error).message}`, true);
    }
  }

  /**
   * Use this model that runs on this computer, instead of the one that
   * downloads.
   */
  useModel(model: LocalModel) {
    this.localModel = model;
  }
}
