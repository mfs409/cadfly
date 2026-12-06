import type { FileStore } from "../../src/cadfly/app/fileStore";

/**
 * Files kept in memory, which is nowhere at all: a stand-in for the browser's
 * store, whose entries a test can look at directly.
 */
export class MemoryStore implements FileStore {
  /** What is held, by name: tests look at it directly. */
  readonly entries: Record<string, unknown>;

  /**
   * @param initial What is in it to begin with.
   */
  constructor(initial: Record<string, unknown> = {}) {
    this.entries = { ...initial };
  }

  /** Every entry, by name */
  async load(): Promise<Record<string, unknown>> {
    return { ...this.entries };
  }

  /** Keep one file, replacing what is there. */
  async put(name: string, data: string): Promise<void> {
    this.entries[name] = data;
  }

  /** Forget one file (nothing happens if it is not there). */
  async remove(name: string): Promise<void> {
    delete this.entries[name];
  }
}
