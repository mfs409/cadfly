// @vitest-environment happy-dom
import { expect, test } from "vitest";
import { FILES_ELEMENT_ID, pageFileAddress } from "../src/cadfly/offline/manifest";

/**
 * A page that carries a file list gives the files it loads by the names in it,
 * and a page without one gives the plain names.
 */

test("a page without a list gives plain names, next to the page", () => {
  expect(pageFileAddress("lib.js")).toBe(new URL("lib.js", document.baseURI).href);
});

test("a page with a list gives the names in it", () => {
  const script = document.createElement("script");
  script.type = "application/json";
  script.id = FILES_ELEMENT_ID;
  script.textContent = JSON.stringify({ "lib.js": "lib-AAAA1111.js" });
  document.head.append(script);
  try {
    expect(pageFileAddress("lib.js")).toBe(new URL("lib-AAAA1111.js", document.baseURI).href);
    expect(pageFileAddress("engine.bundle.js")).toBe(new URL("engine.bundle.js", document.baseURI).href);
  } finally {
    script.remove();
  }
});
