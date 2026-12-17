/**
 * Draws shapes as a small picture with no graphics card: an orthographic view
 * from the front, right and above, flat shading, and a transparent
 * background. The picture is drawn at twice its size and shrunk, to smooth the
 * edges, and written as a PNG.
 */
import { crc32, deflateSync } from "node:zlib";
import type { MeshData } from "../../src/cadfly/geometry/kernel";

/** One shape to draw */
export interface Part {
  /** The shape's triangles */
  mesh: MeshData;
}

/** The width of a picture in pixels */
export const WIDTH = 192;
/** The height of a picture in pixels */
export const HEIGHT = 144;
/** How many times larger the picture is drawn before it is shrunk */
const SCALE = 2;
/** The colors that shapes are drawn in, one after another */
const COLORS: readonly (readonly [number, number, number])[] = [
  [96, 150, 214],
  [224, 142, 74],
  [112, 180, 120],
  [200, 108, 140],
  [150, 130, 206],
  [190, 176, 90],
];
/** Where the eye is, seen from the middle of the shape (not a unit vector) */
const EYE = [1, -1.3, 0.9] as const;
/** Where the light comes from (not a unit vector) */
const LIGHT = [0.4, -0.8, 1.2] as const;

/** A vector made one unit long. */
function unit(v: readonly number[]): number[] {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
}

/** The cross product of two vectors. */
function cross(a: readonly number[], b: readonly number[]): number[] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** The dot product of two vectors. */
function dot(a: readonly number[], b: readonly number[]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Draws the parts and returns the picture as the bytes of a PNG file. */
export function drawPicture(parts: readonly Part[]): Uint8Array {
  const toEye = unit(EYE);
  const right = unit(cross([0, 0, 1], toEye));
  const up = cross(toEye, right);
  const light = unit(LIGHT);
  const w = WIDTH * SCALE;
  const h = HEIGHT * SCALE;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const { mesh } of parts) {
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const p = [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]];
      const x = dot(p, right);
      const y = dot(p, up);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  const fit = 0.9 * Math.min(w / (maxX - minX || 1), h / (maxY - minY || 1));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const depth = new Float32Array(w * h).fill(-Infinity);
  const color = new Uint8Array(w * h * 3);
  parts.forEach(({ mesh }, index) => {
    const base = COLORS[index % COLORS.length];
    const pos = mesh.positions;
    const sx = new Float64Array(3);
    const sy = new Float64Array(3);
    const sz = new Float64Array(3);
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const pts: number[][] = [];
      for (let k = 0; k < 3; k++) {
        const i = mesh.indices[t + k] * 3;
        const p = [pos[i], pos[i + 1], pos[i + 2]];
        pts.push(p);
        sx[k] = w / 2 + (dot(p, right) - cx) * fit;
        sy[k] = h / 2 - (dot(p, up) - cy) * fit;
        sz[k] = dot(p, toEye);
      }
      const n = unit(cross([pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]], [pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]]));
      if (dot(n, toEye) <= 0) continue;
      const shade = 0.45 + 0.55 * Math.max(0, dot(n, light));
      const area = (sx[1] - sx[0]) * (sy[2] - sy[0]) - (sx[2] - sx[0]) * (sy[1] - sy[0]);
      if (Math.abs(area) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(Math.min(sx[0], sx[1], sx[2])));
      const x1 = Math.min(w - 1, Math.ceil(Math.max(sx[0], sx[1], sx[2])));
      const y0 = Math.max(0, Math.floor(Math.min(sy[0], sy[1], sy[2])));
      const y1 = Math.min(h - 1, Math.ceil(Math.max(sy[0], sy[1], sy[2])));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5;
          const py = y + 0.5;
          const a = ((sx[1] - px) * (sy[2] - py) - (sx[2] - px) * (sy[1] - py)) / area;
          const b = ((sx[2] - px) * (sy[0] - py) - (sx[0] - px) * (sy[2] - py)) / area;
          const c = 1 - a - b;
          if (a < 0 || b < 0 || c < 0) continue;
          const z = a * sz[0] + b * sz[1] + c * sz[2];
          const at = y * w + x;
          if (z <= depth[at]) continue;
          depth[at] = z;
          color[at * 3] = base[0] * shade;
          color[at * 3 + 1] = base[1] * shade;
          color[at * 3 + 2] = base[2] * shade;
        }
      }
    }
  });
  const rgba = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let dy = 0; dy < SCALE; dy++) {
        for (let dx = 0; dx < SCALE; dx++) {
          const at = (y * SCALE + dy) * w + x * SCALE + dx;
          if (depth[at] === -Infinity) continue;
          r += color[at * 3];
          g += color[at * 3 + 1];
          b += color[at * 3 + 2];
          n++;
        }
      }
      const out = (y * WIDTH + x) * 4;
      if (n) {
        rgba[out] = r / n;
        rgba[out + 1] = g / n;
        rgba[out + 2] = b / n;
        rgba[out + 3] = (255 * n) / (SCALE * SCALE);
      }
    }
  }
  return encodePng(rgba, WIDTH, HEIGHT);
}

/** One chunk of a PNG file: its length, name, bytes and checksum. */
function chunk(name: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(name, 4, "latin1");
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** Writes RGBA pixels as the bytes of a PNG file. */
function encodePng(rgba: Uint8Array, width: number, height: number): Uint8Array {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    rows.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", new Uint8Array())]);
}
