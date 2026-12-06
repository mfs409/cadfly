/**
 * The words of the help page: where the tutorials and the support page are, and
 * the help itself, in sections. They are only words, kept apart from how the
 * page is drawn so that they can be read and changed on their own.
 */

/** Where the tutorials are */
export const TUTORIALS_URL = "https://mfs409.github.io/cadfly-tutorials/";

/** Where a person can support the work on CADFly */
export const SUPPORT_URL = "https://ko-fi.com/mfs409";

/** The tabs of the help, in the order they are shown */
export enum HelpTabId {
  Start = "start",
  Blocks = "blocks",
  Files = "files",
  Assistant = "assistant",
  Keyboard = "keyboard",
}

/** The words on each tab of the help */
const TAB_LABELS: Record<HelpTabId, string> = {
  [HelpTabId.Start]: "Getting started",
  [HelpTabId.Blocks]: "Blocks and shapes",
  [HelpTabId.Files]: "Files and modes",
  [HelpTabId.Assistant]: "The assistant",
  [HelpTabId.Keyboard]: "Keyboard",
};

/** One section of the help: a heading, and paragraphs under it */
export interface HelpSection {
  /** The tab the section is on. */
  tab: HelpTabId;
  /** The bold line that starts the section. */
  heading: string;
  /** The text of the section, one entry for each paragraph. */
  paragraphs: string[];
}

/** The help, in the order it is shown */
export const HELP: HelpSection[] = [
  {
    heading: "What CADFly is",
    tab: HelpTabId.Start,
    paragraphs: [
      "CADFly lets you build solid shapes by snapping blocks together, and see the result at once in 3D. When you are happy with a shape, press STL to save it as a file that a 3D printer or a slicer can read.",
      "All sizes are in millimeters.",
    ],
  },
  {
    heading: "Your first shape",
    tab: HelpTabId.Start,
    paragraphs: [
      "Press + Add block. A column of blocks opens at the left, with a tab for each kind of block. Tap a block to add it at the end of your program, or drag it to the exact place you want it.",
      "Try a box block, then change its numbers: tap a number, type a new one, and press Enter. The 3D view changes as soon as the blocks do.",
      "To join shapes, put them inside a union block. To cut one shape out of another, put them inside a subtract block: the first shape is what is left, and the others are cut away from it. A transform block moves, turns or stretches the shapes inside it.",
      "The Examples button has finished programs to open and change. It is often quicker to start from one than from nothing.",
    ],
  },
  {
    heading: "Working with blocks",
    tab: HelpTabId.Blocks,
    paragraphs: [
      "Drag a block to move it. Blocks that have other blocks inside them (union, subtract, transform and others) carry what is inside along with them.",
      "To delete a block, drag it to the right edge of the blocks, where a trash strip appears while you are carrying something. A message then says it was deleted, with an Undo button to bring it back.",
      "Ctrl+B (Cmd+B on a Mac) opens and closes the menu of blocks and puts the keyboard in it. Choose a kind of block with the left and right arrows, press Enter to go down into its blocks, pick one with the up and down arrows, and press Enter to add it at the end of the program.",
      "To label a block, tap it and press Label in the bar that appears, then tap the label to type what you want. The label shows as a line above the block, to help you and others read the program, and it changes nothing about the shape. Empty it to take the label away.",
      "The − at the left of a block folds it away, so that a long program is easier to see, and the + brings it back. Undo and redo are the two arrows at the top.",
      "In the modes that have them, the eye on a block hides its shape without deleting it, and the power switch turns off a block that changes what is inside it. Turn off a subtract or an intersect to see all of its shapes, with nothing cut away. A block that is hidden or turned off keeps its switch, so that you can turn it back on.",
    ],
  },
  {
    heading: "Numbers, variables and scripts",
    tab: HelpTabId.Blocks,
    paragraphs: [
      "Anywhere a number goes, you can write a sum instead, such as width / 2 - edge. A set block gives a name to a number, so that you can change a size in one place and see everything that depends on it change together.",
      "A program is a list of scripts. The one called build runs by itself, and it is the only place that makes shapes you can see. A script with no name may hold only set blocks: the variables there can be used from every script.",
      "A script with a name is like a function. Put its blocks in a script of its own, give it inputs, and then use it from build with a use block, as many times as you like and with different numbers each time. A script sees its own variables and the global ones, and never those of the script that uses it.",
      "The Make button on a use block puts the blocks of the script right there instead, if you would rather see and change them. The × on a script removes it.",
    ],
  },
  {
    heading: "The 3D view",
    tab: HelpTabId.Blocks,
    paragraphs: [
      "Drag in the 3D view to turn the model around. Scroll, or pinch, to zoom, and drag with the right button (or with two fingers) to slide it. The colored dots in the corner show which way x, y and z point, and pressing one looks along that axis.",
      "Fit frames the whole model in the view. The words along the bottom of the page say how big the model is.",
      "On a small screen there is room for the blocks or the 3D view, and not both. The button at the bottom right, beside the assistant's, switches between them. A panel that opens over the 3D view, such as Test, stands at its left.",
      "Test looks at your design without changing it. Highlight overlaps draws a solid red where it overlaps an earlier one, which is how you find parts that were meant to be separate but are not. Many designs overlap on purpose, so this is off until you ask. Test a joint turns one part about a line and tells you the angles at which it hits another.",
    ],
  },
  {
    heading: "When something is wrong",
    tab: HelpTabId.Blocks,
    paragraphs: [
      "A block that cannot be built is outlined in red, and the bar along the bottom says how many problems there are. Press the problem to go straight to the block, and read the message to see what to change.",
      "The shape on screen stays as it was until the problem is fixed, and STL saves that shape.",
    ],
  },
  {
    heading: "Saving, loading and sharing",
    tab: HelpTabId.Files,
    paragraphs: [
      "Save keeps your program in a .cadfly file in your downloads folder. Load opens one again, and New starts from nothing. CADFly asks before it replaces blocks that you have not saved.",
      "STL is different: it writes the shape itself, for printing. It does not keep your blocks, so keep the .cadfly file as well.",
      "A web page can link straight to a program: put the address of a .cadfly file after ?load= on the address of CADFly.",
    ],
  },
  {
    heading: "Modes",
    tab: HelpTabId.Files,
    paragraphs: [
      "The mode at the bottom left says how many kinds of block are offered. First steps has only a few, and Everything has them all. A mode only changes what the palette offers: it never changes what a program builds, and blocks that are already there are never hidden. Press the mode to choose another.",
      "A teacher can choose the mode for a class by putting ?mode=Starter on the address, and then it cannot be changed from the page.",
    ],
  },
  {
    heading: "The assistant",
    tab: HelpTabId.Assistant,
    paragraphs: [
      "Press Ask the assistant to describe a shape in your own words, such as a 40 by 30 plate with four holes. The assistant answers with changes to your blocks. Press Back to blocks to return to them.",
      "The first time, it asks how to connect: with a free key from Google, or with a smaller model that runs inside your browser (which needs a computer with WebGPU and a large download). The ⚙ Model & key button changes this later.",
      "While the box that says to review answers is ticked, a change is only proposed: it is drawn faint in the 3D view, and your blocks do not change until you press Apply. Reject throws it away. After an answer is applied, Undo takes it back.",
      "The assistant can be wrong. Check what it builds, and say what is wrong to have it try again. To leave the assistant out of the page, put ?ai=off on the address.",
    ],
  },
  {
    heading: "More help",
    tab: HelpTabId.Start,
    paragraphs: ["The tutorials walk through building things step by step. If you find a bug, or have an idea, tell us on the issues page at github.com/mfs409/cadfly/issues."],
  },
];

/** One thing the keyboard does */
export interface Shortcut {
  /** The keys to press together, as they are written on the keys. */
  keys: string;
  /** What happens. */
  does: string;
}

/**
 * What the keyboard does. Each of these is listed only because the page does
 * it. On a Mac, Cmd takes the place of Ctrl.
 */
export const SHORTCUTS: Shortcut[] = [
  { keys: "F1", does: "Open this help." },
  { keys: "Ctrl+Z", does: "Undo the last step." },
  { keys: "Ctrl+Y or Ctrl+Shift+Z", does: "Redo the step that Undo took back." },
  { keys: "Ctrl+B", does: "Open the menu of blocks and put the keyboard in it, or close it." },
  { keys: "Left, Right, Home, End", does: "Move between the tabs of a menu, such as the kinds of block." },
  { keys: "Enter or Down, on a kind of block", does: "Go down into the blocks of that kind." },
  { keys: "Up, Down, then Enter, in the blocks", does: "Pick a block and add it at the end of the program. Up from the first block, or Esc, goes back to the kinds." },
  { keys: "Tab", does: "In a number or name on a block: finish it and go to the next one." },
  { keys: "Enter", does: "Finish typing in a block, or choose what is highlighted in a list." },
  { keys: "Esc", does: "Stop typing in a block without keeping the change, or close a window." },
  { keys: "Up, Down", does: "Move the highlight in a list of choices that has opened from a block." },
];

/** One tab of the help, with what is on it */
export interface HelpTab {
  /** Which tab it is. */
  id: HelpTabId;
  /** The words on the tab. */
  label: string;
  /** The sections of text on it, in order. */
  sections: HelpSection[];
  /** What the keyboard does, on the tab that lists that. */
  shortcuts: Shortcut[];
}

/** The help as tabs, each with its sections, in the order they are shown */
export function helpTabs(): HelpTab[] {
  return Object.values(HelpTabId).map((id) => ({
    id,
    label: TAB_LABELS[id],
    sections: HELP.filter((s) => s.tab === id),
    shortcuts: id === HelpTabId.Keyboard ? SHORTCUTS : [],
  }));
}
