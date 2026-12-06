import { CACHE_PREFIX } from "./policy";
import { WORKER_MESSAGE_RETIRE } from "./protocol";
import { UpdateNotice, type UpdateHost, type WaitingWorker } from "./updates";

/**
 * Starting the service worker from the page, and the plain rules for when to:
 * in a built page, in a browser that has workers, on an address a browser
 * trusts. An address can also turn the worker off and clear what it kept.
 */

/** The file that holds the worker, next to the page. */
export const WORKER_FILE = "sw.js";

/** What the page does about the service worker. */
export enum WorkerPlan {
  /** Do nothing. */
  Skip = "skip",
  /** Start the worker. */
  Register = "register",
  /** Stop the worker and delete what it kept. */
  Remove = "remove",
}

/** What the choice depends on. */
export interface WorkerPlanFacts {
  /** Does the browser have service workers? */
  supported: boolean;
  /**
   * Is the page on an address that browsers allow a worker on (https, or this
   * computer)?
   */
  secure: boolean;
  /** Is this a built page, and not the working server's? */
  built: boolean;
  /** The page's query string. */
  search: string;
}

/**
 * What to do about the worker. `?sw=off` stops it and clears what it kept, even
 * on the working server. Otherwise it starts only in a built page that a
 * browser allows it in.
 *
 * @param facts What the choice depends on.
 */
export function workerPlan(facts: WorkerPlanFacts): WorkerPlan {
  if (!facts.supported) return WorkerPlan.Skip;
  if (new URLSearchParams(facts.search).get("sw")?.trim().toLowerCase() === "off") return WorkerPlan.Remove;
  return facts.secure && facts.built ? WorkerPlan.Register : WorkerPlan.Skip;
}

/** The registrations and caches that `removeWorker` clears. */
export interface RemovalHost {
  /**
   * Ask the worker that runs to delete its caches and stop using them, and wait
   * for its answer (at once if none runs).
   */
  retireController(): Promise<void>;
  /** Stop every worker registered for this page's folder. */
  unregisterAll(): Promise<void>;
  /** The names of all the caches of this site. */
  cacheNames(): Promise<string[]>;
  /** Delete a cache. */
  deleteCache(name: string): Promise<unknown>;
}

/**
 * Stop the service worker and delete the caches this app made. The worker that
 * runs is asked to retire first: it may be in the middle of answering the
 * page's requests from the caches, and would otherwise make them again. Another
 * app on the same site keeps its caches.
 *
 * @param host The registrations and caches.
 */
export async function removeWorker(host: RemovalHost): Promise<void> {
  await host.retireController();
  await host.unregisterAll();
  for (const name of await host.cacheNames()) if (name.startsWith(CACHE_PREFIX)) await host.deleteCache(name);
}

/** The part of a worker that the page sees. */
interface WorkerLike extends WaitingWorker {
  /**
   * Where it is in its life (`installed` is waiting to take over, unless it is
   * the first).
   */
  state: string;
  /** Listen for the worker moving to another state. */
  addEventListener(type: "statechange", listener: () => void): void;
}

/** The part of a registration that the page sees. */
export interface RegistrationLike {
  /** The worker that is waiting, if there is one. */
  waiting: WaitingWorker | null;
  /** The worker that is installing, if there is one. */
  installing: WorkerLike | null;
  /** Ask the server whether there is a new worker. */
  update(): Promise<unknown>;
  /** Listen for a new worker being found. */
  addEventListener(type: "updatefound", listener: () => void): void;
}

/** The part of the browser's service worker container that the page sees. */
export interface ContainerLike {
  /** The worker that controls the page, if one does. */
  controller: { postMessage(message: unknown, transfer: Transferable[]): void } | null;
  /** Listen for another worker taking control of the page. */
  addEventListener(type: "controllerchange", listener: () => void): void;
}

/** The browser's end of an update notice, from a registration. */
export class BrowserUpdateHost implements UpdateHost {
  /**
   * @param container The browser's service worker container.
   * @param registration The worker's registration.
   * @param loadAgain Loads the page again.
   */
  constructor(
    private readonly container: ContainerLike,
    private readonly registration: RegistrationLike,
    private readonly loadAgain: () => void,
  ) {}

  /** Is a worker controlling the page now? */
  isControlled(): boolean {
    return this.container.controller != null;
  }

  /** The worker that is waiting, if there is one. */
  waitingWorker(): WaitingWorker | undefined {
    return this.registration.waiting ?? undefined;
  }

  /** Call `listener` when a worker that was found installing has installed. */
  onInstalled(listener: () => void): void {
    this.registration.addEventListener("updatefound", () => {
      const worker = this.registration.installing;
      worker?.addEventListener("statechange", () => worker.state === "installed" && listener());
    });
  }

  /** Call `listener` when another worker takes control of the page. */
  onControllerChange(listener: () => void): void {
    this.container.addEventListener("controllerchange", listener);
  }

  /** Load the page again. */
  reload(): void {
    this.loadAgain();
  }
}

/** What starting the worker needs from the browser. */
export interface OfflineEnv {
  /** The browser's service worker container, if it has one. */
  serviceWorker: (ContainerLike & RemovalContainer) | undefined;
  /** The browser's cache storage, if it has one. */
  caches: { keys(): Promise<string[]>; delete(name: string): Promise<unknown> } | undefined;
  /** Is the page on an address that browsers allow a worker on? */
  secure: boolean;
  /** Is this a built page? A built page carries its file list. */
  built: boolean;
  /** The page's query string. */
  search: string;
  /** Where the page was loaded from. */
  base: string;
  /** Loads the page again. */
  reload: () => void;
  /** Call `listener` whenever the page becomes visible again. */
  onVisible: (listener: () => void) => void;
}

/** The part of the container that registers and removes workers. */
export interface RemovalContainer {
  /** Start a worker. */
  register(url: string, options: { updateViaCache: "none" }): Promise<RegistrationLike>;
  /** Every worker registered for pages of this site. */
  getRegistrations(): Promise<readonly { unregister(): Promise<unknown> }[]>;
}

/**
 * Do what the page should about the service worker: start it, or stop it and
 * clear what it kept, or nothing. A worker that cannot start is not a problem
 * for the page: the app then works as it does without one.
 *
 * @param env What the browser gives.
 * @returns The notice for a new version, if the worker was started.
 */
export async function startOffline(env: OfflineEnv): Promise<UpdateNotice | undefined> {
  const container = env.serviceWorker;
  const plan = workerPlan({ supported: !!container, secure: env.secure, built: env.built, search: env.search });
  if (!container) return undefined;
  try {
    if (plan === WorkerPlan.Remove) {
      await removeWorker({
        retireController: () => retire(container),
        unregisterAll: async () => void (await Promise.all((await container.getRegistrations()).map((r) => r.unregister()))),
        cacheNames: async () => (await env.caches?.keys()) ?? [],
        deleteCache: async (name) => env.caches?.delete(name),
      });
    } else if (plan === WorkerPlan.Register) {
      const registration = await container.register(new URL(WORKER_FILE, env.base).href, { updateViaCache: "none" });
      // a page left open for days looks for a new version when it is looked at again
      env.onVisible(() => void registration.update().catch(() => undefined));
      return new UpdateNotice(new BrowserUpdateHost(container, registration, env.reload));
    }
  } catch (e) {
    console.warn("The service worker could not be started or removed:", e);
  }
  return undefined;
}

/**
 * How long to wait for the worker to say it has retired (ms), before going on
 * without it.
 */
const RETIRE_WAIT = 6000;

/**
 * Ask the worker that controls the page to retire, and wait until it says so.
 *
 * @param container The browser's service worker container.
 */
function retire(container: ContainerLike): Promise<void> {
  const worker = container.controller;
  if (!worker) return Promise.resolve();
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const done = () => {
      clearTimeout(timer);
      channel.port1.close();
      resolve();
    };
    channel.port1.onmessage = done;
    const timer = setTimeout(done, RETIRE_WAIT);
    worker.postMessage({ type: WORKER_MESSAGE_RETIRE }, [channel.port2]);
  });
}
