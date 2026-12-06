/**
 * Starts the page: it makes the page, and gives the parts of the page the app's
 * controller as soon as the page says that the app has started. Once the page
 * is up it also starts the service worker that keeps the app for offline use.
 */
import { createApp } from "vue";
import type { Controller } from "../app/controller";
import App from "./App.vue";
import { controllerKey } from "./injection";
import { pendingUpdate } from "./pendingUpdate";
import { FILES_ELEMENT_ID } from "../offline/manifest";
import { startOffline } from "../offline/registration";
import "./theme.css";

/**
 * The page. The controller is provided as soon as the app has started, and the
 * parts that use it are shown only after that.
 */
const page = createApp(App, { onBooted: (controller: Controller) => page.provide(controllerKey, controller) });
page.mount("#app");

// the worker that keeps the app for offline use is started after the page is up; it is not started by the working server, whose page has no file list
void startOffline({
  serviceWorker: navigator.serviceWorker,
  caches: typeof caches === "undefined" ? undefined : caches,
  secure: isSecureContext,
  built: document.getElementById(FILES_ELEMENT_ID) !== null,
  search: location.search,
  base: document.baseURI,
  reload: () => location.reload(),
  onVisible: (listener) => document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && listener()),
}).then((notice) => (pendingUpdate.value = notice));
