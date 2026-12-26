import fs from "node:fs";
import http from "node:http";
import path from "node:path";
// Serves the built site the way Vercel does: the same rewrites, headers and clean addresses, read from vercel.json.
// Also handy by hand: `npm run build && node tests/flows/server.mjs`, then open http://localhost:4173.

const root = path.resolve(import.meta.dirname, "../.."),
  dist = path.join(root, "dist"),
  rules = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8"
};

/** Turns Vercel's patterns (":slug", ":path*") into regular expressions. */
function pattern(source) {
  const names = [],
    body = source
      .replace(/\/:(\w+)\*/g, (_, n) => (names.push(n), "(?:/(.*))?"))
      .replace(/:(\w+)/g, (_, n) => (names.push(n), "([^/]+)"));
  return { re: new RegExp(`^${body}$`), names };
}
const rewrites = rules.rewrites.map(r => ({ ...r, ...pattern(r.source) })),
  headers = rules.headers.map(h => ({ ...h, ...pattern(h.source) }));

function file(pathname) {
  const clean = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, "");
  for (const name of [clean === "/" ? "/index.html" : clean, clean + ".html"]) {
    const full = path.join(dist, name);
    if (full.startsWith(dist) && fs.existsSync(full) && fs.statSync(full).isFile()) return full;
  }
  return null;
}
function rewrite(pathname) {
  for (const r of rewrites) {
    const m = r.re.exec(pathname);
    if (!m) continue;
    return r.names.reduce(
      (to, n, i) => to.replace(`:${n}*`, m[i + 1] || "").replace(`:${n}`, m[i + 1] || ""),
      r.destination
    );
  }
  return null;
}

export async function startServer({ port = 0, serve } = {}) {
  const handler = serve || (await import("../../lib/node/http.js")).serve;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    for (const h of headers)
      if (h.re.test(url.pathname)) for (const { key, value } of h.headers) res.setHeader(key, value);
    let found = url.pathname.startsWith("/api/") ? null : file(url.pathname);
    if (!found) {
      const to = rewrite(url.pathname);
      if (to?.startsWith("/api/")) {
        const target = new URL(to, "http://x");
        for (const [k, v] of url.searchParams) target.searchParams.append(k, v);
        req.url = target.pathname + target.search;
        return handler(req, res);
      }
      if (to) found = file(new URL(to, "http://x").pathname);
    }
    const status = found ? 200 : 404;
    found ||= path.join(dist, "404.html");
    res.writeHead(status, { "Content-Type": TYPES[path.extname(found)] || "application/octet-stream" });
    fs.createReadStream(found).pipe(res);
  });
  await new Promise(done => server.listen(port, "127.0.0.1", done));
  return {
    server,
    base: `http://127.0.0.1:${server.address().port}`,
    stop: () => new Promise(done => server.close(done))
  };
}

if (process.argv[1] === import.meta.filename) {
  const { base } = await startServer({ port: Number(process.env.PORT) || 4173 });
  console.log(`Agamani is running at ${base}`);
}
