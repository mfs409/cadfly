import { readExample } from "./read";
import type { Example, ExampleSpec } from "./types";
import * as ballJoints from "./ballJoints";
import * as basics from "./basics";
import * as cardboard from "./cardboard";
import * as carpentry from "./carpentry";
import * as couplings from "./couplings";
import * as fasteners from "./fasteners";
import * as gears from "./gears";
import * as gears2 from "./gears2";
import * as hinges from "./hinges";
import * as joints from "./joints";
import * as linkages from "./linkages";
import * as mechanisms from "./mechanisms";
import * as motion from "./motion";
import * as sketches from "./sketches";
import * as solids from "./solids";

/**
 * The examples: programs to start from, each one a complete, working design
 * that shows one idea. They are written as block text, grouped by idea
 * (basics, sketches, solids, joints, gears, linkages, mechanisms), and read
 * into programs here. `EXAMPLES` lists them in the order
 * they are offered, in tabs and sections: the ones that use only the blocks of
 * the first mode, then the others roughly from simple to hard, and the joints,
 * gears, linkages and mechanisms last. The examples are frozen: a program that
 * is going to be changed has to be copied first.
 */

export type { Example } from "./types";

/**
 * The tabs the list of examples is divided into, in order. Each has sections,
 * and each section has the ids of its examples in the order they are offered.
 * The first tab starts with the examples that use only the blocks of the first
 * mode.
 */
const TABS: readonly { title: string; sections: readonly { title: string; ids: readonly string[] }[] }[] = [
  {
    title: "Basics",
    sections: [
      {
        title: "Getting started",
        ids: [
          "step-stool",
          "pencil-pot",
          "snowman-with-a-hat",
          "bracket",
          "plate-with-holes",
          "row-of-holes",
          "ring-of-posts",
          "stairs",
          "airplane",
          "align",
          "place-against",
          "spines-on-a-curve",
          "label-on-a-dome",
        ],
      },
      {
        title: "Flat shapes and text",
        ids: [
          "flat-plate",
          "rounded-plate",
          "valentine-heart",
          "star-outline",
          "gear",
          "name-plate",
          "etched-text",
          "raised-text",
        ],
      },
      {
        title: "Shaping solids",
        ids: [
          "cup",
          "washer",
          "open-box",
          "twisted-tower",
          "pipe",
          "hollow-pipe",
          "hollow-vase",
          "raindrop",
          "pyramid",
          "round-heart",
          "star",
          "house",
        ],
      },
      {
        title: "Putting parts together",
        ids: [
          "post-and-base",
          "tray-and-lid",
          "table-with-legs",
          "tree",
        ],
      },
    ],
  },
  {
    title: "Joints",
    sections: [
      {
        title: "Fixed joints and connectors",
        ids: [
          "dowel-joint",
          "magnet-pocket",
          "slot-and-tab",
          "finger-joint",
          "cross-lap-joint",
          "dovetail-slide",
          "snap-pin",
          "locking-tab",
          "t-slot-joint",
          "cantilever-snap-fit",
          "snap-in-roller",
          "ball-detent",
          "cardboard-corner-clip",
          "cardboard-t-clip",
        ],
      },
      {
        title: "Woodworking joints",
        ids: [
          "mortise-and-tenon",
          "half-lap-joint",
          "bridle-joint",
          "miter-joint",
          "tongue-and-groove",
          "box-joint-corner",
          "biscuit-joint",
          "pocket-hole-joint",
        ],
      },
      {
        title: "Hinges",
        ids: [
          "hinge",
          "living-hinge",
          "piano-hinge",
          "hinged-box",
          "hinge-with-stop",
          "snap-in-pin-hinge",
          "folding-flat-hinge",
          "figure-elbow",
        ],
      },
      {
        title: "Moving joints",
        ids: [
          "swivel",
          "snap-swivel",
          "ball-joint",
          "ball-and-socket",
          "ball-stud-mount",
          "limited-ball-joint",
          "c-socket-ball-joint",
        ],
      },
    ],
  },
  {
    title: "Hardware",
    sections: [
      {
        title: "Fasteners and features",
        ids: [
          "nut-pocket",
          "bolt-head-pocket",
          "heat-set-insert-hole",
          "countersunk-hole",
          "standoff",
          "jar-and-lid",
          "clearance-test-coupon",
        ],
      },
      {
        title: "Shaft couplings",
        ids: [
          "d-shaft-hub",
          "hex-shaft-coupler",
          "keyed-hub",
          "set-screw-hub",
          "spline-coupling",
          "oldham-coupling",
          "jaw-coupling",
          "flexible-helical-coupler",
        ],
      },
      {
        title: "Springs and flexures",
        ids: [
          "coil-spring",
          "leaf-spring",
          "flexure-box",
        ],
      },
    ],
  },
  {
    title: "Gears",
    sections: [
      {
        title: "Gears",
        ids: [
          "spur-gear-pair",
          "rack-and-pinion",
          "helical-gear-pair",
          "bevel-gear-pair",
          "planetary-gear",
          "worm-gear",
          "herringbone-gear-pair",
          "internal-gear-pair",
          "compound-gear-train",
          "crown-gear-pair",
          "pulley-and-belt",
          "sprocket-and-chain",
          "scissor-gear",
          "cycloidal-drive",
          "differential-gear",
        ],
      },
    ],
  },
  {
    title: "Mechanisms",
    sections: [
      {
        title: "Linkages",
        ids: [
          "chain-links",
          "universal-joint",
          "four-bar-linkage",
          "geneva-drive",
          "crank-slider",
          "scotch-yoke",
          "pantograph",
          "scissor-lift",
        ],
      },
      {
        title: "Mechanisms",
        ids: [
          "ratchet-and-pawl",
          "trigger-and-sear",
          "cam-and-follower",
          "bolt-and-nut",
          "ball-bearing",
          "bayonet-lock",
          "lead-screw",
          "gimbal",
          "drawer-slide",
          "sliding-lid-box",
          "one-way-clutch",
        ],
      },
    ],
  },
];

/** The ids of the examples in the order they are offered. */
const ORDER = TABS.flatMap((tab) => tab.sections.flatMap((section) => section.ids));

/**
 * The name of the tab an example is under.
 *
 * @param id An example's id.
 * @returns The tab's name, or undefined if the id is not one of the examples.
 */
export function exampleTab(id: string): string | undefined {
  return TABS.find((tab) => tab.sections.some((section) => section.ids.includes(id)))?.title;
}

/**
 * The name of the section an example is in, within its tab.
 *
 * @param id An example's id.
 * @returns The section's name, or undefined if the id is not one of the examples.
 */
export function exampleSection(id: string): string | undefined {
  return TABS.flatMap((tab) => tab.sections).find((section) => section.ids.includes(id))?.title;
}

/** Every example as it is written, by id. */
const WRITTEN = new Map<string, ExampleSpec>(
  [...Object.values(basics), ...Object.values(sketches), ...Object.values(solids), ...Object.values(joints), ...Object.values(cardboard), ...Object.values(gears), ...Object.values(linkages), ...Object.values(mechanisms), ...Object.values(gears2), ...Object.values(fasteners), ...Object.values(carpentry), ...Object.values(motion), ...Object.values(couplings), ...Object.values(ballJoints), ...Object.values(hinges)].map((spec) => [spec.id, spec]),
);
if (WRITTEN.size !== ORDER.length || ORDER.some((id) => !WRITTEN.has(id))) throw new Error("the order of the examples and the examples written do not match");

/**
 * Freeze a value and everything inside it, so that nothing can change it.
 *
 * @param value What to freeze.
 * @returns The same value.
 */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const inner of Object.values(value)) deepFreeze(inner);
    Object.freeze(value);
  }
  return value;
}

/** The examples, in the order they are offered. */
export const EXAMPLES: readonly Example[] = deepFreeze(ORDER.map((id) => readExample(WRITTEN.get(id)!)));

/**
 * The example with this id.
 *
 * @param id An example's id.
 * @returns The example, or undefined if there is none with that id.
 */
export function exampleById(id: string): Example | undefined {
  return EXAMPLES.find((e) => e.id === id);
}
