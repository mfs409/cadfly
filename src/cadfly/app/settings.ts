import { lockedAssistant, lockedModeName } from "../address";
import type { Program } from "blockspression/src/language/types";
import { CAD_BLOCKS } from "../cad/definitions";
import { modeCards } from "../ui/menus";
import { type ModeSpec, hiddenEntriesUsed } from "blockspression/src/language/modes";
import { DEFAULT_MODE_NAME, UI_MODES, findModeName, modeByName } from "../cad/modes";
import { readStored, writeStored } from "../ui/storage";

/**
 * Which interface mode is in force (how much of each block is offered) and
 * whether the assistant is offered. The mode is chosen in the page and
 * remembered in the browser; the assistant is offered unless the address of
 * the page says `?ai=off`. The address can also set the mode and lock it so
 * that the person cannot change it (a teacher can hand out the page's address
 * with `?mode=Starter&ai=off` on the end as a link).
 */

/** The interface mode last chosen */
const MODE_KEY = "cadfly.mode";

/** What the settings need from the page. */
export interface SettingsHost {
  /** The blocks as they are now */
  program(): Program;
  /** Say something to the person. */
  notify(message: string): void;
  /**
   * Take the notice away without drawing the message box again (the editor is
   * about to be drawn).
   */
  forgetNotice(): void;
  /** Draw the editor again: a setting changed. */
  redraw(): void;
}

/**
 * The interface mode and whether the assistant is offered. Its methods use the
 * settings they are called on, so to hand one to code that calls it on its own,
 * wrap it: `() => settings.setMode("Builder")`.
 */
export class Settings {
  /** The name of the mode that the address locked, if it did */
  readonly lockedMode: string | undefined;
  /**
   * The name of the mode in force: the locked one, else the last one chosen,
   * else the default.
   */
  private mode: string;
  /** Is the assistant offered? Yes, unless the address says `ai=off`. */
  private readonly assistant: boolean;

  /**
   * Make the settings, reading what the address locked and what was chosen
   * last.
   *
   * @param host What they need from the page.
   */
  constructor(private readonly host: SettingsHost) {
    this.lockedMode = lockedModeName(location.search);
    this.mode = this.lockedMode ?? findModeName(readStored(MODE_KEY)) ?? DEFAULT_MODE_NAME;
    this.assistant = lockedAssistant(location.search) ?? true;
  }

  /**
   * The name of the mode in force: the locked one, else the last one chosen,
   * else the default
   */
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
   * The modes to choose from, in order, each with its words and whether it is
   * the one in force
   */
  modes(): { name: string; description: string; current: boolean }[] {
    return modeCards(UI_MODES, this.mode);
  }

  /**
   * Choose a mode. It is remembered, and a message says which blocks already in
   * the program it does not offer. Does nothing for a mode that does not exist,
   * for the one in force, or when the address locked the mode.
   *
   * @param name The mode's name.
   */
  setMode(name: string) {
    if (this.lockedMode !== undefined || name === this.mode || !findModeName(name)) return;
    this.mode = name;
    writeStored(MODE_KEY, name); // if the browser will not keep it, it lasts until the page closes
    this.host.forgetNotice();
    this.host.redraw();
    this.noteHiddenBlocks();
  }

  /**
   * Say which blocks of the program this mode does not offer (they still work,
   * and can be edited).
   */
  noteHiddenBlocks() {
    const hidden = hiddenEntriesUsed(CAD_BLOCKS, this.host.program(), this.currentMode());
    if (hidden.length) this.host.notify(`This program uses blocks that ${this.mode} mode does not offer (${hidden.join(", ")}). They still work; choose a mode with more blocks to add them.`);
  }
}
