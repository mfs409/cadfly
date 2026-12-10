import { BLOCKS } from "../cad/blocks";
import { PROJECT_EXTENSION, isProjectFileName, parseProject } from "blockspression/src/language/format";
import { type StlFiles, validateStlFiles } from "../cad/files";
import type { Program } from "blockspression/src/language/types";

/**
 * Opening a project file the person gave: read it, check it, and replace the
 * blocks and STL files with it after asking if there are unsaved blocks. A file
 * that is not a good project is reported and nothing changes.
 */

/** What opening a project file needs of the project. */
export interface OpenFileProject {
  /**
   * Ask before replacing blocks that were not saved.
   *
   * @param what What is about to happen, for the question.
   * @returns True if it is all right to go on.
   */
  okToReplace(what: string): boolean;
  /**
   * Replace everything with the program of the file, as one step.
   *
   * @param next The new blocks.
   * @param nextFiles The project's files too, if they are replaced.
   */
  replace(next: Program, nextFiles?: StlFiles): void;
}

/** What opening a project file needs of the settings. */
export interface OpenFileSettings {
  /** Say which blocks of the program the mode does not offer. */
  noteHiddenBlocks(): void;
}

/** What opening a project file needs from the page. */
export interface OpenFileHost {
  /** The project that is replaced, and that is asked about unsaved blocks. */
  project: OpenFileProject;
  /** Where the blocks the mode does not offer are reported, once the project is open. */
  settings: OpenFileSettings;
  /** Say something to the person. */
  notify(message: string, isProblem?: boolean): void;
}

/**
 * Open a project file in place of the current project.
 *
 * The change is one step that Undo takes back. A file whose name does not end
 * in the project extension, or whose text is not a good project, is reported to
 * the person, and the project is left as it is. So is a project that the person
 * decides not to replace.
 *
 * @param file The file the person chose or dropped.
 * @param host What opening it needs from the page.
 * @returns True if the project was replaced.
 */
export async function openProjectFile(file: File, host: OpenFileHost): Promise<boolean> {
  if (!isProjectFileName(file.name)) {
    host.notify(`${file.name}: that is not a ${PROJECT_EXTENSION} file`, true);
    return false;
  }
  try {
    const loaded = parseProject(BLOCKS, await file.text(), validateStlFiles);
    if (!host.project.okToReplace(`Load ${file.name}?`)) return false;
    host.project.replace(loaded.program, loaded.files);
    host.settings.noteHiddenBlocks();
    return true;
  } catch (e) {
    host.notify(`${file.name}: ${(e as Error).message}`, true);
    return false;
  }
}
