import { RunStopped } from "../engine";
import { type ExportChoice, exportFile } from "../exportStl";
import { EXAMPLES, exampleById } from "../examples";
import { PROJECT_FILE_NAME, serializeProject } from "blockspression/src/language/format";
import { createEmptyProgram, isBlank } from "blockspression/src/language/program";
import type { Problem } from "blockspression/src/language/types";
import type { RunSnapshot } from "../snapshot";
import { el } from "blockspression/src/ui/dom";
import { type ExampleCard, addExampleToProject, exampleCards } from "../ui/menus";
import { openProjectFile } from "./openProjectFile";
import type { Project } from "./project";
import type { Settings } from "./settings";

/**
 * What the project's buttons do, apart from how they are shown: start a new
 * program, save the project, open a file in its place, open an example or add
 * it, and save an STL. They know nothing of how a button is drawn.
 */

/**
 * How long (ms) a saved file's address is kept before it is let go: long enough
 * for any browser to start the download
 */
const DOWNLOAD_URL_LIFE = 60_000;

/**
 * Give the person a file: save `data` under `name`. The file's address is let
 * go after a while, not at once, since some browsers (iPad Safari) have not
 * begun the download by then.
 *
 * @param name What the file is called.
 * @param data What is in it.
 * @param type Its media type.
 */
export function download(name: string, data: BlobPart, type: string) {
  const a = el("a");
  const url = URL.createObjectURL(new Blob([data], { type }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_LIFE);
}

/** What the actions need from the page. */
export interface ProjectActionsHost {
  /** The project the actions act on: its blocks, files and history. */
  project: Project;
  /** The mode and the assistant switch. */
  settings: Settings;
  /**
   * The latest build that made something, which is what the STL is made from
   */
  lastShapes(): RunSnapshot | undefined;
  /**
   * Build the program as it is now, with the hidden shapes in the result.
   * Rejects if the build is stopped or fails.
   */
  buildWithHidden(): Promise<RunSnapshot>;
  /** What is wrong with the program, from the latest build */
  problem(): Problem | undefined;
  /** Say something to the person. */
  notify(message: string, isProblem?: boolean): void;
}

/** The project's actions, for one page. */
export class ProjectActions {
  /**
   * @param host What the actions act on.
   */
  constructor(private readonly host: ProjectActionsHost) {}

  /** Is there something that a new program would throw away? */
  canStartNew(): boolean {
    const { project } = this.host;
    return !isBlank(project.program()) || Object.keys(project.files()).length > 0;
  }

  /** Start a new, empty program, after asking if there is something to lose. */
  startNew() {
    if (this.host.project.okToReplace("Start a new, empty program?")) this.host.project.replace(createEmptyProgram(), {});
  }

  /** Is there something to save? */
  canSave(): boolean {
    return !isBlank(this.host.project.program());
  }

  /** Save the project as a file. */
  save() {
    const { project, notify } = this.host;
    download(PROJECT_FILE_NAME, serializeProject(project.program(), project.files()), "application/json");
    project.markSaved();
    // the download itself shows nothing on some browsers, and a message from before would still be on the screen
    notify(`Saved ${PROJECT_FILE_NAME}: look for it in your downloads folder.`);
  }

  /**
   * Open a project file in place of the project.
   *
   * @param file The file the person chose.
   */
  async openFile(file: File) {
    await openProjectFile(file, this.host);
  }

  /** Can an STL be saved? */
  canSaveStl(): boolean {
    return !!this.host.lastShapes()?.combined;
  }

  /**
   * The examples this mode can show, as cards: each has a name, what it shows,
   * and the tab and section it is under.
   */
  examples(): ExampleCard[] {
    return exampleCards(EXAMPLES, this.host.settings.currentMode());
  }

  /**
   * Open an example in place of the project, after asking if there is something
   * to lose.
   *
   * @param id Which example.
   * @returns True if the example replaced the project, and false if there is
   *          no such example or the person chose to keep the project.
   */
  replaceWithExample(id: string): boolean {
    const example = exampleById(id);
    if (!example || !this.host.project.okToReplace(`Open the ${example.name} example?`)) return false;
    this.host.project.replace(structuredClone(example.program));
    this.host.notify(example.description);
    return true;
  }

  /**
   * Add an example to the project, as a step that Undo takes back.
   *
   * @param id Which example.
   */
  addExample(id: string) {
    const { project, settings, notify } = this.host;
    const example = exampleById(id);
    if (!example) return;
    const outcome = addExampleToProject(project.program(), project.files(), example, settings.currentMode());
    if ("refused" in outcome) {
      notify(outcome.refused, true);
      return;
    }
    project.applyAsStep(outcome.program);
    notify(outcome.notice);
  }

  /**
   * Give the person the STL they chose. Hidden shapes need a build of their
   * own, since the one on screen leaves them out.
   *
   * A problem of any kind is said to the person, and never thrown. The
   * promise ends when the file was given or when nothing could be saved.
   *
   * @param choice One file or a zip of parts, with or without the hidden
   *               shapes.
   */
  async saveStl(choice: ExportChoice) {
    const { notify } = this.host;
    let shapes = this.host.lastShapes();
    if (choice.withHidden) {
      try {
        shapes = await this.host.buildWithHidden();
      } catch (e) {
        notify(e instanceof RunStopped ? "The build with the hidden shapes was stopped, so nothing was saved." : "The build with the hidden shapes did not work, so nothing was saved.", !(e instanceof RunStopped));
        return;
      }
    }
    let file: ReturnType<typeof exportFile> | undefined;
    try {
      file = shapes && exportFile(shapes, choice);
    } catch (e) {
      notify(`The STL could not be saved: ${(e as Error).message}`, true);
      return;
    }
    if (!shapes || !file) {
      notify(choice.withHidden ? "There is nothing to save: no shape is drawn or hidden." : "There is nothing to save.");
      return;
    }
    if (this.host.problem() || shapes.problem) notify("This STL is the last build that worked, and may not match the blocks: a block has a problem.", true);
    try {
      download(file.name, file.data, file.type);
    } catch (e) {
      notify(`The STL could not be saved: ${(e as Error).message}`, true);
    }
  }
}
