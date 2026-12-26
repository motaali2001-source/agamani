import { Refuse, pct, sum, clamp, inr } from "./util.js";
// The bill. The server and the browser both run this file; the server's answer is the one that counts.

/** One menu item with the chosen size and add-ons, priced from the stored menu. Throws a plain-language Refuse if the choice isn't valid. */
export function priceLine(item, pick) {
  const d = item.data || {},
    qty = clamp(Math.floor(Number(pick.qty) || 0), 1, 20);
  if (d.most && qty > d.most)
    throw new Refuse(`${item.name} is limited to ${d.most} in one order.`, 409, "too_many");
  let unit = item.price,
    size = "";
  if (d.sizes?.length) {
    const s = d.sizes.find(x => x.id === pick.size) || (pick.size ? null : d.sizes[0]);
    if (!s) throw new Refuse(`Choose a size for ${item.name}.`, 409, "menu_changed");
    unit = s.price;
    size = s.name;
  }
  const extras = [],
    chosen = new Set(pick.extras || []);
  let diet = item.diet;
  for (const g of d.groups || []) {
    const got = g.options.filter(o => chosen.has(o.id));
    if (got.length < (g.min || 0))
      throw new Refuse(
        `Choose ${g.min === 1 ? "one" : "at least " + g.min} from ${g.name} for ${item.name}.`,
        409,
        "menu_changed"
      );
    if (g.max && got.length > g.max)
      throw new Refuse(`Choose at most ${g.max} from ${g.name} for ${item.name}.`, 409, "menu_changed");
    for (const o of got) {
      if (o.off) throw new Refuse(`${o.name} has run out.`, 409, "sold_out");
      extras.push({ id: o.id, name: o.name, price: o.price });
      chosen.delete(o.id);
      if (o.diet === "nonveg") diet = "nonveg";
    }
  }
  if (chosen.size)
    throw new Refuse(`The options for ${item.name} have changed. Please choose again.`, 409, "menu_changed");
  unit += sum(extras, e => e.price);
  return {
    id: item.id,
    name: item.name,
    diet,
    size,
    sizeId: pick.size || "",
    extras,
    qty,
    unit,
    total: unit * qty,
    ...(d.pack ? { pack: d.pack } : {}),
    note: String(pick.note || "").slice(0, 120),
    photo: item.photo || ""
  };
}
/** Boxes that single dishes need, on top of the restaurant's packing for the whole order. */
const packOf = lines => sum(lines, l => (l.pack ? l.pack * l.qty : 0));

export function deliveryFee(fees, roadKm) {
  return fees.base + Math.max(0, Math.ceil(roadKm - fees.baseKm)) * fees.perKm;
}

/**
 * What a coupon is worth on this bill: { off, freeDelivery, why, short }. why is empty when it applies.
 * short is how much more food would unlock it, when that is all that's missing.
 */
export function couponWorth(c, { items, delivery, now, rid, firstOrder, usedByUser = 0, pay = "" }) {
  const d = c.data || {},
    no = (why, short = 0) => ({ off: 0, freeDelivery: false, why, short });
  if (!c.active || (d.starts && now < d.starts)) return no("This offer isn't running.");
  if (d.ends && now > d.ends) return no("This offer has ended.");
  if (c.rid && c.rid !== rid) return no("This offer is for another restaurant.");
  if (d.limit && c.used >= d.limit) return no("This offer has been used up.");
  if (d.first && !firstOrder) return no("Only for a first order.");
  if (d.perUser && usedByUser >= d.perUser)
    return no(
      d.perUser === 1 ? "You've already used this offer." : `You've used this offer ${d.perUser} times.`
    );
  if (d.online && pay === "cod") return no("Only when you pay online.");
  if (d.min && items < d.min) return no(`Add ${inr(d.min - items)} more to use this.`, d.min - items);
  if (d.kind === "freedel")
    return delivery > 0 ? { off: 0, freeDelivery: true, why: "", short: 0 } : no("Delivery is already free.");
  const off = d.kind === "pct" ? Math.min(pct(items, d.value), d.max || Infinity) : d.value;
  return { off: Math.min(Math.floor(off / 100) * 100, items), freeDelivery: false, why: "", short: 0 };
}
export function couponText(c) {
  const d = c.data || {};
  const what =
    d.kind === "pct"
      ? `${d.value}% off${d.max ? ` up to ${inr(d.max)}` : ""}`
      : d.kind === "freedel"
        ? "Free delivery"
        : `${inr(d.value)} off`;
  return what + (d.min ? ` above ${inr(d.min)}` : "");
}

/**
 * lines: from priceLine. rest: the restaurant row. roadKm: road distance. coupon: a coupon row or null.
 * Every figure is whole paise; the total is rounded to a rupee so cash orders need no change in paise.
 */
export function makeBill({
  lines,
  rest,
  settings: s,
  roadKm,
  coupon = null,
  couponCtx = {},
  plus = false,
  tip = 0,
  credit = 0,
  now,
  pay = ""
}) {
  const f = s.fees,
    items = sum(lines, l => l.total);
  const packing = clamp(rest.data?.packing || 0, 0, 10000) + packOf(lines);
  const surge = s.surge.on ? s.surge.amount : 0;
  const deliveryWas = deliveryFee(f, roadKm);
  let delivery = deliveryWas,
    freeBy = "";
  if (plus && s.plus.on && items >= s.plus.freeAbove && roadKm <= s.plus.maxKm) {
    delivery = 0;
    freeBy = "plus";
  }
  let off = 0,
    couponWhy = "",
    offBy = "";
  if (coupon) {
    const w = couponWorth(coupon, { items, delivery, now, rid: rest.id, pay, ...couponCtx });
    couponWhy = w.why;
    off = w.off;
    offBy = coupon.rid ? "resto" : "platform";
    if (w.freeDelivery) {
      delivery = 0;
      freeBy = "coupon";
    }
  }
  const small = items < f.smallBelow ? f.small : 0,
    platform = f.platform;
  const gstOn = !!s.brand.gstin;
  // A restaurant's own discount lowers the value of the food, so food GST is worked out after it.
  const foodValue = Math.max(0, items + packing - (offBy === "resto" ? off : 0));
  const gstFood = gstOn ? pct(foodValue, s.gst.food) : 0;
  const gstFees = gstOn ? pct(delivery + surge, s.gst.delivery) + pct(platform + small, s.gst.platform) : 0;
  tip = clamp(Math.round(tip) || 0, 0, 50000);
  const before = items + packing + delivery + surge + small + platform + gstFood + gstFees - off + tip;
  const used = clamp(Math.round(credit) || 0, 0, Math.max(0, before));
  const exact = before - used,
    total = Math.round(exact / 100) * 100;
  return {
    items,
    packing,
    delivery,
    deliveryWas,
    freeBy,
    surge,
    surgeLabel: s.surge.label,
    small,
    platform,
    gstFood,
    gstFees,
    off,
    offBy,
    coupon: coupon && !couponWhy ? coupon.id : "",
    couponWhy,
    tip,
    credit: used,
    round: total - exact,
    total,
    saved: off + (deliveryWas - delivery)
  };
}

/**
 * The bill once some dishes turned out not to be there. The discount stays, no fee grows, and the total never goes up.
 * lines: what is left. Returns the new bill; what goes back is the difference between the two totals and credits.
 */
export function shortBill(old, before, lines, s) {
  const items = sum(lines, l => l.total),
    packing = Math.max(0, old.packing - packOf(before) + packOf(lines)),
    off = Math.min(old.off, items),
    foodValue = Math.max(0, items + packing - (old.offBy === "resto" ? off : 0)),
    gstFood = old.gstFood ? Math.min(old.gstFood, pct(foodValue, s.gst.food)) : 0,
    due =
      items +
      packing +
      old.delivery +
      old.surge +
      old.small +
      old.platform +
      gstFood +
      old.gstFees -
      off +
      old.tip,
    credit = Math.min(old.credit, Math.max(0, due)),
    exact = due - credit,
    total = Math.min(old.total, Math.round(exact / 100) * 100);
  return {
    ...old,
    items,
    packing,
    off,
    gstFood,
    credit,
    round: total - exact,
    total,
    saved: off + (old.deliveryWas - old.delivery)
  };
}

/** What the restaurant is owed for a delivered order. */
export function restaurantShare(bill, commissionPct, s) {
  const gross = bill.items + bill.packing - (bill.offBy === "resto" ? bill.off : 0);
  const commission = pct(bill.items - (bill.offBy === "resto" ? bill.off : 0), commissionPct);
  const gst = s.brand.gstin ? pct(commission, s.gst.platform) : 0;
  return { gross, commission, gst, net: gross - commission - gst };
}
/** Rider pay for one trip. km counts from accepting the job to the customer's door. */
export function riderPay(s, { roadKm, waitMin = 0, surge = 0 }) {
  const r = s.rider,
    base = r.base + Math.round(Math.max(0, roadKm - r.baseKm) * r.perKm);
  const wait = Math.max(0, Math.floor(waitMin) - r.waitFree) * r.waitPer;
  return {
    base: Math.round(base / 100) * 100,
    wait,
    surge,
    total: Math.round(base / 100) * 100 + wait + surge
  };
}
export function targetBonus(s, trips) {
  return trips >= s.rider.target2 ? s.rider.bonus2 : trips >= s.rider.target1 ? s.rider.bonus1 : 0;
}
