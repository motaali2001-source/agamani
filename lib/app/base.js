import { DAY, HOUR, MIN, Refuse, clean, okEmail, okPhone, phone10 } from "../core/util.js";
import { ALL_AREAS, areasOf } from "../core/access.js";
import { mergeSettings } from "../core/settings.js";
import { newId, randomToken, sha256 } from "../core/crypto.js";
import { okIfsc } from "../core/papers.js";
// Shared plumbing for every route. `c` is one request: { db, io, env, now, s (settings), body, query, params, cookies, ip, ua, out }.

/* ---------- settings ---------- */
const kept = new WeakMap();
export async function loadSettings(db, now, fresh = false) {
  const k = kept.get(db);
  if (!fresh && k && now - k.at < 4000 && now >= k.at) return k.v;
  const row = await db.get("settings", "main"),
    v = mergeSettings(row?.data);
  kept.set(db, { at: now, v });
  return v;
}
export async function saveSettings(c, patch) {
  const v = mergeSettings(patch, await loadSettings(c.db, c.now, true));
  await c.db.tx(async t => {
    if (!(await t.set("settings", "main", { data: v }))) await t.add("settings", { id: "main", data: v });
  });
  kept.delete(c.db);
  c.s = v;
  return v;
}
export const forgetSettings = db => kept.delete(db);

/* ---------- limits, records ---------- */
/** At most `max` calls for a key in a window. Counted in the database, so it holds across servers. */
export async function limit(
  c,
  key,
  max,
  windowMs,
  message = "Too many tries. Please wait a little and try again."
) {
  const id = await sha256(key);
  const n = await c.db.tx(async t => {
    const row = await t.get("limits", id, { lock: true });
    if (!row) {
      await t.addOnce("limits", { id, n: 1, reset: c.now + windowMs });
      return 1;
    }
    if (row.reset <= c.now) {
      await t.set("limits", id, { n: 1, reset: c.now + windowMs });
      return 1;
    }
    await t.inc("limits", id, { n: 1 });
    return row.n + 1;
  });
  if (n > max) throw new Refuse(message, 429, "slow_down");
}
export const audit = (c, what, ref = "", data = {}, db = c.db) =>
  db.add("audit", { id: newId(16), who: c.actor || "system", what, ref, created: c.now, data });
export const need = (row, what = "That") => {
  if (!row) throw new Refuse(`${what} wasn't found.`, 404, "not_found");
  return row;
};

/* ---------- sessions: a random token in an HttpOnly cookie; only its hash is stored ---------- */
export const COOKIE = { user: "ag_user", resto: "ag_resto", rider: "ag_rider", admin: "ag_admin" };
const LIFE = { user: 90 * DAY, resto: 90 * DAY, rider: 90 * DAY, admin: 12 * HOUR };
/** sub: which person inside a shared account, for a restaurant's staff and for support opening its app. */
export async function openSession(c, kind, who, { sub = "", life = LIFE[kind] } = {}) {
  const token = randomToken();
  await c.db.add("sessions", {
    id: await sha256(token),
    kind,
    who,
    sub,
    created: c.now,
    expires: c.now + life,
    label: clean(c.ua, 120)
  });
  c.out.cookies.push({ name: COOKIE[kind], value: token, maxAge: life / 1000 });
}
export async function closeSession(c, kind) {
  const token = c.cookies[COOKIE[kind]];
  if (token) await c.db.del("sessions", await sha256(token));
  c.out.cookies.push({ name: COOKIE[kind], value: "", maxAge: 0 });
}
const HOME = { user: "users", resto: "restaurants", rider: "riders" };
export const SUPPORT = "support:"; // how a session opened by the team for a restaurant is marked
/** The signed-in customer, restaurant, rider or team member for this request, or null. */
export async function whoIs(c, kind) {
  const token = c.cookies[COOKIE[kind]];
  if (!token || token.length > 128) return null;
  const s = await c.db.get("sessions", await sha256(token));
  if (!s || s.kind !== kind || s.expires <= c.now) return null;
  if (kind === "admin") return teamMember(c, s.who);
  const row = await c.db.get(HOME[kind], s.who),
    helped = kind === "resto" && s.sub.startsWith(SUPPORT); // support may open a restaurant that is on hold
  if (!row || row.gone || row.blocked || (["blocked", "left"].includes(row.status) && !helped)) return null;
  if (kind !== "resto") return row;
  const as = helped
    ? { id: s.sub, job: "owner", name: s.sub.slice(SUPPORT.length), support: true }
    : await worker(c, row, s.sub);
  return as && { ...row, as };
}
async function teamMember(c, id) {
  if (id === "admin")
    return { id, owner: true, name: "Owner", role: "owner", areas: ALL_AREAS, refundMax: 0 };
  const m = await c.db.get("team", id);
  if (!m?.active) return null;
  return {
    id: m.id,
    owner: false,
    name: m.name,
    role: m.role,
    areas: areasOf(m),
    refundMax: m.data.refundMax || 0
  };
}
/** Who is holding the restaurant's app: its owner, or one of the staff. */
async function worker(c, rest, sub) {
  if (!sub) return { id: "", job: "owner", name: rest.data.owner || "Owner" };
  const p = await c.db.get("staff", sub);
  return p?.active && p.rid === rest.id ? { id: p.id, job: p.role, name: p.name } : null;
}

/* ---------- small checks ---------- */
export function wantPhone(v) {
  const p = phone10(v);
  if (!okPhone(p)) throw new Refuse("Enter a 10-digit Indian mobile number.", 400, "bad_phone");
  return p;
}
export function wantEmail(v) {
  const e = String(v || "")
    .trim()
    .toLowerCase();
  if (!okEmail(e)) throw new Refuse("Enter a valid email address.", 400, "bad_email");
  return e;
}
/** Partners can sign in with a code sent by email, so an email belongs to one account of each kind. */
export async function freeEmail(c, table, value, id = "") {
  const email = wantEmail(value),
    other = await c.db.one(table, { email });
  if (other && other.id !== id) throw new Refuse("That email is already on another account.", 409, "taken");
  return email;
}
export function wantName(v, what = "your name") {
  const n = clean(v, 60);
  if (n.length < 2) throw new Refuse(`Enter ${what}.`, 400, "bad_name");
  return n;
}
export function wantPassword(v) {
  const p = String(v || "");
  if (p.length < 8) throw new Refuse("Use at least 8 characters for the password.", 400, "weak_password");
  if (p.length > 200) throw new Refuse("That password is too long.");
  return p;
}
/** A bank account for payouts, or null when the form is empty. */
export function readBank(b) {
  const name = clean(b?.name, 60),
    number = String(b?.number || "").replace(/\D/g, ""),
    ifsc = clean(b?.ifsc, 11).toUpperCase();
  if (!name && !number && !ifsc) return null;
  if (name.length < 3) throw new Refuse("Enter the name on the bank account.");
  if (number.length < 9 || number.length > 18)
    throw new Refuse("Check the account number. It has 9 to 18 digits.");
  if (!okIfsc(ifsc)) throw new Refuse("Check the IFSC code. It looks like SBIN0001234.");
  return { name, number, ifsc };
}
/** A bank account as it is shown on a phone: only the last four digits. */
export const hideBank = b => b && { name: b.name, ifsc: b.ifsc, number: `XXXX${String(b.number).slice(-4)}` };
export function readUpi(v) {
  const u = clean(v, 60);
  if (u && !/^[\w.-]{2,}@[a-z]{2,}$/i.test(u))
    throw new Refuse("That UPI ID doesn't look right. It looks like name@bank.");
  return u;
}
export function wantSpot(b) {
  const lat = Number(b?.lat),
    lng = Number(b?.lng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180 ||
    (!lat && !lng)
  )
    throw new Refuse("Set the place on the map.", 400, "no_spot");
  return { lat, lng };
}

/* ---------- photos ---------- */
const OURS =
  /^(\/food\/(small\/|tall\/)?[a-z0-9-]+\.webp|\/api\/photo\/[a-z0-9]+|https:\/\/[a-z0-9.-]+\.vercel-storage\.com\/[\w./%-]+)$/i;
/** The address of a photo we store ourselves, or "" for anything else. The browser demo keeps photos inline. */
export const photoUrl = (c, v) => {
  const url = String(v || "");
  return OURS.test(url) || (c.env.demo && /^data:image\/(webp|jpeg|png);base64,/.test(url)) ? url : "";
};
/** Deletes stored photos by address. Pictures that belong to the site itself are left alone. */
export async function dropPhotos(c, urls) {
  const mine = urls.filter(Boolean).map(String),
    ids = mine.map(u => /^\/api\/photo\/([a-z0-9]+)$/.exec(u)?.[1]).filter(Boolean),
    outside = mine.filter(u => u.startsWith("https://"));
  if (ids.length) await c.db.del("photos", { id: ids });
  if (outside.length) await c.io.photos.drop(outside);
}

/* ---------- telling people: Web Push now, the open app hears it at its next check ---------- */
const APP = { user: "/", resto: "/restaurant", rider: "/rider", admin: "/admin" };
export async function tell(c, kind, who, { title, body = "", ring = false, url = "", tag = "" }) {
  if (!who) return;
  const subs = await c.db.all("pushes", kind === "admin" ? { kind } : { kind, who }, {
    order: "created desc",
    limit: 20
  });
  if (!subs.length && !c.io.onTell) return;
  const msg = { title, body: clean(body, 180), ring, url: url || APP[kind], tag: tag || title };
  c.io.onTell?.(kind, who, msg);
  c.after(async () => {
    const gone = (
      await Promise.all(subs.map(async s => ((await c.io.push(s.data, msg)) === "gone" ? s.id : null)))
    ).filter(Boolean);
    if (gone.length) await c.db.del("pushes", { id: gone });
  });
}
export const MINUTE = MIN;
