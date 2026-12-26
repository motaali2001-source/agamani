import { DAY, MIN, Refuse, clean, dayStart, slugify, sum, toInt, toNum, uniq } from "../../core/util.js";
import { hashPass, newId, newPassword } from "../../core/crypto.js";
import { allWeek, restState } from "../../core/hours.js";
import { SUPPORT, audit, need, openSession, tell, wantName, wantPhone, wantSpot } from "../base.js";
import { dropCatalog, rating } from "../catalog.js";
import { LIVE_NOW, withPeople } from "../orders.js";
import { answerPaper, paperView, papersOf } from "../papers.js";
import { admin, historyOf } from "./access.js";
import { liveRow } from "./overview.js";
import { newPass } from "./people.js";
// Restaurants: who has applied, everything about one of them, and running it for them when they need help.

const shopRow = (c, r, items = 0) => {
  const d = r.data;
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    phone: r.phone || "",
    email: r.email || "",
    status: r.status,
    open: r.open,
    state: restState(r, c.now).open,
    reason: restState(r, c.now).reason,
    pausedUntil: d.pausedUntil > c.now ? d.pausedUntil : 0,
    sample: r.sample,
    veg: r.veg,
    area: d.area || "",
    address: d.address || "",
    owner: d.owner || "",
    legalName: d.legalName || "",
    cuisines: d.cuisines || [],
    fssai: d.fssai || "",
    gstin: d.gstin || "",
    upi: d.upi || "",
    bank: d.bank || null,
    payAt: d.payAt || 0,
    commission: d.commission ?? c.s.resto.commission,
    ownCut: d.commission !== undefined,
    featured: !!d.featured,
    prep: d.prep || 20,
    radiusKm: d.radiusKm || c.s.fees.maxKm,
    minOrder: d.minOrder || 0,
    packing: d.packing || 0,
    autoAccept: !!d.autoAccept,
    note: d.reviewNote || "",
    rating: rating(r),
    votes: r.votes,
    orders: r.orders,
    missed: r.missed,
    items,
    lat: r.lat,
    lng: r.lng,
    photo: d.photo || "",
    created: r.created
  };
};
async function shops(c) {
  const [rows, items, papers] = await Promise.all([
      c.db.all("restaurants", {}, { order: "created desc", limit: 500 }),
      c.db.all("items", {}, { limit: 20000 }),
      c.db.all("papers", { party: "resto", state: "checking" }, { limit: 500 })
    ]),
    n = new Map(),
    waiting = new Set(papers.map(p => p.who));
  for (const i of items) n.set(i.rid, (n.get(i.rid) || 0) + 1);
  return {
    shops: rows
      .map(r => ({ ...shopRow(c, r, n.get(r.id) || 0), papers: waiting.has(r.id) }))
      .sort(
        (a, b) =>
          (b.status === "applied") - (a.status === "applied") ||
          b.papers - a.papers ||
          a.sample - b.sample ||
          b.created - a.created
      )
  };
}
/** One restaurant's whole page. */
async function shopPage(c) {
  const r = need(await c.db.get("restaurants", c.params.id), "That restaurant"),
    from = dayStart(c.now) - 29 * DAY;
  const [items, recent, month, papers, staff, due, reviews, offers, log] = await Promise.all([
    c.db.all("items", { rid: r.id }, { order: "pos" }),
    c.db.all("orders", { rid: r.id }, { order: "created desc", limit: 15 }),
    c.db.all("orders", { rid: r.id, placed_at: { gte: from } }, { limit: 20000 }),
    papersOf(c, "resto", r.id),
    c.db.all("staff", { rid: r.id }),
    c.db.sum("ledger", "amount", { party: "resto", who: r.id, batch: null }),
    c.db.all("reviews", { rid: r.id }, { order: "created desc", limit: 8 }),
    c.db.all("coupons", { rid: r.id }),
    historyOf(c, r.id)
  ]);
  const done = month.filter(o => o.status === "delivered"),
    cook = done.filter(o => o.ready_at > o.accepted_at).map(o => (o.ready_at - o.accepted_at) / MIN);
  return {
    shop: shopRow(c, r, items.length),
    month: {
      orders: done.length,
      sales: sum(done, o => o.data.bill.items),
      cancelled: month.filter(o => o.status === "cancelled").length,
      missed: month.filter(o => o.data.cancel?.by === "system").length,
      cook: cook.length ? Math.round(sum(cook) / cook.length) : 0
    },
    live: month.filter(o => LIVE_NOW.includes(o.status)).length,
    due,
    menu: items.map(i => ({
      id: i.id,
      name: i.name,
      cat: i.cat,
      price: i.price,
      diet: i.diet,
      photo: i.photo,
      on: i.active,
      sold: i.sold
    })),
    orders: (await withPeople(c, recent)).map(x => liveRow(c, x)),
    papers: papers.filter(p => p.state !== "old").map(p => paperView(p, "resto", c.now)),
    staff: staff.map(p => ({ id: p.id, name: p.name, phone: p.phone, job: p.role, on: p.active })),
    reviews: reviews.map(v => ({ id: v.id, food: v.food, body: v.body, name: v.data.name, at: v.created })),
    offers: offers.length,
    history: log
  };
}
async function addShop(c) {
  const b = c.body,
    name = wantName(b.name, "the restaurant's name"),
    phone = wantPhone(b.phone),
    pass = newPassword(),
    base = slugify(name);
  if (await c.db.one("restaurants", { phone }))
    throw new Refuse("That number already has a restaurant account.", 409, "taken");
  const slug = (await c.db.one("restaurants", { slug: base })) ? `${base}-${newId(4)}` : base,
    fssai = String(b.fssai || "").replace(/\D/g, "");
  const r = await c.db.add("restaurants", {
    id: newId(),
    slug,
    name,
    phone,
    pass: await hashPass(pass),
    status: fssai.length === 14 ? "live" : "applied",
    open: true,
    veg: !!b.veg,
    ...wantSpot(b),
    created: c.now,
    data: {
      area: clean(b.area, 60),
      address: clean(b.address, 200),
      owner: clean(b.owner, 60),
      cuisines: [],
      hours: allWeek([600, 1320]),
      prep: 20,
      packing: 0,
      cats: [],
      fssai
    }
  });
  dropCatalog(c.db);
  await audit(c, "restaurant added", r.id, { name, by: c.admin.name });
  return { shop: shopRow(c, r), password: pass };
}

const TEXT = { area: 60, address: 200, owner: 60, legalName: 100, notice: 120 };
async function saveShop(c) {
  const r = need(await c.db.get("restaurants", c.params.id), "That restaurant"),
    b = c.body,
    patch = {},
    data = { ...r.data };
  if (b.status !== undefined) {
    if (!["applied", "live", "blocked"].includes(b.status)) throw new Refuse("Unknown status.");
    if (b.status === "live" && !r.sample && String(data.fssai || "").length !== 14)
      throw new Refuse("A restaurant needs a 14-digit FSSAI number before it can go live.", 409, "no_fssai");
    patch.status = b.status;
    if (b.status === "live" && r.status !== "live") {
      patch.open = true;
      await tell(c, "resto", r.id, {
        title: "You're approved",
        body: "Your restaurant is live on Agamani.",
        ring: true
      });
    }
    if (b.status === "blocked") await c.db.del("sessions", { kind: "resto", who: r.id });
  }
  for (const [k, max] of Object.entries(TEXT)) if (b[k] !== undefined) data[k] = clean(b[k], max);
  if (b.commission !== undefined) data.commission = toNum(b.commission, c.s.resto.commission, 0, 40);
  if (b.note !== undefined) {
    data.reviewNote = clean(b.note, 300);
    if (data.reviewNote && data.reviewNote !== r.data.reviewNote)
      await tell(c, "resto", r.id, { title: "A note from Agamani", body: data.reviewNote });
  }
  if (b.fssai !== undefined) data.fssai = String(b.fssai).replace(/\D/g, "").slice(0, 14);
  if (b.lat !== undefined) Object.assign(patch, wantSpot(b));
  if (b.name !== undefined) patch.name = wantName(b.name, "the restaurant's name");
  if (b.phone !== undefined) patch.phone = wantPhone(b.phone);
  if (b.veg !== undefined) patch.veg = !!b.veg;
  if (b.cuisines !== undefined)
    data.cuisines = uniq(
      (Array.isArray(b.cuisines) ? b.cuisines : []).map(x => clean(x, 24)).filter(Boolean)
    ).slice(0, 5);
  if (b.featured !== undefined) data.featured = !!b.featured;
  if (b.autoAccept !== undefined) data.autoAccept = !!b.autoAccept;
  if (b.prep !== undefined) data.prep = toInt(b.prep, 20, 5, 90);
  if (b.minOrder !== undefined) data.minOrder = toInt(b.minOrder, 0, 0, 200000);
  if (b.radiusKm !== undefined) data.radiusKm = toNum(b.radiusKm, c.s.fees.maxKm, 1, c.s.fees.maxKm);
  if (b.pause !== undefined) {
    // Stopping new orders for them, for some minutes, or letting them come in again.
    const mins = toInt(b.pause, 0, 0, 1440);
    data.pausedUntil = mins ? c.now + mins * MIN : 0;
    data.pausedFor = "";
    if (!mins) patch.open = true;
    await tell(c, "resto", r.id, {
      title: mins ? "Agamani has paused your orders" : "Agamani has opened your orders again",
      body: mins ? `For ${mins} minutes. Call support if you have a question.` : ""
    });
  }
  const next = await c.db.set("restaurants", r.id, { ...patch, data });
  dropCatalog(c.db);
  await audit(c, "restaurant changed", r.id, { ...b });
  return { shop: shopRow(c, next, await c.db.count("items", { rid: r.id })) };
}
/** Opens the restaurant's own app as its owner, for an hour, to set things up or put them right. It is written down. */
async function enter(c) {
  const r = need(await c.db.get("restaurants", c.params.id), "That restaurant");
  await openSession(c, "resto", r.id, { sub: SUPPORT + c.admin.name, life: 60 * MIN });
  await audit(c, "opened the restaurant's app", r.id, { name: r.name });
  return { ok: true };
}
/** One change for many restaurants at once: commission, featured, paused or open. */
async function bulk(c) {
  const ids = uniq((Array.isArray(c.body.ids) ? c.body.ids : []).map(String)).slice(0, 200),
    { act } = c.body;
  if (!ids.length) throw new Refuse("Choose the restaurants first.");
  const change = {
    commission: d => ({ ...d, commission: toNum(c.body.value, c.s.resto.commission, 0, 40) }),
    feature: d => ({ ...d, featured: true }),
    plain: d => ({ ...d, featured: false }),
    pause: d => ({ ...d, pausedUntil: c.now + toInt(c.body.value, 60, 5, 1440) * MIN, pausedFor: "" }),
    open: d => ({ ...d, pausedUntil: 0, pausedFor: "" })
  }[act];
  if (!change) throw new Refuse("Unknown action.");
  for (const r of await c.db.all("restaurants", { id: ids }))
    await c.db.set("restaurants", r.id, { data: change(r.data), ...(act === "open" ? { open: true } : {}) });
  dropCatalog(c.db);
  await audit(c, `restaurants: ${act}`, "", { count: ids.length, value: c.body.value });
  return shops(c);
}
async function answer(c) {
  const row = await c.db.get("papers", c.params.id);
  if (row?.party !== "resto") throw new Refuse("That paper wasn't found.", 404, "not_found");
  await answerPaper(c, row.id, { state: c.body.state, note: c.body.note, by: c.admin.name });
  await audit(c, `paper ${c.body.state === "ok" ? "approved" : "sent back"}: ${row.kind}`, row.who, {
    note: c.body.note
  });
  c.params = { id: row.who };
  return shopPage(c);
}
export const shopRoutes = {
  "GET /admin/shops": admin("shops", shops),
  "POST /admin/shops": admin("shops", addShop),
  "POST /admin/shops/bulk": admin("shops", bulk),
  "GET /admin/shops/:id": admin("shops", shopPage),
  "POST /admin/shops/:id": admin("shops", saveShop),
  "POST /admin/shops/:id/password": admin("shops", newPass("restaurants", "resto")),
  "POST /admin/shops/:id/enter": admin("shops", enter),
  "POST /admin/shop-papers/:id": admin("shops", answer)
};
