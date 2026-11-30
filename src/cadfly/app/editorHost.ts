import { fillFaces, inlineUse } from "../language/edit";
import type { StlFiles } from "../language/files";
import { allBlocks } from "../language/program";
import type { RunSnapshot } from "../snapshot";
import type { EditorHost, ToolbarButton } from "../ui/editor";
import type { PageRect } from "../ui/dom";
import type { ModeSpec } from "../ui/modes";
import type { Problem, Program } from "../language/types";
import { openFileMenu } from "../ui/filemenu";
import type { Project } from "./project";
import type { Runner } from "./runner";
import type { Settings } from "./settings";

/**
 * What the block editor is given by the page: the blocks and the ways to change
 * them, what is wrong with them, the project's files and the file menu, the
 * mode, what the measure blocks found, the hull and Make buttons, and the toolbar.
 */

/** What the editor's host is made from: the project, and the page's other parts. */
export interface ProjectEditorHostParts {
  project: Project;
  runner: Runner;
  settings: Settings;
  /** The toolbar's buttons */
  buttons(): ToolbarButton[];
  /** Say something to the person. */
  notify(message: string): void;
}

/**
 * The editor's host as the page gives it: it answers what the editor asks
 * from the project, the runner and the settings. The editor calls its methods
 * on it, so none is handed out on its own.
 */
export class ProjectEditorHost implements EditorHost {
  /**
   * Make the editor's host.
   *
   * @param parts What it is made from.
   */
  constructor(private readonly parts: ProjectEditorHostParts) {}

  /** The blocks as they are now */
  program(): Program {
    return this.parts.project.program();
  }

  /**
   * The person changed the program: it is recorded for undo (unless `undoable`
   * is false), saved and run.
   */
  change(next: Program, options?: { undoable?: boolean }) {
    this.parts.project.change(next, options);
  }

  /** What is wrong with the program, from the latest build */
  problem(): Problem | undefined {
    return this.parts.runner.problem();
  }

  /** Say something to the person. */
  notify(message: string) {
    this.parts.notify(message);
  }

  /** The names of the STL files the project has */
  files(): string[] {
    return Object.keys(this.parts.project.files());
  }

  /**
   * Open the drop-down under an import block's file field.
   *
   * @param at Where the field is.
   * @param current The file now chosen.
   * @param pick Told the name of the file that is chosen.
   */
  chooseFile(at: PageRect, current: string, pick: (name: string) => void) {
    const { project, notify } = this.parts;
    openFileMenu(
      at,
      {
        files: () => project.files(),
        setFiles: (next: StlFiles) => project.setFiles(next),
        inUse: () => new Set(allBlocks(project.program()).flatMap((b) => (b.kind === "import" && b.args.file ? [String(b.args.file)] : []))),
        notify,
      },
      current,
      pick,
    );
  }

  /** How much of each block to offer and show */
  mode(): ModeSpec | undefined {
    return this.parts.settings.currentMode();
  }

  /** What a measure block found the last time it ran (the variables it set), if it has run */
  measurements(blockId: string): Record<string, number> | undefined {
    return this.parts.runner.lastBuild()?.measurements[blockId];
  }

  /**
   * A block's own button was pressed: the Make button on a use, or the hull
   * button on the faces of a solid.
   *
   * @param blockId The block whose button it was.
   * @param id Which button it was.
   */
  pressButton(blockId: string, id: string) {
    const { project, runner, notify } = this.parts;
    if (id === "make") {
      // the script's blocks take the use's place: one step to undo
      const made = inlineUse(project.program(), blockId);
      if ("refused" in made) {
        notify(`This use was not replaced: ${made.refused}.`);
        return;
      }
      project.record();
      project.setProgram(made.program);
      const renamed = Object.entries(made.renamed).map(([from, to]) => `${from} is now ${to}`);
      notify(`Put the blocks of the script here, with a set for each input${renamed.length ? ` (${renamed.join(", ")}, since this script already has those names)` : ""}.`);
      return;
    }
    if (id !== "hull") return;
    const lastBuild: RunSnapshot | undefined = runner.lastBuild();
    // the faces come from the last build, which is of this program only if nothing has changed since
    if (!lastBuild || runner.lastBuildProgram() !== project.program()) {
      notify("The blocks have changed since the last build: wait for the build to finish, then press hull again.");
      return;
    }
    // fill an empty faces section with the faces the solid's hull is made of: a valid shape to edit from, one face at a time
    const faces = lastBuild.hullFaces[blockId];
    if (!faces?.length) {
      notify("The hull is not worked out yet: the solid has a problem (shown in red) or fewer than 4 vertices that make a solid.");
      return;
    }
    project.record();
    project.setProgram(fillFaces(project.program(), blockId, faces));
    notify(`Filled in the ${faces.length} faces of the hull, each listed counterclockwise as seen from outside. Turn on show labels on the faces to see them in the view: the outside is the solid side.`);
  }

  /** The toolbar's buttons */
  buttons(): ToolbarButton[] {
    return this.parts.buttons();
  }
}
