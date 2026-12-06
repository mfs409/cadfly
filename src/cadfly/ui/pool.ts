import { Container, Graphics, Text } from "pixi.js";
import { Icon, drawIcon } from "./icons";
import { Placement, boundsOf, fontPixels, linePixels, placement, splitColor } from "./piecemath";

/**
 * Pools of the graphics library's display objects that draw the editor. A
 * screen that is drawn again at every change reuses the same objects: a pool
 * hands them out in order, and hides the ones that were not needed this time.
 * One pool draws boxes with text, the other draws filled shapes. Everything is
 * measured in meters, and a layer says how many pixels make a meter at the
 * window's size now.
 */

/**
 * The font that every piece of text uses (needs Arimo-Regular.ttf in the
 * assets)
 */
export const FONT = "Arimo Regular";

/**
 * How far in front something is drawn: from the furthest back (-4) to the
 * furthest forward (4); a higher number is drawn over a lower one
 */
export type ZIndex = -4 | -3 | -2 | -1 | 0 | 1 | 2 | 3 | 4;

/** A place that pieces are shown: a container, and how big a meter is in it */
export interface Layer {
  /** What the pieces are children of */
  readonly container: Container;
  /** How many pixels make a meter, now */
  pixelsPerMeter(): number;
  /**
   * Told when what is in the container changed, so that the canvas is drawn
   * again
   */
  changed(): void;
}

/** How to draw one rectangle with some text on it.  Everything is in meters. */
export interface Look {
  /** The left edge of the box, in meters. */
  x: number;
  /** The top edge of the box, in meters (down is positive). */
  y: number;
  /** The width of the box, in meters. */
  w: number;
  /** The height of the box, in meters. */
  h: number;
  /**
   * Colors are "#rrggbb" or "#rrggbbaa". With no fill the box is invisible,
   * which is how plain text is drawn.
   */
  fill?: string;
  /** The color of the line round the box. With none, there is no line. */
  line?: string;
  /** How wide the line round the box is, in meters (default 0.02). */
  lineWidth?: number;
  /**
   * How round the corners are, in meters (default 0.1, or less for a short
   * box).
   */
  radius?: number;
  /** How far forward the box is drawn (default 0). */
  boxZ?: ZIndex;
  /** The words on the box. With none, or empty, no text is drawn. */
  text?: string;
  /** The color of the words (default: the pool's own text color). */
  textColor?: string;
  /**
   * The size of the words, where a size of 75 is as many pixels high as a
   * meter.
   */
  textSize?: number;
  /** How far forward the words are drawn (default 2). */
  textZ?: ZIndex;
  /**
   * A picture drawn in the middle of the box, over its fill and line, in this
   * color ("#rrggbb" or "#rrggbbaa") and with lines this wide (meters)
   */
  icon?: { kind: Icon; color: string; width?: number };
  /**
   * When given, only the part of the box and its text inside this rectangle (in
   * meters) is drawn
   */
  clip?: { x: number; y: number; w: number; h: number };
}

/**
 * How many drawings one z level can hold before it spills into the next (the
 * order of drawing decides which is in front)
 */
const PER_LEVEL = 1e6;
/** Pieces are drawn in front of shapes that are at the same z level */
const PIECES_FRONT = PER_LEVEL / 2;

/** A box and its text */
interface BoxPiece {
  /** The graphics object that draws the box's fill, line and icon. */
  box: Graphics;
  /** The text object that draws the words on the box. */
  text: Text;
  /**
   * The words that the text object holds now, so that they are only set again
   * when they differ.
   */
  label: string;
  /**
   * The color that the text object has now, so that it is only set again when
   * it differs.
   */
  color: string;
  /**
   * The font size in pixels that the text object has now, so that it is only
   * set again when it differs.
   */
  pixels: number;
}

/**
 * How many idle pieces a pool keeps beyond what its last drawing used, and the
 * most it holds when a drawing needs few: pieces beyond this are only worth
 * keeping while drawings are as big as they were
 */
const SPARE_PIECES = 64;

/**
 * For how many drawings in a row a pool must hold more than twice what they
 * used (and more than the spare) before it lets the extra pieces go, so that a
 * program that is sometimes big and sometimes small does not make them again
 * each time
 */
const DRAWINGS_BEFORE_TRIM = 30;

/**
 * The bookkeeping that the two pools share: after `begin()`, pieces are handed
 * out in order, and `end()` hides the ones that were not handed out. Making a
 * piece costs more than keeping one, so pieces are kept for the next drawing,
 * until many drawings in a row used far fewer than are held (a big program
 * that was replaced by a small one), when the extra ones are destroyed.
 */
abstract class Pool<P> {
  /** Every piece made so far, in the order that they are handed out. */
  protected pieces: P[] = [];
  /** How many pieces have been handed out since `begin()`. */
  protected used = 0;
  /**
   * How many things were drawn since `begin()`, which sets the order that they
   * are drawn in
   */
  protected order = 0;
  /** How many drawings in a row held far more pieces than they used. */
  private oversized = 0;

  constructor(protected readonly layer: Layer) {
    layer.container.sortableChildren = true;
  }

  /** Make a new piece, hidden, and put it in the layer. */
  protected abstract make(): P;

  /** Hide a piece. */
  protected abstract hide(piece: P): void;

  /** Take a piece out of the layer and release what it holds. */
  protected abstract destroy(piece: P): void;

  /** Start a drawing: every piece is available again. */
  begin() {
    this.used = 0;
    this.order = 0;
  }

  /** The next piece to draw on: one that is already made, or a new one */
  protected take(): P {
    return (this.pieces[this.used++] ??= this.make());
  }

  /**
   * Hide every piece that was not drawn since `begin()`, and say that the layer
   * changed
   */
  end() {
    for (let i = this.used; i < this.pieces.length; i++) this.hide(this.pieces[i]);
    this.trim();
    this.layer.changed();
  }

  /**
   * Let the idle pieces go, when the drawings have used far fewer than are
   * held for long enough.
   */
  private trim() {
    const keep = this.used + SPARE_PIECES;
    this.oversized = this.pieces.length > 2 * keep ? this.oversized + 1 : 0;
    if (this.oversized < DRAWINGS_BEFORE_TRIM) return;
    for (const piece of this.pieces.splice(keep)) this.destroy(piece);
    this.oversized = 0;
  }
}

/**
 * The masks that cut things off at a clip rectangle: one for each rectangle
 * that is clipped to in a drawing, shared by everything clipped to it
 */
class Masks {
  /** Every mask made so far, in the order that they are handed out. */
  private masks: Graphics[] = [];
  /** How many masks have been handed out since `begin()`. */
  private used = 0;
  /** The masks handed out since `begin()`, by the rectangle they cut at. */
  private readonly byRect = new Map<string, Graphics>();

  /** Make masks inside this layer. */
  constructor(private readonly layer: Layer) {}

  /**
   * The mask for a rectangle (in pixels): the one already handed out for it in
   * this drawing, or else a new one, or one made before
   */
  take(x: number, y: number, w: number, h: number): Graphics {
    const key = `${x},${y},${w},${h}`;
    const shared = this.byRect.get(key);
    if (shared) return shared;
    if (this.used === this.masks.length) {
      const g = new Graphics();
      this.layer.container.addChild(g);
      this.masks.push(g);
    }
    const g = this.masks[this.used++];
    g.visible = true;
    g.clear().rect(x, y, w, h).fill();
    this.byRect.set(key, g);
    return g;
  }

  /** Start a drawing: the masks can be used again */
  begin() {
    this.used = 0;
    this.byRect.clear();
  }

  /**
   * Hide the masks that were not used, and make sure that none of them is drawn
   * as a shape. When a piece lets go of a mask, the graphics library makes the
   * mask drawable again, and a mask is shared by several pieces, so one letting
   * go would show it as a white rectangle. Saying again, once everything has
   * been drawn, that a mask is only a mask puts that right. Masks that are far
   * more than the drawings use are destroyed, the way that a pool's pieces are.
   */
  end() {
    for (let i = this.used; i < this.masks.length; i++) this.masks[i].visible = false;
    if (this.masks.length > 2 * (this.used + SPARE_PIECES)) {
      for (const g of this.masks.splice(this.used + SPARE_PIECES)) g.destroy();
    }
    for (const g of this.masks) {
      g.includeInBuild = false;
      g.measurable = false;
    }
  }
}

/**
 * A screen that is redrawn whenever anything changes needs a pool: `begin()`,
 * then `draw()` for each thing to show, then `end()`, which hides the pieces
 * that were not needed this time. A box and its text are two display objects,
 * and a thing that is only partly inside its clip rectangle gets a mask (what
 * is wholly inside needs none, and what is wholly outside is not drawn).
 */
export class PiecePool extends Pool<BoxPiece> {
  /** The masks that cut off boxes and text that cross their clip rectangle. */
  private readonly masks: Masks;

  /**
   * Make a pool.
   *
   * @param layer Where its pieces are shown.
   * @param textColor The color of the words of a box that does not say.
   */
  constructor(
    layer: Layer,
    private readonly textColor: string,
  ) {
    super(layer);
    this.masks = new Masks(layer);
  }

  /** A new box with a text object on it, hidden until it is first drawn. */
  protected make(): BoxPiece {
    const box = new Graphics();
    const text = new Text({ text: "", style: { fontFamily: FONT, fontSize: 20, fill: this.textColor } });
    text.anchor.set(0.5, 0.5);
    box.visible = false;
    text.visible = false;
    this.layer.container.addChild(box, text);
    return { box, text, label: "", color: this.textColor, pixels: 20 };
  }

  /** Hide a box and its text. */
  protected hide(piece: BoxPiece) {
    piece.box.visible = false;
    piece.text.visible = false;
    // a mask that is destroyed while a hidden piece still has it would be a mask that is gone when the piece is shown
    piece.box.mask = null;
    piece.text.mask = null;
  }

  /** Destroy a box and its text. */
  protected destroy(piece: BoxPiece) {
    piece.box.mask = null;
    piece.text.mask = null;
    piece.box.destroy();
    piece.text.destroy({ style: true });
  }

  /** Start a drawing */
  override begin() {
    super.begin();
    this.masks.begin();
  }

  /** Hide what was not drawn this time */
  override end() {
    super.end();
    this.masks.end();
  }

  /** Show one box with text, where and how `look` says */
  draw(look: Look) {
    const piece = this.take();
    const { box, text } = piece;
    const ppm = this.layer.pixelsPerMeter();
    const x = look.x * ppm, y = look.y * ppm, w = look.w * ppm, h = look.h * ppm;

    box.clear();
    const hasBox = look.fill !== undefined || look.line !== undefined || look.icon !== undefined;
    if (hasBox) {
      if (look.fill !== undefined || look.line !== undefined) {
        box.roundRect(x, y, w, h, (look.radius ?? Math.min(0.1, look.h / 2)) * ppm);
        if (look.fill) box.fill(splitColor(look.fill));
        if (look.line) box.stroke({ ...splitColor(look.line), width: linePixels(look.lineWidth ?? 0.02, ppm) });
      }
      if (look.icon) drawIcon(box, look.icon.kind, { x, y, w, h }, look.icon.color, linePixels(look.icon.width ?? 0.035, ppm));
    }
    box.visible = hasBox;
    box.zIndex = (look.boxZ ?? 0) * PER_LEVEL + this.order++;

    const label = look.text ?? "";
    text.visible = label !== "";
    if (label !== "") {
      const color = look.textColor ?? this.textColor;
      const pixels = fontPixels(look.textSize ?? 20, ppm);
      // changing the text or its style makes the text again, so it is only done when it differs
      if (label !== piece.label) {
        text.text = label;
        piece.label = label;
      }
      if (color !== piece.color || pixels !== piece.pixels) {
        text.style.fill = color;
        text.style.fontSize = pixels;
        piece.color = color;
        piece.pixels = pixels;
      }
      text.position.set(x + w / 2, y + h / 2);
      text.zIndex = (look.textZ ?? 2) * PER_LEVEL + PIECES_FRONT + this.order++;
    }

    box.mask = null;
    text.mask = null;
    if (look.clip) this.clipTo(look.clip, ppm, hasBox ? box : undefined, label !== "" ? text : undefined, x, y, w, h);
  }

  /**
   * Cut a box and its text off at a rectangle: drawn whole, not at all, or
   * through a mask, as they sit with respect to it
   */
  private clipTo(clip: { x: number; y: number; w: number; h: number }, ppm: number, box: Graphics | undefined, text: Text | undefined, x: number, y: number, w: number, h: number) {
    const room = boundsOf({ x: clip.x * ppm, y: clip.y * ppm, w: clip.w * ppm, h: clip.h * ppm });
    let mask: Graphics | undefined;
    const apply = (target: Graphics | Text, b: ReturnType<typeof boundsOf>) => {
      const where = placement(b, room);
      if (where === Placement.Outside) target.visible = false;
      else if (where === Placement.Crossing) target.mask = mask ??= this.masks.take(room.minX, room.minY, room.maxX - room.minX, room.maxY - room.minY);
    };
    if (box) apply(box, boundsOf({ x, y, w, h }));
    if (text) {
      const tw = text.width, th = text.height;
      apply(text, boundsOf({ x: x + w / 2 - tw / 2, y: y + h / 2 - th / 2, w: tw, h: th }));
    }
  }
}

/**
 * How to draw one filled shape with any outline, concave ones included.
 * Everything is in meters.
 */
export interface ShapeLook {
  /**
   * The corners of the outline, in order, in meters. The last joins the first.
   */
  points: { x: number; y: number }[];
  /** The color the shape is filled with. With none, it is not filled. */
  fill?: string;
  /** The color of the outline. With none, there is no outline. */
  line?: string;
  /** How wide the outline is, in meters (default 0.02). */
  lineWidth?: number;
  /** How far forward the shape is drawn (default 0). */
  z?: ZIndex;
  /**
   * When given, only the part of the shape inside this rectangle (in meters) is
   * drawn
   */
  clip?: { x: number; y: number; w: number; h: number };
}

/**
 * Like PiecePool, but its pieces are polygons, so one block can be drawn as one
 * shape (a C-shaped block has a notch, which is not a rectangle). The graphics
 * library fills a concave polygon.
 */
export class ShapePool extends Pool<Graphics> {
  /** The masks that cut off shapes that cross their clip rectangle. */
  private readonly masks: Masks;

  /**
   * Make a pool.
   *
   * @param layer Where its shapes are shown.
   */
  constructor(layer: Layer) {
    super(layer);
    this.masks = new Masks(layer);
  }

  /** A new polygon, hidden until it is first drawn. */
  protected make(): Graphics {
    const g = new Graphics();
    g.visible = false;
    this.layer.container.addChild(g);
    return g;
  }

  /** Hide a polygon. */
  protected hide(piece: Graphics) {
    piece.visible = false;
    piece.mask = null;
  }

  /** Destroy a polygon. */
  protected destroy(piece: Graphics) {
    piece.mask = null;
    piece.destroy();
  }

  /** Start a drawing */
  override begin() {
    super.begin();
    this.masks.begin();
  }

  /** Hide what was not drawn this time */
  override end() {
    super.end();
    this.masks.end();
  }

  /** Show one filled shape, where and how `look` says. */
  draw(look: ShapeLook) {
    const g = this.take();
    const ppm = this.layer.pixelsPerMeter();
    g.clear();
    g.poly(look.points.flatMap((p) => [p.x * ppm, p.y * ppm]), true);
    if (look.fill) g.fill(splitColor(look.fill));
    if (look.line) g.stroke({ ...splitColor(look.line), width: linePixels(look.lineWidth ?? 0.02, ppm) });
    g.visible = true;
    g.zIndex = (look.z ?? 0) * PER_LEVEL + this.order++;
    g.mask = null;
    if (!look.clip) return;
    const room = boundsOf({ x: look.clip.x * ppm, y: look.clip.y * ppm, w: look.clip.w * ppm, h: look.clip.h * ppm });
    const xs = look.points.map((p) => p.x * ppm), ys = look.points.map((p) => p.y * ppm);
    const where = placement({ minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }, room);
    if (where === Placement.Outside) g.visible = false;
    else if (where === Placement.Crossing) g.mask = this.masks.take(room.minX, room.minY, room.maxX - room.minX, room.maxY - room.minY);
  }
}

/**
 * The pools of display objects that draw the workspace and the HUD. The objects
 * are reused from one drawing to the next.
 */
export interface Pools {
  /** Boxes and text in the workspace */
  world: PiecePool;
  /**
   * Blocks that hold others are drawn as one polygon each (the workspace's pool
   * of them)
   */
  worldShapes: ShapePool;
  /** Boxes and text over everything: the blocks being carried, and the trash */
  hud: PiecePool;
  /** The same polygons, on the HUD */
  hudShapes: ShapePool;
}
