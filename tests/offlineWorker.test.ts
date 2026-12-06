import { describe, expect, test } from "vitest";
import {
  BrowserUpdateHost,
  type ContainerLike,
  type OfflineEnv,
  type RegistrationLike,
  WORKER_FILE,
  WorkerPlan,
  removeWorker,
  startOffline,
  workerPlan,
} from "../src/cadfly/offline/registration";
import { WORKER_MESSAGE_RETIRE, WORKER_MESSAGE_SKIP_WAITING } from "../src/cadfly/offline/protocol";
import { type UpdateHost, UpdateNotice, type WaitingWorker } from "../src/cadfly/offline/updates";

/**
 * Starting the service worker, and telling the person about a new version:
 * when the page starts or removes the worker, what the notice does as workers
 * install and take over, and that nothing reloads the page until asked.
 */

describe("when the page starts the worker", () => {
  const ok = { supported: true, secure: true, built: true, search: "" };

  test("a built page on a trusted address starts it", () => {
    expect(workerPlan(ok)).toBe(WorkerPlan.Register);
  });
  test("the working server's page, a page on an address browsers do not trust, and a browser without workers do not", () => {
    expect(workerPlan({ ...ok, built: false })).toBe(WorkerPlan.Skip);
    expect(workerPlan({ ...ok, secure: false })).toBe(WorkerPlan.Skip);
    expect(workerPlan({ ...ok, supported: false })).toBe(WorkerPlan.Skip);
  });
  test("?sw=off removes it, in any case, even where it would not have started", () => {
    expect(workerPlan({ ...ok, search: "?sw=off" })).toBe(WorkerPlan.Remove);
    expect(workerPlan({ ...ok, search: "?test=1&sw=OFF" })).toBe(WorkerPlan.Remove);
    expect(workerPlan({ ...ok, built: false, search: "?sw=off" })).toBe(WorkerPlan.Remove);
    expect(workerPlan({ ...ok, secure: false, search: "?sw=off" })).toBe(WorkerPlan.Remove);
  });
  test("it cannot be removed where there are no workers, and other values of sw do nothing", () => {
    expect(workerPlan({ ...ok, supported: false, search: "?sw=off" })).toBe(WorkerPlan.Skip);
    expect(workerPlan({ ...ok, search: "?sw=on" })).toBe(WorkerPlan.Register);
  });
});

describe("removing the worker", () => {
  test("the running worker is asked to retire, every worker is stopped, and only this app's caches are deleted", async () => {
    const deleted: string[] = [];
    let stopped = false;
    const order: string[] = [];
    await removeWorker({
      retireController: async () => void order.push("retire"),
      unregisterAll: async () => void (stopped = true, order.push("unregister")),
      cacheNames: async () => ["cadfly-app-1", "cadfly-fonts", "webllm/model", "other"],
      deleteCache: async (name) => void deleted.push(name),
    });
    expect(stopped).toBe(true);
    expect(order).toEqual(["retire", "unregister"]);
    expect(deleted).toEqual(["cadfly-app-1", "cadfly-fonts"]);
  });
});

/** A worker that records what it is sent. */
class FakeWorker implements WaitingWorker {
  /** What it has been sent. */
  sent: { type: string }[] = [];
  /** Its state, as the browser names it. */
  state = "installing";
  /** Who waits for its state to change. */
  private listeners: (() => void)[] = [];
  postMessage(message: { type: string }) {
    this.sent.push(message);
  }
  addEventListener(_type: "statechange", listener: () => void) {
    this.listeners.push(listener);
  }
  /** Move to a state, and tell whoever waits. */
  become(state: string) {
    this.state = state;
    for (const l of this.listeners) l();
  }
}

/** A stand-in for the browser's end of an update notice. */
class FakeHost implements UpdateHost {
  /** The worker that waits, if one does. */
  waiting: FakeWorker | undefined;
  /** How many times the page was loaded again. */
  reloads = 0;
  private installed: (() => void)[] = [];
  private changed: (() => void)[] = [];
  constructor(public controlled: boolean) {}
  isControlled() {
    return this.controlled;
  }
  waitingWorker() {
    return this.waiting;
  }
  onInstalled(l: () => void) {
    this.installed.push(l);
  }
  onControllerChange(l: () => void) {
    this.changed.push(l);
  }
  reload() {
    this.reloads++;
  }
  /** A new worker finishes installing and waits. */
  install() {
    this.waiting = new FakeWorker();
    for (const l of this.installed) l();
  }
  /** The worker that controls the page changes. */
  takeOver() {
    this.waiting = undefined;
    this.controlled = true;
    for (const l of this.changed) l();
  }
}

describe("the notice of a new version", () => {
  test("a new version that finishes installing is announced, once, to those who listen", () => {
    const host = new FakeHost(true);
    const notice = new UpdateNotice(host);
    let told = 0;
    notice.subscribe(() => told++);
    expect(notice.ready()).toBe(false);
    host.install();
    expect(notice.ready()).toBe(true);
    host.install();
    expect(told).toBe(1);
  });
  test("a version that was already waiting when the page opened is announced at once", () => {
    const host = new FakeHost(true);
    host.waiting = new FakeWorker();
    expect(new UpdateNotice(host).ready()).toBe(true);
  });
  test("the first visit has nothing to update: the first worker installing and taking over is not news", () => {
    const host = new FakeHost(false);
    const notice = new UpdateNotice(host);
    host.install();
    host.takeOver();
    expect(notice.ready()).toBe(false);
    expect(host.reloads).toBe(0);
  });
  test("a page opened before any worker took over is told of the next new version, but not of the first worker", () => {
    const host = new FakeHost(false);
    const notice = new UpdateNotice(host);
    host.takeOver();
    expect(notice.ready()).toBe(false);
    host.install();
    expect(notice.ready()).toBe(true);
    host.takeOver();
    expect(host.reloads).toBe(0);
  });
  test("nothing reloads the page until the person asks", () => {
    const host = new FakeHost(true);
    new UpdateNotice(host);
    host.install();
    host.install();
    expect(host.reloads).toBe(0);
  });
  test("asking tells the waiting worker to take over, and the page is loaded again only when it has", () => {
    const host = new FakeHost(true);
    const notice = new UpdateNotice(host);
    host.install();
    const waiting = host.waiting!;
    notice.apply();
    expect(waiting.sent).toEqual([{ type: WORKER_MESSAGE_SKIP_WAITING }]);
    expect(host.reloads).toBe(0);
    host.takeOver();
    expect(host.reloads).toBe(1);
  });
  test("when another tab took the new version, this page says it is out of date, and asking loads it again at once", () => {
    const host = new FakeHost(true);
    const notice = new UpdateNotice(host);
    host.takeOver();
    expect(notice.ready()).toBe(true);
    expect(host.reloads).toBe(0);
    notice.apply();
    expect(host.reloads).toBe(1);
  });
  test("a listener that has stopped is not told", () => {
    const host = new FakeHost(true);
    const notice = new UpdateNotice(host);
    let told = 0;
    notice.subscribe(() => told++)();
    host.install();
    expect(told).toBe(0);
  });
});

/** A stand-in for the browser's service worker container and a registration. */
class FakeBrowser {
  controller: ContainerLike["controller"] = null;
  waiting: WaitingWorker | null = null;
  installing: FakeWorker | null = null;
  private found: (() => void)[] = [];
  private changed: (() => void)[] = [];
  registered: { url: string; options: unknown }[] = [];
  unregistered = 0;
  updates = 0;
  async update() {
    this.updates++;
  }
  addEventListener(type: string, listener: () => void) {
    (type === "updatefound" ? this.found : this.changed).push(listener);
  }
  async register(url: string, options: { updateViaCache: "none" }) {
    this.registered.push({ url, options });
    return this as RegistrationLike;
  }
  async getRegistrations() {
    return [{ unregister: async () => void this.unregistered++ }];
  }
  /** A new worker is found, and installs. */
  discover() {
    this.installing = new FakeWorker();
    for (const l of this.found) l();
    // the browser sets `waiting` before it announces the state
    this.waiting = this.installing;
    this.installing.become("installed");
  }
  /** A new worker is found, and moves on to another state than waiting. */
  discoverAndActivate() {
    this.installing = new FakeWorker();
    for (const l of this.found) l();
    this.installing.become("activating");
  }
  /** The controlling worker changes. */
  change() {
    for (const l of this.changed) l();
  }
}

describe("the browser's end of the notice", () => {
  test("a worker that finishes installing under a controlled page makes the notice ready, and the controller changing loads the page again once asked", () => {
    const browser = new FakeBrowser();
    browser.controller = { postMessage() {} };
    let reloads = 0;
    const host = new BrowserUpdateHost(browser as ContainerLike, browser as RegistrationLike, () => void reloads++);
    const notice = new UpdateNotice(host);
    expect(notice.ready()).toBe(false);
    browser.discover();
    expect(notice.ready()).toBe(true);
    notice.apply();
    expect(browser.installing!.sent.map((m) => m.type)).toEqual([WORKER_MESSAGE_SKIP_WAITING]);
    browser.change();
    expect(reloads).toBe(1);
  });
  test("a worker that only reaches some other state is not announced", () => {
    const browser = new FakeBrowser();
    browser.controller = { postMessage() {} };
    const notice = new UpdateNotice(new BrowserUpdateHost(browser as ContainerLike, browser as RegistrationLike, () => undefined));
    browser.discoverAndActivate();
    expect(notice.ready()).toBe(false);
  });
});

describe("starting the worker from the page", () => {
  /**
   * The environment of a built page on a trusted address, with a stand-in
   * browser.
   */
  const env = (browser: FakeBrowser | undefined, over: Partial<OfflineEnv> = {}): { env: OfflineEnv; deleted: string[]; visible: (() => void)[] } => {
    const deleted: string[] = [];
    const visible: (() => void)[] = [];
    return {
      deleted,
      visible,
      env: {
        serviceWorker: browser as OfflineEnv["serviceWorker"],
        caches: { keys: async () => ["cadfly-app-1", "x"], delete: async (name) => void deleted.push(name) },
        secure: true,
        built: true,
        search: "",
        base: "https://school.example/cadfly/",
        reload: () => undefined,
        onVisible: (listener) => void visible.push(listener),
        ...over,
      },
    };
  };

  test("the worker is registered next to the page, so a subpath works, and the notice is given back", async () => {
    const browser = new FakeBrowser();
    const { env: e } = env(browser);
    expect(await startOffline(e)).toBeInstanceOf(UpdateNotice);
    expect(browser.registered).toEqual([{ url: `https://school.example/cadfly/${WORKER_FILE}`, options: { updateViaCache: "none" } }]);
  });
  test("a page that is looked at again asks whether there is a new version", async () => {
    const browser = new FakeBrowser();
    const { env: e, visible } = env(browser);
    await startOffline(e);
    expect(browser.updates).toBe(0);
    for (const listener of visible) listener();
    expect(browser.updates).toBe(1);
  });
  test("nothing is registered in the working server's page, on an untrusted address, or without workers", async () => {
    for (const over of [{ built: false }, { secure: false }]) {
      const browser = new FakeBrowser();
      expect(await startOffline(env(browser, over).env)).toBeUndefined();
      expect(browser.registered).toEqual([]);
    }
    expect(await startOffline(env(undefined).env)).toBeUndefined();
  });
  test("?sw=off stops the worker and clears this app's caches, and starts nothing", async () => {
    const browser = new FakeBrowser();
    const { env: e, deleted } = env(browser, { search: "?sw=off" });
    expect(await startOffline(e)).toBeUndefined();
    expect(browser.unregistered).toBe(1);
    expect(deleted).toEqual(["cadfly-app-1"]);
    expect(browser.registered).toEqual([]);
  });
  test("?sw=off asks the running worker to retire and waits for its answer before it stops the worker", async () => {
    const browser = new FakeBrowser();
    // cast: the stand-in worker records whatever message the page sends, of any shape
    const sent: unknown[] = [];
    let unregisteredAtRetire = -1;
    browser.controller = {
      postMessage(message, transfer) {
        sent.push(message);
        unregisteredAtRetire = browser.unregistered;
        // cast: the stand-in worker answers on the channel the page sent, as the real one does
        setTimeout(() => (transfer[0] as MessagePort).postMessage("retired"), 0);
      },
    };
    const { env: e } = env(browser, { search: "?sw=off" });
    await startOffline(e);
    expect(sent).toEqual([{ type: WORKER_MESSAGE_RETIRE }]);
    expect(unregisteredAtRetire).toBe(0);
    expect(browser.unregistered).toBe(1);
  });
  test("a worker that cannot be registered does not stop the page", async () => {
    const browser = new FakeBrowser();
    browser.register = async () => {
      throw new Error("blocked");
    };
    const { env: e } = env(browser);
    const warn = console.warn;
    console.warn = () => undefined;
    try {
      expect(await startOffline(e)).toBeUndefined();
    } finally {
      console.warn = warn;
    }
  });
});
