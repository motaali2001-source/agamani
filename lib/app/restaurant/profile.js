import {
  DAY,
  HOUR,
  MIN,
  Refuse,
  clean,
  ist,
  km,
  okPhone,
  phone10,
  slugify,
  toInt,
  toNum,
  uniq
} from "../../core/util.js";
import { checkPass, hashPass, newId } from "../../core/crypto.js";
import { cleanHours, cleanSpecial, openUntil } from "../../core/hours.js";
import {
  audit,
  closeSession,
  freeEmail,
  limit,
  openSession,
  photoUrl,
  readBank,
  readUpi,
  tell,
  wantName,
  wantPassword,
  wantPhone,
  wantSpot
} from "../base.js";
import { dropCatalog } from "../catalog.js";
import { paperView, sendPaper } from "../papers.js";
import { shop } from "./access.js";
import { tomorrow } from "./orders.js";
import { shopView } from "./view.js";
// Joining, and everything about the place itself: details, hours, how orders come in, money details and papers.

/** The descriptive fields, cleaned. Only fields that were sent are returned. */
function profile(c, b) {
  const out = {},
    text = { area: 60, address: 200, about: 300, owner: 60, legalName: 100, riderNote: 160, notice: 120 };
  for (const [k, max] of Object.entries(text)) if (b[k] !== undefined) out[k] = clean(b[k], max);
  if (b.cuisines !== undefined)
    out.cuisines = uniq(
      (Array.isArray(b.cuisines) ? b.cuisines : String(b.cuisines).split(","))
        .map(x => clean(x, 24))
        .filter(Boolean)
    ).slice(0, 5);
  if (b.photo !== undefined) out.photo = photoUrl(c, b.photo);
  if (b.cost2 !== undefined) out.cost2 = toInt(b.cost2, 0, 0, 2000000);
  if (b.prep !== undefined) out.prep = toInt(b.prep, 20, 5, 90);
  if (b.packing !== undefined) out.packing = toInt(b.packing, 0, 0, 10000);
  if (b.minOrder !== undefined) out.minOrder = toInt(b.minOrder, 0, 0, 200000);
  if (b.radiusKm !== undefined) out.radiusKm = toNum(b.radiusKm, c.s.fees.maxKm, 1, c.s.fees.maxKm);
  if (b.publicPhone !== undefined) {
    const p = phone10(b.publicPhone);
    if (p && !okPhone(p)) throw new Refuse("Enter a 10-digit phone number.");
    out.publicPhone = p;
  }
  if (b.gstin !== undefined) {
    const g = clean(b.gstin, 15).toUpperCase();
    if (g && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(g))
      throw new Refuse("That GSTIN doesn't look right. It has 15 letters and digits.");
    out.gstin = g;
  }
  if (b.holidays !== undefined)
    out.holidays = uniq(
      (Array.isArray(b.holidays) ? b.holidays : []).filter(
        d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= ist(c.now).date
      )
    )
      .sort()
      .slice(0, 40);
  if (b.special !== undefined) out.special = cleanSpecial(b.special, ist(c.now).date);
  if (b.hours !== undefined) out.hours = cleanHours(b.hours);
  // How orders come in.
  for (const k of ["autoAccept", "noCash", "noLater"]) if (b[k] !== undefined) out[k] = !!b[k];
  if (b.maxLive !== undefined) out.maxLive = toInt(b.maxLive, 0, 0, 100);
  return out;
}

async function apply(c) {
  const b = c.body;
  await limit(c, `apply:${c.ip}`, 6, DAY);
  const name = wantName(b.name, "the restaurant's name"),
    phone = wantPhone(b.phone),
    email = b.email ? await freeEmail(c, "restaurants", b.email) : null,
    spot = wantSpot(b),
    pass = wantPassword(b.password),
    fssai = String(b.fssai || "").replace(/\D/g, "");
  if (fssai.length !== 14)
    throw new Refuse("Enter the 14-digit FSSAI licence or registration number.", 400, "bad_fssai");
  if (km(spot, c.s.city) > c.s.city.radiusKm * 1.5)
    throw new Refuse(
      `Agamani delivers around ${c.s.city.name} for now, and this place is too far.`,
      409,
      "far"
    );
  if (await c.db.one("restaurants", { phone }))
    throw new Refuse("This number already has a restaurant account. Sign in instead.", 409, "taken");
  const base = slugify(name);
  const slug = (await c.db.one("restaurants", { slug: base })) ? `${base}-${newId(4)}` : base;
  const row = await c.db.add("restaurants", {
    id: newId(),
    slug,
    name,
    phone,
    email,
    pass: await hashPass(pass),
    status: "applied",
    open: false,
    veg: !!b.veg,
    ...spot,
    created: c.now,
    data: {
      ...profile(c, b),
      owner: wantName(b.owner, "the owner's name"),
      fssai,
      hours: cleanHours(b.hours),
      prep: 20,
      packing: 0,
      cats: []
    }
  });
  await openSession(c, "resto", row.id);
  await tell(c, "admin", "admin", {
    title: "New restaurant application",
    body: `${name}, ${row.data.area}`,
    ring: true,
    url: `/admin/restaurants/${row.id}`
  });
  return { ok: true };
}

async function saveShop(c) {
  const b = c.body,
    r = c.shop,
    patch = {},
    data = { ...r.data, ...profile(c, b) };
  if (b.name !== undefined) {
    const n = wantName(b.name, "the restaurant's name");
    if (r.status === "live" && n !== r.name)
      await audit(c, "restaurant renamed", r.id, { from: r.name, to: n });
    patch.name = n;
  }
  if (b.veg !== undefined) patch.veg = !!b.veg;
  if (b.lat !== undefined) Object.assign(patch, wantSpot(b));
  if (b.email) patch.email = await freeEmail(c, "restaurants", b.email, r.id);
  if (patch.veg && (await c.db.count("items", { rid: r.id, diet: { not: "veg" } })))
    throw new Refuse(
      "Your menu has egg or non-veg dishes. Remove them before marking the kitchen pure veg.",
      409
    );
  if (b.fssai !== undefined && b.fssai !== r.data.fssai) {
    const f = String(b.fssai).replace(/\D/g, "");
    if (f.length !== 14) throw new Refuse("Enter the 14-digit FSSAI number.");
    data.fssai = f;
    await audit(c, "FSSAI number changed", r.id, { from: r.data.fssai, to: f });
  }
  c.shop = await c.db.set("restaurants", r.id, { ...patch, data });
  dropCatalog(c.db);
  return { shop: shopView(c, c.shop) };
}
/** Where payouts go. Kept apart from the other details: only the owner may change it, and the team is told. */
async function saveBank(c) {
  const r = c.shop,
    data = { ...r.data };
  if (c.body.upi !== undefined) data.upi = readUpi(c.body.upi);
  if (c.body.bank !== undefined) data.bank = readBank(c.body.bank);
  if (data.upi === (r.data.upi || "") && JSON.stringify(data.bank) === JSON.stringify(r.data.bank))
    return { shop: shopView(c, r) };
  data.payAt = c.now;
  c.shop = await c.db.set("restaurants", r.id, { data });
  await audit(c, "restaurant payout account changed", r.id, {
    from: r.data.upi || r.data.bank?.number?.slice(-4) || "",
    to: data.upi || data.bank?.number?.slice(-4) || ""
  });
  await tell(c, "resto", r.id, {
    title: "Your payout account was changed",
    body: "If this wasn't you, call support now."
  });
  return { shop: shopView(c, c.shop) };
}

/** Opens, pauses for a while, pauses until tomorrow, or closes until further notice. */
async function setOpen(c) {
  const r = c.shop,
    on = !!c.body.on,
    mins = toInt(c.body.minutes, 0, 0, 1440);
  if (r.status !== "live")
    throw new Refuse(
      r.status === "applied"
        ? "You can open once your application is approved."
        : "This restaurant is on hold. Contact support.",
      409
    );
  if (on && !openUntil(r.data.hours, c.now, r.data.special))
    throw new Refuse("It's outside your opening hours. Change the hours to open now.", 409, "hours");
  const until = c.body.until === "tomorrow" ? tomorrow(c, r) : mins ? c.now + mins * MIN : 0;
  const patch = on
    ? { open: true, missed: 0, data: { ...r.data, pausedUntil: 0, pausedFor: "" } }
    : until
      ? { data: { ...r.data, pausedUntil: until, pausedFor: "" } }
      : { open: false };
  c.shop = await c.db.set("restaurants", r.id, patch);
  dropCatalog(c.db);
  return { shop: shopView(c, c.shop) };
}
async function setBusy(c) {
  const mins = toInt(c.body.minutes, 0, 0, 240),
    extra = toInt(c.body.extra, 10, 5, 40);
  c.shop = await c.db.set("restaurants", c.shop.id, {
    data: { ...c.shop.data, busyUntil: mins ? c.now + mins * MIN : 0, busyExtra: extra }
  });
  dropCatalog(c.db);
  return { shop: shopView(c, c.shop) };
}
async function changePassword(c) {
  await limit(c, `newpass:${c.as.id || c.shop.id}`, 8, HOUR);
  const staff = c.as.id && !c.as.support ? await c.db.get("staff", c.as.id) : null;
  if (!(await checkPass(String(c.body.old || ""), (staff || c.shop).pass)))
    throw new Refuse("The current password isn't right.", 400, "bad_login");
  const pass = await hashPass(wantPassword(c.body.password));
  await c.db.set(staff ? "staff" : "restaurants", (staff || c.shop).id, { pass });
  return { ok: true };
}
/** Support puts the restaurant's app down again. */
async function leave(c) {
  if (c.as.support) await closeSession(c, "resto");
  return { ok: true };
}

export const profileRoutes = {
  "POST /shop/apply": apply,
  "POST /shop/profile": shop(saveShop, "shop"),
  "POST /shop/bank": shop(saveBank, "money"),
  "POST /shop/open": shop(setOpen, "orders"),
  "POST /shop/busy": shop(setBusy, "orders"),
  "POST /shop/password": shop(changePassword),
  "POST /shop/leave": shop(leave),
  "POST /shop/papers": shop(
    async c => ({ paper: paperView(await sendPaper(c, "resto", c.shop), "resto", c.now) }),
    "shop"
  )
};
