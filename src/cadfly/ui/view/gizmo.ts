import * as THREE from "three";
import { el } from "blockspression/src/ui/dom";
import { VIEW_DIRS, ViewName, type Viewer } from "./viewer";

/**
 * The axis widget in the corner of the 3D view: six dots, one for each end of
 * each axis, that turn with the camera. It only reads the camera and asks the
 * `Viewer` it is given to change view.
 */

/**
 * The three axes. The name is also the name of the style class that gives a
 * dot its color.
 */
enum Axis {
  /** Left and right */
  X = "x",
  /** Front and back */
  Y = "y",
  /** Down and up */
  Z = "z",
}

/** How each dot looks: the view it looks along, and its letter and axis */
const AXES: { view: ViewName; label: string; axis: Axis }[] = [
  { view: ViewName.Right, label: "X", axis: Axis.X },
  { view: ViewName.Left, label: "", axis: Axis.X },
  { view: ViewName.Back, label: "Y", axis: Axis.Y },
  { view: ViewName.Front, label: "", axis: Axis.Y },
  { view: ViewName.Top, label: "Z", axis: Axis.Z },
  { view: ViewName.Bottom, label: "", axis: Axis.Z },
];

/** The widget is this many pixels wide and tall */
const WIDGET_PX = 130;
/** How far the dots' centers are kept from the widget's edge, in pixels */
const EDGE_MARGIN_PX = 24;
/** A dot's diameter in pixels, for a mouse and for a finger (the size a finger can hit) */
const DOT_PX = { mouse: 28, touch: 44 };
/** A negative end's dot is this much the size of a positive end's, for a mouse and for a finger (which needs it bigger to hit) */
const NEGATIVE_DOT_SCALE = { mouse: 0.65, touch: 0.85 };

/**
 * Add the axis widget to a viewer: a small set of dots that turns with the
 * camera. Tap a dot to look along that axis: X, Y and Z are the positive ends;
 * the plain dots are the negative ends.
 *
 * @param viewer The viewer to add it to and to change the view of.
 * @param options Where the widget sits in the viewer's element: distances from
 *                its top and right edges, as CSS lengths (default 8px each).
 * @returns A function that removes the widget.
 */
export function createGizmo(viewer: Viewer, options: { top?: string; right?: string } = {}): () => void {
  const root = el("div");
  // only where it sits is set here: the dots' colors come from the style sheet
  root.style.cssText = `position:absolute;top:${options.top ?? "8px"};right:${options.right ?? "8px"};width:${WIDGET_PX}px;height:${WIDGET_PX}px;z-index:6`;
  const touch = matchMedia("(pointer: coarse)").matches;
  const dot = touch ? DOT_PX.touch : DOT_PX.mouse;
  const negativeScale = touch ? NEGATIVE_DOT_SCALE.touch : NEGATIVE_DOT_SCALE.mouse;
  const dots = AXES.map((a) => {
    const b = el("button", "", a.label);
    b.className = `axis-dot ${a.axis}`;
    b.title = b.ariaLabel = `look from the ${a.view}`;
    // Tapping a dot looks along that axis.
    b.onclick = () => viewer.setView(a.view);
    root.appendChild(b);
    return b;
  });
  viewer.element.appendChild(root);

  // where the dots turn around, and how far out they go (fixed: the widget has
  // a fixed size)
  const center = WIDGET_PX / 2;
  const radius = center - EDGE_MARGIN_PX;
  const inverse = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const stop = viewer.addFrameHook(() => {
    inverse.copy(viewer.camera.quaternion).invert();
    AXES.forEach((a, i) => {
      v.set(...VIEW_DIRS[a.view]).applyQuaternion(inverse); // camera space: x right, y up, z toward the viewer
      const d = dots[i];
      const px = (a.label ? dot : dot * negativeScale) * (0.85 + 0.15 * v.z);
      d.style.width = d.style.height = `${px}px`;
      d.style.left = `${center + v.x * radius - px / 2}px`;
      d.style.top = `${center - v.y * radius - px / 2}px`;
      d.style.zIndex = String(Math.round(v.z * 10) + 10);
      d.style.opacity = v.z < -0.2 ? "0.6" : "1";
    });
  });
  return () => {
    stop();
    root.remove();
  };
}
