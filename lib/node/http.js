import { Readable } from "node:stream";
import { handle, runAfter } from "../app/router.js";
import { ensureStart } from "../app/samples.js";
import { fillShell } from "../app/pages.js";
import { databaseUrl, postgresStore } from "../store/postgres.js";
import { memoryStore } from "../store/memory.js";
import { nodeEnv, nodeIo } from "./io.js";
// Joins the router to the web: a standard Request comes in, a standard Response goes out.
// Vercel calls respond() directly. `npm run dev` and the tests reach the same code through serve().

const BIG = 2_200_000,
  SMALL = 200_000,
  WITH_PICTURE = ["/photo", "/vault", "/ride/duty-photo"];
const JSON_TYPE = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  HTML_TYPE = "text/html; charset=utf-8";

const hostOf = headers => headers["x-forwarded-host"] || headers.host || "";
const parseCookies = text =>
  Object.fromEntries(
    String(text || "")
      .split(";")
      .map(part => part.trim().split("="))
      .filter(part => part.length === 2 && part[0])
  );
/** Browsers say where a request came from. Anything that changes data has to come from our own pages. */
export function fromUs(headers) {
  const site = headers["sec-fetch-site"];
  if (site) return site === "same-origin" || site === "none";
  if (!headers.origin) return true; // not a browser: no cookies to misuse
  try {
    return new URL(headers.origin).host === hostOf(headers);
  } catch {
    return false;
  }
}

class TooBig extends Error {}
/** The body exactly as it was sent: payment webhooks are signed over these bytes. */
async function readBody(request, max) {
  const parts = [];
  let size = 0;
  for await (const chunk of request.body || []) {
    size += chunk.length;
    if (size > max) throw new TooBig();
    parts.push(chunk);
  }
  return Buffer.concat(parts).toString("utf8");
}

/** On Vercel the site stays a demo until there is a database for the orders and a password for the owner. */
function stillDemo(path, env = process.env) {
  if (!env.VERCEL) return false;
  if (!databaseUrl(env)) return true;
  return !env.ADMIN_PASSWORD && path !== "/health"; // the database can be checked before the site opens
}
let started = null;
/** Opens the database once per server. Without a database address it runs in memory, which is only for trying things out locally. */
export function start(env = process.env) {
  return (started ||= (async () => {
    const url = databaseUrl(env);
    const db = url ? await postgresStore(url) : memoryStore();
    await ensureStart(db, Date.now());
    return { db, io: nodeIo(db, env), env: nodeEnv(env) };
  })().catch(e => {
    started = null;
    throw e;
  }));
}

let shell = { html: "", at: 0 };
/** The customer app's own page, fetched from the site itself and kept for five minutes. */
async function appShell(host) {
  if (shell.html && Date.now() - shell.at < 5 * 60e3) return shell.html;
  const proto = /^(localhost|127\.)/.test(host) ? "http" : "https";
  const r = await fetch(`${proto}://${host}/`, { signal: AbortSignal.timeout(4000) }).catch(() => null),
    html = r?.ok ? await r.text() : "";
  if (html.includes("<!--start-->")) shell = { html, at: Date.now() };
  return shell.html;
}

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: JSON_TYPE });
const home = () => new Response(null, { status: 302, headers: { Location: "/" } });
/** The customer app with a restaurant's title, photo and menu written into it, or plain when page is null. */
async function pageResponse(host, page) {
  const base = await appShell(host);
  if (!base) return home();
  return new Response(page ? fillShell(base, page) : base, {
    headers: { "Content-Type": HTML_TYPE, "Cache-Control": page?.cache || "public, max-age=0, s-maxage=60" }
  });
}
const fileResponse = file =>
  new Response(file.base64 ? Buffer.from(file.base64, "base64") : file.body, {
    headers: {
      "Content-Type": file.type,
      "Cache-Control": file.cache || "no-store",
      "X-Content-Type-Options": "nosniff",
      ...(file.name ? { "Content-Disposition": `attachment; filename="${file.name}"` } : {})
    }
  });

/** Keeps the server alive for the jobs left after the answer, on hosts that allow it; otherwise finishes them first. */
function later(jobs) {
  if (!jobs.length) return null;
  const wait = globalThis[Symbol.for("@vercel/request-context")]?.get?.()?.waitUntil;
  if (!wait) return runAfter(jobs);
  wait(runAfter(jobs));
  return null;
}
/** vercel.json passes the address on as ?__path=…; locally it is still in the URL. */
function addressOf(url) {
  const passed = url.searchParams.get("__path");
  url.searchParams.delete("__path");
  return (passed ? "/" + passed : url.pathname.replace(/^\/api(\/index)?/, "")) || "/";
}

/** Answers one request. `ip` is only needed where no proxy adds x-real-ip. */
export async function respond(request, { ip = "" } = {}) {
  const url = new URL(request.url),
    path = addressOf(url),
    headers = Object.fromEntries(request.headers),
    host = hostOf(headers) || url.host;
  try {
    if (stillDemo(path))
      return path.startsWith("/page/r/")
        ? await pageResponse(host, null) // the demo in the browser knows this restaurant
        : json(503, { error: "This site hasn't been set up yet.", code: "not_set_up" });
    const writes = !["GET", "HEAD"].includes(request.method);
    if (writes && path !== "/pay/hook" && !fromUs(headers))
      return json(403, { error: "That request didn't come from Agamani.", code: "origin" });
    const raw = writes ? await readBody(request, WITH_PICTURE.includes(path) ? BIG : SMALL) : "";
    let body = {};
    if (raw)
      try {
        body = JSON.parse(raw);
      } catch {
        return json(400, { error: "That request couldn't be read.", code: "bad_json" });
      }
    const out = await handle({
      ...(await start()),
      req: {
        method: request.method === "HEAD" ? "GET" : request.method,
        path,
        query: Object.fromEntries(url.searchParams),
        body,
        raw,
        headers,
        cookies: parseCookies(headers.cookie),
        host,
        ip: String(headers["x-real-ip"] || headers["x-forwarded-for"] || ip)
          .split(",")[0]
          .trim(),
        ua: headers["user-agent"] || ""
      }
    });
    await later(out.after);
    if (path.startsWith("/page/") && out.status === 404) return home();
    const answer = out.go
      ? new Response(null, { status: 303, headers: { Location: out.go, "Cache-Control": "no-store" } })
      : out.page
        ? await pageResponse(host, out.page)
        : out.file
          ? fileResponse(out.file)
          : json(out.status, out.body);
    const secure = process.env.VERCEL || headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
    for (const k of out.cookies)
      answer.headers.append(
        "Set-Cookie",
        `${k.name}=${k.value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(k.maxAge)}${secure}`
      );
    return answer;
  } catch (e) {
    if (e instanceof TooBig) return json(413, { error: "That's too large to send.", code: "too_big" });
    console.error("serve", e);
    return json(500, { error: "Something went wrong on our side. Please try again.", code: "server" });
  }
}

/** The same thing for a plain Node server. */
export async function serve(req, res) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers))
    for (const v of [value].flat()) headers.append(name, v);
  const hasBody = !["GET", "HEAD"].includes(req.method),
    request = new Request(new URL(req.url, `http://${req.headers.host || "localhost"}`), {
      method: req.method,
      headers,
      ...(hasBody ? { body: Readable.toWeb(req), duplex: "half" } : {})
    });
  const answer = await respond(request, { ip: req.socket?.remoteAddress });
  res.statusCode = answer.status;
  for (const [name, value] of answer.headers) res.appendHeader(name, value);
  res.end(Buffer.from(await answer.arrayBuffer()));
}
