import { WORKER_MESSAGE_SKIP_WAITING } from "./protocol";

/**
 * Telling the person that a new version is ready, and letting them take it
 * when they choose. A new version installs in the background and waits; it
 * takes over only when the person presses the button, because they may be in
 * the middle of an edit. Nothing here ever reloads the page by itself.
 */

/** A worker that is waiting to take over. */
export interface WaitingWorker {
  /** Send it a message. */
  postMessage(message: { type: string }): void;
}

/** What the notice needs from the browser. */
export interface UpdateHost {
  /**
   * Is a worker controlling the page now? (Before the first worker takes over,
   * there is nothing to update.)
   */
  isControlled(): boolean;
  /** The worker that has installed and is waiting, if there is one. */
  waitingWorker(): WaitingWorker | undefined;
  /** Call `listener` whenever a new worker may have finished installing. */
  onInstalled(listener: () => void): void;
  /** Call `listener` whenever the worker that controls the page changes. */
  onControllerChange(listener: () => void): void;
  /** Load the page again. */
  reload(): void;
}

/**
 * Whether a new version is ready, and the way to take it. The page shows a
 * notice while `ready()` is true, and `apply()` is the button.
 */
export class UpdateNotice {
  /** Is a new version ready to be taken? */
  private isReady = false;
  /**
   * Has the person asked to take it? Only then does a change of worker reload
   * the page.
   */
  private applying = false;
  /** Who is told when `ready()` changes. */
  private readonly listeners = new Set<() => void>();
  /** Was a worker controlling the page before the latest change of worker? */
  private wasControlled: boolean;

  /** Start watching for a new version, and note one that is already waiting. */
  constructor(private readonly host: UpdateHost) {
    this.wasControlled = host.isControlled();
    host.onInstalled(() => this.check());
    host.onControllerChange(() => this.controllerChanged());
    this.check();
  }

  /** True while a new version is ready to be taken. */
  ready(): boolean {
    return this.isReady;
  }

  /**
   * Call `listener` whenever `ready()` changes.
   *
   * @returns A function that stops the calls.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /**
   * Take the new version: ask the waiting worker to take over, and load the
   * page again once it has. If none is waiting (another tab already took it),
   * the page loads again at once.
   */
  apply(): void {
    const waiting = this.host.waitingWorker();
    if (!waiting) return this.host.reload();
    this.applying = true;
    waiting.postMessage({ type: WORKER_MESSAGE_SKIP_WAITING });
  }

  /**
   * Note a worker that is waiting, if the page is under another worker's
   * control.
   */
  private check(): void {
    if (this.host.isControlled() && this.host.waitingWorker()) this.setReady();
  }

  /**
   * The controlling worker changed: load the page again if the person asked,
   * and otherwise tell them the page is out of date.
   */
  private controllerChanged(): void {
    const replaced = this.wasControlled;
    this.wasControlled = true;
    if (this.applying) return this.host.reload();
    // the very first worker taking over an open page is not news, but a replacement is: the page's files have just been replaced
    if (replaced) this.setReady();
  }

  /** Mark a new version as ready, and tell the listeners if that is news. */
  private setReady(): void {
    if (this.isReady) return;
    this.isReady = true;
    for (const listener of [...this.listeners]) listener();
  }
}
