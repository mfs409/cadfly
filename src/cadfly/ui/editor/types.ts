import type { BlockSet } from "../../language/commands";
import type { Problem, Program } from "../../language/types";
import type { ProgramLayout, Rect } from "../layout";
import type { ModeSpec } from "../../language/modes";
import type { Gesture } from "./gesture";
import type { DropDownContext } from "./dropdown";
import type { InfoPanelContext } from "./info";
import type { TextInputContext } from "./text";
import type { RevealHow } from "./geometry";

/**
 * The types the editor is made of: what it needs from the page it is in, and
 * the state that everything in the editor shares.
 */

/**
 * What the editor needs from the page it is in, and the ways it asks the page
 * to act. Only `blockSet`, `program`, `change` and `problem` are required.
 */
export interface EditorHost {
  /** The block kinds the editor offers, makes and checks blocks of. */
  readonly blockSet: BlockSet;
  /** The program the editor shows and edits. */
  program(): Program;
  /**
   * The person changed the program. The host takes it from there: it records
   * the change for undo (unless `undoable` is false: folding a block is a
   * change to how it is shown, not to the program), saves it, and runs it.
   */
  change(next: Program, options?: { undoable?: boolean }): void;
  /** The problem that stopped the program, if there is one. */
  problem(): Problem | undefined;
  /**
   * The project's STL files, which an import block's file field offers as a
   * list when the page has no menu of its own
   */
  files?(): string[];
  /**
   * Ask the page to choose a file for an import block's file field: `pick` is
   * called with the name chosen. Leave it out, and the field is a list of the
   * files.
   */
  pickFile?(current: string, pick: (name: string) => void): void;
  /**
   * A block's own button was pressed (the "hull" button on the faces of a
   * solid): `id` says which
   */
  pressButton?(blockId: string, id: string): void;
  /**
   * What a measure block found the last time it ran (the variables it set), if
   * it has run
   */
  measurements?(blockId: string): Record<string, number> | undefined;
  /** How much of each block to offer and show. Leave it out for everything. */
  mode?(): ModeSpec | undefined;
  /**
   * Say something to the person (a script could not be renamed, say), where the
   * host says such things
   */
  notify?(message: string, isProblem?: boolean, undo?: boolean): void;
}

/**
 * What the editor knows at any moment, shared by its drawing and its handlers
 */
export interface EditorState {
  /** How far the workspace is scrolled down, in meters. */
  scrollY: number;
  /**
   * What the finger or mouse is doing: nothing, pressing, carrying blocks or
   * moving a script.
   */
  gesture: Gesture;
  /** Where everything in the workspace is, as of the last layout. */
  layout: ProgramLayout;
  /**
   * The block that had the problem the last time, so the view scrolls to a
   * problem only when it is a new one.
   */
  lastProblem: string | undefined;
  /** The block that was tapped, which has the bar of buttons over it. */
  selected: string | undefined;
}

/**
 * What the editor's parts are given to work with: the page, the shared state,
 * and what the field, the list and the panel each need.
 */
export interface EditorContext extends TextInputContext, DropDownContext, InfoPanelContext {
  /** The page the editor is in */
  host: EditorHost;
  /** What the editor knows */
  st: EditorState;
  /**
   * Ask for everything to be laid out, aimed and drawn again, which is done
   * once a frame
   */
  render(): void;
  /**
   * Close the field, the list and the panel that are open, keeping what was
   * typed in the field
   */
  closePopups(): void;
  /**
   * Scroll the workspace to this position, kept within its limits. The blocks
   * move; everything is drawn again only if something on the screen is placed
   * beside the workspace (carried blocks, an open field or list, a panel).
   */
  setScroll(v: number): void;
  /**
   * Scroll the workspace so that a rectangle in it is in sight, if it is not
   */
  reveal(r: Rect, how: RevealHow): void;
}
