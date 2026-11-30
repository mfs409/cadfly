import { type ShapeEngine, RunPurpose, RunStopped, TIME_LIMIT, createFontRequester, stoppedProblem } from "../engine";
import type { StlFiles } from "../language/files";
import type { Problem, Program } from "../language/types";
import type { RunSnapshot } from "../snapshot";
import { RunEffect, type RunEvent, type RunState, RUN_DELAY, SLOW_AFTER, initialRunState, newerWaiting, stepRun } from "./runMachine";

/**
 * Building the program as it changes. A change is built after a short wait, one
 * build at a time, by the 3D engine; a change made while a build goes on is
 * built when that finishes, or the build is stopped if it has gone on a while.
 * The rules are a state machine that does nothing itself; this carries out what
 * it asks (the timers, the engine, the result) and keeps what the builds gave:
 * the latest build, the latest one that made something, and what is wrong with
 * the program.
 */

/** What the runner is given. */
export interface RunnerHost {
  /** The 3D engine to build with */
  engine: Pick<ShapeEngine, "run" | "stop" | "busyFor" | "loadGoogleFont" | "addRestartListener">;
  /** The blocks as they are now */
  program(): Program;
  /** The project's STL files as they are now */
  files(): StlFiles;
  /**
   * Show a result (the 3D view's job).
   *
   * @returns True if the shapes of the result are now on screen.
   */
  show(result: RunSnapshot, problem: Problem | undefined): boolean;
  /** A build ended: draw the editor and the message box again. */
  refresh(): void;
  /** A build has gone on for a moment: draw the message box again. */
  refreshMessage(): void;
}

/**
 * The runner: it decides when the program is built, and keeps what the builds
 * gave. Its methods use the runner they are called on, so to hand one to code
 * that calls it on its own, wrap it: `() => runner.problem()`.
 */
export class Runner {
  /** Where the rules say the runner is: waiting, building, and what is queued */
  private state: RunState = initialRunState();
  /** The latest build that finished, if one has */
  private latestBuild: RunSnapshot | undefined;
  /** The program that `latestBuild` was built from */
  private latestBuildProgram: Program | undefined;
  /** The latest build that made something */
  private latestShapes: RunSnapshot | undefined;
  /** What is wrong with the program, from the latest build */
  private currentProblem: Problem | undefined;
  /** Are overlapping solids marked? It is a way of looking, never part of the program. */
  private highlight = false;
  /** The timer that waits a moment for more changes before the program is built. */
  private debounceTimer = 0;
  /** The timer that says a build has gone on for a moment. */
  private slowTimer = 0;
  /** Asks the engine for the Google fonts a program uses, once each */
  private readonly fontRequester: (program: Program) => Promise<void>;

  /**
   * Make the runner.
   *
   * @param host What it builds with and tells.
   */
  constructor(private readonly host: RunnerHost) {
    this.fontRequester = createFontRequester(host.engine, () => this.request());
  }

  /** The program changed: build it after a short wait, so that a burst of changes is built once. */
  schedule() {
    this.dispatch({ type: "changed" });
  }

  /** Build the program now (or when the build in progress is done). */
  request() {
    this.dispatch({ type: "wanted", busyFor: this.host.engine.busyFor() });
  }

  /** The files have been brought back from the browser: builds may begin. */
  filesReady() {
    this.dispatch({ type: "filesLoaded" });
  }

  /** The latest build that finished, if one has */
  lastBuild(): RunSnapshot | undefined {
    return this.latestBuild;
  }

  /**
   * The program that `lastBuild` was built from, so that what is made of the
   * build (the hull's faces) can be checked against the program as it is now.
   */
  lastBuildProgram(): Program | undefined {
    return this.latestBuildProgram;
  }

  /**
   * The latest build that made something. It stays on screen, and is what gets
   * exported, while a block has a problem.
   */
  lastShapes(): RunSnapshot | undefined {
    return this.latestShapes;
  }

  /** What is wrong with the program, from the latest build */
  problem(): Problem | undefined {
    return this.currentProblem;
  }

  /** Has a build been going for a moment? */
  slow(): boolean {
    return this.state.slow;
  }

  /** Are the solids that overlap an earlier one being marked (red)? Off to begin with. */
  highlightOverlaps(): boolean {
    return this.highlight;
  }

  /**
   * Turn the marking of overlapping solids on or off. The program is built
   * again; nothing in the program or in an export changes.
   */
  setHighlightOverlaps(on: boolean) {
    if (on === this.highlight) return;
    this.highlight = on;
    this.request();
  }

  /**
   * Ask the engine for the Google fonts a program uses that it has not been
   * asked for yet. The program is built again as each arrives.
   *
   * @returns A promise settled when they have all arrived or failed.
   */
  requestFonts(program: Program): Promise<void> {
    return this.fontRequester(program);
  }

  /**
   * Tell the rules what happened and carry out what they say.
   *
   * @param event What happened.
   */
  private dispatch(event: RunEvent) {
    const step = stepRun(this.state, event);
    this.state = step.state;
    for (const effect of step.effects) this.carryOut(effect);
  }

  /**
   * Do one thing the rules asked for.
   *
   * @param effect What to do.
   */
  private carryOut(effect: RunEffect) {
    switch (effect) {
      case RunEffect.ArmDebounce:
        clearTimeout(this.debounceTimer);
        this.debounceTimer = window.setTimeout(() => this.request(), RUN_DELAY);
        break;
      case RunEffect.StartBuild:
        this.startBuild();
        break;
      case RunEffect.ArmSlow:
        this.slowTimer = window.setTimeout(() => this.dispatch({ type: "slowElapsed" }), SLOW_AFTER);
        break;
      case RunEffect.DisarmSlow:
        clearTimeout(this.slowTimer);
        break;
      case RunEffect.StopEngineForNewer:
        this.host.engine.stop("newer");
        break;
      case RunEffect.Refresh:
        this.host.refresh();
        break;
      case RunEffect.RefreshMessage:
        this.host.refreshMessage();
        break;
    }
  }

  /**
   * Give the engine the program, and take what comes of it. If a build is
   * stopped or takes too long, the problem says so, and what was on screen
   * stays.
   */
  private startBuild() {
    const built = this.host.program();
    this.host.engine
      .run(built, this.host.files(), RunPurpose.View, false, this.highlight)
      .then(
        (result) => this.finish(result, built),
        (e) => {
          if (!(e instanceof RunStopped)) throw e;
          // stopped by the person, for taking too long, or because the engine failed: say so, and keep what was on screen; if the program changed meanwhile, that is built next
          if (e.why !== "newer" && !newerWaiting(this.state)) {
            this.currentProblem = stoppedProblem(e.why, Math.round(TIME_LIMIT / 1000), e.detail);
            this.latestBuild = undefined;
          }
        },
      )
      .finally(() => this.dispatch({ type: "settled" }));
  }

  /**
   * Take the result of a build. Ignored if the program has changed since, since
   * that one is built next.
   *
   * @param result What the build gave.
   * @param built The program that was built.
   */
  private finish(result: RunSnapshot, built: Program) {
    if (newerWaiting(this.state)) return;
    this.latestBuild = result;
    this.latestBuildProgram = built;
    this.currentProblem = result.problem;
    if (this.host.show(result, this.currentProblem)) this.latestShapes = result;
    void this.requestFonts(this.host.program());
  }
}
