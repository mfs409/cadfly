import { BlockFlag, addScript, insertBlocks, moveIntoNewHolder, setArg, setFlag, takeBlock, takeOutOfHolder } from "blockspression/src/language/edit";
import { validateProgram } from "blockspression/src/language/format";
import { type ModeSpec, allowsScripts } from "blockspression/src/language/modes";
import { allBlocks, blocksWithin, canStartScript, childBlocks, createEmptyProgram, findBlock, findBuildIndex, freshScriptId, hasBlocks, type BlockLocation } from "blockspression/src/language/program";
import { BUILD, type Block, type Program } from "blockspression/src/language/types";
import { BlockTextError, type NewBlock, parseBlocks } from "./blocktext";
import { type TextBlock, type TextBlockSet, type TextField, type TextKind, type TextVocabulary, canDisable, canHide, offeredKinds, offers } from "./vocabulary";

/**
 * The ways a model may change a block program. The model never writes ids for
 * new blocks (we number them) and never writes code: it only says which blocks
 * to add, which field to change, or which block to remove. New blocks are
 * always written as block text.
 */

/** One change the model may ask for. An op names the blocks it works on by their ids. */
export type Op =
  /**
   * Add blocks at the end of `build` (or of the named script `to`; `to: "globals"` puts `set` blocks in a new global
   * script)
   */
  | { op: "append"; blocks: string; to?: string }
  /** Add a new named script (a function that a `use` block runs), with `inputs` like "w, h", holding `blocks` if any */
  | { op: "script"; name: string; inputs?: string; blocks?: string }
  /** Add blocks right after an existing block, in the same list */
  | { op: "insert_after"; block: string; blocks: string }
  /** Add blocks at the end of the inside of an existing block (a sketch, a polygon) */
  | { op: "insert_into"; block: string; blocks: string }
  /** Change one field of one block */
  | { op: "set"; block: string; field: string; value: string | boolean }
  /**
   * Put existing blocks inside a new block that holds them (move, rotate, hide, subtract, ...), where the first
   * stood. The new block is `holder`, one line of block text. Blocks listed in `with` are new, and go inside the
   * holder after the wrapped ones.
   */
  | { op: "wrap"; blocks: string[]; holder: string; with?: string }
  /** Take a block that holds others out of the way: what was inside takes its place */
  | { op: "unwrap"; block: string }
  /** Remove one block (and what is inside it) */
  | { op: "delete"; block: string }
  /** Remove every block, and every script but an empty build */
  | { op: "clear" };

/** An op that cannot be carried out, and why, in words that can be sent back to the model */
export class OpError extends Error {}

/** The word a block of this kind starts with, or the kind itself if it is not a block */
const wordOf = (kinds: TextVocabulary, kind: string) => kinds.command(kind)?.word ?? kind;

/**
 * A block in words, by its word and its name if it has one: `box "plate"`
 *
 * @param kinds The block kinds.
 * @param kind The kind of the block, as block text writes it.
 * @param args The block's fields.
 */
function describeKind(kinds: TextVocabulary, kind: string, args: Record<string, string | boolean>): string {
  const def = kinds.command(kind);
  const named = def?.params.find((p) => p.type.kind === "caption" || p.type.kind === "var");
  const name = named ? String(args[named.id] ?? "").trim() : "";
  return name ? `${wordOf(kinds, kind)} "${name}"` : wordOf(kinds, kind);
}

/**
 * A block of the program in words, by its word and its name if it has one:
 * `box "plate"`
 *
 * @param text The block kinds and how block text goes with the program.
 * @param block The block.
 */
export function describeBlock(text: TextBlockSet, block: Block): string {
  return describeKind(text.kinds, text.layout.textKind(block.kind), block.args);
}

/**
 * What the handler of an op works with: the program it is changing, the
 * running list of what changed, and what it needs to make new blocks.
 */
interface OpContext {
  /** The block kinds, and how block text goes with the program. */
  text: TextBlockSet;
  /** The program being changed. A handler replaces it with the changed one. */
  program: Program;
  /** The plain list of what changed, for showing to the person */
  changeLog: string[];
  /** The blocks made so far in this call of `applyOps`, which are not all in the program yet, so that no two get the same id */
  madeSoFar: TextBlock[];
  /** The mode in use, if any: it limits what may be added or changed */
  mode?: ModeSpec;
  /** How to refer to the op that is being carried out in a message: `op 2 (append)` */
  label: string;
  /** Gives a new block id each time it is called: made fresh for each op, from the program as it is then */
  nextId: () => string;
}

/**
 * What an id in an op names: a block of the program, or a block that block text
 * writes for a slot (the vertices of a solid) and the program keeps as a slot.
 */
type Found =
  | {
      /** A block of the program */
      piece?: undefined;
      /** Where it is */
      location: BlockLocation;
    }
  | {
      /** The block that block text writes for a slot */
      piece: TextBlock;
      /** The block that has the slot */
      owner: Block;
      /** The slot */
      slotId: string;
    };

/**
 * The field of a kind of block with this id, or an `OpError` that lists the
 * fields it has.
 *
 * @param def The kind of block.
 * @param id The field's id, as the model wrote it.
 * @param label How to refer to the op, for the message.
 */
function fieldOf(def: TextKind, id: string, label: string): TextField {
  const param = def.params.find((p) => p.id === id);
  if (!param) throw new OpError(`${label}: a ${def.word} block has no field "${id}" (its fields are ${fieldIds(def)})`);
  return param;
}

/**
 * Throw an `OpError` unless a block of this kind can hold other blocks.
 *
 * @param kinds The block kinds.
 * @param kind The kind of block.
 * @param label How to refer to the op, for the message.
 */
function checkCanHold(kinds: TextVocabulary, kind: string, label: string): void {
  if (!kinds.command(kind)?.inner) throw new OpError(`${label}: a ${wordOf(kinds, kind)} block cannot hold other blocks`);
}

/** Throw an `OpError` unless a block of this kind can be hidden (the eye) */
function checkCanHide(def: TextKind, label: string): void {
  if (!canHide(def)) throw new OpError(`${label}: a ${def.word} block makes no shape of its own, so it cannot be hidden`);
}

/** Throw an `OpError` unless a block of this kind can be switched off (the power switch) */
function checkCanDisable(def: TextKind, label: string): void {
  if (!canDisable(def)) throw new OpError(`${label}: a ${def.word} block does not change what is inside it, so it cannot be disabled`);
}

/**
 * Turn a requested block into a block of block text with an id: defaults,
 * names, and what is inside.
 *
 * @param requested The block the model asked for.
 * @param ctx What the op works with (the ids, the mode).
 * @param label How to refer to the block in a message.
 */
function makeBlock(requested: NewBlock, ctx: OpContext, label: string): TextBlock {
  const { mode } = ctx;
  const { kinds } = ctx.text;
  const def = kinds.command(requested.kind);
  if (!def) throw new OpError(`${label}: there is no block called "${requested.kind}"`);
  // a mode limits what may be added to the blocks the person is offered
  if (!offers(mode, requested.kind)) throw new OpError(`${label}: the ${def.word} block is not available now (the blocks you may use are ${offeredKinds(kinds, mode).join(", ")})`);
  const block: TextBlock = { id: ctx.nextId(), kind: requested.kind, args: Object.fromEntries(def.params.map((p) => [p.id, p.default])), ...(def.inner ? { inner: [] } : {}) };
  ctx.madeSoFar.push(block); // remembered, so the next block (or one inside this one) gets a different id and name
  for (const [key, value] of Object.entries(requested.args ?? {})) {
    const param = fieldOf(def, key, label);
    block.args[key] = param.type.kind === "flag" ? toFlag(value, `${label}, ${key}`) : String(value);
  }
  if (requested.hidden) {
    checkCanHide(def, label);
    block.hidden = true;
  }
  if (requested.disabled) {
    checkCanDisable(def, label);
    block.disabled = true;
  }
  if (requested.inner?.length) {
    checkCanHold(kinds, requested.kind, label);
    // a block that keeps everything inside it in sections written as blocks of their own would lose what is not in a section
    const sections = ctx.text.layout.pieces(requested.kind);
    const onlySections = sections.length > 0 && def.inner!.every((k) => sections.includes(k));
    block.inner = requested.inner.map((child, i) => {
      if (onlySections && !sections.includes(child.kind)) throw new OpError(`${label}, inside #${i + 1}: a ${wordOf(kinds, child.kind)} block cannot go inside a ${def.word} block`);
      return makeBlock(child, ctx, `${label}, inside #${i + 1}`);
    });
  }
  return block;
}

/**
 * The ids of the fields of a block, in words: `name, w, d, h`.
 *
 * @param def The kind of block.
 */
function fieldIds(def: TextKind): string {
  return def.params.map((p) => p.id).join(", ");
}

/**
 * Read a flag the model gave as text or as a boolean: "true" and "false" are
 * accepted. Throws an `OpError` otherwise.
 *
 * @param value What the model wrote.
 * @param label How to refer to the op, for the message.
 */
function toFlag(value: string | boolean, label: string): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new OpError(`${label} must be true or false`);
}

/**
 * Read block text into the blocks it describes. Nothing is read from a missing
 * value; anything that is not text is refused.
 *
 * @param kinds The block kinds.
 * @param given What the model wrote, if anything.
 * @param label How to refer to the op, for the message.
 */
function toBlocks(kinds: TextVocabulary, given: string | undefined, label: string): NewBlock[] {
  if (given === undefined) return [];
  if (typeof given !== "string") throw new OpError(`${label}: "blocks" must be block text, like "box w=10"`);
  try {
    return parseBlocks(kinds, given);
  } catch (e) {
    if (e instanceof BlockTextError) throw new OpError(`${label}: ${e.message}`);
    throw e;
  }
}

/**
 * Make the blocks of block text for what the model wrote.
 *
 * @param ctx What the op works with.
 * @param given The block text, if any.
 * @param part What to call each block in a message: `block` gives "block #1".
 */
function makeBlocks(ctx: OpContext, given: string | undefined, part = "block"): TextBlock[] {
  return toBlocks(ctx.text.kinds, given, ctx.label).map((requested, k) => makeBlock(requested, ctx, `${ctx.label}, ${part} #${k + 1}`));
}

/**
 * Say in the change log that blocks were added.
 *
 * @param ctx What the op works with.
 * @param blocks The blocks that were added.
 * @param suffix Where they went, if it is worth saying: ` inside box "plate"`.
 */
function logAdded(ctx: OpContext, blocks: TextBlock[], suffix = ""): void {
  for (const b of blocks) ctx.changeLog.push(`added ${describeKind(ctx.text.kinds, b.kind, b.args)}${suffix}`);
}

/** The ids of a block of block text and of every block inside it. */
const idsWithin = (b: TextBlock): string[] => [b.id, ...(b.inner ?? []).flatMap(idsWithin)];

/**
 * The ids of every block that block text names: the blocks of the program, and
 * the blocks that it writes for slots.
 *
 * @param ctx What the op works with.
 */
function allIds(ctx: OpContext): string[] {
  return ctx.program.flatMap((script) => script.blocks.flatMap((b) => idsWithin(ctx.text.layout.toText(b))));
}

/**
 * What an id names, or undefined if there is no such block.
 *
 * @param ctx What the op works with.
 * @param id The id the model wrote.
 */
function find(ctx: OpContext, id: string): Found | undefined {
  const part = ctx.text.layout.splitPartId(id);
  if (part) {
    const owner = findBlock(ctx.program, part.blockId)?.block;
    const piece = owner ? ctx.text.layout.toText(owner).inner?.find((x) => x.id === id) : undefined;
    return owner && piece ? { piece, owner, slotId: part.slotId } : undefined;
  }
  const location = findBlock(ctx.program, id);
  return location ? { location } : undefined;
}

/** What an id names, or an `OpError` that names the ids there are. */
function mustFind(ctx: OpContext, id: string): Found {
  const found = find(ctx, id);
  if (!found) throw new OpError(`${ctx.label}: there is no block "${id}" (the blocks are ${allIds(ctx).join(", ") || "none yet"})`);
  return found;
}

/**
 * The block of a found id as block text writes it: the block itself, or the
 * block written for a slot.
 *
 * @param ctx What the op works with.
 * @param found What the id names.
 */
function textOf(ctx: OpContext, found: Found): TextBlock {
  return found.piece ?? ctx.text.layout.toText(found.location.block);
}

/** The kind that block text writes a found block as. */
const kindOf = (ctx: OpContext, found: Found): string => textOf(ctx, found).kind;

/**
 * Throw an `OpError` unless every block, and every block inside it, is in a slot
 * that takes it. A slot that block text writes as a block of its own is called
 * by the word of that block.
 *
 * @param ctx What the op works with.
 * @param parent The block whose slots are checked.
 */
function checkNesting(ctx: OpContext, parent: Block): void {
  const { kinds, layout } = ctx.text;
  for (const [slotId, list] of Object.entries(parent.slots ?? {})) {
    const holder = layout.pieces(parent.kind).includes(slotId) ? slotId : layout.textKind(parent.kind);
    for (const child of list) {
      if (!ctx.text.blocks.accepts(parent.kind, slotId, child.kind)) throw new OpError(`${ctx.label}: a ${wordOf(kinds, layout.textKind(child.kind))} block cannot go inside a ${wordOf(kinds, holder)} block`);
      checkNesting(ctx, child);
    }
  }
}

/**
 * Throw an `OpError` unless a slot of a block takes every one of the blocks, and
 * what is inside them is in slots that take it.
 *
 * @param ctx What the op works with.
 * @param parent The block that has the slot, or none for a script.
 * @param slotId The slot.
 * @param blocks The blocks that would go in it.
 */
function checkPlaced(ctx: OpContext, parent: Block | undefined, slotId: string | undefined, blocks: Block[]): void {
  if (parent && slotId !== undefined) checkNesting(ctx, { ...parent, slots: { [slotId]: blocks } });
  else for (const b of blocks) checkNesting(ctx, b);
}

/**
 * Put blocks of block text at the end of a slot of a block of the program.
 *
 * @param ctx What the op works with.
 * @param ownerId The id of the block that has the slot.
 * @param slotId The slot.
 * @param blocks The blocks to put there.
 */
function putInSlot(ctx: OpContext, ownerId: string, slotId: string, blocks: TextBlock[]): void {
  const owner = findBlock(ctx.program, ownerId)!.block;
  const list = owner.slots?.[slotId];
  if (!list) throw new OpError(`${ctx.label}: a ${wordOf(ctx.text.kinds, ctx.text.layout.textKind(owner.kind))} block has no ${slotId} to put blocks in`);
  const made = blocks.map((b) => ctx.text.layout.fromText(b, { kind: owner.kind, slotId }));
  checkPlaced(ctx, owner, slotId, made);
  ctx.program = insertBlocks(ctx.text.blocks, ctx.program, { parentId: ownerId, slotId, index: list.length }, made);
}

/** Add blocks at the end of `build`, or of the named script, or in a new global script. */
function doAppend(ctx: OpContext, op: Extract<Op, { op: "append" }>): void {
  const { label } = ctx;
  const nodes = makeBlocks(ctx, op.blocks);
  const blocks = nodes.map((b) => ctx.text.layout.fromText(b));
  checkPlaced(ctx, undefined, undefined, blocks);
  const to = typeof op.to === "string" && op.to.trim() ? op.to.trim() : BUILD;
  if (to === BUILD) ctx.program = insertBlocks(ctx.text.blocks, ctx.program, { end: true }, blocks);
  else {
    if (!allowsScripts(ctx.mode)) throw new OpError(`${label}: there are no scripts besides build to add to now`);
    if (to === "globals") {
      if (!canStartScript(ctx.text.blocks, blocks)) throw new OpError(`${label}: only set blocks can go in the globals`);
      ctx.program = insertBlocks(ctx.text.blocks, ctx.program, { newScript: true }, blocks);
    } else {
      const script = ctx.program.find((sc) => sc.name === to);
      if (!script) throw new OpError(`${label}: there is no script called "${to}" (the scripts are ${ctx.program.flatMap((sc) => (sc.name === undefined ? [] : [sc.name])).join(", ")}; or "globals")`);
      ctx.program = insertBlocks(ctx.text.blocks, ctx.program, { scriptId: script.id, index: script.blocks.length }, blocks);
    }
  }
  logAdded(ctx, nodes);
}

/** Add a new named script, with the blocks it starts with. */
function doScript(ctx: OpContext, op: Extract<Op, { op: "script" }>): void {
  const { label } = ctx;
  if (!allowsScripts(ctx.mode)) throw new OpError(`${label}: scripts are not available now: put the blocks in build`);
  if (typeof op.name !== "string" || !op.name.trim()) throw new OpError(`${label}: say the script's name, like "leg"`);
  const name = op.name.trim();
  try {
    ctx.program = addScript(ctx.program, name, typeof op.inputs === "string" ? op.inputs : "");
  } catch (e) {
    throw new OpError(`${label}: ${(e as Error).message}`);
  }
  const nodes = makeBlocks(ctx, op.blocks);
  const blocks = nodes.map((b) => ctx.text.layout.fromText(b));
  checkPlaced(ctx, undefined, undefined, blocks);
  // addScript puts the new script last
  if (blocks.length) ctx.program = insertBlocks(ctx.text.blocks, ctx.program, { scriptId: ctx.program[ctx.program.length - 1].id, index: 0 }, blocks);
  ctx.changeLog.push(`added the script ${name}`);
  logAdded(ctx, nodes, ` inside the script ${name}`);
}

/** Add blocks right after an existing block, in whatever list it is in. */
function doInsertAfter(ctx: OpContext, op: Extract<Op, { op: "insert_after" }>): void {
  const found = mustFind(ctx, op.block);
  if (found.piece) throw new OpError(`${ctx.label}: the ${wordOf(ctx.text.kinds, found.piece.kind)} block is a part of its ${wordOf(ctx.text.kinds, ctx.text.layout.textKind(found.owner.kind))}: put blocks inside it instead`);
  const { location } = found;
  const nodes = makeBlocks(ctx, op.blocks);
  const index = location.index + 1;
  const parent = location.parent && location.slotId ? { kind: location.parent.kind, slotId: location.slotId } : undefined;
  const point = location.parent && location.slotId ? { parentId: location.parent.id, slotId: location.slotId, index } : { scriptId: location.script.id, index };
  const made = nodes.map((b) => ctx.text.layout.fromText(b, parent));
  checkPlaced(ctx, location.parent ?? undefined, location.slotId ?? undefined, made);
  ctx.program = insertBlocks(ctx.text.blocks, ctx.program, point, made);
  logAdded(ctx, nodes);
}

/**
 * Add blocks at the end of the inside of an existing block. For a block that
 * block text writes for a slot, it is the end of the slot. A block that keeps
 * its blocks in sections that block text writes as blocks of their own (a
 * solid's vertices and faces) takes the blocks of a section written in it, and
 * nothing else.
 */
function doInsertInto(ctx: OpContext, op: Extract<Op, { op: "insert_into" }>): void {
  const found = mustFind(ctx, op.block);
  const { kinds, layout } = ctx.text;
  checkCanHold(kinds, kindOf(ctx, found), ctx.label);
  const nodes = makeBlocks(ctx, op.blocks);
  if (found.piece) {
    putInSlot(ctx, found.owner.id, found.slotId, nodes);
    logAdded(ctx, nodes, ` inside ${describeKind(kinds, found.piece.kind, found.piece.args)}`);
    return;
  }
  const parent = found.location.block;
  for (const node of nodes) {
    if (layout.pieces(parent.kind).includes(node.kind)) putInSlot(ctx, parent.id, node.kind, node.inner ?? []);
    else {
      const slotId = layout.innerSlot(parent, node);
      if (slotId === undefined) {
        const sections = layout.pieces(parent.kind).map((p) => layout.partId(parent.id, p));
        throw new OpError(`${ctx.label}: a ${wordOf(kinds, layout.textKind(parent.kind))} block holds its blocks in sections, so put them inside ${sections.join(" or ")}`);
      }
      putInSlot(ctx, parent.id, slotId, [node]);
    }
  }
  logAdded(ctx, nodes, ` inside ${describeBlock(ctx.text, parent)}`);
}

/**
 * Change one field of one block, or turn its eye (`hidden`) or power switch
 * (`disabled`) on or off.
 */
function doSet(ctx: OpContext, op: Extract<Op, { op: "set" }>): void {
  const { label } = ctx;
  const found = mustFind(ctx, op.block);
  const shown = textOf(ctx, found);
  const def = ctx.text.kinds.command(shown.kind)!;
  const described = describeKind(ctx.text.kinds, shown.kind, shown.args);
  // the block that holds the setting: a block of the program, or the block that has the slot
  const holderId = found.piece ? found.owner.id : found.location.block.id;
  if (op.field === "hidden") {
    // every shape block has this flag: true leaves it out of the picture and the export, false shows it again
    checkCanHide(def, label);
    const on = toFlag(op.value, `${label}, hidden`);
    ctx.changeLog.push(`${on ? "hid" : "showed"} ${described}`);
    ctx.program = setFlag(ctx.program, holderId, BlockFlag.Hidden, on);
    return;
  }
  if (op.field === "disabled") {
    // blocks that change what is inside them (transform, round, fillet, ...) can be switched off: the shapes inside pass through
    checkCanDisable(def, label);
    const off = toFlag(op.value, `${label}, disabled`);
    ctx.changeLog.push(`${off ? "switched off" : "switched on"} ${described}`);
    ctx.program = setFlag(ctx.program, holderId, BlockFlag.Disabled, off);
    return;
  }
  const param = fieldOf(def, op.field, label);
  let value: string | boolean;
  if (param.type.kind === "flag") value = toFlag(op.value, `${label}, ${op.field}`);
  else {
    value = String(op.value);
    if (param.type.kind === "choice" && !param.type.options.some((o) => o.value === value)) {
      throw new OpError(`${label}: "${op.field}" must be one of ${param.type.options.map((o) => o.value).join(", ")}`);
    }
  }
  ctx.changeLog.push(`changed ${op.field} of ${described} to ${value}`);
  // a field of a block written for a slot is a field of the block that has the slot
  const field = found.piece ? ctx.text.layout.showField(found.owner.kind, found.slotId) : op.field;
  if (field === undefined) throw new OpError(`${label}: a ${def.word} block has no field "${op.field}" (its fields are ${fieldIds(def)})`);
  ctx.program = setArg(ctx.program, holderId, field, value);
}

/** Put existing blocks inside a new holder, where the first of them was. */
function doWrap(ctx: OpContext, op: Extract<Op, { op: "wrap" }>): void {
  const { label } = ctx;
  const { kinds, layout } = ctx.text;
  if (!Array.isArray(op.blocks) || !op.blocks.length) throw new OpError(`${label}: "blocks" must list the ids of the blocks to wrap, like ["b1"]`);
  if (typeof op.holder !== "string") throw new OpError(`${label}: say which block to wrap them in, like "holder":"transform z=20"`);
  const lines = toBlocks(kinds, op.holder, label);
  if (!lines[0]?.kind) throw new OpError(`${label}: say which block to wrap them in, like "holder":"transform z=20"`);
  if (lines.length !== 1) throw new OpError(`${label}: the holder is one line, like "transform z=20"`);
  if (new Set(op.blocks).size !== op.blocks.length) throw new OpError(`${label}: a block is listed twice`);
  const wrapped = op.blocks.map((id) => {
    const found = mustFind(ctx, id);
    if (found.piece) throw new OpError(`${label}: the ${wordOf(kinds, found.piece.kind)} block is a part of the block it is in and cannot be wrapped (wrap the whole block, or the blocks inside it)`);
    return found.location;
  });
  for (const outer of wrapped) {
    const inside = wrapped.find((other) => other !== outer && blocksWithin(childBlocks(outer.block)).some((b) => b.id === other.block.id));
    if (inside) throw new OpError(`${label}: ${inside.block.id} is already inside ${outer.block.id}, so they cannot both be wrapped`);
  }
  const holderText = makeBlock({ kind: lines[0].kind, args: lines[0].args }, ctx, `${label}, holder`);
  checkCanHold(kinds, holderText.kind, label);
  const first = wrapped[0];
  const holder = layout.fromText(holderText, first.parent && first.slotId ? { kind: first.parent.kind, slotId: first.slotId } : undefined);
  const slot = ctx.text.blocks.slotThatTakes(holder.kind, wrapped.map((w) => w.block.kind));
  if (!slot) {
    // no slot takes them all: say the first that the holder does not take
    const refused = wrapped.find((w) => !ctx.text.blocks.slotsOf(holder.kind).some((sl) => sl.accepts.includes(w.block.kind))) ?? wrapped[0];
    throw new OpError(`${label}: a ${wordOf(kinds, layout.textKind(refused.block.kind))} block cannot go inside a ${wordOf(kinds, holderText.kind)} block`);
  }
  const added = makeBlocks(ctx, op.with, "with").map((b) => layout.fromText(b, { kind: holder.kind, slotId: slot.id }));
  checkPlaced(ctx, holder, slot.id, added);
  ctx.program = moveIntoNewHolder(ctx.program, op.blocks, holder, slot.id, added);
  const describe = (b: Block) => describeBlock(ctx.text, b);
  ctx.changeLog.push(wrapped.length === 1 ? `put ${describe(wrapped[0].block)} inside ${describe(holder)}` : `put ${wrapped.length} blocks inside ${describe(holder)}`);
}

/** Take what is inside a block out, and remove the block. */
function doUnwrap(ctx: OpContext, op: Extract<Op, { op: "unwrap" }>): void {
  const found = mustFind(ctx, op.block);
  if (found.piece) throw new OpError(`${ctx.label}: the ${wordOf(ctx.text.kinds, found.piece.kind)} block is a part of its ${wordOf(ctx.text.kinds, ctx.text.layout.textKind(found.owner.kind))} and cannot be taken out of it`);
  const { block } = found.location;
  if (!childBlocks(block).length) throw new OpError(`${ctx.label}: ${describeBlock(ctx.text, block)} has nothing inside to take out`);
  ctx.changeLog.push(`took what was inside ${describeBlock(ctx.text, block)} out of it`);
  ctx.program = takeOutOfHolder(ctx.program, op.block);
}

/** Remove one block and what is inside it. */
function doDelete(ctx: OpContext, op: Extract<Op, { op: "delete" }>): void {
  const found = mustFind(ctx, op.block);
  if (found.piece) {
    if (ctx.text.kinds.command(found.piece.kind)?.automatic) {
      const owner = wordOf(ctx.text.kinds, ctx.text.layout.textKind(found.owner.kind));
      throw new OpError(`${ctx.label}: the ${wordOf(ctx.text.kinds, found.piece.kind)} block is a part of its ${owner} and cannot be removed (delete the whole ${owner}, or the blocks inside it)`);
    }
    // a block that block text writes for a slot, and that may be left out (the else of an if), is removed by emptying the slot
    ctx.changeLog.push(`removed ${describeKind(ctx.text.kinds, found.piece.kind, found.piece.args)}`);
    const next = structuredClone(ctx.program);
    findBlock(next, found.owner.id)!.block.slots![found.slotId] = [];
    ctx.program = next;
    return;
  }
  ctx.changeLog.push(`removed ${describeBlock(ctx.text, found.location.block)}`);
  ctx.program = takeBlock(ctx.program, op.block).program;
}

/** Remove every block, and every script but an empty build. */
function doClear(ctx: OpContext): void {
  if (hasBlocks(ctx.program) || ctx.program.length > 1) ctx.changeLog.push("removed everything");
  ctx.program = createEmptyProgram();
}

/** What carries out each kind of op */
const HANDLERS: { [K in Op["op"]]: (ctx: OpContext, op: Extract<Op, { op: K }>) => void } = {
  append: doAppend,
  script: doScript,
  insert_after: doInsertAfter,
  insert_into: doInsertInto,
  set: doSet,
  wrap: doWrap,
  unwrap: doUnwrap,
  delete: doDelete,
  clear: doClear,
};

/**
 * Gives a new block id each time it is called, one that no block of the program
 * and no block made so far uses: b1, b2, ... Block text numbers the blocks it
 * writes for slots as well, so those take numbers too.
 *
 * @param program The program whose ids are taken.
 * @param made Blocks of block text made but not in the program yet.
 */
function idCounter(program: Program, made: TextBlock[]): () => string {
  let max = 0;
  for (const id of [...allBlocks(program).map((b) => b.id), ...made.flatMap(idsWithin)]) {
    const n = /^b(\d+)$/.exec(id);
    if (n) max = Math.max(max, Number(n[1]));
  }
  return () => `b${++max}`;
}

/**
 * Apply the ops, in order, to a copy of the program. Either all of them work or
 * none do (an OpError says which one failed). Returns the new program and a
 * plain list of what changed, for showing to the person.
 *
 * @param text The block kinds, and how block text goes with the program.
 * @param program The program to change (not changed).
 * @param ops What to do, in order.
 * @param options The mode in use, if any.
 */
export function applyOps(text: TextBlockSet, program: Program, ops: Op[], options: { mode?: ModeSpec } = {}): { program: Program; changeLog: string[] } {
  const next: Program = structuredClone(program);
  // a program without `build` (such as the old empty one, `[]`) gets an empty one, since every program has one
  if (findBuildIndex(next) < 0) next.push({ id: freshScriptId(next), name: BUILD, blocks: [] });
  const ctx: OpContext = { text, program: next, changeLog: [], madeSoFar: [], mode: options.mode, label: "", nextId: () => "" };

  ops.forEach((op, i) => {
    ctx.label = `op ${i + 1} (${op.op})`;
    ctx.nextId = idCounter(ctx.program, ctx.madeSoFar);
    const handler = HANDLERS[op.op] as ((ctx: OpContext, op: Op) => void) | undefined;
    if (!handler) throw new OpError(`${ctx.label}: unknown op "${(op as { op: string }).op}"`);
    handler(ctx, op);
  });

  try {
    validateProgram(text.blocks, ctx.program);
  } catch (e) {
    throw new OpError(`the result is not a valid program: ${(e as Error).message}`);
  }
  return { program: ctx.program, changeLog: ctx.changeLog };
}
