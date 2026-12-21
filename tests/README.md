# CADFly Tests

CADFly's tests are designed to stress the following five areas:

- **The language and its editing rules.**
  Programs are lists of scripts, and every change to one goes through functions that must return a fresh program.
  The tests cover running programs (variables, scopes, `use`, `repeat`, `if`), the expression language, editing operations (insert, take, wrap, move, undo and redo), and saving and loading project files.
  The interpreter, the assistant and the examples read slots.
  The tests build programs in slots with the builders in `helpers/slotBlocks.ts`: `blk` puts what it is given in the first slot that takes it, and `holding` fills named slots (the vertices and faces of a solid, the then and else of an `if`).
  `interpretSlots.test.ts` runs programs written directly in slots.
  `oldFiles.test.ts` checks that a project file of the first version, which kept one list in each block, is made into slots as it is opened, with every built-in example.
  `variants.test.ts` checks the block types for each kind of place, and `roundtrip.test.ts` checks, with random edits, that every program the app can make is a file it can open again.
- **Geometry, with the real kernel.**
  They build shapes and check volumes, bounding boxes and connectivity against formulas: boxes, sketches, extrusions, lofts, sweeps, finishing (shell, round, chamfer, fillet), polyhedra and hulls, text, STL import and export, and the zip writer.
  Every built-in example is built, and the ones that teach something have their numbers checked.
  `triggerAndSear.test.ts` runs the trigger and sear example at many angles of `pull` with the overlap check: the trigger clears the housing, rod and pin all the way, the nose stands in the notch at rest and is below the rod by about 12 degrees, and the spring arm presses on its seat.
  `raycast.test.ts` casts rays at a box, at a sphere and at a part with a thousand triangles, and checks the hits against the shapes' own numbers, and the tree of boxes against a plain look at every triangle.
- **The assistant.**
  They cover how block text is read and written, how the model's operations are applied and refused, how the prompt is put together, retries and failure messages, and the reply schema.
  `blockTextLayout.test.ts` writes out the text the model sees for programs in slots, and checks that block text comes back as the same text.
  `inlay.test.ts` builds the inlay block with the real kernel (the volume of a socket set in a plate, a region of its own, a fill that sticks out) and checks that its three slots go through block text and back.
  `snapSwivel.test.ts` builds the snap swivel example, whose block is made with an inlay: the block is its box less the bore, the pin is held, turns all the way round and passes the hole when squeezed.
  The model itself is replaced by a script of canned answers.
- **The pieces of the page that are plain logic.**
  They cover when the program is rebuilt, what the engine and worker send and when, the message box, the files kept in the browser, addresses and downloaded projects, the names of the files a built page loads, what the offline service worker keeps and answers, and how the page starts it and tells the person about a new version, and the editor's rules for layout, hit testing, gestures and drops, and the editor itself (pointer, wheel, keyboard, the field typed in and the lists chosen from) against a stand-in drawing surface.
  The lines that show how an assistant reply was made and where a pointer is on the canvas are tested too.
  These run against stand-in workers, engines, surfaces and clocks.
- **The layers the block editor is being split into.**
  `boundaries.test.ts` checks which files import which: the assistant's mechanism may import only itself.
  The package checks its own layers: the editor imports only itself, the runner protocol and the language, and the language imports only itself.
  What a block builds, and how a program runs, is in `cad/`, which the other two do not import.

The tests don't really cover anything that needs a browser, a person or a real model.
That includes the real canvas and the feel of dragging and tapping on it, the 3D view, how the pages look, touch input, real WebGPU and model downloads, and how well a model uses the assistant.

Note that the tests are written by Claude, and only lightly reviewed.
They appear sufficient to ensure that future changes don't accidentally break current behaviors.
They are not a proof that the behaviors are the right ones.
At the last run, the suite exercised about 84 percent of the lines in `src/cadfly`, and nearly all of the rest is browser-only code.

Also note that the tests use the real manifold kernel (WebAssembly) for anything that builds a shape, and never mock geometry.
That is why the whole suite takes about half a minute on a machine with several cores, and longer on one with fewer.
Each test file starts with a comment saying what it checks.
A test file that needs the kernel gets it from `sharedKernel()` in `tests/helpers/kernel.ts`, which starts it once and shares it among the tests of the file.

## Running

```sh
npm test                              # everything
npx vitest run tests/edit.test.ts     # one file
npx vitest run -t "wrapping"          # tests whose name contains this
npm run coverage                      # everything, with a coverage report
npm run check:tests                   # type-check src/, tests/, eval/ and scripts/
```

`coverage/index.html` has the line-by-line report.
The coverage command also rewrites `tests/badges/tests.svg`, the picture the README shows.
Commit it after a run.

## Conventions

- Use the real kernel for anything geometric.
- The built-in examples are the shared fixtures.
  When a test needs a realistic program, it takes one from `EXAMPLES` by its id (`exampleById("bracket")`).
  The examples are frozen, so copy one (`structuredClone`) before changing it.
- An example keeps its variables in `build` or in a global script, so a test that gives a variable another value goes through `tests/helpers/variables.ts` (`setVariables`, `changeVariables`, `variableBlock`, `variableNames`), which looks in every script, and never in `build` alone.
- An example may carry an explanation (a guide that says how it works).
  `explain.test.ts` checks that every step of every explanation names something the example has, and that the editor can ring it.
- Do not assert on elapsed time.
  Count the work instead.
- If a test needs a cast that hides a type (`as never`, `as unknown as T`, `unknown[]`, `any`), put a `// cast: why` comment on that line or the line before.
  `hygiene.test.ts` enforces this, so a stale test can't hide behind a cast.

## What is not covered

- The editor drawn on a real canvas.
  Its pointer, wheel and gesture handling is tested against a stand-in surface (`pointer.test.ts`, `gestures.test.ts`, `wheel.test.ts`, `editor.test.ts`, `pool.test.ts`), but how it looks and feels is checked by hand.
- The page itself (the Vue files in `web/`) and the pieces that need a real browser: the 3D view and how things look.
  What the page shows comes from the app as plain data (the assistant, the joint test, the file menu, the controller's snapshot), and that data is tested.
  The Vue files are checked by hand, in a browser.
- How well a model uses the assistant.
  That is `eval/`, which needs a model and is not part of `npm test`.

For checking the page by hand, the address ending in `?test=1` puts the page's controller on `window.__cadflyPage`, and the app's parts (the editor, the chat and the file menu) on `window.__cadfly`.
