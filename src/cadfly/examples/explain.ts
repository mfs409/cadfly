import { allBlocks } from "blockspression/src/language/program";
import type { Program } from "blockspression/src/language/types";
import { TargetKind } from "blockspression/src/ui/editor";
import type { WalkthroughScript } from "blockspression/src/ui/walkthrough/script";
import type { Example } from "./types";

/**
 * Turning an example's explanation into a walkthrough. The explanation names
 * what it points at the way a person would (a shape's name, a variable's name,
 * "the second repeat"), because the ids of blocks are numbers that change when
 * the example's text does. Here those names become the ids of this example's
 * blocks, so that the guide can ring them.
 */

/** The kinds that name a place in the workspace, as the editor writes them */
const KINDS: readonly string[] = Object.values(TargetKind);

/** The id of the block that a reference stands for: its name, `kind#2`, or the id itself. Undefined when no block is meant. */
function blockIdOf(program: Program, ref: string): string | undefined {
  const blocks = allBlocks(program);
  const ordinal = /^([A-Za-z]+)#(\d+)$/.exec(ref);
  if (ordinal) return blocks.filter((b) => b.kind === ordinal[1])[Number(ordinal[2]) - 1]?.id;
  return (blocks.find((b) => b.args.name === ref) ?? blocks.find((b) => b.id === ref))?.id;
}

/** The id of the script that a reference stands for: its name, `globals` for the one with no name, or its id. */
function scriptIdOf(program: Program, ref: string): string | undefined {
  if (ref === "globals") return program.find((s) => s.name === undefined)?.id;
  return (program.find((s) => s.name === ref) ?? program.find((s) => s.id === ref))?.id;
}

/**
 * The name of a place in the workspace that a step's point stands for.
 *
 * @param program The example's program.
 * @param point What the step says it points at.
 * @returns The point as the editor names it, the point itself when it names a place on the page, or undefined when it names a block or script that the example does not have.
 */
function resolve(program: Program, point: string): string | undefined {
  const at = point.indexOf(":");
  const kind = at < 0 ? undefined : point.slice(0, at);
  if (kind === undefined || !KINDS.includes(kind)) return point;
  const rest = point.slice(at + 1);
  if (kind === TargetKind.Script) {
    const id = scriptIdOf(program, rest);
    return id && `${kind}:${id}`;
  }
  if (kind === TargetKind.Field) {
    const dot = rest.lastIndexOf(".");
    const id = dot > 0 ? blockIdOf(program, rest.slice(0, dot)) : undefined;
    return id && `${kind}:${id}.${rest.slice(dot + 1)}`;
  }
  const id = blockIdOf(program, rest);
  return id && `${kind}:${id}`;
}

/**
 * The walkthrough that explains an example, if it has an explanation. A step
 * that points at something the example does not have talks without pointing.
 *
 * @param example The example.
 * @param pictures The web address of the folder that holds the app's assets, which the guide's picture is taken from.
 */
export function explanationOf(example: Example, pictures: string): WalkthroughScript | undefined {
  if (!example.explain?.length) return undefined;
  return {
    title: `How ${example.name} works`,
    guides: {
      default: { name: "Prof. Parse", image: new URL("assets/guides/professor-parse.png", pictures).href, width: 48, height: 96, pixelated: true },
    },
    steps: example.explain.map((step) => {
      const point = step.point === undefined ? undefined : resolve(example.program, step.point);
      // the guide only talks about what it points at, so a person need not press it
      return { say: step.say, ...(point === undefined ? {} : { point, advance: false }) };
    }),
  };
}

/**
 * The points of an example's explanation that name a block or script that the
 * example does not have, so that a change to the example that breaks the
 * explanation is noticed.
 *
 * @param example The example.
 */
export function brokenPoints(example: Example): string[] {
  return (example.explain ?? []).flatMap((step) => (step.point !== undefined && resolve(example.program, step.point) === undefined ? [step.point] : []));
}
