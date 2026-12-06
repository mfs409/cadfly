import { Application, CanvasTextMetrics, Container, TextStyle, type Ticker } from "pixi.js";
import type { PageRect } from "./dom";
import type { Rect } from "./layout";
import { fontPixels } from "./piecemath";
import { FONT, type Layer } from "./pool";

/**
 * The canvas that the editor is drawn on, and what goes with it: it fills the
 * element it is put in, at a fixed number of pixels to the meter, so text stays
 * one size however big the element is. It draws the canvas only when something
 * on it changed. It has two layers (the workspace, which scrolls, and the
 * screen, which stays put, over it), and it says where things are on the page
 * so that page elements can be put over them. It measures text, tells what is
 * told to be told once a frame, and tells when the element changed size.
 */

/** How to make a surface */
export interface SurfaceOptions {
  /** The element that the canvas is put in */
  parent: HTMLElement;
  /** The color behind everything, "#rrggbb" */
  background: string;
  /**
   * How many pixels make a meter now, asked each time the element changes size:
   * the canvas fills its element at this size, so a block's text is one size
   * however the element is shaped
   */
  pixelsPerMeter(): number;
}

/**
 * The most text widths remembered at once: a drawing that is made again with
 * a new text per key typed would otherwise grow the memory without end
 */
const MAX_WIDTHS = 4000;

/** The canvas, its two layers and what the page needs to know about them. */
export class Surface {
  /** The canvas that everything is drawn on */
  readonly canvas: HTMLCanvasElement;
  /**
   * The workspace: places in it are in the workspace's meters, and it moves
   * when it is scrolled
   */
  readonly world: Layer;
  /** The screen: places in it are in screen meters, and it stays put */
  readonly hud: Layer;
  /** What is told when the canvas changed size */
  private readonly resizeListeners: (() => void)[] = [];
  /** What is told once a frame */
  private readonly frameListeners: ((seconds: number) => void)[] = [];
  /** The workspace's container, which is moved to scroll */
  private readonly scrolling = new Container();
  /** How far the workspace is scrolled, in meters */
  private scrollY = 0;
  /** How many pixels make a meter, now */
  private ppm: number;
  /**
   * Whether something on the canvas changed since it was last drawn: it is
   * drawn again only then
   */
  private dirty = true;
  /** How wide text is, by text, at the size the canvas is now */
  private readonly widths = new Map<string, number>();
  /** Watches the element the canvas fills, which changes size by itself */
  private sizeWatch: ResizeObserver | undefined;
  /** Has the surface been taken apart? */
  private disposed = false;
  /**
   * Runs on every tick of the graphics library's clock: tells what is to be
   * told once a frame, and draws the canvas if something on it changed
   */
  private readonly tick = (t: Ticker) => {
    this.frameListeners.forEach((f) => f(t.deltaMS / 1000));
    if (!this.dirty) return;
    this.dirty = false;
    this.app.render();
  };

  /** Made by `create`, once the application is started. */
  private constructor(
    private readonly app: Application,
    private readonly options: SurfaceOptions,
  ) {
    this.ppm = options.pixelsPerMeter();
    this.canvas = app.canvas;
    this.canvas.style.touchAction = "none";
    // a drag on the canvas must not select text on the page, and a long press must not bring up the touch screen's own menu
    this.canvas.style.userSelect = "none";
    this.canvas.style.setProperty("-webkit-user-select", "none");
    this.canvas.style.setProperty("-webkit-touch-callout", "none");
    const hudContainer = new Container();
    app.stage.addChild(this.scrolling, hudContainer);
    this.world = { container: this.scrolling, pixelsPerMeter: () => this.ppm, changed: () => this.redraw() };
    this.hud = { container: hudContainer, pixelsPerMeter: () => this.ppm, changed: () => this.redraw() };
    // the canvas is drawn only when something changed, so a page that is sitting still costs almost nothing
    app.ticker.remove(app.render, app);
    app.ticker.add(this.tick);
  }

  /**
   * Make the canvas, put it on the page, and fit it to its element. The font
   * has to be loaded before anything is measured, so it is loaded here.
   *
   * @param options Where it goes and at what size.
   * @param fontUrl Where the font file is.
   */
  static async create(options: SurfaceOptions, fontUrl: string): Promise<Surface> {
    const font = new FontFace(FONT, `url(${fontUrl})`);
    document.fonts.add(await font.load());
    const app = new Application();
    // the graphics library's own pointer events are switched off: the blocks are not interactive objects, and with them on every move of the pointer is hit-tested against every piece
    await app.init({ width: 100, height: 100, background: options.background, antialias: true, resolution: window.devicePixelRatio, autoDensity: true, eventFeatures: { move: false, globalMove: false, click: false, wheel: false } });
    options.parent.appendChild(app.canvas);
    const surface = new Surface(app, options);
    surface.fit();
    surface.sizeWatch = new ResizeObserver(() => surface.fit());
    surface.sizeWatch.observe(options.parent);
    return surface;
  }

  /**
   * Take the surface apart: stop watching the element, stop the clock, destroy
   * the graphics library's application and take the canvas off the page.
   * Nothing is told after this, and the surface cannot be used again. It does
   * nothing when it has already been done.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.sizeWatch?.disconnect();
    this.sizeWatch = undefined;
    this.app.ticker.remove(this.tick);
    this.frameListeners.length = 0;
    this.resizeListeners.length = 0;
    this.app.destroy(true, { children: true });
  }

  /** How many pixels make a meter on the page, now */
  get pixelsPerMeter(): number {
    return this.ppm;
  }

  /** How big the canvas is, in meters, now */
  get meters(): { w: number; h: number } {
    return { w: this.canvas.clientWidth / this.ppm, h: this.canvas.clientHeight / this.ppm };
  }

  /**
   * Tell something once a frame, with the seconds since the last one.
   *
   * @returns A function that stops telling it.
   */
  onFrame(listener: (seconds: number) => void): () => void {
    return this.subscribe(this.frameListeners, listener);
  }

  /**
   * Tell something when the canvas changed size, after it was fitted to its
   * element.
   *
   * @returns A function that stops telling it.
   */
  onResize(listener: () => void): () => void {
    return this.subscribe(this.resizeListeners, listener);
  }

  /**
   * Add a listener to a list of them.
   *
   * @param listeners The list.
   * @param listener What to add.
   * @returns A function that takes it out again.
   */
  private subscribe<F>(listeners: F[], listener: F): () => void {
    listeners.push(listener);
    return () => {
      const at = listeners.indexOf(listener);
      if (at >= 0) listeners.splice(at, 1);
    };
  }

  /** Say that the canvas has to be drawn again, at the next frame. */
  redraw() {
    this.dirty = true;
  }

  /**
   * Scroll the workspace.
   *
   * @param meters How far down the workspace is scrolled.
   */
  setScroll(meters: number) {
    this.scrollY = meters;
    this.scrolling.y = -meters * this.ppm;
    this.redraw();
  }

  /**
   * How wide text is on screen, in meters, at the size of the editor's text.
   *
   * @param text The text.
   * @param size The size the drawing asks for.
   */
  measure(text: string, size: number): number {
    const key = `${size}:${text}`;
    let w = this.widths.get(key);
    if (w === undefined) {
      // typing adds a key for every prefix of what is typed, so the cache is emptied when it has grown large
      if (this.widths.size >= MAX_WIDTHS) this.widths.clear();
      const style = new TextStyle({ fontFamily: FONT, fontSize: fontPixels(size, this.ppm) });
      w = CanvasTextMetrics.measureText(text, style).width / this.ppm;
      this.widths.set(key, w);
    }
    return w;
  }

  /**
   * Where a rectangle is on the page, in CSS pixels.
   *
   * @param r The rectangle, in the workspace's meters.
   */
  pageRect(r: Rect): PageRect {
    const box = this.canvas.getBoundingClientRect();
    return { left: box.left + r.x * this.ppm, top: box.top + (r.y - this.scrollY) * this.ppm, width: r.w * this.ppm, height: r.h * this.ppm };
  }

  /**
   * Make the canvas as big as its element, and tell what depends on the size.
   */
  private fit() {
    if (this.disposed) return;
    const box = this.options.parent.getBoundingClientRect();
    const width = Math.max(1, Math.floor(box.width));
    const height = Math.max(1, Math.floor(box.height));
    // the page's pixel ratio changes with the browser's zoom and with the screen the window is on, and a canvas drawn at the old one is blurred or too sharp
    this.app.renderer.resize(width, height, window.devicePixelRatio);
    this.redraw();
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    const ppm = this.options.pixelsPerMeter();
    // text is the same width as before, in the same pixels, unless the meter changed
    if (ppm !== this.ppm) this.widths.clear();
    this.ppm = ppm;
    this.settle();
  }

  /** Tell what depends on the size that it changed. */
  private settle() {
    this.setScroll(this.scrollY);
    this.resizeListeners.forEach((f) => f());
  }
}
