import { FONT_SERVER } from "../geometry/googlefont";

/**
 * What the service worker keeps and answers from its keeping, as plain
 * decisions that do not need a browser: which of the page's requests it
 * answers from a cache, which cache a thing belongs in, and which caches are
 * left over from an older version.
 */

/** Every cache this app makes starts with this, so that its own can be told. */
export const CACHE_PREFIX = "cadfly-";

/** Files that are named by a hash, kept as they are first used. */
export const LAZY_CACHE = `${CACHE_PREFIX}lazy`;

/** Fonts from the font service, kept once they have been fetched. */
export const FONT_CACHE = `${CACHE_PREFIX}fonts`;

/**
 * What the build tells the worker: which version it is, where the app is, and
 * which files it has.
 */
export interface WorkerConfig {
  /** Changes whenever any file of the app changes. */
  version: string;
  /** The address of the app's folder, ending in a slash. */
  scope: string;
  /** The files kept when the worker installs, by path from the app's folder. */
  precache: readonly string[];
  /**
   * The files kept when first used, by path: the code that is loaded only when
   * needed.
   */
  lazy: readonly string[];
}

/** What the worker does with a request. */
export enum RouteAction {
  /** Leave it to the browser: the worker does not touch it. */
  Pass = "pass",
  /** The page itself: the network first, and the kept copy if there is none. */
  Page = "page",
  /** A file kept at install: the kept copy first. */
  Precached = "precached",
  /** A file of the app that is kept when first used: the kept copy first. */
  Lazy = "lazy",
  /** A font from the font service: the kept copy first. */
  Font = "font",
}

/** The parts of a request that decide what is done with it. */
export interface RequestFacts {
  /** The whole address. */
  url: string;
  /** GET, POST and so on. */
  method: string;
  /** `navigate` for a request that loads a page. */
  mode: string;
}

/**
 * The path of an address from the app's folder, or undefined if the address is
 * not inside it (another site, or another folder).
 *
 * @param url The address.
 * @param scope The address of the app's folder, ending in a slash.
 */
export function pathInApp(url: string, scope: string): string | undefined {
  const address = new URL(url);
  const folder = new URL(scope);
  if (address.origin !== folder.origin || !address.pathname.startsWith(folder.pathname)) return undefined;
  return decodeURIComponent(address.pathname.slice(folder.pathname.length));
}

/**
 * What to do with a request. Only a GET is ever answered from a cache. A page
 * of the app goes to the network first, so that a new version is noticed and
 * the app still opens offline. Files the build listed are answered from what
 * is kept, fonts from the font service once fetched, and everything else (the
 * assistant's service, the model downloads, any other site) is left alone.
 *
 * @param request The request.
 * @param config What the build told the worker.
 */
export function routeFor(request: RequestFacts, config: WorkerConfig): RouteAction {
  if (request.method !== "GET") return RouteAction.Pass;
  if (request.url.startsWith(`${FONT_SERVER}/`)) return RouteAction.Font;
  const path = pathInApp(request.url, config.scope);
  if (path === undefined) return RouteAction.Pass;
  if (request.mode === "navigate" || path === "" || path === "index.html") return RouteAction.Page;
  if (config.precache.includes(path)) return RouteAction.Precached;
  if (config.lazy.includes(path)) return RouteAction.Lazy;
  return RouteAction.Pass;
}

/**
 * The name of the cache that holds the files kept at install, for a version.
 *
 * @param version The version.
 */
export function precacheName(version: string): string {
  return `${CACHE_PREFIX}app-${version}`;
}

/**
 * Which of the caches that exist belong to this app and are not in use, so
 * that they can be deleted: an older version's files. Another app's caches on
 * the same site are never listed.
 *
 * @param existing The names of all the caches.
 * @param version The current version.
 */
export function staleCaches(existing: readonly string[], version: string): string[] {
  const keep = [precacheName(version), LAZY_CACHE, FONT_CACHE];
  return existing.filter((name) => name.startsWith(CACHE_PREFIX) && !keep.includes(name));
}

/**
 * Which of the addresses kept in the cache of code that is loaded when needed
 * are for files that the current version no longer has, so that they can be
 * deleted. An address outside the app's folder is never listed.
 *
 * @param kept The addresses in that cache.
 * @param config What the build told the worker.
 */
export function staleLazyFiles(kept: readonly string[], config: WorkerConfig): string[] {
  return kept.filter((url) => {
    const path = pathInApp(url, config.scope);
    return path === undefined || !config.lazy.includes(path);
  });
}
