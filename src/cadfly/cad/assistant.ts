import type { Kernel } from "../geometry/kernel";
import type { Checker } from "../assistant/assistant";
import type { AssistantDomain, CatalogContext, OpeningContext } from "../assistant/domain";
import { offers } from "../assistant/vocabulary";
import { FLAT_SHAPES, POINT_HOLDERS, SHAPES } from "./commandTable";
import type { CommandDef } from "./commandTable";
import { BLOCKS } from "./blocks";
import { CAD_TEXT } from "./textLayout";
import { WORKED_EXAMPLES } from "./workedExamples";
import { type StlFiles, summarizeStlFiles } from "./files";
import { runProgram } from "./run";

/**
 * What the assistant is told about CADFly's programs: that they build solid
 * shapes, how those are placed and combined, and which files a project has. It
 * also builds what the assistant proposes, with the geometry kernel.
 */

/**
 * A field in the list of blocks, with what it takes: `type=a|b|c`,
 * `hole (true/false)`, `w=width`
 */
function fieldText(p: CommandDef["params"][number]): string {
  if (p.type.kind === "choice") return `${p.id}=${p.type.options.map((o) => o.value).join("|")}`;
  if (p.type.kind === "flag") return `${p.id} (true/false)`;
  if (p.type.kind === "text" && p.type.suggestions) return `${p.id}=${p.type.suggestions.join("|")}|a Google font name`;
  return p.label && p.label !== p.id ? `${p.id}=${p.label}` : p.id;
}

/**
 * What a block says about what it holds, for its line in the list of blocks.
 * Blocks that hold shapes are listed once in the rules, so only the odd ones
 * say what they hold.
 */
function holdsText(c: CommandDef): string {
  if (!c.inner || c.inner === SHAPES) return "";
  if (SHAPES.every((k) => c.inner!.includes(k))) return " Holds shapes.";
  if (FLAT_SHAPES.every((k) => c.inner!.includes(k))) return ` Holds flat shapes${c.inner.includes("vertex") ? " and vertex points" : ""}.`;
  // a list of points: a repeat, if or set inside it makes points from a formula
  if (c.id in POINT_HOLDERS) return ` Holds ${POINT_HOLDERS[c.id]}; repeat/if/set make them.`;
  return ` Holds: ${c.inner.join(", ")}.`;
}

/**
 * The line of the list of blocks for one block: its id, where it goes if it is
 * a piece, its fields, a hint, and what it holds.
 *
 * @param c The block.
 * @param compact Whether the window is small, so the hints are shorter.
 */
function describeCommand(c: CommandDef, compact: boolean): string {
  const partOf = c.piece ? ` (inside ${c.partOf ?? "a sketch"})` : "";
  // a model with a small window gets a shorter hint, and none for what is obvious from a block's word and fields
  const text = compact ? (c.plain ? "" : (c.short ?? c.hint)) : c.hint;
  const hint = text ? ` ${text}.` : "";
  return `- ${c.id}${partOf}: ${c.params.map(fieldText).join(", ")}.${hint}${holdsText(c)}`;
}

/**
 * The blocks that a mode offers, in the order the model is told about them.
 *
 * @param mode The mode in use, if any.
 */
const offered = (mode: CatalogContext["mode"]): CommandDef[] => BLOCKS.commands.filter((c) => offers(mode, c.id));

/**
 * The list of blocks: a line for each block the mode offers.
 *
 * @param context Which blocks are offered, and how much room there is.
 */
function catalog({ mode, compact }: CatalogContext): string[] {
  // a plain block with no fields (bottom, top) says nothing a small window needs
  return offered(mode).filter((c) => !(compact && c.plain && !c.params.length)).map((c) => describeCommand(c, compact));
}

/**
 * The instructions about CADFly's blocks, up to how blocks are written as text.
 *
 * @param context Which blocks are offered, and how much room there is.
 */
function opening({ mode, scripts, compact }: OpeningContext): string[] {
  return [
    `You change a program made of blocks that builds 3D shapes. Answer with JSON only: {"ops":[...],"reply":"..."}.`,
    `"reply" is one short sentence saying what you did, in the language the user writes in. If nothing should change, use "ops":[].`,
    `If a request is vague or means nothing for the shapes ("make it look nice"), change nothing: use "ops":[] and ask one short question in "reply". round, chamfer, fillet and shell can fail on a shape with holes or dents, so use them on one only when asked.`,
    "",
    "How programs work:",
    `- Blocks run from top to bottom. Every value is text; a number may use variables, + - * / % ( ), comparisons (== != < <= > >=), and/or/not, and sqrt sin cos tan (degrees) abs floor ceil round min max, like "width/4". Sizes are in millimeters.`,
    ...(scripts && !compact
      ? [
          `- build is the script that runs by itself. Other scripts run only where a use block names them, and see just their inputs, their own variables and the globals (set blocks kept in scripts of their own).`,
          `- A use block cannot move anything: it only gives values to a script's inputs. A script used in several places needs an input for each thing that differs, its position included: inputs "h, x" and box h=h x=x, then use values="10, 0".`,
        ]
      : []),
    `- A program is a tree. These blocks hold shapes and act on the ones inside them, which are merged: ${offered(mode).filter((c) => c.buildsInner).map((c) => c.id).join(", ")}. The shapes at the top are shown together.`,
    "- A new shape sits on the ground, centered on the origin (x right, y away, z up). box, cylinder, sphere and import take x y z: where the bottom center goes (z is how high). A flat shape (rectangle, circle, text) is centered at its u,v. transform (move x y z, turn rx ry rz in degrees, scale sx sy sz) HOLDS what it changes, indented under it.",
    "- rectangle, circle, polygon and text make flat shapes; flat shapes can be combined, moved and turned like solids (a piece with hole on is cut out of the pieces beside it, or use subtract). extrude, revolve, loft and sweep hold flat shapes and make solids from them.",
    "- A block's name is an optional label for people: leave it out unless asked. In subtract, place against and align the first shape inside is the base: it stays put, the others are cut from it or moved to it. To stand B on top of A, put both inside one place against block (A first), never next to it.",
    "",
    "Blocks are written as text, one block per line, like the program you are shown but without ids: the kind, then field=value for each field you set (a value with spaces goes in quotes: x=\"i * 12\"), then the name of each flag that is on (hole; hidden: a shape block that is built but left out of the picture and the export; disabled: a block that changes what is inside it, or a subtract or intersect, switched off, so the shapes inside still show as they were). A block inside another is indented two spaces under it.",
  ];
}

/** What the assistant is told about CADFly's blocks. */
export const CAD_ASSISTANT: AssistantDomain = {
  ...CAD_TEXT,
  opening,
  catalog,
  samples: {
    nested: "extrude name=plate height=5\n  rectangle w=40 h=30",
    inScript: "box w=5 x=x y=y",
    leaf: "circle r=2",
    insideLeaf: "circle r=2 hole",
    holder: "transform z=20",
    within: "box w=10",
  },
  closing:
    "To make something new, append it (if the program is (empty) there is nothing to change: only append). set only changes a field the block has, as listed above; to move, turn, stretch or combine a shape that is already there, wrap it; to hide or show one, set its field hidden to true or false; to switch off or on a block that changes what is inside it, set disabled. extrude and revolve must hold at least one flat shape, or they fail.",
  examples: WORKED_EXAMPLES,
};

/**
 * The line that tells the model which STL files an import block may name, or no
 * lines when the project has none: `gear.stl (3,200 triangles, 40 x 40 x 10 mm)`
 *
 * @param files The project's STL files.
 */
export function stlNotes(files: StlFiles): string[] {
  const infos = summarizeStlFiles(files);
  if (!infos.length) return [];
  /** A size to one decimal place, with thousands separated. */
  const n = (v: number) => (Math.round(v * 10) / 10).toLocaleString("en-US");
  return [`Files you can import: ${infos.map((f) => `${f.name} (${f.triangles.toLocaleString("en-US")} triangles, ${[f.size.width, f.size.depth, f.size.height].map(n).join(" x ")} mm)`).join(", ")}`];
}

/**
 * A `Checker` that builds the program with a kernel, on the spot.
 *
 * @param kernel The geometry kernel to build with.
 * @param files The STL files the program may import.
 */
export function checkerFor(kernel: Kernel, files: StlFiles = {}): Checker {
  return async (program) => runProgram(kernel, program, files);
}
