import { describe, expect, test } from "vitest";
import { FONT_SERVER } from "../src/cadfly/geometry/googlefont";
import { fileAddress, pageFileAddress, parseFileList } from "../src/cadfly/offline/manifest";
import {
  CACHE_PREFIX,
  FONT_CACHE,
  LAZY_CACHE,
  type RequestFacts,
  RouteAction,
  type WorkerConfig,
  pathInApp,
  precacheName,
  routeFor,
  staleCaches,
  staleLazyFiles,
} from "../src/cadfly/offline/policy";
import { versionOf } from "../scripts/version.mjs";

/**
 * What the app does to keep working offline, as plain decisions: the names a
 * page gives the files it loads (and a page with no list), which requests the
 * service worker answers from what it kept, which caches it deletes, and the
 * version that makes a new deployment different from the last.
 */

describe("the page's file list", () => {
  const list = { "lib.js": "lib-AAAA1111.js", "engine.bundle.js": "engine.bundle-BBBB2222.js" };

  test("a name gives the hashed file, next to the page", () => {
    expect(fileAddress("lib.js", list, "https://school.example/cadfly/")).toBe("https://school.example/cadfly/lib-AAAA1111.js");
  });
  test("it follows the page at any depth, and ignores a query or a file name in the page's address", () => {
    expect(fileAddress("engine.bundle.js", list, "https://x.example/a/b/c/index.html?test=1")).toBe("https://x.example/a/b/c/engine.bundle-BBBB2222.js");
    expect(fileAddress("engine.bundle.js", list, "http://127.0.0.1:7000/")).toBe("http://127.0.0.1:7000/engine.bundle-BBBB2222.js");
  });
  test("a name the list does not have, or no list at all, stands for itself", () => {
    expect(fileAddress("webllm.bundle.js", list, "https://x.example/app/")).toBe("https://x.example/app/webllm.bundle.js");
    expect(fileAddress("lib.js", {}, "https://x.example/app/")).toBe("https://x.example/app/lib.js");
    expect(fileAddress("lib.js", {})).toBe("./lib.js");
  });
  test("a name that only looks like a property of an object is not taken from the object", () => {
    expect(fileAddress("constructor", {}, "https://x.example/")).toBe("https://x.example/constructor");
  });
  test("text that is not a list of names gives an empty list", () => {
    expect(parseFileList(undefined)).toEqual({});
    expect(parseFileList("")).toEqual({});
    expect(parseFileList("{not json")).toEqual({});
    expect(parseFileList("[1,2]")).toEqual({});
    expect(parseFileList("null")).toEqual({});
    expect(parseFileList('{"a":"b","c":3}')).toEqual({ a: "b" });
  });
  test("outside a page a name stands for itself", () => {
    expect(pageFileAddress("lib.js")).toBe("./lib.js");
  });
});

describe("which requests the service worker answers", () => {
  const scope = "https://school.example/cadfly/";
  const config: WorkerConfig = {
    version: "abc123",
    scope,
    precache: ["index.html", "lib-AAAA1111.js", "web/index-XYZ.js", "manifold-CCCC3333.wasm"],
    lazy: ["webllm.bundle-DDDD4444.js"],
  };
  const get = (url: string, mode = "no-cors"): RequestFacts => ({ url, method: "GET", mode });

  test("the page goes to the network first, whatever its address inside the app", () => {
    expect(routeFor(get(scope, "navigate"), config)).toBe(RouteAction.Page);
    expect(routeFor(get(`${scope}index.html`), config)).toBe(RouteAction.Page);
    expect(routeFor(get(`${scope}?test=1&mode=Starter`), config)).toBe(RouteAction.Page);
    expect(routeFor(get(`${scope}anything/else`, "navigate"), config)).toBe(RouteAction.Page);
  });
  test("a file kept at install is answered from what is kept", () => {
    expect(routeFor(get(`${scope}lib-AAAA1111.js`), config)).toBe(RouteAction.Precached);
    expect(routeFor(get(`${scope}web/index-XYZ.js`), config)).toBe(RouteAction.Precached);
    expect(routeFor(get(`${scope}manifold-CCCC3333.wasm`), config)).toBe(RouteAction.Precached);
  });
  test("code that is loaded when needed is kept on first use", () => {
    expect(routeFor(get(`${scope}webllm.bundle-DDDD4444.js`), config)).toBe(RouteAction.Lazy);
  });
  test("a file of the app that the build did not list is left alone", () => {
    expect(routeFor(get(`${scope}lang/de.json`), config)).toBe(RouteAction.Pass);
    expect(routeFor(get(`${scope}lang/../secret.json`), config)).toBe(RouteAction.Pass);
  });
  test("a font from the font service is kept once fetched", () => {
    expect(routeFor(get(`${FONT_SERVER}/ofl/pacifico/Pacifico-Regular.ttf`, "cors"), config)).toBe(RouteAction.Font);
    expect(routeFor(get(`${FONT_SERVER}/ofl/pacifico/METADATA.pb`, "cors"), config)).toBe(RouteAction.Font);
  });
  test("the assistant's service, the model downloads and any other site are left alone", () => {
    for (const url of [
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent",
      "https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC/resolve/main/tensor-cache.json",
      "https://cdn.example.com/lib-AAAA1111.js",
      "https://cdn.jsdelivr.net/npm/something@1/x.js",
    ]) {
      expect(routeFor(get(url, "cors"), config)).toBe(RouteAction.Pass);
    }
  });
  test("a file of the app that was not listed, or another folder of the same site, is left alone", () => {
    expect(routeFor(get(`${scope}unlisted-EEEE5555.js`), config)).toBe(RouteAction.Pass);
    expect(routeFor(get("https://school.example/other/lib-AAAA1111.js"), config)).toBe(RouteAction.Pass);
    expect(routeFor(get("https://school.example/cadfly-old/lib-AAAA1111.js"), config)).toBe(RouteAction.Pass);
  });
  test("only a GET is ever answered from a cache", () => {
    for (const method of ["POST", "PUT", "DELETE", "HEAD"]) {
      expect(routeFor({ url: `${scope}lib-AAAA1111.js`, method, mode: "cors" }, config)).toBe(RouteAction.Pass);
      expect(routeFor({ url: `${FONT_SERVER}/ofl/a/b.ttf`, method, mode: "cors" }, config)).toBe(RouteAction.Pass);
      expect(routeFor({ url: scope, method, mode: "navigate" }, config)).toBe(RouteAction.Pass);
    }
  });
  test("the app can be served from the top of a site as well as from a folder", () => {
    const top = { ...config, scope: "https://school.example/" };
    expect(routeFor(get("https://school.example/lib-AAAA1111.js"), top)).toBe(RouteAction.Precached);
    expect(routeFor(get("https://school.example/"), top)).toBe(RouteAction.Page);
  });
  test("the path of an address from the app's folder", () => {
    expect(pathInApp(`${scope}web/a.js?x=1#y`, scope)).toBe("web/a.js");
    expect(pathInApp(`${scope}a%20b.js`, scope)).toBe("a b.js");
    expect(pathInApp("https://other.example/cadfly/a.js", scope)).toBeUndefined();
    expect(pathInApp("http://school.example/cadfly/a.js", scope)).toBeUndefined();
  });
});

describe("the caches", () => {
  test("a version's files are in a cache named for the version, under the app's prefix", () => {
    expect(precacheName("v1")).toContain("v1");
    expect(precacheName("v1")).not.toBe(precacheName("v2"));
    expect(precacheName("v1").startsWith(CACHE_PREFIX)).toBe(true);
  });
  test("an older version's caches are stale, and the ones that last, and other apps' caches, are not", () => {
    const existing = [precacheName("old"), precacheName("now"), LAZY_CACHE, FONT_CACHE, "webllm/model", "someone-else", "workbox-precache-v2"];
    expect(staleCaches(existing, "now")).toEqual([precacheName("old")]);
    expect(staleCaches([], "now")).toEqual([]);
  });
  test("code of an older version that was kept on first use is stale, and what the version has is not", () => {
    const scope = "https://school.example/cadfly/";
    const config: WorkerConfig = { version: "v", scope, precache: [], lazy: ["webllm.bundle-NEW.js"] };
    expect(staleLazyFiles([`${scope}webllm.bundle-OLD.js`, `${scope}webllm.bundle-NEW.js`, "https://x.example/y.js"], config)).toEqual([`${scope}webllm.bundle-OLD.js`, "https://x.example/y.js"]);
  });
});

describe("the version of a build", () => {
  const files = { "index.html": "<html>1</html>", "lib-A.js": "code", "x/y.css": new Uint8Array([1, 2, 3]) };

  test("it is twelve hex digits, and the same for the same files in any order", () => {
    expect(versionOf(files)).toMatch(/^[0-9a-f]{12}$/);
    expect(versionOf({ "x/y.css": files["x/y.css"], "lib-A.js": "code", "index.html": "<html>1</html>" })).toBe(versionOf(files));
  });
  test("it changes when a file's content, a file's name, or the set of files changes", () => {
    const base = versionOf(files);
    expect(versionOf({ ...files, "index.html": "<html>2</html>" })).not.toBe(base);
    expect(versionOf({ ...files, "x/y.css": new Uint8Array([1, 2, 4]) })).not.toBe(base);
    const { "lib-A.js": code, ...rest } = files;
    expect(versionOf({ ...rest, "lib-B.js": code })).not.toBe(base);
    expect(versionOf(rest)).not.toBe(base);
  });
});
