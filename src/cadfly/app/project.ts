import { describeSource, loadTarget, projectNameOf, withoutLoadParam } from "../address";
import { LoadError, fetchProjectText } from "../fetchProject";
import { keepOnlyMeshesNamed } from "../geometry/stl";
import { History, type ProjectState, copyForHistory, replacingFileData, sameFileNames } from "../history";
import { CAD_BLOCKS } from "../cad/definitions";
import { carryViewState } from "blockspression/src/language/edit";
import { readProject } from "../cad/oldFiles";
import type { StlFiles } from "../cad/files";
import { serializeProject } from "blockspression/src/language/format";
import { createEmptyProgram, isBlank } from "blockspression/src/language/program";
import type { Program } from "blockspression/src/language/types";
import { unsavedChanges, contentText } from "../unsaved";
import { FilePersister, IndexedDbStore } from "./fileStore";
import { readStored, writeStored } from "../ui/storage";

/**
 * The project: the blocks and the STL files they use, the history of changes to
 * them, what is kept in the browser between visits (the blocks in local
 * storage, the files in IndexedDB), whether anything was changed since it was
 * saved, and the ways a whole project is replaced (a file, an example, New, a
 * project the page's address names, undo and redo). Whatever must follow a
 * change (building, drawing, a message) is left to the host.
 */

/** Where the program is kept between visits */
const STORAGE_KEY = "cadfly.program";
/** Where an older version kept the project's STL files, as one piece of text: they now go in IndexedDB, and this is read once and cleared */
const OLD_FILES_KEY = "cadfly.files";

/** Where a saved program that could not be read is kept, so that the next change does not write over it. */
const UNREADABLE_KEY = "cadfly.program.unreadable";

/** What the project needs from the page it is in. */
export interface ProjectHost {
  /** The blocks or the files changed: build the program after a short wait. */
  schedule(): void;
  /** The files have been brought back from the browser: builds may begin, and the first one is wanted now. */
  filesReady(): void;
  /** The project was replaced: frame the model again when the next shape appears. */
  reframe(): void;
  /** Draw the editor again. */
  redraw(): void;
  /** Take the message about the last thing that happened away, since the blocks changed. */
  clearNotice(): void;
  /** Say something to the person, and keep it until the next change. */
  notify(message: string): void;
  /** A whole project was loaded: say which of its blocks this mode does not offer. */
  loaded(): void;
  /** The project was replaced by one from outside, so whatever pointed into the old blocks is out of date. */
  replaced?(): void;
}

/**
 * The project. Its methods use the project they are called on, so to hand one
 * to code that calls it on its own, wrap it: `() => project.undo()`.
 */
export class Project {
  /** The blocks as they are now. */
  private blocks: Program = createEmptyProgram();
  /** The STL files the project carries, for import blocks */
  private stlFiles: StlFiles = {};
  /** Undo and redo take back (and bring back) the blocks and the files together, so that blocks never name a file the project does not have */
  private readonly history = new History<ProjectState>(copyForHistory);
  /**
   * Have the project's files been brought back from the browser? Nothing is
   * written before they have, since what is stored would be lost.
   */
  private filesLoaded = false;
  /** Where the project's files are kept between visits: in IndexedDB, which holds far more than local storage. */
  private readonly filePersister = new FilePersister(new IndexedDbStore());
  /** The blocks, as text without how they are shown, when they were last saved (or loaded, or are an unchanged example) */
  private savedProgramText = "";
  /** The files when they were last saved. Files are never changed in place, so they are told apart by what they hold. */
  private savedFiles: StlFiles = {};
  /**
   * Whether a message was already shown about the browser not keeping
   * something: it is said once, not after every change.
   */
  private storageWarned = false;

  /**
   * Make the project.
   *
   * @param host What follows from a change.
   */
  constructor(private readonly host: ProjectHost) {}

  /** The blocks as they are now */
  program(): Program {
    return this.blocks;
  }

  /** The STL files the project carries, for import blocks */
  files(): StlFiles {
    return this.stlFiles;
  }

  /** Can a step be taken back? */
  canUndo(): boolean {
    return this.history.canUndo();
  }

  /** Can a step be brought back? */
  canRedo(): boolean {
    return this.history.canRedo();
  }

  /** Go back one step, if there is one. */
  undo() {
    const prev = this.history.undo(this.projectState());
    if (prev) this.restore(prev);
  }

  /** Go forward one step, if there is one. */
  redo() {
    const next = this.history.redo(this.projectState());
    if (next) this.restore(next);
  }

  /**
   * The person changed the blocks. A change that changes nothing (a field left
   * as it was) is not a step, and builds nothing.
   *
   * @param next The new blocks.
   * @param options `undoable: false` for a change to how the blocks are shown.
   */
  change(next: Program, options?: { undoable?: boolean }) {
    // a change that changes nothing (a field left as it was) is not a step, and builds nothing
    if (JSON.stringify(next) === JSON.stringify(this.blocks)) {
      this.host.redraw();
      return;
    }
    if (options?.undoable !== false) this.history.record(this.projectState());
    this.setProgram(next);
  }

  /** Keep the current state as a step to undo to. */
  record() {
    this.history.record(this.projectState());
  }

  /**
   * Make this the program: clear the notice, keep it in the browser, and have
   * it built and drawn. It does not touch the history, which the caller
   * decides.
   *
   * @param next The new blocks.
   */
  setProgram(next: Program) {
    this.blocks = next;
    this.host.clearNotice();
    this.keepProgram();
    this.host.schedule();
    this.host.redraw();
  }

  /** The blocks were changed from outside (by the assistant, or by adding an example): one step that Undo takes back. */
  applyAsStep(next: Program) {
    this.history.record(this.projectState());
    if (isBlank(this.blocks)) this.host.reframe();
    this.setProgram(next);
  }

  /**
   * The person added a file, took one away, or loaded one again under a name
   * the project has. Adding and removing can be undone; loading a file again
   * cannot, and no earlier state keeps the old file.
   */
  setFiles(next: StlFiles) {
    if (sameFileNames(this.stlFiles, next)) {
      for (const [name, data] of Object.entries(next)) if (this.stlFiles[name] !== data) this.history.amendAll(replacingFileData(name, data));
    } else {
      this.history.record(this.projectState());
    }
    this.applyFiles(next);
    this.host.schedule();
  }

  /**
   * Replace everything with a program that came from outside (a file, an
   * example, New), as one step that Undo takes back. It counts as saved, since
   * it can be had again.
   *
   * @param next The new blocks.
   * @param nextFiles The project's files too, if they are replaced.
   */
  replace(next: Program, nextFiles?: StlFiles) {
    this.history.record(this.projectState());
    this.host.reframe();
    this.host.replaced?.();
    if (nextFiles && (Object.keys(nextFiles).length || Object.keys(this.stlFiles).length)) this.applyFiles(nextFiles);
    this.setProgram(next);
    this.markSaved();
  }

  /** Take the project as it is now to be the saved one. */
  markSaved() {
    this.savedProgramText = contentText(CAD_BLOCKS, this.blocks);
    this.savedFiles = this.stlFiles;
  }

  /**
   * Ask before replacing blocks that were not saved (nothing to ask when there
   * are none, or they were saved).
   *
   * @param what What is about to happen, for the question.
   * @returns True if it is all right to go on.
   */
  okToReplace(what: string): boolean {
    return !this.unsaved() || confirm(`${what}\n\nThe blocks you have now have not been saved since you last changed them (Save keeps them in a file). Go ahead and replace them?`);
  }

  /** Bring back the last program and its files, then open the project the address names, if any. */
  start() {
    // The blocks come back at once. They are read apart from the files: a file that cannot be read must not lose the blocks.
    const savedProgram = readStored(STORAGE_KEY);
    if (savedProgram) {
      try {
        this.blocks = readProject(savedProgram).program;
      } catch {
        // it cannot be read: start empty, but keep it, since the next change would write over it
        const kept = writeStored(UNREADABLE_KEY, savedProgram);
        this.host.notify(
          kept
            ? "The blocks saved in this browser could not be read, so you are starting empty. The old text is kept in this browser's storage in case it can be recovered."
            : "The blocks saved in this browser could not be read, so you are starting empty, and the old text could not be kept.",
        );
      }
    }
    this.host.redraw();
    /**
     * The files come back from IndexedDB (and, once, from where an older
     * version kept them). The first build starts when they are here; until
     * then nothing is built, since a program that imports a file cannot be. A
     * file that cannot be read is left out and named; the others come back.
     */
    void (async () => {
      const startFiles = this.stlFiles;
      let stored = { files: {} as StlFiles, skipped: [] as string[] };
      let storeFailed = false;
      try {
        stored = await this.filePersister.load();
      } catch {
        storeFailed = true;
      }
      const older = await this.filePersister.migrate(readStored(OLD_FILES_KEY), () => writeStored(OLD_FILES_KEY, ""));
      // what the person did before the stored files arrived wins over them
      const next = { ...older, ...stored.files, ...(this.stlFiles !== startFiles ? this.stlFiles : {}) };
      this.filesLoaded = true;
      if (Object.keys(next).length) this.applyFiles(next);
      void this.keepFiles();
      if (storeFailed) this.warnStorage("This browser would not open its storage for the files, so they will be lost when the page closes. Save keeps the project, files and all, in a file.");
      else if (stored.skipped.length) this.host.notify(`Some saved files could not be read and were left out: ${stored.skipped.join(", ")}.`);
      // the engine loads (with the text block's fonts) while the first build waits for it
      this.host.filesReady();
      // a project the address asks for opens once what was stored has come back
      void this.openFromAddress();
    })();
  }

  /** The project as it is now, for the history */
  private projectState(): ProjectState {
    return { program: this.blocks, files: this.stlFiles };
  }

  /**
   * Say, once, that the browser would not keep something between visits.
   *
   * @param message What to say.
   */
  private warnStorage(message: string) {
    if (this.storageWarned) return;
    this.storageWarned = true;
    this.host.notify(message);
  }

  /**
   * Keep the blocks in the browser. If it will not (a private window, a full
   * disk), the older blocks it holds are forgotten too, so that they cannot
   * come back in place of these, and the person is told once.
   */
  private keepProgram() {
    if (writeStored(STORAGE_KEY, serializeProject(this.blocks))) return;
    writeStored(STORAGE_KEY, "");
    this.warnStorage("This browser would not keep the blocks for your next visit. Save keeps them in a file.");
  }

  /**
   * Make the browser's copy of the files the same as the project's: only the
   * files that changed are written. Nothing is written before the stored files
   * have been brought back, since what is stored would be lost; once they are,
   * the files that are there are saved. If the browser will not keep them, they
   * last until the page closes, and the person is told once.
   */
  private async keepFiles() {
    if (!this.filesLoaded) return;
    const failed = await this.filePersister.save(this.stlFiles);
    if (failed.length) this.warnStorage(`This browser would not keep ${failed.length === 1 ? failed[0] : "all the files"} for your next visit: ${failed.length === 1 ? "it" : "they"} will be lost when the page closes. Save keeps the project, files and all, in a file.`);
  }

  /**
   * Take a new set of files. This does not build the program (the caller
   * does, once, after the program is set too) and does not touch the history:
   * whether a change to the files is an undo step is decided by whoever calls
   * it.
   *
   * @param next The files.
   */
  private applyFiles(next: StlFiles) {
    this.stlFiles = next;
    keepOnlyMeshesNamed(Object.keys(this.stlFiles)); // frees the parsed files that were removed
    void this.keepFiles();
    this.host.redraw();
  }

  /** True if there is something here that was not saved since it last changed */
  private unsaved(): boolean {
    return unsavedChanges(CAD_BLOCKS, this.blocks, this.stlFiles, this.savedProgramText, this.savedFiles);
  }

  /**
   * Put the project back as a state of the history had it: the files first,
   * since the blocks may use them. What is folded, opened or moved stays as it
   * is now, since those are not steps to undo.
   *
   * @param to The state to go back (or forward) to.
   */
  private restore(to: ProjectState) {
    if (to.files !== this.stlFiles) this.applyFiles(to.files);
    this.setProgram(carryViewState(to.program, this.blocks));
  }

  /**
   * Open the project that the page's address asks for (`?load=<address>`), if
   * it asks for one: fetch it, check it like a chosen file, and replace the
   * blocks and files with it after asking if there are unsaved blocks. Whatever
   * happens (opened, refused, declined, failed), the request is taken out of the
   * address afterwards, so reloading the page does not replace later edits.
   */
  private async openFromAddress() {
    const target = loadTarget(location.search, location.href);
    if (target === undefined) return;
    try {
      if ("error" in target) throw new LoadError(target.error);
      const label = describeSource(target.url);
      this.host.notify(`Opening ${label}…`);
      const text = await fetchProjectText(target.url, { pageOrigin: location.origin });
      let loaded: ReturnType<typeof readProject>;
      try {
        loaded = readProject(text);
      } catch (e) {
        throw new LoadError(`${label}: ${(e as Error).message}`);
      }
      const name = projectNameOf(target.url);
      if (!this.okToReplace(`Open ${name} from ${target.url.host}?`)) {
        this.host.notify("");
        return;
      }
      this.replace(loaded.program, loaded.files);
      this.host.notify(`Opened ${name} from ${target.url.host}.`);
      this.host.loaded();
    } catch (e) {
      this.host.notify((e as Error).message);
    } finally {
      try {
        window.history.replaceState(null, "", location.pathname + withoutLoadParam(location.search) + location.hash);
      } catch {
        // a page that is not allowed to change its address keeps it
      }
    }
  }
}
