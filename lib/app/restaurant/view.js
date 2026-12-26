import { JOBS, canDo } from "../../core/access.js";
import { cleanHours, restState } from "../../core/hours.js";
import { hideBank } from "../base.js";
import { itemView, rating } from "../catalog.js";
import { newsFor } from "../news.js";
import { paperView, papersOf } from "../papers.js";

export const shopView = (c, r) => {
  const d = r.data,
    money = canDo(c.as?.job, "money");
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    phone: r.phone || "",
    email: r.email || "",
    status: r.status,
    open: r.open,
    veg: r.veg,
    lat: r.lat,
    lng: r.lng,
    sample: r.sample,
    rating: rating(r),
    votes: r.votes,
    orders: r.orders,
    since: r.created,
    state: restState(r, c.now),
    area: d.area || "",
    address: d.address || "",
    cuisines: d.cuisines || [],
    photo: d.photo || "",
    about: d.about || "",
    cost2: d.cost2 || 0,
    hours: d.hours || cleanHours([]),
    special: d.special || {},
    holidays: d.holidays || [],
    prep: d.prep || 20,
    packing: d.packing || 0,
    minOrder: d.minOrder || 0,
    radiusKm: d.radiusKm || c.s.fees.maxKm,
    publicPhone: d.publicPhone || "",
    riderNote: d.riderNote || "",
    notice: d.notice || "",
    autoAccept: !!d.autoAccept,
    maxLive: d.maxLive || 0,
    noCash: !!d.noCash,
    noLater: !!d.noLater,
    owner: d.owner || "",
    legalName: d.legalName || "",
    fssai: d.fssai || "",
    gstin: d.gstin || "",
    upi: money ? d.upi || "" : "",
    bank: money ? hideBank(d.bank) || null : null,
    commission: money ? (d.commission ?? c.s.resto.commission) : 0,
    cats: d.cats || [],
    pausedUntil: d.pausedUntil > c.now ? d.pausedUntil : 0,
    pausedFor: d.pausedUntil > c.now ? d.pausedFor || "" : "",
    busyUntil: d.busyUntil > c.now ? d.busyUntil : 0,
    busyExtra: d.busyExtra || 0,
    note: d.reviewNote || ""
  };
};
/** A dish with everything its owner can change, not only what customers see. */
export const fullItem = i => ({
  ...itemView(i),
  on: i.active,
  base: i.price,
  pos: i.pos,
  sold: i.sold,
  tags: i.data.tags || "",
  pack: i.data.pack || 0,
  was: i.data.was || 0,
  hours: i.data.times || []
});
/** What still needs doing before a new restaurant can go live. */
export const todo = (r, items, papers) =>
  [
    ["photo", "Add a cover photo", !!r.data.photo],
    ["menu", "Add at least five dishes", items.length >= 5],
    ["hours", "Set your opening hours", (r.data.hours || []).some(d => d.length)],
    [
      "papers",
      "Send a photo of your FSSAI certificate",
      papers.some(p => p.kind === "fssai" && p.state !== "fix")
    ],
    ["bank", "Add where you get paid", !!(r.data.upi || r.data.bank)]
  ].map(([id, text, done]) => ({ id, text, done }));

/** Everything the app needs once, when it opens. */
export async function boot(c) {
  const r = c.shop,
    [items, papers, news] = await Promise.all([
      c.db.all("items", { rid: r.id }, { order: "pos" }),
      papersOf(c, "resto", r.id),
      newsFor(c, "resto")
    ]);
  return {
    now: c.now,
    me: { ...c.as, title: JOBS[c.as.job].name, can: JOBS[c.as.job].can },
    shop: shopView(c, r),
    menu: items.map(fullItem),
    papers: papers.filter(p => p.state !== "old").map(p => paperView(p, "resto", c.now)),
    push: await c.io.pushKey(),
    news,
    brand: c.s.brand,
    preview: c.s.preview,
    acceptMin: c.s.resto.acceptMin,
    maxKm: c.s.fees.maxKm,
    gst: !!c.s.brand.gstin,
    canPhoto: true,
    todo: todo(r, items, papers)
  };
}
