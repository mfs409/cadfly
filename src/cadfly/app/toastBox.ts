import { type ToastFacts, type ToastModel, NEW_TOAST, toastDismissed, toastNoticeCleared, toastNoticeExpired, toastTold, viewToast } from "../toast";
import type { ToastLook } from "../ui/wordlook";

/**
 * What the message box over the workspace says and when: what is wrong with the
 * program, what just happened, or that a build is going on. It is a box and not
 * a line in a bar, so that a long message can be read in full. It can be
 * dismissed, and a notice goes away after a few seconds. What it says and when
 * it is shown are decided by plain rules that need no page; this keeps the
 * rules' state and the notice's timer, and hands what to show to its host.
 */

/** How long (ms) a notice stays up. */
const NOTICE_LIFE = 9000;

/** What the message box needs from whoever owns it */
export interface ToastHost {
  /** What is going on besides the notice, asked whenever the box is drawn */
  facts(): ToastFacts;
  /** Show the box saying this, or take it away (undefined) */
  show(look: ToastLook | undefined): void;
}

/**
 * The message box's state. Its methods use the box they are called on, so to
 * hand one to code that calls it on its own, wrap it: `() => toast.refresh()`.
 */
export class ToastBox {
  /** What the box has been told and has shown. */
  private model: ToastModel = NEW_TOAST;
  /** The timer that takes a notice away after a few seconds. */
  private expiry = 0;
  /**
   * Is the person pointing at the box or reading it with the keyboard? The
   * notice stays up while that is so, and its few seconds start again after.
   */
  private held = false;

  /**
   * Make the message box. It draws nothing until it is first refreshed.
   *
   * @param host What it needs from whoever owns it.
   */
  constructor(private readonly host: ToastHost) {}

  /**
   * The person dismissed the box: take it away until something else is said.
   */
  dismiss() {
    this.model = toastDismissed(this.model);
    clearTimeout(this.expiry);
    this.host.show(undefined);
  }

  /**
   * The person started or stopped pointing at the box or reading it: a notice
   * is not taken away by its timer while that goes on.
   *
   * @param on Is the box held?
   */
  hold(on: boolean) {
    this.held = on;
    this.refresh();
  }

  /**
   * Stop the timer that takes a notice away, for good (the page is closing).
   */
  dispose() {
    clearTimeout(this.expiry);
  }

  /**
   * Give a notice: it is shown even if the same words were dismissed before.
   * News goes away after a few seconds; a notice about something that went
   * wrong stays until the person dismisses it or the program changes.
   *
   * @param message What to say.
   * @param isProblem Is it about something that went wrong?
   * @param undo Does it offer to take back what it says was done?
   */
  say(message: string, isProblem = false, undo = false) {
    this.model = toastTold(this.model, message, isProblem, undo);
    this.refresh();
  }

  /** Take the notice away and draw the box again (the program changed). */
  clear() {
    this.model = toastNoticeCleared(this.model);
    this.refresh();
  }

  /**
   * Take the notice away without drawing the box again (the editor is about to
   * be).
   */
  forget() {
    this.model = toastNoticeCleared(this.model);
  }

  /**
   * Draw the box as the rules say, and keep the notice's timer. Call it when
   * what is going on may have changed.
   */
  refresh() {
    const next = viewToast(this.model, this.host.facts());
    this.model = next.model;
    const view = next.view;
    clearTimeout(this.expiry);
    if (!view.visible) {
      this.held = false; // a box that is gone cannot be held
      this.host.show(undefined);
      return;
    }
    this.host.show({ text: (view.isProblem ? "⚠ " : "") + view.text, problem: view.isProblem, stop: view.showStop, undo: view.showUndo });
    if (view.expires && !this.held) {
      this.expiry = window.setTimeout(() => {
        this.model = toastNoticeExpired(this.model);
        this.refresh();
      }, NOTICE_LIFE);
    }
  }
}
