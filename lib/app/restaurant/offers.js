import { DAY, Refuse, clean, fromIstDate, toInt } from "../../core/util.js";
import { couponText } from "../../core/pricing.js";
import { dropCatalog } from "../catalog.js";
import { shop } from "./access.js";
// Offers. A restaurant's own come out of its payout. The owner's panel uses the same form and the same checks.

const offerView = k => ({
  code: k.id,
  on: k.active,
  used: k.used,
  title: k.data.title,
  text: couponText(k),
  ...k.data
});
const dayOf = v => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? fromIstDate(v) : 0);
export function readOffer(c, b) {
  const kind = ["pct", "flat", "freedel"].includes(b.kind) ? b.kind : null,
    title = clean(b.title, 60);
  if (!kind) throw new Refuse("Choose the kind of offer.");
  if (title.length < 3) throw new Refuse("Give the offer a short name.");
  const value =
    kind === "pct" ? toInt(b.value, 0, 0, 100) : kind === "flat" ? toInt(b.value, 0, 0, 200000) : 0;
  if (kind === "pct" && (value < 5 || value > 80)) throw new Refuse("Choose between 5% and 80%.");
  if (kind === "flat" && value < 1000) throw new Refuse("The discount should be ₹10 or more.");
  const min = toInt(b.min, 0, 0, 1000000);
  if (kind === "flat" && min < value) throw new Refuse("The minimum order has to be more than the discount.");
  const starts = dayOf(b.starts),
    last = dayOf(b.ends),
    ends = last ? last + DAY - 1 : 0;
  if (ends && ends < c.now) throw new Refuse("Choose an end date in the future.");
  if (ends && starts > ends) throw new Refuse("The offer has to start before it ends.");
  return {
    title,
    kind,
    value,
    min,
    max: kind === "pct" ? toInt(b.max, 0, 0, 200000) : 0,
    perUser: toInt(b.perUser, 0, 0, 50),
    limit: toInt(b.limit, 0, 0, 1000000),
    first: !!b.first,
    online: !!b.online,
    hidden: !!b.hidden,
    starts,
    startsOn: starts ? b.starts : "",
    ends,
    endsOn: ends ? b.ends : ""
  };
}
export async function saveOffer(c, rid) {
  const code = clean(c.body.code, 16)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (code.length < 4) throw new Refuse("The code needs at least four letters or digits.");
  const old = await c.db.get("coupons", code),
    data = readOffer(c, c.body);
  if (old && old.rid !== rid) throw new Refuse("That code is already in use. Choose another.", 409, "taken");
  const active = c.body.on !== false,
    k = old
      ? await c.db.set("coupons", code, { active, data })
      : await c.db.add("coupons", { id: code, rid, active, created: c.now, data });
  dropCatalog(c.db);
  return { offer: offerView(k) };
}
const offers = async c => ({
  offers: (await c.db.all("coupons", { rid: c.shop.id }, { order: "created desc" })).map(offerView)
});
async function dropOffer(c) {
  await c.db.del("coupons", { id: c.params.code, rid: c.shop.id });
  dropCatalog(c.db);
  return { ok: true };
}
export const offerRoutes = {
  "GET /shop/offers": shop(offers, "offers"),
  "POST /shop/offers": shop(c => saveOffer(c, c.shop.id), "offers"),
  "DELETE /shop/offers/:code": shop(dropOffer, "offers")
};
