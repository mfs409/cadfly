/**
 * Builds the page for a web server (`npm run build`): esbuild builds the app
 * the page loads, Vite builds the page, and esbuild then builds the service
 * worker with the list of every file it is to keep. Every name in the folder
 * that results carries a hash of the file's content, except the page and the
 * service worker, which are the two files that a browser asks for by a name
 * it knows. The folder can be put on any web server as it is.
 */
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { build } from "vite";
import { app, bundles, fileList, lib, preparePublic, root, target, viteConfig } from "./bundle.mjs";
import { makePreviews } from "./previews.mjs";
import { versionOf } from "./version.mjs";

/** The folder that is built. */
const out = path.join(root, "dist", "cadfly");

/** Every file under a folder, as paths from it with forward slashes. */
const filesUnder = (folder) =>
  fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"));

// the pictures for the Examples dialog are made again for each build
await makePreviews();
preparePublic();
const built = await Promise.all([lib(true), bundles(true)].map((options) => esbuild.build({ ...options, minify: true })));
const files = fileList(built);
await build({ ...(await viteConfig(files)), logLevel: "warn" });

// the code that is loaded only when it is needed is kept the first time it is used; the license texts are never loaded
const lazy = Object.entries(files)
  .filter(([name]) => name.startsWith("webllm"))
  .map(([, file]) => file);
const precache = filesUnder(out).filter((file) => !lazy.includes(file) && !file.endsWith(".txt"));
const version = versionOf(Object.fromEntries(precache.map((file) => [file, fs.readFileSync(path.join(out, file))])));
await esbuild.build({
  entryPoints: [path.join(app, "offline", "sw.ts")],
  outfile: path.join(out, "sw.js"),
  bundle: true,
  minify: true,
  platform: "browser",
  format: "iife",
  target,
  define: { BUILD: JSON.stringify({ version, precache, lazy }) },
});
console.log(`Built dist/cadfly (version ${version}, ${precache.length} files kept for offline use)`);
