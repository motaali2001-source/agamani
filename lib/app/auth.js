import { HOUR, MIN, Refuse, clean, inr, phone10, okPhone } from "../core/util.js";
import {
  checkPass,
  digits,
  hashPass,
  newCode,
  newId,
  randomToken,
  sameText,
  sha256
} from "../core/crypto.js";
import { audit, closeSession, limit, openSession, wantEmail, wantPassword, wantPhone } from "./base.js";
// Sign-in. Customers use a one-time code by SMS or email, or just their email while codes are switched off in Settings,
// or their Google account.
// Restaurants and riders use a password or a code. Admin uses the password set on the server.

const TABLE = { resto: "restaurants", rider: "riders" };
const CODE_LIFE = 10 * MIN;
const NOBODY = "p2$210000$00000000000000000000000000000000$" + "0".repeat(64); // checked when there is no account
const maskPhone = p => `${p.slice(0, 2)}xxxxx${p.slice(-3)}`;
const maskEmail = e => e.replace(/^(.{2})[^@]*(@.*)$/, "$1xxx$2");
const readDest = v => (String(v || "").includes("@") ? { email: wantEmail(v) } : { phone: wantPhone(v) });
const wantKind = k => {
  if (!["user", "resto", "rider"].includes(k)) throw new Refuse("Unknown account type.");
  return k;
};

async function sendCode(c) {
  const kind = wantKind(c.body.kind),
    dest = readDest(c.body.to),
    to = dest.email || dest.phone;
  const ready = dest.email ? c.io.mail.ready : c.io.sms.ready;
  if (!ready && !c.env.showCodes)
    throw new Refuse(
      dest.email ? "Email codes aren't set up yet." : "SMS codes aren't set up yet. Use your email address.",
      409,
      dest.email ? "no_email" : "no_sms"
    );
  await limit(
    c,
    `code-gap:${kind}:${to}`,
    1,
    25e3,
    "A code was just sent. Wait half a minute before asking again."
  );
  await limit(c, `code:${to}`, 6, HOUR, "Too many codes for this one. Try again in an hour.");
  await limit(c, `code-ip:${c.ip}`, 40, HOUR);
  const reply = {
    to: dest.email ? maskEmail(to) : maskPhone(to),
    via: dest.email ? "email" : "sms",
    wait: 30
  };
  if (kind !== "user" && !(await c.db.one(TABLE[kind], dest))) return reply; // don't reveal which partner accounts exist
  const code = digits(6),
    id = newId(16);
  await c.db.add("codes", {
    id,
    dest: to,
    kind,
    hash: await sha256(`${id}:${to}:${code}`),
    created: c.now,
    expires: c.now + CODE_LIFE
  });
  if (ready)
    await (dest.email ? c.io.mail.sendCode(to, code) : c.io.sms.sendCode(to, code)).catch(e => {
      console.error("send code", e.message);
      throw new Refuse(
        "The code couldn't be sent. Check the number or email and try again.",
        502,
        "not_sent"
      );
    });
  return { ...reply, ...(c.env.showCodes ? { code } : {}) };
}
/** Checks the newest code for this address. Each code allows five tries and works once. */
async function useCode(c, kind, to) {
  await limit(c, `check-ip:${c.ip}`, 60, HOUR);
  const row = await c.db.one(
    "codes",
    { dest: to, kind, used: false, expires: { gt: c.now } },
    { order: "created desc" }
  );
  const wrong = () => new Refuse("That code isn't right. Check it, or ask for a new one.", 400, "bad_code");
  if (!row || !(await c.db.inc("codes", row.id, { tries: 1 }, { tries: { lt: 5 } }))) throw wrong();
  if (!sameText(await sha256(`${row.id}:${to}:${String(c.body.code || "").replace(/\D/g, "")}`), row.hash))
    throw wrong();
  if (!(await c.db.set("codes", { id: row.id, used: false }, { used: true })).length) throw wrong();
}
async function checkCode(c) {
  const kind = wantKind(c.body.kind),
    dest = readDest(c.body.to);
  await useCode(c, kind, dest.email || dest.phone);
  if (kind !== "user") {
    const row = await c.db.one(TABLE[kind], dest);
    if (!row || row.status === "blocked")
      throw new Refuse("This account can't sign in. Please contact support.", 403, "blocked");
    await openSession(c, kind, row.id);
    return { ok: true };
  }
  const { user, isNew } = await findOrCreateUser(c, dest);
  if (user.blocked) throw new Refuse("This account is on hold. Please contact support.", 403, "blocked");
  await c.db.set("users", user.id, { seen: c.now });
  await openSession(c, "user", user.id);
  return { ok: true, isNew: isNew || !user.name };
}
/** While sign-in codes are off, a customer signs in with an email address alone. Partners keep their passwords. */
async function withEmail(c) {
  if (wantKind(c.body.kind) !== "user") throw new Refuse("Sign in with your number and password.");
  if (c.s.signin.code) throw new Refuse("Sign in with a code.", 409, "use_code");
  const email = wantEmail(c.body.to);
  await limit(c, `email-ip:${c.ip}`, 30, HOUR, "Too many sign-ins from here. Try again in an hour.");
  await limit(c, `email:${email}`, 10, HOUR, "Too many sign-ins for this email. Try again in an hour.");
  const { user, isNew } = await findOrCreateUser(c, { email });
  if (user.blocked) throw new Refuse("This account is on hold. Please contact support.", 403, "blocked");
  await c.db.set("users", user.id, { seen: c.now });
  await openSession(c, "user", user.id);
  return { ok: true, isNew: isNew || !user.name };
}
/** ref: the code of the friend who invited them. hint: a name to suggest, which they can change before it is saved. */
async function findOrCreateUser(c, dest, { ref = c.body.ref, hint = "" } = {}) {
  return c.db.tx(async t => {
    const found = await t.one("users", dest, { lock: true });
    if (found && (dest.email || found.data.phoneOk)) return { user: found, isNew: false };
    // The number was typed on someone's profile but never proven. The person holding the phone gets a fresh account instead.
    if (found) await t.set("users", found.id, { phone: null });
    const friend =
      ref && c.s.refer.on
        ? await t.one("users", { ref_code: clean(ref, 12).toUpperCase() || "-", gone: false })
        : null;
    const user = await t.add("users", {
      id: newId(),
      ...dest,
      name: "",
      ref_code: newCode(6),
      ref_by: friend?.id || null,
      credit: friend ? c.s.refer.give : 0,
      created: c.now,
      seen: c.now,
      data: { ...(dest.phone ? { phoneOk: true } : {}), ...(hint ? { hint } : {}) }
    });
    if (friend)
      await t.add("ledger", {
        id: newId(16),
        party: "user",
        who: user.id,
        kind: "welcome",
        amount: c.s.refer.give,
        created: c.now,
        data: { friend: friend.name.split(" ")[0] }
      });
    return { user, isNew: true };
  });
}

/* ---------- Google: there and back again ---------- */
const TRIP = "ag_google";
const ourPath = v => (/^\/(?!\/)[\w\-/]*$/.test(v || "") ? v : "/"); // only ever back to one of our own screens
const landing = c =>
  `${/^(localhost|127\.)/.test(c.host) ? "http" : "https"}://${c.host}/api/auth/google/back`;
/** Off to Google. The cookie ties the answer to this browser, and remembers the screen and the friend they came from. */
async function toGoogle(c) {
  const to = ourPath(c.query.to);
  if (!c.io.google?.ready) {
    c.out.go = `${to}?signin=off`;
    return {};
  }
  const state = randomToken(20),
    ref = clean(c.query.ref, 12).replace(/\W/g, "");
  c.out.cookies.push({ name: TRIP, value: [state, ref, encodeURIComponent(to)].join("."), maxAge: 600 });
  c.out.go = c.io.google.page({ back: landing(c), state, nonce: await sha256(state) });
  return {};
}
/** Back from Google. Whatever happens, the person lands on a screen of ours that can say what went wrong. */
async function fromGoogle(c) {
  const [state = "", ref = "", path = ""] = String(c.cookies[TRIP] || "").split("."),
    to = ourPath(path.replaceAll("%2F", "/")),
    end = why => {
      c.out.go = why ? `${to}?signin=${why}` : to;
      return {};
    };
  c.out.cookies.push({ name: TRIP, value: "", maxAge: 0 });
  if (c.query.error === "access_denied") return end("stopped"); // they pressed Cancel
  if (!c.io.google?.ready || !state || !c.query.code || !sameText(state, String(c.query.state || "")))
    return end("failed");
  try {
    await limit(c, `google-ip:${c.ip}`, 40, HOUR);
    const me = await c.io.google.who({
      code: String(c.query.code),
      back: landing(c),
      nonce: await sha256(state)
    });
    const { user } = await findOrCreateUser(
      c,
      { email: wantEmail(me.email) },
      { ref, hint: clean(me.name, 60) }
    );
    if (user.blocked) return end("hold");
    await c.db.set("users", user.id, { seen: c.now });
    await openSession(c, "user", user.id);
    return end();
  } catch (e) {
    console.error("google sign-in", e.message);
    return end("failed");
  }
}

async function withPassword(c) {
  const kind = wantKind(c.body.kind),
    phone = phone10(c.body.phone);
  if (kind === "user") throw new Refuse("Sign in with a code.");
  await limit(
    c,
    `pass:${kind}:${phone}`,
    8,
    15 * MIN,
    "Too many tries. Wait 15 minutes, or sign in with a code."
  );
  await limit(c, `pass-ip:${c.ip}`, 40, 15 * MIN);
  let row = okPhone(phone) ? await c.db.one(TABLE[kind], { phone }) : null,
    staff = null;
  if (!row && kind === "resto" && okPhone(phone)) {
    staff = await c.db.one("staff", { phone, active: true }); // someone who works there, with a sign-in of their own
    const place = staff && (await c.db.get("restaurants", staff.rid));
    if (place) row = { ...place, pass: staff.pass };
  }
  // Always do the slow check, so a missing account takes as long to refuse as a wrong password.
  const ok = await checkPass(String(c.body.password || ""), row?.pass || NOBODY);
  if (!row || !ok) throw new Refuse("That number and password don't match.", 401, "bad_login");
  if (row.status === "blocked")
    throw new Refuse("This account is on hold. Please contact support.", 403, "blocked");
  if (staff) await c.db.set("staff", staff.id, { seen: c.now });
  await openSession(c, kind, row.id, { sub: staff?.id || "" });
  return { ok: true };
}
async function resetPassword(c) {
  const kind = wantKind(c.body.kind),
    dest = readDest(c.body.to),
    pass = wantPassword(c.body.password);
  if (kind === "user") throw new Refuse("Customers sign in with a code.");
  await useCode(c, kind, dest.email || dest.phone);
  const row = await c.db.one(TABLE[kind], dest);
  if (!row || row.status === "blocked")
    throw new Refuse("This account can't sign in. Please contact support.", 403, "blocked");
  await c.db.set(TABLE[kind], row.id, { pass: await hashPass(pass) });
  await c.db.del("sessions", { kind, who: row.id });
  await openSession(c, kind, row.id);
  return { ok: true };
}
/** The owner signs in with the password set on the server. Team members use their email and their own password. */
async function asAdmin(c) {
  const email = clean(c.body.email, 120).toLowerCase();
  if (!c.env.adminPassword && !email)
    throw new Refuse("Set ADMIN_PASSWORD on the server first.", 503, "no_admin");
  await limit(c, `admin-ip:${c.ip}`, 8, 15 * MIN, "Too many tries. Wait 15 minutes.");
  await limit(
    c,
    email ? `admin:${email}` : "admin",
    email ? 10 : 60,
    15 * MIN,
    "Too many tries. Wait 15 minutes."
  );
  if (email) {
    const m = await c.db.one("team", { email, active: true }),
      ok = await checkPass(String(c.body.password || ""), m?.pass || NOBODY);
    if (!m || !ok) throw new Refuse("That email and password don't match.", 401, "bad_login");
    await c.db.set("team", m.id, { seen: c.now });
    await openSession(c, "admin", m.id);
    c.actor = `team:${m.name}`;
  } else {
    if (!sameText(await sha256(String(c.body.password || "")), await sha256(c.env.adminPassword)))
      throw new Refuse("That password isn't right.", 401, "bad_login");
    await openSession(c, "admin", "admin");
    c.actor = "admin";
  }
  await audit(c, "signed in to the panel", "", { ip: c.ip });
  return { ok: true };
}
async function signOut(c) {
  const kind = ["user", "resto", "rider", "admin"].includes(c.body.kind) ? c.body.kind : "user";
  if (c.body.push) await c.db.del("pushes", await sha256(String(c.body.push)));
  await closeSession(c, kind);
  return { ok: true };
}
/** What the sign-in form can offer right now. */
export const signInWays = c => ({
  sms: c.io.sms.ready || c.env.showCodes,
  email: c.io.mail.ready || c.env.showCodes || !c.s.signin.code,
  direct: !c.s.signin.code, // an email address is enough, no code
  google: !!c.io.google?.ready,
  shown: c.env.showCodes,
  give: c.s.refer.on ? inr(c.s.refer.give) : ""
});

export const authRoutes = {
  "POST /auth/code": sendCode,
  "POST /auth/check": checkCode,
  "POST /auth/email": withEmail,
  "GET /auth/google": toGoogle,
  "GET /auth/google/back": fromGoogle,
  "POST /auth/password": withPassword,
  "POST /auth/reset": resetPassword,
  "POST /auth/admin": asAdmin,
  "POST /auth/out": signOut
};
