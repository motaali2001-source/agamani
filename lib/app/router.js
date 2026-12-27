import { AREAS, canDo } from "../core/access.js";
import { Refuse } from "../core/util.js";
import { loadSettings, whoIs } from "./base.js";
import { authRoutes } from "./auth.js";
import { customerRoutes } from "./customer.js";
import { restaurantRoutes } from "./restaurant/index.js";
import { riderRoutes } from "./rider/index.js";
import { adminRoutes } from "./admin/index.js";
import { commonRoutes } from "./common.js";
// Turns { method, path, query, body, cookies } into an answer. It knows nothing about Vercel, Node or the browser,
// so the live server, the tests and the in-browser demo all run exactly this code.

const table = Object.entries({
  ...commonRoutes,
  ...authRoutes,
  ...customerRoutes,
  ...restaurantRoutes,
  ...riderRoutes,
  ...adminRoutes
}).map(([key, value]) => {
  const [method, path] = key.split(" ");
  return {
    method,
    parts: path.split("/").slice(1),
    who: value.who || "",
    need: value.need || "",
    run: value.run || value
  };
});
function find(method, path) {
  const parts = path.replace(/\/+$/, "").split("/").slice(1);
  let seen = false;
  for (const r of table) {
    if (r.parts.length !== parts.length) continue;
    const params = {};
    if (
      !r.parts.every((p, i) =>
        p[0] === ":" ? ((params[p.slice(1)] = safeDecode(parts[i])), parts[i] !== "") : p === parts[i]
      )
    )
      continue;
    if (r.method === method) return { route: r, params };
    seen = true;
  }
  return { seen };
}
/** Signed in, but is this part theirs to open? A route's `need` is an area of the panel, or a duty in a restaurant. */
function allow(route, me) {
  const { who, need } = route;
  if (!need) return;
  if (who === "admin" && !(need === "team" ? me.owner : me.areas.includes(need)))
    throw new Refuse(
      need === "team"
        ? "Only the owner can do this."
        : `Your account can't open ${AREAS[need][0]}. Ask the owner for access.`,
      403,
      "no_access"
    );
  if (who === "resto" && !canDo(me.as.job, need))
    throw new Refuse("Ask the owner or manager to do this.", 403, "no_access");
}
const safeDecode = s => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const SLOT = { user: "user", resto: "shop", rider: "rider", admin: "admin" };
const ASK = {
  user: "Please sign in first.",
  resto: "Please sign in to your restaurant.",
  rider: "Please sign in as a rider.",
  admin: "Please sign in as admin."
};

/** env: { showCodes, adminPassword, demo }. io: mail, sms, push, photos, maps and Razorpay. Returns { status, body, cookies, file, page, go, after }; `go` is an address to send the browser on to. */
export async function handle({ db, io, env, now = Date.now(), req }) {
  const out = { cookies: [], file: null, page: null, go: "", headers: {} },
    after = [];
  const c = {
    db,
    io,
    env,
    now,
    out,
    method: req.method,
    path: req.path,
    query: req.query || {},
    body: req.body && typeof req.body === "object" ? req.body : {},
    raw: req.raw || "",
    cookies: req.cookies || {},
    ip: req.ip || "",
    ua: req.ua || "",
    host: req.host || "",
    params: {},
    actor: "",
    header: name => req.headers?.[name] || "",
    after: job => after.push(job)
  };
  try {
    const { route, params, seen } = find(req.method, req.path);
    if (!route)
      throw new Refuse(seen ? "That isn't allowed here." : "Not found.", seen ? 405 : 404, "no_route");
    c.params = params;
    c.s = await loadSettings(db, now);
    if (route.who) {
      const me = await whoIs(c, route.who);
      if (!me) throw new Refuse(ASK[route.who], 401, "sign_in");
      allow(route, me);
      c[SLOT[route.who]] = me;
      c.as = me.as || null;
      c.actor =
        route.who === "admin"
          ? me.owner
            ? "admin"
            : `team:${me.name}`
          : `${route.who}:${me.id}${me.as?.id ? ` (${me.as.name})` : ""}`;
    } else c.user = await whoIs(c, "user");
    const body = await route.run(c);
    return { status: 200, body, ...out, after };
  } catch (e) {
    if (e instanceof Refuse)
      return {
        status: e.status,
        body: { error: e.message, code: e.code, ...(e.extra || {}) },
        ...out,
        after
      };
    if (e.code === "23505")
      return {
        status: 409,
        body: {
          error: "Someone else has just used one of those details. Change it and try again.",
          code: "taken"
        },
        ...out,
        after
      };
    console.error(`${req.method} ${req.path}`, e);
    return {
      status: 500,
      body: { error: "Something went wrong on our side. Please try again.", code: "server" },
      ...out,
      after: []
    };
  }
}
/** Jobs left for after the answer: notifications and a nudge to the timers. One failing never stops the others. */
export const runAfter = jobs =>
  Promise.all(
    jobs.map(async job => {
      try {
        await job();
      } catch (e) {
        console.error("after", e);
      }
    })
  );
