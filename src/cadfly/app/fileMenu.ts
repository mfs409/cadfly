import { type StlFiles, addStlFile, removeFile, summarizeStlFiles } from "../language/files";
import { oneDecimal, withCommas } from "../ui/numbers";
import type { Controller, FileMenuView } from "./controller";

/** What the page does to the file menu */
type FileMenuActions = Controller["fileMenu"];

/**
 * The menu of a project's STL files that an import block's file field opens,
 * kept as plain data for a page made of page elements: the files with their
 * sizes, which of them an import block uses, and why the file last chosen was
 * no good. It works on the project's files through its host and never keeps
 * them itself.
 */

/** What the file menu needs from its host */
export interface FileMenuHost {
  /** The project's STL files */
  files(): StlFiles;
  /** The files changed: the host keeps them, and runs the program again */
  setFiles(next: StlFiles): void;
  /** The names of the files that import blocks use, which cannot be removed */
  inUse(): Set<string>;
  /** Say something to the person (that a file was replaced, say) */
  notify(message: string): void;
  /** The menu opened, changed or closed: the page shows it again */
  changed(): void;
}

/** The file menu of the page */
export class FileMenu implements FileMenuActions {
  /**
   * The file the field names, and what to do with the one that is chosen, while
   * the menu is open
   */
  private open: { current: string; pick: (name: string) => void } | undefined;
  /** Why the file that was chosen was no good, until something else is done */
  private problem = "";

  /**
   * Make the menu.
   *
   * @param host What it works on, and tells.
   */
  constructor(private readonly host: FileMenuHost) {}

  /**
   * Open the menu for a field.
   *
   * @param current The file the field names now.
   * @param pick Called with the name of the file that is chosen or added.
   */
  show(current: string, pick: (name: string) => void) {
    this.open = { current, pick };
    this.problem = "";
    this.host.changed();
  }

  /** What the menu says now, or undefined while it is closed. */
  view(): FileMenuView | undefined {
    if (!this.open) return undefined;
    const used = this.host.inUse();
    return {
      current: this.open.current,
      problem: this.problem,
      files: summarizeStlFiles(this.host.files()).map((f) => ({
        name: f.name,
        triangles: withCommas(f.triangles),
        size: [f.size.width, f.size.depth, f.size.height].map(oneDecimal).join(" x "),
        used: used.has(f.name),
      })),
    };
  }

  /** Use this file for the field, and close the menu. */
  pick(name: string) {
    const open = this.open;
    this.close();
    open?.pick(name);
  }

  /** Take a file that nothing uses out of the project. */
  remove(name: string) {
    if (!this.open || this.host.inUse().has(name)) return;
    this.host.setFiles(removeFile(this.host.files(), name));
    this.problem = "";
    this.host.changed();
  }

  /**
   * Add a file to the project and use it. A file with the name of one the
   * project already has replaces it, and the person is told, since the blocks
   * that use it change. A file that is not a good STL file is said to be wrong,
   * and the menu stays open.
   *
   * @param file The file chosen with the file chooser.
   */
  async importFile(file: File) {
    if (!this.open) return;
    try {
      const before = this.host.files();
      const { files, info } = addStlFile(before, file.name, await file.arrayBuffer());
      this.host.setFiles(files);
      this.pick(info.name);
      if (info.name in before) this.host.notify(`Replaced ${info.name}: the blocks that use it now use the new file.`);
    } catch (e) {
      this.problem = (e as Error).message;
      this.host.changed();
    }
  }

  /** Close the menu. */
  close() {
    this.open = undefined;
    this.problem = "";
    this.host.changed();
  }
}
