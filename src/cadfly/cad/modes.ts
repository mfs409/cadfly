import { type ModeSpec, type UiMode } from "blockspression/src/language/modes";
import { BLOCKS } from "./blocks";

/**
 * CADFly's modes: which of its kinds of block each level of the interface
 * offers. A mode is only a list of kinds and two switches, so what a mode may
 * hold is the block language's, and which kinds there are is CADFly's.
 */

/** Every block, with the switches and scripts */
export const EVERYTHING: ModeSpec = { blocks: BLOCKS.commands.map((c) => c.id), switches: true, scripts: true };

/**
 * The modes that can be chosen, in this order. The first is what a new visitor
 * sees, unless the page says otherwise (`?mode=Builder`). To add a mode, or
 * change what one shows, change this list: nothing else needs to know.
 */
export const UI_MODES: readonly UiMode[] = [
  {
    name: "First steps",
    description: "A few basic shapes, joined with union and subtract and moved with transform. The blocks connect in one column.",
    spec: { blocks: ["box", "cylinder", "sphere", "union", "subtract", "transform"], switches: false, scripts: false },
  },
  {
    name: "Starter",
    description: "Adds variables, intersect, and the eye and power switches.",
    spec: { blocks: ["box", "cylinder", "sphere", "set", "transform", "union", "subtract", "intersect"], switches: true, scripts: false },
  },
  {
    name: "Builder",
    description: "Repeats and conditions, sketches and extrusions, mirror, rounding and fillets, and scripts of your own.",
    spec: {
      blocks: [
        "box", "cylinder", "sphere", "transform", "mirror", "set", "repeat", "if", "else", "use", "round", "fillet",
        "union", "subtract", "intersect", "rectangle", "circle", "polygon", "point", "text", "extrude", "revolve", "shell",
      ],
      switches: true,
      scripts: true,
    },
  },
  { name: "Everything", description: "Every block, with every field.", spec: EVERYTHING },
];

/** The name of the mode a new visitor sees: the first of `UI_MODES` */
export const DEFAULT_MODE_NAME = UI_MODES[0].name;

/**
 * The name, as `UI_MODES` spells it, of the mode that this text names (in any
 * case, with spaces at either end allowed), or undefined if it names none.
 *
 * @param text What was written, such as the value of `?mode=`.
 */
export function findModeName(text: string): string | undefined {
  const lower = text.trim().toLowerCase();
  return UI_MODES.find((m) => m.name.toLowerCase() === lower)?.name;
}

/** The mode with this name (in any case), if there is one */
export function modeByName(name: string): ModeSpec | undefined {
  const found = findModeName(name);
  return found === undefined ? undefined : UI_MODES.find((m) => m.name === found)?.spec;
}
