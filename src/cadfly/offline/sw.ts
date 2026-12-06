import { CACHE_PREFIX, FONT_CACHE, LAZY_CACHE, RouteAction, type WorkerConfig, precacheName, routeFor, staleCaches, staleLazyFiles } from "./policy";
import { WORKER_MESSAGE_RETIRE, WORKER_MESSAGE_SKIP_WAITING } from "./protocol";

/**
 * The service worker: it keeps the app's files so that the app opens and works
 * without a connection, and it is a thin shell around plain decisions about
 * what to keep and what to answer from it. Its text changes whenever any file
 * of the app changes, which is how a browser notices that a new version exists.
 * A new worker waits until the page asks it to take over, so that nobody's work
 * is reloaded under them.
 */

/** What the build puts in: the version and the files of this deployment. */
declare const BUILD: { version: string; precache: string[]; lazy: string[] };

/**
 * The part of an event that lets the worker finish work after the event
 * returns.
 */
interface Waitable {
  /** Keep the worker alive until the work is done. */
  waitUntil(work: Promise<unknown>): void;
}

/** The part of the worker's own scope that this file uses. */
interface WorkerScope {
  /** The worker's own registration, which says where the app is. */
  registration: { scope: string };
  /** The open pages. */
  clients: { claim(): Promise<void> };
  /**
   * Take over from the running worker without waiting for its pages to close.
   */
  skipWaiting(): Promise<void>;
  /** Listen for the worker being installed, or taking over. */
  addEventListener(type: "install" | "activate", listener: (event: Waitable) => void): void;
  /** Listen for a request, which the worker may answer. */
  addEventListener(type: "fetch", listener: (event: Waitable & { request: Request; respondWith(answer: Promise<Response>): void }) => void): void;
  /** Listen for a message from a page. */
  addEventListener(type: "message", listener: (event: Waitable & { data: unknown; ports: readonly { postMessage(message: unknown): void }[] }) => void): void;
}

/** The worker's scope. */
const scope = self as unknown as WorkerScope;

/** What the policy needs to know: the build's lists and where the app is. */
const config: WorkerConfig = { ...BUILD, scope: scope.registration.scope };

/**
 * Is this answer one that is worth keeping? A failure or a partial file is not.
 */
function keepable(response: Response): boolean {
  return response.ok && response.status === 200;
}

/**
 * Keep every file of the app's core, all or nothing, as the worker installs.
 */
async function install(): Promise<void> {
  const cache = await cacheNamed(precacheName(config.version));
  await Promise.all(
    config.precache.map(async (path) => {
      // the page is asked for again, past the browser's own copy, which may be a few minutes old
      const response = await fetch(new URL(path, config.scope), { cache: path === "index.html" ? "reload" : "default" });
      if (!keepable(response)) throw new Error(`${path} could not be fetched (${response.status})`);
      await cache.put(new URL(path, config.scope), response);
    }),
  );
}

/** Delete what an older version kept, and take over the open pages. */
async function activate(): Promise<void> {
  for (const name of staleCaches(await caches.keys(), config.version)) await caches.delete(name);
  const lazy = await existingCache(LAZY_CACHE);
  if (lazy) {
    for (const request of await lazy.keys()) if (staleLazyFiles([request.url], config).length) await lazy.delete(request);
  }
  await scope.clients.claim();
}

/**
 * Has the worker been told to go away? From then on it leaves every request to
 * the browser, and makes no cache.
 */
let retired = false;

/** The caches that have been opened, so that each is opened only once. */
const opened = new Map<string, Promise<Cache>>();

/**
 * A cache that exists, or undefined if there is none. A cache is never made by
 * asking for it, and one that has been opened is held, so that a worker that
 * was told to go away, and whose caches were deleted, cannot make them again
 * while it finishes the requests it already has.
 */
async function existingCache(name: string): Promise<Cache | undefined> {
  const held = opened.get(name);
  if (held) return held;
  if (!(await caches.has(name))) return undefined;
  return cacheNamed(name);
}

/** A cache, made if it does not exist, and held. */
function cacheNamed(name: string): Promise<Cache> {
  if (retired) return Promise.reject(new Error("the worker has retired"));
  const cache = opened.get(name) ?? caches.open(name);
  opened.set(name, cache);
  return cache;
}

/**
 * The copy of a file in a cache, if the cache exists and has one. A worker
 * that has retired does not touch its caches, since the browser can bring a
 * deleted cache back when a handle to it is used.
 */
async function copyIn(cacheName: string, url: string | URL): Promise<Response | undefined> {
  const cache = await existingCache(cacheName);
  return retired ? undefined : cache?.match(url);
}

/**
 * The kept copy of a file, or else the network's, which is kept for next time
 * if `store` is true. A cache is only made when something is put in it.
 */
async function keptFirst(request: Request, cacheName: string, store: boolean): Promise<Response> {
  const kept = await copyIn(cacheName, request.url);
  if (kept) return kept;
  const response = await fetch(request);
  if (store && keepable(response) && !retired) await (await cacheNamed(cacheName)).put(request.url, response.clone());
  return response;
}

/**
 * The page: from the network if it can be reached, and the kept one if not.
 * The server is asked whether its page has changed even where the browser's
 * own copy is still fresh, since a copy that is a few minutes old is the very
 * thing that pairs an old page with new files.
 */
async function page(request: Request): Promise<Response> {
  try {
    return await fetch(request.url, { cache: "no-cache" });
  } catch (error) {
    const kept = await copyIn(precacheName(config.version), new URL("index.html", config.scope));
    if (kept) return kept;
    throw error;
  }
}

scope.addEventListener("install", (event) => event.waitUntil(install()));
scope.addEventListener("activate", (event) => event.waitUntil(activate()));
/**
 * How to answer a request from the caches, or undefined to leave it to the
 * browser.
 */
function answerFor(request: Request): Promise<Response> | undefined {
  switch (routeFor(request, config)) {
    case RouteAction.Page:
      return page(request);
    case RouteAction.Precached:
      return keptFirst(request, precacheName(config.version), false);
    case RouteAction.Lazy:
      return keptFirst(request, LAZY_CACHE, true);
    case RouteAction.Font:
      return keptFirst(request, FONT_CACHE, true);
    case RouteAction.Pass:
      return undefined;
  }
}

/**
 * How long a retiring worker waits (ms) for the files it has already answered
 * with, before it deletes its caches a second time.
 */
const RETIRE_SETTLE = 1500;

/**
 * Stop using the caches, delete every one this app made, and say so on the
 * channel the page sent.
 */
async function retire(answer: { postMessage(message: unknown): void } | undefined): Promise<void> {
  retired = true;
  opened.clear();
  for (const name of await caches.keys()) if (name.startsWith(CACHE_PREFIX)) await caches.delete(name);
  // files already on their way to the page are still being read from the caches, and the browser can bring a deleted cache back for them: they get time to finish, and the caches are deleted again
  await new Promise((done) => setTimeout(done, RETIRE_SETTLE));
  for (const name of await caches.keys()) if (name.startsWith(CACHE_PREFIX)) await caches.delete(name);
  answer?.postMessage("retired");
}

scope.addEventListener("message", (event) => {
  const type = (event.data as { type?: unknown } | null)?.type;
  if (type === WORKER_MESSAGE_SKIP_WAITING) void scope.skipWaiting();
  else if (type === WORKER_MESSAGE_RETIRE) event.waitUntil(retire(event.ports[0]));
});
scope.addEventListener("fetch", (event) => {
  const { request } = event;
  if (retired) return;
  const answer = answerFor(request);
  if (answer) event.respondWith(answer);
});
