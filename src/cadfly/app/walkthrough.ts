import type { PageRect } from "blockspression/src/ui/dom";
import { type EditorTarget, parseEditorTarget } from "blockspression/src/ui/editor";
import { WalkthroughPlayer, type WalkthroughHost } from "blockspression/src/ui/walkthrough/player";
import { type WalkthroughScript, readWalkthrough } from "blockspression/src/ui/walkthrough/script";
import { walkthroughTarget } from "../address";
import { fetchProjectText } from "../fetchProject";

/**
 * Playing the walkthrough that the page's address asks for
 * (`?walkthrough=<address>`): a guide over the page that says the steps of a
 * chapter one at a time and rings what each step is about. What a step points
 * at is the name of a page element that carries it as a `data-walk` attribute,
 * or a place in the block workspace (`block:b3`, `field:b3.width`,
 * `script:s1`).
 * The guide's look comes from the walkthrough's own file, so CADFly ships no
 * character.
 */

/** What the walkthrough needs of the block workspace, to point into it */
export interface Workspace {
  /** Where a place is on the page, if some of it is in sight. */
  where(target: EditorTarget): PageRect | undefined;
  /** Scroll so that a place is in sight. */
  show(target: EditorTarget): void;
  /** Ask to be told each time the workspace is drawn, and get what stops the telling. */
  onDrawn(listener: () => void): () => void;
}

/** What the walkthrough needs from the app */
export interface WalkthroughsHost {
  /** Say something to the person. */
  notify(message: string): void;
  /** The block workspace, once it exists. */
  workspace(): Workspace | undefined;
}

/** Plays at most one walkthrough: the one the address asks for, or the explanation of an example. */
export class Walkthroughs {
  /** The guide on the page, while there is one. */
  private player: WalkthroughPlayer | undefined;
  /** What stops the player being told that the workspace was drawn. */
  private unwatch: (() => void) | undefined;
  /** Is the guide on the page an explanation of the project, which ends when the project is replaced? */
  private explaining = false;
  /** Has the app been taken away? */
  private disposed = false;

  /** @param host What the walkthrough needs from the app. */
  constructor(private readonly host: WalkthroughsHost) {}

  /**
   * Play the walkthrough that the address asks for, if it asks for one: fetch
   * it, check it, and put the guide on the page. Says why in the message box
   * when that cannot be done, and plays nothing.
   */
  async startFromAddress() {
    const target = walkthroughTarget(location.search, location.href);
    if (target === undefined) return;
    if ("error" in target) {
      this.host.notify(target.error);
      return;
    }
    try {
      const text = await fetchProjectText(target.url, { pageOrigin: location.origin });
      const script = readWalkthrough(text, target.url.href);
      if (this.disposed) return;
      this.play(script, false);
    } catch (e) {
      this.host.notify(`The walkthrough could not be played: ${(e as Error).message}`);
    }
  }

  /**
   * Explain the project that is open: play a walkthrough that is about its
   * blocks. It goes on while the person changes things, and ends when the
   * project is replaced, because what it points at is in the project that went.
   *
   * @param script The explanation, whose steps name places in the workspace.
   */
  explain(script: WalkthroughScript) {
    this.play(script, true);
  }

  /** The project was replaced: an explanation of the old one has nothing left to point at, so it ends. A walkthrough from the address goes on. */
  projectReplaced() {
    if (this.explaining) this.stop();
  }

  /** The guide is no longer needed: take it off the page. */
  dispose() {
    this.disposed = true;
    this.stop();
  }

  /** Take the guide off the page, if there is one. */
  private stop() {
    this.unwatch?.();
    this.unwatch = undefined;
    this.player?.dispose();
    this.player = undefined;
    this.explaining = false;
  }

  /**
   * Put a guide on the page in place of the one there is.
   *
   * @param script What it says.
   * @param explaining Whether it is an explanation of the project.
   */
  private play(script: WalkthroughScript, explaining: boolean) {
    this.stop();
    const pageHost: WalkthroughHost = {
      locate: (name) => this.locate(name),
      reveal: (name) => {
        const place = parseEditorTarget(name);
        if (place) this.host.workspace()?.show(place);
      },
    };
    this.player = new WalkthroughPlayer(script, pageHost);
    this.explaining = explaining;
    // a ring round a block has to move when the blocks are drawn somewhere else
    this.unwatch = this.host.workspace()?.onDrawn(() => this.player?.refresh());
  }

  /**
   * Where what a step points at is on the page, if it is shown.
   *
   * @param name The `data-walk` name of a page element, or the name of a place in the workspace.
   */
  private locate(name: string) {
    const place = parseEditorTarget(name);
    if (place) return this.host.workspace()?.where(place);
    const found = document.querySelector(`[data-walk="${CSS.escape(name)}"]`);
    if (!found) return undefined;
    const box = found.getBoundingClientRect();
    return { left: box.left, top: box.top, width: box.width, height: box.height };
  }
}
