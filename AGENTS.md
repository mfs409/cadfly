# Instructions for AI coding assistants

CADFly is a visual, block-based 3D modeling environment for teaching.
People build solid shapes by dragging blocks, or by describing a shape to an AI assistant, and export the result as STL.
It is written in TypeScript.
The geometry is manifold-3d (WebAssembly), the 3D view is three.js, the page is Vue, and the block editor is drawn on a canvas with Pixi.js.
Do not edit anything in `node_modules`.
For facts about a library's API (Pixi.js, three.js, Vue, manifold-3d), read its source in `node_modules`, and do not rely on memory.

## Layout

Everything the app is lives in `src/cadfly/`.

- The block language and the block editor are the `blockspression` package, in its own repository, which CADFly imports as `blockspression/src/...` (see Commands for how it is linked).
  A program is scripts of blocks, and a block holds other blocks in its slots: a solid has a slot of vertices and a slot of faces, a loft a bottom and a top, an `if` a then and an else.
  The package has the program types, the block definitions that a host gives it (block types with their fields and slots, the palette entries, the categories and the rules for scripts), the editing operations, the `.cadfly` file format and the editor.
- `cad/`: CADFly's side of the block language: what a block builds, and how a program runs.
  Running a program (`run.ts`, `env.ts` with its variable scopes), what each kind of block builds (`entries/`, `helpers.ts`, `meaning.ts`), the table of commands that puts the kinds in order (`blocks.ts`, with the types it is written in in `commandTable.ts`), the block definitions made from that table for the editor (`definitions.ts`: one palette entry makes a different block type among shapes, among the points of a polygon and among vertices), the operations that depend on what blocks mean (`programOps.ts`), the reader of project files of the first version, which kept one list in each block (`oldFiles.ts`), the STL files a project carries, and the assistant's words and worked examples for CADFly's blocks.
  `tests/boundaries.test.ts` says which layers may import which.
- `geometry/`: shape-making that knows nothing about blocks.
  The wrapper around manifold-3d, sketches, sweeps and lofts, finishing (shell, round, fillet), polyhedra, text, STL reading and writing, and the zip writer.
- `assistant/`: the AI assistant.
  Block text, the operations a reply may ask for, the prompt, retries, the reply schema, and the Google backend.
  What the model is told about CADFly's blocks comes in as an `AssistantDomain` (`cad/assistant.ts`), so the rest imports nothing from `cad/`.
  The assistant reads and writes programs in slots.
  Block text writes a solid's vertices and faces, a loft's bottom and top and the else of an if as blocks of their own, and the domain's layout (`cad/textLayout.ts`) turns that into slots and back.
- `ui/`: what the app shows.
  The block editor (drawn on a canvas) and its layout, the 3D view, the assistant's conversation and set-up and the joint test (each as plain data for the page to draw), and the pure rules the editor uses.
- `app/`: the page's pieces and how they fit together.
  The project (history, files, loading and saving), settings, the build runner, the message box, and `controller.ts`, which is everything the page may ask of the app.
- `examples/`: the built-in example programs, written as block text.
- `web/`: the page, made of page elements (Vue): the bars, the palette, the dialogs and the assistant and Test panels.
  Only the blocks are drawn on a canvas, and the 3D view fills an element of its own.
  The page holds only the page; the app it starts is `app/boot.ts`, and what the page may ask of the app is `app/controller.ts`.
  Vue files are not type-checked (`vue-tsc` does not work with TypeScript 7), so check them in a browser.
- `offline/`: keeping the app for offline use.
  The names of the files a built page loads, the service worker (`sw.ts`, built by `scripts/build.mjs` with the list of files to keep), and how the page starts it and offers a new version.
- The top level of `src/cadfly/` holds the worker that builds shapes off the page's thread, the history and snapshots it passes around, and small modules for addresses, downloads, and the browser's language-model support.

Outside `src/`:

- `tests/` has the tests, and `tests/README.md` says what they cover.
- `eval/` measures how well a model uses the assistant, and `eval/README.md` says how.
- `scripts/` has the build and serve scripts (Vite for the page, esbuild for the app it loads) and the script that makes the tests badge.

## Commands

- `npm start` serves the app and rebuilds as you edit, at port 7000.
  Vite builds the page and esbuild builds the app it loads; reload the page after changing the app's code.
- `npm run build` builds the app into `dist/cadfly`.
- Open the page with `?test=1` and it puts its controller on `window.__cadflyPage`, and the app puts its parts on `window.__cadfly`.
- `npm run check` type-checks the app, and `npm run check:tests` type-checks everything, including tests and eval.
- `npm test` runs the whole suite, which takes about half a minute on a machine with several cores.
  While working, run one file: `npx vitest run tests/edit.test.ts`.
- `npm run coverage` runs the suite with a coverage report and refreshes the tests badge.
- `npm run eval -- <model>` and `npm run report` are the evaluation.
  They need a model, and are not part of `npm test`.

## How programs work

- A program is a list of scripts.
  Each script has an id, an optional name and inputs, and a list of blocks.
- `build` is a required, named script.
  It runs by itself, and it is the only source of shapes.
- A script with no name is a global script, and it may hold only `set` blocks.
- A script with a name is like a function.
  A `use` block runs it with inputs, in a fresh scope that sees the globals.
- Scoping is lexical.
  A script sees its own variables and the globals, and never its caller's.
- A polygon's points, a solid's vertices and a sweep's path are lists of points.
  A `repeat`, `if` (with its `else`) or `set` inside such a list makes points from a formula.
  Each of them is a block type of its own for each kind of place (`repeat`, `repeatPoint`, `repeatVertex`), and one palette entry offers them all: the one that fits where it is dropped is the one made.
- Editing operations never change a program in place.
  They return a fresh copy, even when nothing changed.
- A mode says which kinds of block the palette offers, whether blocks have the eye and power switches, and whether scripts are available.
  A mode never changes what a program builds, and it never hides what is already there.
- The built-in examples are block text with stable ids, read into frozen programs.
  Tests use them as fixtures, so copy one (`structuredClone`) before changing it.

## Style

- Every function, constant and exported symbol gets a doc comment, in plain full sentences, wrapped at about 80 columns.
  Do not just restate the name.
- A file's header says what the file is for and how it behaves.
  It never names another file, folder or module, and never says who uses it.
- Do not write "see `x`" comments.
  They go stale.
  Say the thing where it is needed.
- A part of the page that keeps state is a class (`new Runner(host)`), and what it needs from the page is a `...Host` interface passed to its constructor.
  A method uses the object it is called on, so wrap one that is handed to code that calls it alone: `() => project.undo()`, never `project.undo`.
- A fixed set of names that only the code sees is an enum, not a union of strings.
  Text that comes from a file, the assistant or the user stays a string, and is converted where it arrives (`providerNamed`, `turnAxisNamed`).
  The enum is a string enum, so its values are the text that is saved, shown or chosen, and `Object.values` lists the valid names.
  A small union of literals is fine when it has two or three members and is private to one file or function (`"left" | "right"` for an internal direction).
  Names that copy an outside source (a DOM event, a model API's roles) stay as that source writes them.
- Prefer names that say what happens (`moveIntoNewHolder`) over short or clever ones.
- The words are "script" (not define, part or function) and "example" (not demo).
- In Markdown, put one sentence on each line, and do not wrap a sentence.
- In tests, a cast that hides a type (`as never`, `as unknown as T`, `unknown[]`, `any`) needs a `// cast: why` comment on that line or the line before.
  `tests/hygiene.test.ts` enforces this.
- In the app's code, a type assertion (`x as Foo`) is a flag.
  It tells the compiler to stop checking, so the types no longer tell the truth about that value, and a mistake shows up later as a confusing crash instead of a compile error.
  Look for a way to remove it first: a type annotation on the variable, a type guard (`instanceof`, `typeof`, `in`), a generic, or fixing the type where the value is first made.
  If the cast is really needed (data parsed from a file, JSON or a model's reply is the usual case), keep it in one small place, with a `// cast: why it is safe` comment on that line or the line before.
  `as const` is not a cast and is not flagged.

## Testing

- Add or update tests for every behavior you change, and keep them honest.
  A test that works out its expected value the way the code does proves nothing.
- Use the real geometry kernel for anything geometric.
  Never mock it.
- Do not assert on elapsed time, and avoid pinning exact message wording or the number of examples.
- Before saying a change is done, run both type checks and the test files that touch it.
  Run the whole suite before finishing a larger change.
- After renames in tests, run the tests and do not rely on `tsc` alone, because a narrowed `"x" in y` check can silently become `never`.
- Parts of the page that need a browser are checked by hand.
  Opening the page with `?test=1` puts the page's controller on `window.__cadflyPage` and the app's parts (the editor, the chat, the file menu) on `window.__cadfly`.

## Code review

"Do a code review" means checking a change against this list, with evidence, so that the owner does not have to read every line.
Review the diff, plus what the diff touches: a function that lost its last caller is dead even though it is not in the diff.
Run the tools instead of eyeballing: both type checks, the whole suite, and a search for each name you suspect is unused.
Report only what you checked.
Say what you looked at and found clean, so the owner knows what was covered, and say what you could not check.

### What an agent must verify

- **Dead code.**
  For every function, constant, exported symbol, parameter, field, enum member, CSS rule and file that the change added or stopped using, search for its uses.
  Something used only by its own tests is dead.
  Delete it (when asked to fix) or list it (when asked to review).
- **Unused plumbing.**
  A new method that is passed through several layers (page, controller, app, editor) is fine when each layer adds something.
  Flag a layer that only forwards, and say which layers could go.
  The controller is the one deliberate seam, so a forwarding method there is not a finding.
- **Functions with one caller.**
  Leave one alone when its name explains a step, it is a pure rule with its own tests, or the caller would otherwise be too long to read.
  Flag one that is a line or two, is not tested on its own, and only moves code away from where it is needed.
- **Tiny files.**
  Flag a file of a few lines that has one user and does not hold a type, an enum or a constant that other files share.
  Say where it would go.
  Do not flag a file just for being short if it is a clear unit (a pure geometry rule and its doc comment, say).
- **Boilerplate.**
  Flag code that repeats the same shape more than twice (the same conversion, the same guard, the same wiring).
  Say what would remove it.
  Wiring that exists only because the page and the app are separate parts is expected for now, and will change when the page becomes its own project.
- **`Pick<T, ...>`.**
  Treat it as a smell, not an error.
  A `Pick` of one of our own classes in a parameter ties that code to the whole class and hides what it really needs.
  The rule above already says to use a `...Host` interface for that, and an interface the caller can satisfy with a small object in a test.
  `Pick` is fine on a type we do not own (a DOM or library type), and for a plain data record.
  Flag the rest, and say which interface should replace it.
- **In-line type declarations.**
  Be suspicious of an anonymous object type written in a signature or a field (`{ tabs: Tab[]; offered: CommandDef[] }` as a return type, or `{ x: number; y: number }` as a parameter), and of the same shape written out in more than one place.
  Ask whether it is a thing with a name.
  If it only carries data, give it a named interface, once, with a doc comment on each field.
  If it keeps state, or has rules about how it changes, it should be a class.
  A small shape that is used once, such as the argument of a callback, may stay in-line.
  Flag the rest, and say what the named type or class should be called.
- **Casts.**
  Search the diff for ` as ` (other than `as const`), `as unknown as`, `any` and non-null `!`.
  Each one needs a reason in a `// cast: why` comment, and a cast in the app's code (not only in tests) is a finding unless it sits where untyped data first comes in.
  A cast on one of our own types usually means that the type is wrong or missing a member: say so, and do not just report the cast.
- **Honest tests.**
  Check that each new behavior has a test that would fail without it, that expected values are written out and not computed the way the code computes them, and that every cast has its `// cast: why`.
  Break the code on purpose, or reason it through, to see that the test notices.
- **Rules in this file.**
  Check the Style and Testing rules one by one against the diff.
  Include the ones that are easy to miss: a file header that names another file, a "see x" comment, a union of strings that should be an enum, a method handed out without a wrapper, an elapsed-time assertion.
  After a set of names was made into an enum, search for the strings it replaced.
  The type checker accepts a correctly spelled string where an enum is compared, so a missed one still compiles.
- **Colors and sizes.**
  A color literal belongs only in the `:root` rule of the style sheet.
  Flag any other literal in a page file, a style, or code that draws.
  The two files that a style sheet cannot reach are exempt: the icon (`favicon.svg`) and the web app manifest (`manifest.json`).
  The manifest's colors must stay the same as the page's tokens in `:root` (`--page`), so change them together.
- **Leftovers.**
  Flag `console.log`, debugging flags, commented-out code, `TODO` with no owner, a `|| true` that hides a failure, and any file that is a review aid or a scratch script (a `catalog/` folder, screenshots, a script written to check something).
  None of those is committed.
- **Cycles and layering.**
  Check that no import cycle was added, and that `geometry/` imports nothing from `ui/`, `app/` or `web/`.
- **Things the type checker cannot see.**
  The page's `.vue` files are not type-checked.
  Read them yourself for wrong names, missing props, and event handlers that do not exist, and say you read them by eye.
- **Accessibility of what changed.**
  A new control needs a name a screen reader can say, a way to reach it with the keyboard, and a size a finger can hit.
  The canvas editor is a known gap: do not report it again for each change, but do say when a change makes it worse.
- **Safety of the owner's data.**
  Anything that deletes, overwrites or discards a person's work needs a way back (an undo step, or a notice with Undo) or a confirmation.
  Anything that sends text out of the page (the assistant) must say so first.
- **Cost on a slow device.**
  Look for work done every frame or on every pointer move that could be done on change, and for large lists drawn without limit.
  The target is a budget tablet.

### What is left for the owner

Decisions the code cannot settle: what a feature should do, how it should look and feel, what a message should say, what to cut, and what a new name should be.
Put these as questions at the end of the review, with a recommendation, and do not decide them by changing code.

### Settled decisions that a review must not reopen

- English text stays in the code until translation starts, after the first commits.
  Do not flag it.
- Auto-arrange of scripts is planned and not started.
  Do not flag overlapping scripts.
- Several `wip:` commits exist on purpose, and their messages and grouping are the owner's to tidy.
- The block editor, the 3D view and the page are separate parts on purpose, because the editor is to become its own project.
  A review may point out coupling that would make that harder.

### How to report

List findings from most to least serious, each with the file and line, what is wrong, and what to do.
Mark each finding as certain (you ran it or searched for it) or likely (you reasoned it).
Do not pad the list: a review with three real findings beats one with thirty guesses.
Finish with what you checked and found clean, what you could not check, and the questions for the owner.
Do not commit, stage, or delete anything while reviewing, unless the owner asks you to fix what you found.

## Working with the owner

- Explain what you changed and why, in the project's own terms, and keep changes small enough to read.
- Do not invent facts about the code, the engine or the libraries.
  Say when you are unsure, and check the source.
- Do not commit, push or delete files unless asked.
