import { type InjectionKey, inject } from "vue";
import type { Controller } from "../app/controller";

/**
 * How the parts of the page reach the app: the page provides the controller
 * under one typed key once the app has started, and shows these parts only
 * after that.
 */

/** The key under which the page provides the app's controller. */
export const controllerKey: InjectionKey<Controller> = Symbol("controller");

/**
 * The app's controller, for a part of the page that is shown only once the app
 * has started.
 *
 * @returns The controller the page provided.
 * @throws If the page shows the part before it provided the controller.
 */
export function useController(): Controller {
  const controller = inject(controllerKey);
  if (!controller) throw new Error("A part of the page was shown before the app started.");
  return controller;
}
