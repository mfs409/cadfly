import { type StlFiles, sameFiles } from "./cad/files";
import type { BlockSet } from "blockspression/src/language/commands";
import { serializeProject } from "blockspression/src/language/format";
import { isBlank } from "blockspression/src/language/program";
import type { Block, Program } from "blockspression/src/language/types";

/**
 * Telling whether the project has changed since it was saved. A change is a
 * change to the blocks or to the files. How the blocks are shown is not: whether
 * a script or a block is folded does not count, since
 * looking at the project differently is not changing it.
 */

/**
 * The program as text, without how it is shown: no script folds, no block
 * folds, and none of the fields that are only for looking (the ones that
 * show the points or the faces).
 *
 * @param blockSet The block kinds, which say which fields are only for looking.
 * @param program The program.
 */
export function contentText(blockSet: BlockSet, program: Program): string {
  /** A copy of these blocks without how they are shown. */
  const strip = (blocks: Block[]): Block[] =>
    blocks.map(({ collapsed: _c, ...rest }) => {
      const args = { ...rest.args };
      for (const id of blockSet.type(rest.kind)?.editor?.viewOnly ?? []) delete args[id];
      return { ...rest, args, ...(rest.slots ? { slots: Object.fromEntries(Object.entries(rest.slots).map(([id, inside]) => [id, strip(inside)])) } : {}) } as Block;
    });
  return serializeProject(program.map(({ collapsed: _folded, ...script }) => ({ ...script, blocks: strip(script.blocks) })));
}

/**
 * Has the project changed since it was last saved (or loaded, or was an
 * unchanged example)? An empty program has nothing to lose, so it has not.
 *
 * @param blockSet The block kinds.
 * @param program The blocks now.
 * @param files The files now.
 * @param savedText `contentText` of the blocks when they were last saved.
 * @param savedFiles The files when they were last saved. Files are never
 *                   changed in place, so they are compared by what they hold.
 */
export function unsavedChanges(blockSet: BlockSet, program: Program, files: StlFiles, savedText: string, savedFiles: StlFiles): boolean {
  return !isBlank(program) && (contentText(blockSet, program) !== savedText || !sameFiles(files, savedFiles));
}
