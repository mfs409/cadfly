import type { Block, Program } from "blockspression/src/language/types";

/**
 * The `set` blocks at the top of each script, whichever script they are in:
 * an example keeps its variables in a global script, in `build`, or in both.
 */
const topSets = (program: Program): Block[] => program.flatMap((s) => s.blocks).filter((b) => b.kind === "set");

/**
 * Gives variables other values in a program that a test is to build: each
 * name is looked up among the `set` blocks at the top of every script, the
 * global scripts included. It changes the program it is given, so give it a
 * copy.
 *
 * @param program The program, which the change is made in.
 * @param variables The new values, by the name of the variable.
 */
export function setVariables(program: Program, variables: Record<string, number | string>): void {
  for (const [name, value] of Object.entries(variables)) {
    const found = topSets(program).find((b) => b.args.name === name);
    if (!found) throw new Error(`no variable ${name}`);
    found.args.value = String(value);
  }
}

/**
 * Gives variables other values by a new `set` block right after the block that
 * first sets each one, in the same script, so that a value may use the
 * variable's own earlier value. It changes the program it is given.
 *
 * @param program The program, which the change is made in.
 * @param changes The new values (as text), by the name of the variable.
 */
export function changeVariables(program: Program, changes: Record<string, string>): void {
  let n = 0;
  for (const [name, value] of Object.entries(changes)) {
    const script = program.find((s) => s.blocks.some((b) => b.kind === "set" && b.args.name === name));
    if (!script) throw new Error(`no variable ${name}`);
    const at = script.blocks.findIndex((b) => b.kind === "set" && b.args.name === name);
    script.blocks.splice(at + 1, 0, { id: `changed${++n}`, kind: "set", args: { name, value } });
  }
}

/** The names of the variables that the scripts of a program set at their top, in order. */
export const variableNames = (program: Program): string[] => topSets(program).map((b) => String(b.args.name));

/** The `set` block at the top of one of the scripts that gives this variable its value, if there is one. */
export const variableBlock = (program: Program, name: string): Block | undefined => topSets(program).find((b) => b.args.name === name);
