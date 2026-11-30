import { type ToastFacts, type ToastModel, NEW_TOAST, toastDismissed, toastNoticeCleared, toastNoticeExpired, toastTold, viewToast } from "../toast";
import { el } from "../ui/dom";

/**
 * The message box over the workspace: what is wrong with the program, what
 * just happened, or that a build is going on. It is a box and not a line in a
 * bar, so that a long message can be read in full. It can be dismissed, and a
 * notice goes away after a few seconds. What it says and when it is shown are
 * decided by plain rules that need no page; this makes them visible.
 */

/** How long (ms) a notice stays up. */
const NOTICE_LIFE = 9000;

/**
 * The message box over the workspace. Its methods use the box they are called
 * on, so to hand one to code that calls it on its own, wrap it:
 * `() => toast.refresh()`.
 */
export class ToastBox {
  /** The page element, to be placed over the canvas */
  readonly element: HTMLElement;
  /** The x that dismisses the message. */
  private readonly close: HTMLElement;
  /** The words of the message. */
  private readonly words: HTMLElement;
  /** The Stop button, shown while a build is going on. */
  private readonly stop: HTMLElement;
  /** What the box has been told and has shown. */
  private model: ToastModel = NEW_TOAST;
  /** The timer that takes a notice away after a few seconds. */
  private expiry = 0;

  /**
   * Make the message box and add it to the page.
   *
   * @param facts What is going on besides the notice, asked whenever the box is
   *              drawn.
   * @param onStop Called when the Stop button is pressed.
   */
  constructor(
    private readonly facts: () => ToastFacts,
    onStop: () => void,
  ) {
    this.element = el("div", "position:fixed;z-index:6;display:none;box-sizing:border-box;padding:8px 34px 8px 12px;border-radius:8px;font:14px/1.4 sans-serif;white-space:pre-wrap;box-shadow:0 4px 14px #0008");
    this.close = el("button", "position:absolute;right:6px;top:2px;background:none;border:0;color:inherit;font:20px sans-serif;cursor:pointer", "×");
    this.close.title = "Dismiss";
    this.words = el("span");
    this.stop = el("button", "margin-left:10px;padding:2px 10px;border:1px solid #ffffff60;border-radius:5px;background:#ffffff18;color:inherit;font:13px sans-serif;cursor:pointer", "Stop");
    this.stop.onclick = onStop;
    this.element.append(this.words, this.stop, this.close);
    for (const type of ["pointerdown", "wheel", "keydown"]) this.element.addEventListener(type, (e) => e.stopPropagation());
    document.body.appendChild(this.element);
    this.close.onclick = () => {
      this.model = toastDismissed(this.model);
      this.element.style.display = "none";
    };
  }

  /** Give a notice: it is shown even if the same words were dismissed before. */
  say(message: string) {
    this.model = toastTold(this.model, message);
    this.refresh();
  }

  /** Take the notice away and draw the box again (the program changed). */
  clear() {
    this.model = toastNoticeCleared(this.model);
    this.refresh();
  }

  /** Take the notice away without drawing the box again (the editor is about to be). */
  forget() {
    this.model = toastNoticeCleared(this.model);
  }

  /** Draw the box as the rules say, and keep the notice's timer. Call it when what is going on may have changed. */
  refresh() {
    const next = viewToast(this.model, this.facts());
    this.model = next.model;
    const view = next.view;
    this.stop.style.display = view.showStop ? "" : "none";
    if (!view.visible) {
      this.element.style.display = "none";
      return;
    }
    this.words.textContent = (view.isProblem ? "⚠ " : "") + view.text;
    this.element.style.background = view.isProblem ? "#4a1d24" : "#1d2a44";
    this.element.style.color = view.isProblem ? "#ffc9c9" : "#d8e2f5";
    this.element.style.border = `1px solid ${view.isProblem ? "#ff6b6b" : "#3a4a70"}`;
    this.element.style.display = "";
    clearTimeout(this.expiry);
    if (view.expires) {
      this.expiry = window.setTimeout(() => {
        this.model = toastNoticeExpired(this.model);
        this.refresh();
      }, NOTICE_LIFE);
    }
  }
}
