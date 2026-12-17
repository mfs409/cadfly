import { CAD_BLOCKS } from "../cad/definitions";
import { fillFaces, inlineUse } from "../cad/programOps";
import type { RunSnapshot } from "../snapshot";
import type { EditorHost } from "blockspression/src/ui/editor";
import type { ModeSpec } from "blockspression/src/language/modes";
import type { Problem, Program } from "blockspression/src/language/types";
import type { Project } from "./project";
import type { Runner } from "./runner";
import type { Settings } from "./settings";

/**
 * What the block editor is given by the page: the blocks and the ways to change
 * them, what is wrong with them, the project's files, the
 * mode, what the measure blocks found, and the hull and Make buttons.
 */

/**
 * What the bridge to the editor needs: the project, and the page's other
 * parts.
 */
export interface ProjectEditorBridgeHost {
  /** The project, which holds the program and the STL files */
  project: Project;
  /** The runner, which builds the program and knows its problem */
  runner: Runner;
  /** The settings, which say what mode is in force */
  settings: Settings;
  /** Say something to the person. */
  notify(message: string, isProblem?: boolean, undo?: boolean): void;
  /**
   * Choose an asset for an asset field in a menu of the page's own, if it has
   * one
   */
  pickFile?(current: string, pick: (name: string) => void): void;
}

/**
 * The editor's host as the page gives it: it answers what the editor asks
 * from the project, the runner and the settings. The editor calls its methods
 * on it, so none is handed out on its own.
 *
 * Many of its methods only pass the editor's question on to the project, the
 * runner or the settings. That is deliberate: it is the one place where the
 * editor meets the rest of the app, so that the editor can be taken out and
 * used with another host.
 */
export class ProjectEditorBridge implements EditorHost {
  /**
   * Ask the page for an asset, when it has a menu of its own: the editor opens
   * its own menu when this is missing.
   */
  readonly pickAsset?: (assetKind: string, current: string, pick: (name: string) => void) => void;

  /** The block kinds of CADFly. */
  readonly blockSet = CAD_BLOCKS;

  /**
   * Make the bridge.
   *
   * @param host What it needs from the page.
   */
  constructor(private readonly host: ProjectEditorBridgeHost) {
    const pickFile = host.pickFile;
    if (pickFile) this.pickAsset = (_assetKind, current, pick) => pickFile(current, pick);
  }

  /** The blocks as they are now */
  program(): Program {
    return this.host.project.program();
  }

  /**
   * The person changed the program: it is recorded for undo (unless `undoable`
   * is false), saved and run.
   */
  change(next: Program, options?: { undoable?: boolean }) {
    this.host.project.change(next, options);
  }

  /** What is wrong with the program, from the latest build */
  problem(): Problem | undefined {
    return this.host.runner.problem();
  }

  /** Say something to the person. */
  notify(message: string, isProblem?: boolean, undo?: boolean) {
    this.host.notify(message, isProblem, undo);
  }

  /** The names of the project's assets of one kind: its STL files */
  assets(assetKind: string): string[] {
    return assetKind === "stl" ? Object.keys(this.host.project.files()) : [];
  }

  /** How much of each block to offer and show */
  mode(): ModeSpec | undefined {
    return this.host.settings.currentMode();
  }

  /**
   * What a measure block found the last time it ran (the variables it set), if
   * it has run
   */
  measurements(blockId: string): Record<string, number> | undefined {
    return this.host.runner.lastBuild()?.measurements[blockId];
  }

  /**
   * A block's own button was pressed: the Make button on a use, or the hull
   * button on the faces of a solid (the solid is the block that has it).
   *
   * @param blockId The block whose button it was.
   * @param id Which button it was.
   */
  pressButton(blockId: string, id: string) {
    const { project, runner, notify } = this.host;
    if (id === "make") {
      // the script's blocks take the use's place: one step to undo
      const made = inlineUse(project.program(), blockId);
      if ("refused" in made) {
        notify(`This use was not replaced: ${made.refused}.`, true);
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
      notify("The blocks have changed since the last build: wait for the build to finish, then press hull again.", true);
      return;
    }
    // fill an empty faces section with the faces the solid's hull is made of: a valid shape to edit from, one face at a time
    const faces = lastBuild.hullFaces[blockId];
    if (!faces?.length) {
      notify("The hull is not worked out yet: the solid has a problem (shown in red) or fewer than 4 vertices that make a solid.", true);
      return;
    }
    project.record();
    project.setProgram(fillFaces(project.program(), blockId, faces));
    notify(`Filled in the ${faces.length} faces of the hull, each listed counterclockwise as seen from outside. Turn on show labels on the faces to see them in the view: the outside is the solid side.`);
  }
}
