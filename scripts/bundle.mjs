/**
 * What serving and building the page have in common. The page is made of page
 * elements and built by Vite. esbuild builds what the page loads next to it:
 * the app, the engine and the language-model code. esbuild's output goes in a
 * folder that Vite serves as it is and copies into the built folder.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The folder that holds the project (the parent of the folder this is in) */
export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The folder that holds the app, its page and its assets */
export const app = path.join(root, "src", "cadfly");

/** The folder that holds the page and its parts */
const web = path.join(app, "web");

/** Where esbuild puts what the page loads (not kept in the repository) */
const publicDir = path.join(web, "public");

/**
 * The oldest language level that the page's code is written out for. Vite and
 * esbuild both use it, so that the page and what it loads run in the same
 * browsers.
 */
export const target = "es2022";

/**
 * What the builds of the app and of the workers have in common: bundled for the
 * browser, into the folder that the page is served from. A built folder has
 * names that carry a hash of their content, so that a file that changes has a
 * new name and a browser can never pair an old file with a new page. The
 * working server keeps the plain names.
 *
 * @param hashed Put a hash of the content in every name.
 */
const shared = (hashed) => ({
  bundle: true,
  platform: "browser",
  // the linked block editor and the app share one copy of pixi.js
  alias: { "pixi.js": path.join(root, "node_modules", "pixi.js") },
  target,
  outdir: publicDir,
  metafile: true,
  entryNames: hashed ? "[name]-[hash]" : "[name]",
  // the engine imports a .wasm file and the fonts: each is copied next to the
  // bundle, and the code gets its address (relative to where the code runs)
  loader: { ".wasm": "file", ".ttf": "file" },
  // some libraries mention Node's built-in modules in code that only runs
  // under Node
  external: ["node:*"],
  assetNames: hashed ? "[name]-[hash]" : "[name]",
});

/**
 * The app for the page: a module that the page loads and asks to start.
 *
 * @param hashed Put a hash of the content in every name.
 */
export const lib = (hashed) => ({ ...shared(hashed), format: "esm", entryPoints: [path.join(web, "lib.ts")] });

/**
 * The workers and the code the page loads when it needs it: every
 * `*.bundle.ts`, each a script of its own.
 *
 * @param hashed Put a hash of the content in every name.
 */
export const bundles = (hashed) => ({
  ...shared(hashed),
  entryPoints: fs
    .readdirSync(app)
    .filter((f) => f.endsWith(".bundle.ts"))
    .map((f) => path.join(app, f)),
});

/**
 * Which file each of the entries was built into, by the name the code uses for
 * it (`lib.js`, `engine.bundle.js`): the content of the page's file list.
 *
 * @param results What the builds returned (they were made with a metafile).
 */
export function fileList(results) {
  const files = {};
  for (const { metafile } of results) {
    for (const [output, info] of Object.entries(metafile.outputs)) {
      if (!info.entryPoint) continue;
      const logical = path.basename(info.entryPoint).replace(/\.ts$/, ".js");
      files[logical] = path.relative(publicDir, path.join(root, output)).split(path.sep).join("/");
    }
  }
  return files;
}

/**
 * Make the folder that esbuild builds into, with the fonts' license texts in
 * it (the fonts themselves are built in, with the code that uses them), the guide's picture and the
 * pictures of the examples, when they have been made.
 */
export function preparePublic() {
  fs.rmSync(publicDir, { recursive: true, force: true });
  fs.mkdirSync(publicDir, { recursive: true });
  fs.cpSync(path.join(app, "assets"), path.join(publicDir, "assets"), {
    recursive: true,
    filter: (f) => fs.statSync(f).isDirectory() || f.endsWith(".txt") || f.endsWith(".png"),
  });
  // the examples' pictures, if a build or `npm run previews` has made them
  const previews = path.join(root, "local", "previews");
  if (fs.existsSync(previews)) fs.cpSync(previews, path.join(publicDir, "previews"), { recursive: true });
}

/**
 * A Vite plugin that puts the file list in the page, as data that the page's
 * code reads, so that the page and the code it loads always agree on names.
 *
 * @param files The file list, by the name the code uses for each file.
 */
const fileListPlugin = (files) => ({
  name: "cadfly-file-list",
  transformIndexHtml: () => [
    {
      tag: "script",
      attrs: { type: "application/json", id: "cadfly-files" },
      children: JSON.stringify(files),
      injectTo: "head-prepend",
    },
  ],
});

/**
 * A Vite plugin that makes the install manifest for a built page: its icons
 * are named by a hash of their content, like every other file, and so the
 * manifest (which is also named by a hash) is made here, with the names the
 * icons have. The page links to it. The working server has no manifest.
 */
const manifestPlugin = () => {
  /** The folder the manifest and its icons are in */
  const icons = path.join(web, "icons");
  /** The link to the manifest, once it has been made */
  let link;
  return {
    name: "cadfly-manifest",
    buildStart() {
      const manifest = JSON.parse(fs.readFileSync(path.join(icons, "manifest.json"), "utf8"));
      // an icon's name is known as soon as it is given, and the manifest is
      // in the same folder, so each is named without the folder
      const named = (source) => path.basename(this.getFileName(this.emitFile({ type: "asset", name: source, source: fs.readFileSync(path.join(icons, source)) })));
      manifest.icons = manifest.icons.map((icon) => ({ ...icon, src: named(icon.src) }));
      const file = this.getFileName(this.emitFile({ type: "asset", name: "manifest.webmanifest", source: JSON.stringify(manifest, null, 2) }));
      link = `./${file}`;
    },
    transformIndexHtml: () => [{ tag: "link", attrs: { rel: "manifest", href: link }, injectTo: "head" }],
  };
};

/**
 * The Vite settings: the page is the one in the web folder, and everything is
 * addressed relative to it, so the built folder works on any web server, at any
 * depth.
 *
 * @param files The file list to put in the page, for a built folder. The
 *              working server has none, and the code then uses plain names.
 */
export const viteConfig = async (files) => {
  const { default: vue } = await import("@vitejs/plugin-vue");
  return {
    root: web,
    base: "./",
    plugins: [vue(), ...(files ? [fileListPlugin(files), manifestPlugin()] : [])],
    publicDir,
    build: { outDir: path.join(root, "dist", "cadfly"), emptyOutDir: true, target, assetsDir: "web" },
  };
};
