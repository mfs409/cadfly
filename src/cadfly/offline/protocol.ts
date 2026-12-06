/**
 * What the page and the service worker say to each other. The page asks a
 * waiting worker to take over, and asks the worker that runs to retire (the
 * worker answers that one, on the channel sent with it, once its caches are
 * gone). Everything else the browser announces itself.
 */

/**
 * The message that asks a waiting worker to take over from the one that runs.
 */
export const WORKER_MESSAGE_SKIP_WAITING = "SKIP_WAITING";

/**
 * The message that asks the running worker to delete the caches it made and
 * stop answering from them, so that it can be removed without leaving any
 * behind.
 */
export const WORKER_MESSAGE_RETIRE = "RETIRE";
