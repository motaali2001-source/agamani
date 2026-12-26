import { clamp, km, roadKm, uniq } from "../core/util.js";
import { madeAt, restState, timesText } from "../core/hours.js";
import { prepOf, promise } from "../core/eta.js";
import { couponText, deliveryFee } from "../core/pricing.js";
import { couponLive, visible } from "./orders.js";
// The browsing side: restaurants, menus and the cards shown in lists. Read-only, and kept in memory for a few seconds.

const kept = new WeakMap();
const LIFE = 8000;
export const dropCatalog = db => kept.delete(db);
async function everything(c) {
  const k = kept.get(c.db);
  if (k && c.now - k.at < LIFE && c.now >= k.at) return k;
  const [rests, items, coupons] = await Promise.all([
    c.db.all("restaurants", { status: "live" }),
    c.db.all("items", {}, { order: "rid, pos", limit: 20000 }),
    c.db.all("coupons", { active: true })
  ]);
  const menus = new Map();
  for (const row of items) {
    // A dish that is only made at some hours is off the menu the rest of the day, and says when it is made.
    const it = row.active && !madeAt(row, c.now) ? { ...row, active: false, later: true } : row;
    if (menus.has(it.rid)) menus.get(it.rid).push(it);
    else menus.set(it.rid, [it]);
  }
  const v = { at: c.now, rests, menus, coupons };
  kept.set(c.db, v);
  return v;
}

export const spotOf = (c, q) => {
  const lat = Number(q.lat),
    lng = Number(q.lng);
  return q.lat && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { lat, lng }
    : { lat: c.s.city.lat, lng: c.s.city.lng };
};
export const rating = r => (r.votes ? Math.round((r.stars / r.votes) * 10) / 10 : 0);
export const reachOf = (c, rest) => Math.min(rest.data.radiusKm || c.s.fees.maxKm, c.s.fees.maxKm);

export const itemView = it => ({
  id: it.id,
  name: it.name,
  descr: it.descr,
  cat: it.cat,
  diet: it.diet,
  photo: it.photo,
  on: it.active,
  back: it.back_at,
  best: it.best,
  sold: it.sold >= 10 ? Math.floor(it.sold / 10) * 10 : 0, // rounded down, so "40+ ordered" is always true
  serves: it.data.serves || 0,
  price: it.data.sizes?.length ? Math.min(...it.data.sizes.map(s => s.price)) : it.price,
  was: !it.data.sizes?.length && it.data.was > it.price ? it.data.was : 0,
  most: it.data.most || 0,
  marks: it.data.marks || [],
  times: timesText(it.data.times),
  later: !!it.later,
  sizes: it.data.sizes || [],
  groups: it.data.groups || []
});
/** A dish as a caption on a restaurant's card. */
export const dishThumb = i => ({
  id: i.id,
  name: i.name,
  photo: i.photo,
  price: itemView(i).price,
  diet: i.diet
});
/** The kitchen's own running offer. Offers from Agamani itself apply everywhere, so cards don't repeat them. */
function ownOffer(c, coupons, rid) {
  const running = k => !k.data.hidden && !(k.data.ends && k.data.ends < c.now) && !(k.data.starts > c.now);
  const k = coupons.find(x => x.rid === rid && couponLive(c, x) && running(x));
  return k ? { code: k.id, text: couponText(k) } : null;
}
/** What a restaurant looks like in a list. */
export function cardOf(c, rest, items, coupons, spot) {
  const state = restState(rest, c.now),
    road = roadKm(rest, spot),
    d = rest.data;
  const shown = items
    .filter(i => i.active && i.photo)
    .sort((a, b) => b.best - a.best || b.sold - a.sold || a.pos - b.pos);
  return {
    id: rest.id,
    slug: rest.slug,
    name: rest.name,
    area: d.area,
    cuisines: d.cuisines || [],
    photo: d.photo || shown[0]?.photo || "",
    veg: rest.veg,
    cost2: d.cost2 || 0,
    sample: rest.sample,
    rating: rating(rest),
    votes: rest.votes,
    orders: rest.orders,
    isNew: c.now - rest.created < 30 * 864e5 && !rest.votes,
    featured: !!d.featured,
    dishes: shown.slice(0, 5).map(dishThumb),
    km: road,
    far: road > reachOf(c, rest),
    eta: promise({ prep: prepOf(rest, c.now), road, speed: c.s.speed, slow: c.s.surge.on }),
    fee: deliveryFee(c.s.fees, road),
    open: state.open,
    reason: state.reason,
    opensAt: state.opensAt,
    closesAt: state.closesAt,
    offer: ownOffer(c, coupons, rest.id)
  };
}
/** Restaurants that deliver to a spot, each with its menu and card. */
export async function placesNear(c, spot, { far = false } = {}) {
  const { rests, menus, coupons } = await everything(c);
  return rests
    .filter(r => visible(c, r) && (far || km(r, spot) * 1.3 <= reachOf(c, r)))
    .map(rest => {
      const items = menus.get(rest.id) || [];
      return { rest, items, card: cardOf(c, rest, items, coupons, spot) };
    })
    .filter(p => p.items.length);
}
export async function onePlace(c, slug, spot) {
  const { rests, menus, coupons } = await everything(c);
  const rest = rests.find(r => r.slug === slug || r.id === slug);
  if (!rest || !visible(c, rest)) return null;
  const items = menus.get(rest.id) || [];
  return { rest, items, card: cardOf(c, rest, items, coupons, spot) };
}
/** Dishes grouped under their headings, in the restaurant's own order. Sold-out dishes sink to the end of each group. */
export function menuOf(rest, items) {
  const order = uniq([...(rest.data.cats || []), ...items.map(i => i.cat)]);
  return order
    .map(cat => ({
      cat,
      items: items
        .filter(i => i.cat === cat)
        .sort((a, b) => b.active - a.active || a.pos - b.pos)
        .map(itemView)
    }))
    .filter(g => g.items.length);
}
export const pageOf = (list, page, size = 20) =>
  list.slice(clamp(Number(page) || 0, 0, 1000) * size, (clamp(Number(page) || 0, 0, 1000) + 1) * size);
