import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { NAME, POT, potShape } from "./web/src/shared/mark.js";

const APPS = ["index", "restaurant", "rider", "admin"],
  PAGES = ["terms", "privacy", "refunds", "credits", "delete-account", "404"];
const page = name => fileURLToPath(new URL(`./web/${name}.html`, import.meta.url));

/** Runs the real API inside `npm run dev`, so one command starts everything. Without DATABASE_URL it uses memory. */
const localApi = {
  name: "local-api",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const url = req.url.split("?")[0];
      if (url.startsWith("/api/"))
        return (
          await server.ssrLoadModule("/@fs" + fileURLToPath(new URL("./lib/node/http.js", import.meta.url)))
        ).serve(req, res);
      const app = /^\/(restaurant|rider|admin)(\/|$)/.exec(url);
      if (app && !url.includes(".")) req.url = `/${app[1]}.html`;
      else if (PAGES.includes(url.slice(1))) req.url = `${url}.html`;
      next();
    });
  }
};

/** Writes the site's own address into the pages, so shared links show the right picture on any domain, and draws the opening screens. */
const SITE = process.env.SITE_HOST || process.env.VERCEL_PROJECT_PRODUCTION_URL || "agamani.in";
const siteAddress = {
  name: "site-address",
  transformIndexHtml: html =>
    html
      .replaceAll("https://agamani.in", `https://${SITE}`)
      .replace("%POT_BOX%", POT.box)
      .replace("%POT%", potShape({ tyre: true }))
      .replace("%POT_RED%", potShape({ fill: "#c8102e" }))
      .replace("%NAME_BOX%", NAME.box)
      .replace("%NAME%", NAME.path),
  generateBundle() {
    const source = `User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /t/\nAllow: /\n\nSitemap: https://${SITE}/sitemap.xml\n`;
    this.emitFile({ type: "asset", fileName: "robots.txt", source });
  }
};

export default defineConfig({
  root: "web",
  plugins: [react(), localApi, siteAddress],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 1200,
    rollupOptions: { input: Object.fromEntries([...APPS, ...PAGES].map(n => [n, page(n)])) }
  }
});
