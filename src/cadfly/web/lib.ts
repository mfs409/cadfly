/**
 * The part of the app that a page made of page elements loads on its own, once
 * the page is up: the page asks it to start.
 */
import arimo from "../assets/Arimo-Regular.ttf";
import { bootCadfly as boot } from "../app/boot";

/**
 * Start the app inside two elements of the page, with the font that the blocks'
 * text is drawn in.
 *
 * @param canvasHost The element the canvas of blocks fills.
 * @param viewHost The element the 3D view fills.
 */
export const bootCadfly = (canvasHost: HTMLElement, viewHost: HTMLElement) => boot(canvasHost, viewHost, arimo);
export { wantsTestHandle } from "../address";
export type { Controller, Snapshot } from "../app/controller";
