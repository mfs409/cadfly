import { lockedAssistant, lockedModeName } from "../address";
import type { Program } from "../language/types";
import { modeCards } from "../ui/menus";
import { openCards } from "../ui/overlay";
import { DEFAULT_MODE_NAME, type ModeSpec, UI_MODES, findModeName, hiddenKindsUsed, modeByName } from "../ui/modes";
import { readStored, writeStored } from "../ui/storage";

/**
 * Which interface mode is in force (how much of each block is offered) and
 * whether the assistant is offered. Both are remembered in the browser, and a
 * page address can set either and lock it so that the person cannot change it
 * (a teacher can hand out `...cadfly.html?mode=Starter&ai=off` as a link).
 */

/** The interface mode last chosen */
const MODE_KEY = "cadfly.mode";
/** Whether the assistant is offered ("on" or "off"): a separate switch from the mode, which is only about blocks */
const AI_KEY = "cadfly.ai";

/** What the settings need from the page. */
export interface SettingsHost {
  /** The blocks as they are now */
  program(): Program;
  /** Say something to the person. */
  notify(message: string): void;
  /** Take the notice away without drawing the message box again (the editor is about to be drawn). */
  forgetNotice(): void;
  /** Draw the editor again: a setting changed. */
  redraw(): void;
  /** The assistant was switched on or off: show or hide its bar. */
  assistantChanged(): void;
}

/**
 * The interface mode and the assistant switch. Its methods use the settings
 * they are called on, so to hand one to code that calls it on its own, wrap
 * it: `() => settings.chooseMode()`.
 */
export class Settings {
  /** The name of the mode that the address locked, if it did */
  readonly lockedMode: string | undefined;
  /** Did the address lock the assistant switch, to on or off? Undefined if it did not. */
  readonly lockedAssistant: boolean | undefined;
  /** The name of the mode in force: the locked one, else the last one chosen, else the default. */
  private mode: string;
  /** Is the assistant offered? When the address does not lock it, the last choice is used, and the assistant is off to begin with. */
  private assistant: boolean;

  /**
   * Make the settings, reading what the address locked and what was chosen last.
   *
   * @param host What they need from the page.
   */
  constructor(private readonly host: SettingsHost) {
    this.lockedMode = lockedModeName(location.search);
    this.lockedAssistant = lockedAssistant(location.search);
    this.mode = this.lockedMode ?? findModeName(readStored(MODE_KEY)) ?? DEFAULT_MODE_NAME;
    this.assistant = this.lockedAssistant ?? readStored(AI_KEY) === "on";
  }

  /** The name of the mode in force: the locked one, else the last one chosen, else the default */
  modeName(): string {
    return this.mode;
  }

  /** The mode in force */
  currentMode(): ModeSpec | undefined {
    return modeByName(this.mode);
  }

  /** Is the assistant offered? */
  assistantOn(): boolean {
    return this.assistant;
  }

  /**
   * Offer the modes as cards over the page, each tapped to choose it. Tapping
   * the mode in force only closes the cards. A mode that is chosen is
   * remembered, and a message says which blocks already in the program it does
   * not offer.
   */
  chooseMode() {
    const choose = (name: string) => {
      this.mode = name;
      writeStored(MODE_KEY, name); // if the browser will not keep it, it lasts until the page closes
      this.host.forgetNotice();
      this.host.redraw();
      this.noteHiddenBlocks();
    };
    openCards(
      "Choose a mode",
      modeCards(UI_MODES, this.mode).map((m) => ({
        title: m.name,
        description: m.description,
        tag: m.current ? "current" : undefined,
        marked: m.current,
        // tapping the mode in force just closes the overlay
        pick: () => {
          if (!m.current) choose(m.name);
        },
      })),
    );
  }

  /** Switch the assistant on or off, and remember the choice. */
  toggleAssistant() {
    this.assistant = !this.assistant;
    writeStored(AI_KEY, this.assistant ? "on" : "off"); // if the browser will not keep it, it lasts until the page closes
    this.host.assistantChanged();
    this.host.redraw();
  }

  /** Say which blocks of the program this mode does not offer (they still work, and can be edited). */
  noteHiddenBlocks() {
    const hidden = hiddenKindsUsed(this.host.program(), this.currentMode());
    if (hidden.length) this.host.notify(`This program uses blocks that ${this.mode} mode does not offer (${hidden.join(", ")}). They still work; choose a mode with more blocks to add them.`);
  }
}
