/**
 * Serves the page for working on it (`npm start`): Vite serves the page and
 * reloads the parts that change, and esbuild rebuilds the app and the engine
 * when their code changes (reload the page to get those). The examples' pictures
 * are made when it starts, and are not made again while it runs.
 */
import * as esbuild from "esbuild";
import { createServer } from "vite";
import { bundles, lib, preparePublic, viteConfig } from "./bundle.mjs";
import { makePreviews } from "./previews.mjs";

/**
 * Send an address that has no page (anything under `/cadfly/`) to the page,
 * which is at the root. Otherwise the server answers it with the page itself,
 * and the page then asks for its files at the wrong place and gets the page
 * back for each.
 */
const staleAddress = {
  name: "stale-address",
  configureServer: (vite) =>
    void vite.middlewares.use((req, res, next) => {
      if (!req.url?.startsWith("/cadfly/")) return next();
      res.writeHead(302, { Location: "/" });
      res.end();
    }),
};

// the pictures for the Examples dialog are made again when the server starts
await makePreviews();
preparePublic();
for (const options of [lib(false), bundles(false)]) await (await esbuild.context({ ...options, sourcemap: true })).watch();
const config = await viteConfig();
const server = await createServer({
  ...config,
  plugins: [...config.plugins, staleAddress],
  // only this machine may connect, and a busy port is an error, not a quiet
  // move to another one
  server: { port: Number(process.env.PORT ?? 7000), strictPort: true, host: "localhost" },
});
await server.listen();
server.printUrls();
console.log("Reload the page after changing the app's code. Press ctrl-c to stop.");
