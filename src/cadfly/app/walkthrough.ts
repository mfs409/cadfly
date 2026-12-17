import { WalkthroughPlayer, type WalkthroughHost } from "blockspression/src/ui/walkthrough/player";
import { readWalkthrough } from "blockspression/src/ui/walkthrough/script";
import { walkthroughTarget } from "../address";
import { fetchProjectText } from "../fetchProject";

/**
 * Playing the walkthrough that the page's address asks for
 * (`?walkthrough=<address>`): a guide over the page that says the steps of a
 * chapter one at a time and rings what each step is about. What a step points
 * at is the name of a page element that carries it as a `data-walk` attribute.
 * The guide's look comes from the walkthrough's own file, so CADFly ships no
 * character.
 */

/** What the walkthrough needs from the app */
export interface WalkthroughsHost {
  /** Say something to the person. */
  notify(message: string): void;
}

/** Plays at most one walkthrough, the one the address asks for. */
export class Walkthroughs {
  /** The guide on the page, while there is one. */
  private player: WalkthroughPlayer | undefined;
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
      const pageHost: WalkthroughHost = {
        locate: (name) => this.locate(name),
      };
      this.player = new WalkthroughPlayer(script, pageHost);
    } catch (e) {
      this.host.notify(`The walkthrough could not be played: ${(e as Error).message}`);
    }
  }

  /** The guide is no longer needed: take it off the page. */
  dispose() {
    this.disposed = true;
    this.player?.dispose();
    this.player = undefined;
  }

  /**
   * Where the page element with a name is on the page, if it is shown.
   *
   * @param name The `data-walk` name of the element.
   */
  private locate(name: string) {
    const found = document.querySelector(`[data-walk="${CSS.escape(name)}"]`);
    if (!found) return undefined;
    const box = found.getBoundingClientRect();
    return { left: box.left, top: box.top, width: box.width, height: box.height };
  }
}
