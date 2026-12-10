import { type BlockSet, type CommandDef, FLAT_SHAPES, POINT_HOLDERS, SHAPES } from "blockspression/src/language/commands";
import { type ModeSpec, allowsScripts, offers } from "blockspression/src/language/modes";
import { allBlocks, findBuildIndex, isBlank } from "blockspression/src/language/program";
import type { Block, Problem, Program } from "blockspression/src/language/types";
import type { ChatMessage } from "./backend";
import type { AssistantDomain, WorkedExample } from "./domain";
import { quote } from "./blocktext";
import { applyOps } from "./ops";

/**
 * What the model is told: the instructions, made from the list of commands, and
 * then for each request the program as it stands, the problem it has, the
 * conversation so far, and some worked examples, all fitted into the room the
 * model has. Nothing here sends the messages anywhere.
 */

/**
 * One exchange, kept so "make it bigger" can mean something. `assistant` is the
 * model's own reply, as compact JSON.
 */
export interface Turn {
  /** What the person asked. */
  user: string;
  /** The model's reply, as compact JSON. */
  assistant: string;
}

/**
 * What the prompt describes besides the request: the program, what is wrong
 * with it, the conversation, and what the person is offered.
 */
export interface PromptState {
  /** The block kinds the model is told about and may use. */
  blockSet: BlockSet;
  /** What the model is told about the kind of program it is changing. */
  domain: AssistantDomain;
  /** The program as it stands. */
  program: Program;
  /** What is wrong with the program, if anything. */
  problem?: Problem;
  /** The earlier exchanges, oldest first. */
  history: Turn[];
  /** Lines about the project that go with the program, such as what files it has. */
  notes?: string[];
  /**
   * Which blocks the person is offered: the model is held to the same blocks.
   * Default: all.
   */
  mode?: ModeSpec;
}

/** How much room the prompt has to fit in. */
export interface PromptBudget {
  /** The model's whole window, in tokens (most in-browser models have 4096) */
  context: number;
  /** Room kept for the model's reply */
  reply: number;
}

/**
 * A window this small (the browser models' 4096 tokens) gets the compact
 * instructions
 */
const SMALL_WINDOW = 4096;

/**
 * The room used when none is given: the browser models' window, with room kept
 * for a reply.
 */
export const DEFAULT_BUDGET: PromptBudget = { context: SMALL_WINDOW, reply: 700 };

/**
 * How many of the latest exchanges of the conversation the model is shown, room
 * allowing
 */
const MAX_TURNS_SHOWN = 2;

/**
 * Each message costs a few tokens beyond its words (the chat format's markers)
 */
const MESSAGE_OVERHEAD = 12;
/**
 * A safe guess at how many tokens text takes: code and JSON are denser than
 * prose, so use 3 characters each
 */
export const estimateTokens = (text: string) => Math.ceil(text.length / 3);

// ---- the part that never changes: what blocks are and what the model may do ----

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
 * The line of the list of blocks for one command: its id, where it goes if it
 * is a piece, its fields, a hint, and what it holds.
 *
 * @param c The command.
 * @param options `compact` for a small window (shorter hints).
 */
function describeCommand(c: CommandDef, options: { compact?: boolean }): string {
  const partOf = c.piece ? ` (inside ${c.partOf ?? "a sketch"})` : "";
  // a model with a small window gets a shorter hint, and none for what is obvious from a block's word and fields
  const text = options.compact ? (c.plain ? "" : (c.short ?? c.hint)) : c.hint;
  const hint = text ? ` ${text}.` : "";
  return `- ${c.id}${partOf}: ${c.params.map(fieldText).join(", ")}.${hint}${holdsText(c)}`;
}

/**
 * The instructions, and a line for every block, made from the command list
 *
 * @param blockSet The block kinds.
 * @param domain What the instructions say about the kind of program.
 * @param options How short to be, and the mode in use.
 */
export function systemPrompt(blockSet: BlockSet, domain: AssistantDomain, options: { compact?: boolean; mode?: ModeSpec } = {}): string {
  const offered = blockSet.commands.filter((c) => offers(options.mode, c.id));
  // a plain block with no fields (bottom, top) says nothing a small window needs
  const catalog = offered.filter((c) => !(options.compact && c.plain && !c.params.length)).map((c) => describeCommand(c, options)).join("\n");
  const q = JSON.stringify;
  const scripts = allowsScripts(options.mode);
  const s = domain.samples;
  return [
    ...domain.opening({ offered, scripts, compact: options.compact === true }),
    "",
    "Blocks (field=meaning):",
    catalog,
    "",
    "Ops (new blocks are always block text in a string):",
    `{"op":"append","blocks":${q(s.nested)}} add blocks at the end`,
    ...(scripts ? [`{"op":"script","name":"leg","inputs":"x, y","blocks":${q(s.inScript)}} add a script; append can say "to":"leg" (or "globals", for set blocks)`] : []),
    `{"op":"insert_after","block":"b3","blocks":${q(s.leaf)}} add after block b3`,
    `{"op":"insert_into","block":"b2","blocks":${q(s.insideLeaf)}} add inside a block that holds others`,
    `{"op":"wrap","blocks":["b3"],"holder":"${s.holder}","with":${q(s.within)}} put the listed blocks inside a new holder, where the first was; "with" is new blocks that go inside after them (leave it out if none)`,
    `{"op":"unwrap","block":"b4"} take what is inside b4 out of it and remove b4`,
    `{"op":"set","block":"b3","field":"w","value":"40"} change one field`,
    `{"op":"delete","block":"b3"} remove a block`,
    `{"op":"clear"} remove everything${scripts ? ", scripts too" : ""}`,
    "Block ids (b1, b2, ...) come from the current program; names are not ids. To change a value that is already there, use set. A block you add already has all its fields, so never follow an append with a set for it.",
    domain.closing,
  ].join("\n");
}

// ---- the part that changes with every request: the program, and what was said ----

/**
 * A block on one line, every field shown (but neutral ones like no twist):
 * `b5 circle u=20 v=20 r=5 hole`
 *
 * @param blockSet The block kinds.
 * @param b The block.
 * @param depth How many blocks it is inside.
 */
function fullLine(blockSet: BlockSet, b: Block, depth: number): string {
  const def = blockSet.command(b.kind)!;
  const fields = def.params
    .map((p) => {
      const v = b.args[p.id] ?? p.default;
      if (p.type.kind === "flag") return p.default === true ? (v === true ? "" : `${p.id}=false`) : v === true ? p.id : ""; // a tick that is on at first is only said when it is off
      if (p.type.kind === "caption" && v === "") return ""; // a block with no caption shows none
      if (p.quiet && v === p.default) return ""; // a field that is off or neutral (no twist, no rounding) is left out: it takes room and says nothing
      return `${p.id}=${quote(String(v))}`;
    })
    .filter(Boolean);
  return `${"  ".repeat(depth)}${b.id} ${b.kind} ${[...fields, ...(b.hidden ? ["hidden"] : []), ...(b.disabled ? ["disabled"] : [])].join(" ")}`.trimEnd();
}

/**
 * A block in as few words as will still say which it is: `b5 box plate`
 *
 * @param blockSet The block kinds.
 * @param b The block.
 * @param depth How many blocks it is inside.
 */
function terseLine(blockSet: BlockSet, b: Block, depth: number): string {
  const def = blockSet.command(b.kind)!;
  const named = def.params.find((p) => p.type.kind === "caption" || p.type.kind === "var");
  const name = named ? quote(String(b.args[named.id] ?? named.default)) : "";
  return `${"  ".repeat(depth)}${b.id} ${b.kind} ${name}`.trimEnd();
}

/**
 * The program, one line per block. The first `terseBlocks` blocks (in reading
 * order) get the short form, and if `maxLines` is given only that many of the
 * last lines are shown, after a line saying how many were left out.
 *
 * A program of just `build` is its blocks and nothing else. One with other
 * scripts says which is which, in comment lines (block text ignores lines that
 * start with #): the global scripts, then the named scripts, then build. Those
 * lines are written even for a script with no blocks, so the model knows it
 * is there.
 *
 * @param blockSet The block kinds.
 * @param program The program.
 * @param terseBlocks How many of the first blocks get the short form.
 * @param maxLines The most lines to show, if limited.
 */
export function programView(blockSet: BlockSet, program: Program, terseBlocks = 0, maxLines = Infinity): string {
  if (!program.length || isBlank(program)) return "(empty)";
  const lines: string[] = [];
  let blocksSoFar = 0;
  /**
   * Write each block on its own line, then what is inside it, indented one
   * more.
   */
  const walk = (blocks: Block[], depth: number) => {
    for (const b of blocks) {
      lines.push(blocksSoFar++ < terseBlocks ? terseLine(blockSet, b, depth) : fullLine(blockSet, b, depth));
      walk(b.inner ?? [], depth + 1);
    }
  };
  const build = findBuildIndex(program);
  if (program.length === 1 && build === 0) walk(program[0].blocks, 0);
  else {
    const indices = [...program.keys()];
    const order = [...indices.filter((i) => program[i].name === undefined), ...indices.filter((i) => program[i].name !== undefined && i !== build), ...(build >= 0 ? [build] : [])];
    for (const i of order) {
      const script = program[i];
      if (script.name === undefined) lines.push("# globals");
      else if (i === build) lines.push("# script build");
      else lines.push(`# script ${script.name}${script.inputs ? ` (inputs: ${script.inputs})` : ""}`);
      walk(script.blocks, 0);
    }
  }
  if (lines.length <= maxLines) return lines.join("\n");
  const hidden = lines.length - maxLines;
  return [`(${hidden} earlier blocks are not shown; they still exist)`, ...lines.slice(hidden)].join("\n");
}

/**
 * What the last message says: the program as it stands, the request, and what
 * goes with them
 */
interface StateMessageOptions {
  /** The block kinds. */
  blockSet: BlockSet;
  /** The program as it stands. */
  program: Program;
  /** What is wrong with the program, if anything. */
  problem?: Problem;
  /** What the person asked for. */
  request: string;
  /** How many of the oldest blocks are written in short form. */
  terseBlocks: number;
  /** Show only this many of the last lines (default: all). */
  maxLines?: number;
  /** Lines about the project that go with the program. */
  notes?: string[];
}

/**
 * The last message: the program as it stands, the notes about the project, the
 * problem if there is one, and the request.
 */
function stateMessage({ blockSet, program, problem, request, terseBlocks, maxLines = Infinity, notes = [] }: StateMessageOptions): string {
  const lines = [`Current program:\n${programView(blockSet, program, terseBlocks, maxLines)}`];
  lines.push(...notes);
  if (problem) lines.push(`Problem in ${problem.blockId}: ${problem.message}`);
  lines.push(`Request: ${request}`);
  return lines.join("\n");
}

/**
 * A rough count of the tokens a message takes, with the chat format's overhead.
 */
const cost = (m: ChatMessage) => estimateTokens(m.content) + MESSAGE_OVERHEAD;
/** The rough token cost of all the messages together. */
const total = (ms: ChatMessage[]) => ms.reduce((sum, m) => sum + cost(m), 0);

/** The messages for a request, and how they were fitted into the budget. */
export interface BuiltPrompt {
  /** The messages to send, in order. */
  messages: ChatMessage[];
  /** An estimate of the tokens the messages take */
  tokens: number;
  /** What had to be left out to fit */
  trimmed: { examples: number; turns: number; terseBlocks: number };
  /**
   * How many worked examples there were to choose from (those that use only
   * blocks the mode offers)
   */
  examplesOffered: number;
}

/**
 * The worked examples that use only blocks that a mode offers: the model is not
 * shown what it may not do
 *
 * @param blockSet The block kinds the examples are written for.
 * @param domain Where the examples come from.
 * @param mode The mode in use, if any.
 */
export function examplesFor(blockSet: BlockSet, domain: AssistantDomain, mode: ModeSpec | undefined): WorkedExample[] {
  if (!mode) return domain.examples;
  return domain.examples.filter((ex) => {
    const made = applyOps(blockSet, ex.program, ex.ops).program;
    return allBlocks(made).every((b) => offers(mode, b.kind));
  });
}

/**
 * Write the last message so it fits in the room it is given. First the older
 * blocks are shortened, then (if it is still too long) only the newest lines
 * are shown.
 *
 * @param state The program and what goes with it.
 * @param request The request.
 * @param allowance The most the message may cost, in tokens.
 * @returns The message, and how many blocks were shortened.
 */
function fitProgram(state: PromptState, request: string, allowance: number): { message: ChatMessage; terseBlocks: number } {
  const blocks = allBlocks(state.program).length;
  let terseBlocks = 0;
  let maxLines = Infinity;
  /** The request message for the current amount of shortening. */
  const make = (): ChatMessage => ({ role: "user", content: stateMessage({ blockSet: state.blockSet, program: state.program, problem: state.problem, request, terseBlocks, maxLines, notes: state.notes }) });
  let message = make();
  while (cost(message) > allowance && terseBlocks < blocks) {
    terseBlocks = Math.min(blocks, terseBlocks + Math.max(1, Math.ceil(blocks / 8)));
    message = make();
  }
  while (cost(message) > allowance && maxLines > 8) {
    maxLines = Math.max(8, Math.floor((maxLines === Infinity ? blocks : maxLines) * 0.7));
    message = make();
  }
  return { message, terseBlocks };
}

/**
 * The recent conversation that fits: the latest exchanges, newest first as they
 * are considered, but written in the order they happened.
 *
 * @param history The conversation so far.
 * @param used Tokens already used by what must go in.
 * @param room All the tokens there is room for.
 * @returns The messages, how many tokens they and the earlier ones take, and
 *          how many exchanges were kept.
 */
function fitTurns(history: Turn[], used: number, room: number): { messages: ChatMessage[]; used: number; kept: number } {
  const messages: ChatMessage[] = [];
  let kept = 0;
  for (const t of [...history].reverse().slice(0, MAX_TURNS_SHOWN)) {
    const pair: ChatMessage[] = [
      { role: "user", content: t.user },
      { role: "assistant", content: t.assistant },
    ];
    if (used + total(pair) > room) break;
    messages.unshift(...pair);
    used += total(pair);
    kept++;
  }
  return { messages, used, kept };
}

/**
 * The worked examples that fit in what room remains, the most useful first.
 *
 * @param blockSet The block kinds.
 * @param examples The examples to choose from, in order.
 * @param used Tokens already used by what must go in.
 * @param room All the tokens there is room for.
 * @returns The messages, and how many examples were kept.
 */
function fitExamples(blockSet: BlockSet, examples: WorkedExample[], used: number, room: number): { messages: ChatMessage[]; kept: number } {
  const messages: ChatMessage[] = [];
  let kept = 0;
  for (const ex of examples) {
    const pair: ChatMessage[] = [
      { role: "user", content: stateMessage({ blockSet, program: ex.program, request: ex.user, terseBlocks: 0 }) },
      { role: "assistant", content: JSON.stringify({ ops: ex.ops, reply: ex.reply }) },
    ];
    if (used + total(pair) > room) break;
    messages.push(...pair);
    used += total(pair);
    kept++;
  }
  return { messages, kept };
}

/**
 * Build the messages for a request, to fit the budget. The instructions, the
 * program and the request always go in. Then, in order of value: the program's
 * older blocks are shortened if it is long; recent turns of conversation are
 * kept (newest first); worked examples fill what room is left.
 */
export function buildMessages(state: PromptState, request: string, budget: PromptBudget = DEFAULT_BUDGET): BuiltPrompt {
  const system: ChatMessage = { role: "system", content: systemPrompt(state.blockSet, state.domain, { compact: budget.context <= SMALL_WINDOW, mode: state.mode }) };
  const examples = examplesFor(state.blockSet, state.domain, state.mode);
  const room = budget.context - budget.reply;

  // The program may use up to about half of what is left after the instructions and the request.
  const allowance = Math.max(150, Math.floor((room - cost(system) - estimateTokens(request)) * 0.5));
  const { message: last, terseBlocks } = fitProgram(state, request, allowance);
  const turns = fitTurns(state.history, cost(system) + cost(last), room);
  const shots = fitExamples(state.blockSet, examples, turns.used, room);

  const messages = [system, ...shots.messages, ...turns.messages, last];
  return {
    messages,
    tokens: total(messages),
    trimmed: { examples: examples.length - shots.kept, turns: Math.min(MAX_TURNS_SHOWN, state.history.length) - turns.kept, terseBlocks },
    examplesOffered: examples.length,
  };
}
