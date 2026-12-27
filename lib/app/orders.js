import { MIN, Refuse, clean, cleanLines, dayStart, inr, km, kmText, roadKm, sum } from "../core/util.js";
import { digits, newCode, newId, randomToken } from "../core/crypto.js";
import {
  couponText,
  couponWorth,
  makeBill,
  priceLine,
  restaurantShare,
  riderPay,
  shortBill,
  targetBonus
} from "../core/pricing.js";
import { liveEta, prepOf, promise, travelMin } from "../core/eta.js";
import { madeAt, restState, slots, timesText } from "../core/hours.js";
import { STATUS_TEXT, advance, canCancel, petals } from "../core/flow.js";
import { need, tell } from "./base.js";
import { dropCatalog } from "./catalog.js";

export const LIVE_NOW = ["placed", "preparing", "ready", "picked_up"];
const COUNTED = { nin: ["cancelled", "pending_payment"] };
export const couponLive = (c, k) => k && k.active && !(k.data.sample && !c.s.preview);
/** Restaurants a customer may see: approved ones, plus the samples while preview mode is on. */
export const visible = (c, r) => r.status === "live" && (!r.sample || c.s.preview);

/* ---------- working out a bill ---------- */
async function couponFor(c, code, user, lock) {
  if (!code) return null;
  const k = await c.db.get(
    "coupons",
    clean(code, 24)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, ""),
    { lock }
  );
  if (!couponLive(c, k)) return { missing: true };
  const ctx = { firstOrder: true, usedByUser: 0 };
  if (user) {
    ctx.firstOrder = !(await c.db.count("orders", { uid: user.id, status: COUNTED }));
    ctx.usedByUser = await c.db.count("coupon_uses", { coupon: k.id, uid: user.id });
  }
  return { row: k, ctx };
}
export async function couponsFor(c, rid, user) {
  const rows = (
    await c.db.all(
      "coupons",
      { active: true, or: [{ rid: null }, { rid }] },
      { order: "created desc", limit: 40 }
    )
  ).filter(
    k =>
      couponLive(c, k) && !k.data.hidden && !(k.data.ends && k.data.ends < c.now) && !(k.data.starts > c.now)
  );
  const first = user ? !(await c.db.count("orders", { uid: user.id, status: COUNTED })) : true;
  const uses = user ? await c.db.all("coupon_uses", { uid: user.id }) : [];
  return rows.map(k => ({
    row: k,
    ctx: { firstOrder: first, usedByUser: uses.filter(u => u.coupon === k.id).length }
  }));
}

/** Prices a cart from the stored menu. Never trusts a price from the browser. */
export async function quote(c, b, { user = null, lock = false } = {}) {
  const rest = need(await c.db.get("restaurants", String(b.rid || "")), "This restaurant");
  if (!visible(c, rest)) throw new Refuse("This restaurant isn't taking orders.", 409, "closed");
  const picks = Array.isArray(b.lines) ? b.lines.slice(0, 40) : [];
  if (!picks.length) throw new Refuse("Your cart is empty.", 400, "empty");
  const menu = new Map(
    (await c.db.all("items", { rid: rest.id, id: [...new Set(picks.map(p => String(p.id)))] })).map(i => [
      i.id,
      i
    ])
  );
  const lines = [],
    problems = [];
  for (const p of picks) {
    const it = menu.get(String(p.id));
    if (!it) {
      problems.push({ id: p.id, code: "gone", text: "One dish is no longer on the menu." });
      continue;
    }
    if (!it.active) {
      problems.push({ id: it.id, code: "sold_out", text: `${it.name} has run out.` });
      continue;
    }
    if (!madeAt(it, Number(b.schedAt) || c.now)) {
      problems.push({
        id: it.id,
        code: "not_now",
        text: `${it.name} is made from ${timesText(it.data.times)}.`
      });
      continue;
    }
    try {
      lines.push({ ...priceLine(it, p), key: String(p.key || "") });
    } catch (e) {
      if (!(e instanceof Refuse)) throw e;
      problems.push({ id: it.id, code: e.code, text: e.message });
    }
  }
  const spot = b.spot && Number.isFinite(b.spot.lat) ? b.spot : null,
    road = spot ? roadKm(rest, spot) : 2;
  const reach = Math.min(rest.data.radiusKm || c.s.fees.maxKm, c.s.fees.maxKm);
  const state = restState(rest, c.now),
    sched = Number(b.schedAt) || 0;
  const prep = prepOf(rest, c.now),
    times = rest.data.noLater
      ? []
      : slots(
          rest.data.hours,
          c.now,
          prep + travelMin(road, c.s.speed),
          rest.data.holidays,
          rest.data.special
        );
  if (spot && road > reach)
    problems.push({
      code: "far",
      text: `${rest.name} delivers up to ${kmText(reach)} away. This address is ${kmText(road)} away.`
    });
  if (sched && !times.includes(sched))
    problems.push({ code: "slot", text: "That delivery time has passed. Choose another." });
  if (!sched && !state.open)
    problems.push({
      code: "closed",
      text: `${rest.name} is closed. ${state.reason}.`,
      canSchedule: times.length > 0
    });
  if (!c.s.open.ordering)
    problems.push({
      code: "paused",
      text: c.s.open.note || "Ordering is paused for now. Please try again soon."
    });
  const items = sum(lines, l => l.total),
    min = rest.data.minOrder || 0;
  if (min && items < min)
    problems.push({ code: "min", text: `${rest.name} takes orders of ${inr(min)} or more.` });

  const plus = !!user && user.plus_until > c.now,
    offers = await couponsFor(c, rest.id, user);
  let picked = null,
    couponWhy = "";
  if (b.coupon) {
    const k = await couponFor(c, b.coupon, user, lock);
    if (k?.missing) couponWhy = "That code doesn't exist or has ended.";
    else picked = k;
  }
  const args = {
    lines,
    rest,
    settings: c.s,
    roadKm: road,
    plus,
    tip: Number(b.tip) || 0,
    now: c.now,
    pay: b.pay || ""
  };
  const bill = makeBill({
    ...args,
    coupon: picked?.row || null,
    couponCtx: picked?.ctx || {},
    credit: b.credit && user ? user.credit : 0
  });
  if (couponWhy) bill.couponWhy = couponWhy;
  const delivery = plus ? bill.delivery : bill.deliveryWas;
  return {
    rest,
    lines,
    problems,
    bill,
    road,
    spot,
    plus,
    sched,
    times,
    state,
    promise: promise({ prep, road, speed: c.s.speed, slow: c.s.surge.on }),
    couponRow: picked?.row && !bill.couponWhy ? picked.row : null,
    offers: offers
      .map(({ row, ctx }) => {
        const w = couponWorth(row, { items, delivery, now: c.now, rid: rest.id, pay: b.pay || "", ...ctx });
        return {
          code: row.id,
          title: row.data.title,
          text: couponText(row),
          off: w.freeDelivery ? delivery : w.off,
          why: w.why,
          short: w.short,
          mine: !!row.rid
        };
      })
      .sort((x, y) => !!x.why - !!y.why || y.off - x.off)
  };
}
export const quoteView = (c, q, user) => ({
  bill: q.bill,
  problems: q.problems,
  km: q.road,
  promise: q.promise,
  slots: q.times.slice(0, 40),
  offers: q.offers,
  credit: user?.credit || 0,
  plus: q.plus,
  open: q.state.open,
  closed: q.state.reason,
  lines: q.lines.map(l => ({
    key: l.key,
    id: l.id,
    name: l.name,
    size: l.size,
    extras: l.extras.map(e => e.name),
    qty: l.qty,
    unit: l.unit,
    total: l.total,
    diet: l.diet,
    note: l.note
  })),
  pay: {
    online: c.s.online.on && c.io.rzp.ready && !q.rest.sample,
    cod: c.s.cod.on && !q.rest.data.noCash && q.bill.total <= c.s.cod.max,
    codMax: q.rest.data.noCash ? 0 : c.s.cod.max,
    test: q.rest.sample
  }
});

/* ---------- placing an order ---------- */
export async function place(c, user, b) {
  const key = clean(b.key, 40).replace(/[^a-z0-9-]/gi, "");
  if (key.length < 8) throw new Refuse("Please try again.", 400, "no_key");
  const idem = `${user.id}:${key}`,
    again = await c.db.one("orders", { idem });
  if (again) return { order: again, repeat: true };
  if (!user.phone)
    throw new Refuse("Add your mobile number so the delivery partner can reach you.", 400, "need_phone");
  const addr = need(await c.db.get("addresses", String(b.address || "")), "That address");
  if (addr.uid !== user.id) throw new Refuse("That address wasn't found.", 404);
  if (km(addr, c.s.city) > c.s.city.radiusKm * 1.5)
    throw new Refuse(`We deliver around ${c.s.city.name} for now.`, 409, "far");
  const pay = b.pay === "online" ? "online" : "cod";
  if (
    (await c.db.count("orders", {
      uid: user.id,
      status: ["placed", "preparing", "ready", "picked_up", "scheduled"]
    })) >= 4
  )
    throw new Refuse(
      "You have four orders on the way already. Please wait for one to arrive.",
      409,
      "too_many"
    );

  const made = await c.db
    .tx(async t => {
      const me = await t.get("users", user.id, { lock: true });
      const q = await quote(
        { ...c, db: t },
        { ...b, pay, spot: { lat: addr.lat, lng: addr.lng } },
        { user: me, lock: true }
      );
      if (q.problems.length)
        throw new Refuse(q.problems[0].text, 409, q.problems[0].code, { quote: quoteView(c, q, me) });
      if (b.coupon && !q.couponRow)
        throw new Refuse(q.bill.couponWhy || "This offer doesn't apply any more.", 409, "coupon", {
          quote: quoteView(c, q, me)
        });
      if (Number(b.expect) !== q.bill.total)
        throw new Refuse(
          "The total has changed. Check the new bill before you order.",
          409,
          "price_changed",
          { quote: quoteView(c, q, me) }
        );
      if (pay === "online" && !(c.s.online.on && c.io.rzp.ready && !q.rest.sample))
        throw new Refuse("Online payment isn't available for this order.", 409, "no_online");
      if (pay === "cod" && q.rest.data.noCash)
        throw new Refuse(`${q.rest.name} takes online payment only.`, 409, "no_cod");
      if (pay === "cod" && !(c.s.cod.on && q.bill.total <= c.s.cod.max))
        throw new Refuse(
          c.s.cod.on
            ? `Cash on delivery works up to ${inr(c.s.cod.max)}. Please pay online.`
            : "Cash on delivery is off. Please pay online.",
          409,
          "no_cod"
        );
      const free = q.bill.total === 0,
        online = pay === "online" && !free,
        id = newId(14);
      if (q.bill.credit) {
        if (!(await t.inc("users", me.id, { credit: -q.bill.credit }, { credit: { gte: q.bill.credit } })))
          throw new Refuse("Your credit has changed. Please check the bill.", 409, "price_changed");
        await t.add("ledger", {
          id: newId(16),
          party: "user",
          who: me.id,
          kind: "spent",
          amount: -q.bill.credit,
          oid: id,
          created: c.now
        });
      }
      if (q.couponRow) {
        await t.inc("coupons", q.couponRow.id, { used: 1 });
        await t.add("coupon_uses", {
          id: newId(16),
          coupon: q.couponRow.id,
          uid: me.id,
          oid: id,
          created: c.now
        });
      }
      const forOther =
        b.other && clean(b.other.name, 60)
          ? {
              name: clean(b.other.name, 60),
              phone: String(b.other.phone || "")
                .replace(/\D/g, "")
                .slice(-10)
            }
          : null;
      if (forOther && !/^[6-9]\d{9}$/.test(forOther.phone))
        throw new Refuse(
          "Enter a 10-digit mobile number for the person receiving the order.",
          400,
          "bad_phone"
        );
      const start = q.sched ? releaseAt(q.rest, q.sched, q.road, c) : 0,
        waits = start > c.now;
      const o = await t.add("orders", {
        id,
        code: "AG" + newCode(5),
        idem,
        uid: me.id,
        rid: q.rest.id,
        did: null,
        status: online ? "pending_payment" : waits ? "scheduled" : "placed",
        stage: "none",
        pay,
        paid: free,
        total: q.bill.total,
        sample: q.rest.sample,
        lat: addr.lat,
        lng: addr.lng,
        created: c.now,
        placed_at: online || waits ? 0 : c.now,
        sched_at: q.sched,
        updated: c.now,
        data: {
          rest: {
            name: q.rest.name,
            area: q.rest.data.area,
            slug: q.rest.slug,
            photo: q.rest.data.photo,
            fssai: q.rest.data.fssai || "",
            gstin: q.rest.data.gstin || ""
          },
          lines: q.lines.map(({ key: _, ...l }) => l),
          bill: q.bill,
          road: q.road,
          promise: q.promise,
          addr: {
            label: addr.label,
            line: addr.line,
            area: addr.area,
            landmark: addr.landmark,
            note: clean(b.doorNote, 140) || addr.note,
            name: forOther?.name || addr.name || me.name,
            phone: forOther?.phone || addr.phone || me.phone
          },
          gift: !!forOther,
          customer: me.name,
          kitchen: cleanLines(b.kitchen, 200),
          cutlery: !!b.cutlery,
          leave: !!b.leave && (online || free),
          pin: digits(4),
          pickup: digits(4),
          share: randomToken(10),
          commission: q.rest.data.commission ?? c.s.resto.commission,
          fees: { surge: q.bill.surge },
          log: [{ act: "placed", who: "user", at: c.now }]
        }
      });
      await t.set("addresses", addr.id, { used: c.now });
      return { order: o, online, me };
    })
    .catch(async e => {
      if (e.code === "23505") {
        const o = await c.db.one("orders", { idem });
        if (o) return { order: o, repeat: true };
      }
      throw e;
    });
  if (made.repeat) return made;
  const o = made.order;
  if (o.status === "placed") {
    await ringRestaurant(c, o);
    made.order = await reachedKitchen(c, o);
  }
  if (made.online)
    made.pay = await startPayment(c, {
      kind: "order",
      ref: o.id,
      uid: user.id,
      amount: o.total,
      receipt: o.code,
      user: made.me
    });
  return made;
}
const releaseAt = (rest, sched, road, c) =>
  sched - (prepOf(rest, c.now) + travelMin(road, c.s.speed) + 12) * MIN;
export async function releaseTime(c, o) {
  const r = await c.db.get("restaurants", o.rid);
  return r ? releaseAt(r, o.sched_at, o.data.road, c) : 0;
}
const ringRestaurant = (c, o) =>
  tell(c, "resto", o.rid, {
    title: `New order ${o.code}`,
    body: `${sum(o.data.lines, l => l.qty)} items, ${inr(o.data.bill.items)}`,
    ring: true,
    tag: "order-" + o.id
  });

/** What happens by itself once an order reaches a kitchen: some accept straight away, and a full one stops new orders for a while. */
export async function reachedKitchen(c, o) {
  if (o?.status !== "placed") return o;
  const rest = await c.db.get("restaurants", o.rid);
  if (!rest) return o;
  if (rest.data.maxLive && !(rest.data.pausedUntil > c.now)) {
    const live = await c.db.count("orders", { rid: rest.id, status: ["placed", "preparing", "ready"] });
    if (live >= rest.data.maxLive) {
      await c.db.set("restaurants", rest.id, {
        data: { ...rest.data, pausedUntil: c.now + 30 * MIN, pausedFor: "full" }
      });
      dropCatalog(c.db);
    }
  }
  if (!rest.data.autoAccept) return o;
  try {
    return await move(c, o.id, "accept", "resto", { prep: prepOf(rest, c.now), auto: true });
  } catch (e) {
    if (!(e instanceof Refuse)) throw e;
    return o; // someone answered it a moment earlier
  }
}
/** A kitchen that stopped because it was full opens again as soon as it has room. */
export async function kitchenHasRoom(c, rid) {
  const rest = await c.db.get("restaurants", rid);
  if (!rest || rest.data.pausedFor !== "full" || !(rest.data.pausedUntil > c.now)) return;
  const live = await c.db.count("orders", { rid, status: ["placed", "preparing", "ready"] });
  if (live >= (rest.data.maxLive || Infinity)) return;
  await c.db.set("restaurants", rid, { data: { ...rest.data, pausedUntil: 0, pausedFor: "" } });
  dropCatalog(c.db);
}

/* ---------- moving an order along ---------- */
async function sendTell(c, o, list) {
  for (const m of list) {
    const who = m.to === "user" ? o.uid : m.to === "resto" ? o.rid : m.to === "rider" ? o.did : "admin";
    await tell(c, m.to, who, { ...m, url: m.to === "user" ? `/order/${o.id}` : "", tag: `order-${o.id}` });
  }
}
/** Applies one step of the flow with the row locked. `more(t, before, patch)` can add writes to the same transaction. */
export async function move(c, id, act, who, x = {}, more = null, check = null) {
  const r = await c.db.tx(async t => {
    const o = need(await t.get("orders", id, { lock: true }), "That order");
    if (check) await check(o, t);
    const { patch, tell: list } = advance(o, act, who, x, c.now);
    if (more) await more(t, o, patch);
    return { before: o, after: await t.set("orders", id, patch), list };
  });
  await sendTell(c, r.after, r.list);
  if (["pick", "cancel", "reject"].includes(act)) await kitchenHasRoom(c, r.after.rid);
  return r.after;
}
/**
 * Takes dishes that turned out not to be there out of an order, and gives back what they cost.
 * picks: [{ at, qty }], where `at` is the line's place in the order.
 */
export async function takeOut(c, id, who, picks, check = null) {
  const seen = need(await c.db.get("orders", id), "That order"),
    lines = seen.data.lines,
    out = new Map();
  for (const p of Array.isArray(picks) ? picks.slice(0, 40) : []) {
    const at = Number(p?.at),
      line = lines[at];
    if (line) out.set(at, Math.min(line.qty, Math.max(1, Math.round(Number(p.qty) || line.qty))));
  }
  if (!out.size) throw new Refuse("Choose the dish that has run out.");
  const left = lines
      .map((l, i) => {
        const qty = l.qty - (out.get(i) || 0);
        return { ...l, qty, total: l.unit * qty };
      })
      .filter(l => l.qty > 0),
    gone = [...out].map(([i, qty]) => ({ id: lines[i].id, name: lines[i].name, qty, at: c.now }));
  if (!left.length)
    throw new Refuse("Nothing would be left. Decline or cancel the order instead.", 409, "nothing_left");
  const bill = shortBill(seen.data.bill, lines, left, c.s),
    back = seen.total - bill.total,
    credit = seen.data.bill.credit - bill.credit,
    paid = seen.pay === "online" && seen.paid;
  const o = await move(
    c,
    id,
    "short",
    who,
    {
      bill,
      lines: left,
      gone,
      names: gone.map(g => g.name).join(" and "),
      note: gone.map(g => `${g.qty} x ${g.name}`).join(", "),
      back:
        paid && back ? `${inr(back)} is going back to the way you paid.` : `You now pay ${inr(bill.total)}.`
    },
    async t => {
      if (credit <= 0) return;
      await t.inc("users", seen.uid, { credit });
      await t.add("ledger", {
        id: newId(16),
        party: "user",
        who: seen.uid,
        kind: "returned",
        amount: credit,
        oid: id,
        created: c.now,
        data: { code: seen.code }
      });
    },
    async (now, t) => {
      if (now.updated !== seen.updated)
        throw new Refuse("This order has just changed. Look at it again.", 409, "changed");
      if (check) await check(now, t);
    }
  );
  if (paid && back)
    await refund(c, o, back, `${gone.map(g => g.name).join(", ")} not available`, "", { short: true });
  return c.db.get("orders", id);
}
/** Cancels or rejects, and puts everything back: credit, coupon, the rider's slot, and the money. */
export async function cancelOrder(c, id, act, who, reason, check = null, { keepMoney = false } = {}) {
  const paidOnline = o => o.pay === "online" && o.paid && !keepMoney;
  const seen = need(await c.db.get("orders", id), "That order");
  const o = await move(
    c,
    id,
    act,
    who,
    { reason, refund: paidOnline(seen) ? `${inr(seen.total)} is going back to the way you paid.` : "" },
    async (t, before) => {
      const credit = before.data.bill.credit;
      if (credit && !keepMoney) {
        await t.inc("users", before.uid, { credit });
        await t.add("ledger", {
          id: newId(16),
          party: "user",
          who: before.uid,
          kind: "returned",
          amount: credit,
          oid: id,
          created: c.now
        });
      }
      if (before.data.bill.coupon && (await t.del("coupon_uses", { oid: id })))
        await t.inc("coupons", before.data.bill.coupon, { used: -1 });
      await t.set("asks", { oid: id, state: "sent" }, { state: "gone" });
      if (before.did) await t.set("riders", before.did, { idle: c.now });
    },
    check
  );
  if (paidOnline(seen)) await refund(c, o, o.total, reason);
  return c.db.get("orders", id);
}

/** After delivery: what the restaurant and the rider earned, cash in the rider's hand, referral credit. */
export async function delivered(c, t, o) {
  const earn = (party, who, kind, amount, data = {}) =>
    t.add("ledger", {
      id: newId(16),
      party,
      who,
      kind,
      amount,
      oid: o.id,
      created: c.now,
      data: { code: o.code, sample: o.sample, ...data }
    });
  const { bill } = o.data;

  const share = restaurantShare(bill, o.data.commission, c.s);
  await earn("resto", o.rid, "order", share.net, share);
  await t.inc("restaurants", o.rid, { orders: 1 });
  for (const line of o.data.lines) await t.inc("items", line.id, { sold: line.qty });

  if (o.did) {
    const waited = o.data.atShop
      ? Math.max(0, (o.picked_at - Math.max(o.data.atShop, o.accepted_at)) / MIN)
      : 0;
    const pay = riderPay(c.s, { roadKm: o.data.road, waitMin: waited, surge: o.data.fees?.surge || 0 });
    await earn("rider", o.did, "trip", pay.total, { ...pay, km: o.data.road });
    if (bill.tip) await earn("rider", o.did, "tip", bill.tip);
    const trips = await t.count("ledger", {
      party: "rider",
      who: o.did,
      kind: "trip",
      created: { gte: dayStart(c.now) }
    });
    const bonus = targetBonus(c.s, trips) - targetBonus(c.s, trips - 1);
    if (bonus > 0) await earn("rider", o.did, "bonus", bonus, { trips });
    const cash = o.pay === "cod" && !o.data.qrPaid ? o.total : 0;
    if (cash) await earn("cash", o.did, "collected", cash);
    await t.inc("riders", o.did, { trips: 1, cash });
    await t.set("riders", o.did, { idle: c.now });
  }
  const user = await t.inc("users", o.uid, { orders: 1 });
  if (user?.orders === 1) await rewardReferrer(c, t, user, o);
}
/** The friend who invited this customer gets credit once the first real order arrives. */
async function rewardReferrer(c, t, user, o) {
  const { on, get, min } = c.s.refer;
  if (!on || !user.ref_by || user.ref_by === user.id || o.data.bill.items < min) return;
  const friend = await t.inc("users", user.ref_by, { credit: get }, { gone: false });
  if (!friend) return;
  const first = firstName(user.name);
  await t.add("ledger", {
    id: newId(16),
    party: "user",
    who: friend.id,
    kind: "referral",
    amount: get,
    oid: o.id,
    created: c.now,
    data: { friend: first }
  });
  c.after(() =>
    tell(c, "user", friend.id, {
      title: `${inr(get)} added to your credit`,
      body: `${first} got their first order.`,
      url: "/account"
    })
  );
}

/* ---------- payments ---------- */
export async function startPayment(c, { kind, ref, uid, amount, receipt, user, data = {} }) {
  const r = await c.io.rzp.createOrder({ amount, receipt, notes: { kind, ref } }).catch(e => {
    console.error("razorpay order", e.message);
    throw new Refuse(
      "Online payment isn't responding. Try again, or choose cash on delivery.",
      502,
      "pay_down"
    );
  });
  const p = await c.db.add("payments", {
    id: newId(16),
    kind,
    ref,
    uid,
    amount,
    status: "created",
    rzp_order: r.id,
    created: c.now,
    updated: c.now,
    data
  });
  return {
    id: p.id,
    key: c.io.rzp.keyId,
    order: r.id,
    amount,
    name: c.s.brand.name,
    test: c.io.rzp.test,
    prefill: { name: user.name, contact: user.phone || "", email: user.email || "" }
  };
}
/** Records a captured payment once, then releases the order or the membership it was for. Repeats do nothing. */
export async function settle(c, rzpOrder, pay, via) {
  const r = await c.db.tx(async t => {
    const p = await t.one("payments", { rzp_order: rzpOrder }, { lock: true });
    if (!p) return { unknown: true };
    if (p.status === "paid") return { p, done: true };
    const short = Number(pay.amount) < p.amount;
    await t.set("payments", p.id, {
      status: "paid",
      rzp_payment: pay.id,
      updated: c.now,
      data: { ...p.data, method: pay.method || "", via, got: Number(pay.amount) }
    });
    if (p.kind === "plus") {
      const u = await t.get("users", p.uid, { lock: true });
      if (u && !short)
        await t.set("users", u.id, {
          plus_until: Math.max(c.now, u.plus_until) + (p.data.days || 90) * 864e5
        });
      return { p, short, plus: true };
    }
    const o = await t.get("orders", p.ref, { lock: true });
    if (!o || o.status !== "pending_payment" || short) return { p, o, short, late: true };
    const { patch, tell: list } = advance(
      o,
      "paid",
      "system",
      { releaseAt: o.sched_at ? await releaseTime({ ...c, db: t }, o) : 0 },
      c.now
    );
    return { p, o: await t.set("orders", o.id, patch), list };
  });
  if (r.unknown) return { ok: false };
  if (r.late && r.o)
    await refund(
      c,
      r.o,
      Number(pay.amount),
      r.o.status === "cancelled"
        ? "Paid after the order was cancelled"
        : r.short
          ? "The amount didn't match"
          : "Paid twice",
      pay.id
    );
  if (r.list) {
    await sendTell(c, r.o, r.list);
    await reachedKitchen(c, r.o);
  }
  return { ok: !r.late && !r.short, order: r.o?.id || (r.p.kind === "order" ? r.p.ref : ""), kind: r.p.kind };
}
/** Sends money back to the card, UPI or bank it came from, never more than is left of the payment. */
export async function refund(c, o, amount, reason, paymentId = "", more = {}) {
  const paid = await c.db.one(
    "payments",
    paymentId ? { rzp_payment: paymentId } : { kind: "order", ref: o.id, status: "paid" }
  );
  if (!paid?.rzp_payment) return null;
  const row = await c.db.tx(async t => {
    await t.get("payments", paid.id, { lock: true });
    const back = await t.sum("payments", "amount", {
      kind: "refund",
      ref: paid.id,
      status: ["asked", "done"]
    });
    const left = Math.min(Math.round(amount), (paid.data.got || paid.amount) - back);
    return left > 0
      ? t.add("payments", {
          id: newId(16),
          kind: "refund",
          ref: paid.id,
          uid: o.uid,
          amount: left,
          status: "asked",
          created: c.now,
          updated: c.now,
          data: { oid: o.id, code: o.code, reason: clean(reason, 160), ...more }
        })
      : null;
  });
  if (!row) return null;
  return sendRefund(c, row, paid.rzp_payment);
}
export async function sendRefund(c, row, rzpPayment) {
  let ok = false;
  let rid = "";
  let note;
  try {
    const r = await c.io.rzp.refund(rzpPayment, row.amount, {
      order: row.data.code,
      reason: row.data.reason,
      id: row.id
    });
    ok = !!r.id;
    rid = r.id || "";
    note = r.status || "";
  } catch (e) {
    note = e.message;
    console.error("refund failed", row.data.code, e.message);
  }
  const saved = await c.db.set("payments", row.id, {
    status: ok ? "done" : "failed",
    updated: c.now,
    data: { ...row.data, rzp: rid, note }
  });
  await c.db.tx(async t => {
    const o = await t.get("orders", row.data.oid, { lock: true });
    if (o)
      await t.set("orders", o.id, {
        updated: c.now,
        data: {
          ...o.data,
          refunds: [
            ...(o.data.refunds || []).filter(r => r.id !== row.id),
            {
              id: row.id,
              amount: row.amount,
              ok,
              at: c.now,
              reason: row.data.reason,
              ...(row.data.by ? { by: row.data.by } : {}), // given by hand, not by the rules
              ...(row.data.short ? { short: true } : {}) // the total has already come down by this much
            }
          ]
        }
      });
  });
  if (!ok)
    await tell(c, "admin", "admin", {
      title: `Refund failed for ${row.data.code}`,
      body: `${inr(row.amount)}: ${note}`,
      ring: true
    });
  return saved;
}
/** Orders whose payment window was closed early: ask Razorpay what happened, and give up after 15 minutes. */
export async function sweepPayments(c, limit = 4) {
  for (const o of await c.db.all(
    "orders",
    { status: "pending_payment", created: { lt: c.now - 3 * MIN } },
    { order: "created", limit }
  )) {
    try {
      const p = await c.db.one("payments", { kind: "order", ref: o.id }, { order: "created desc" });
      const r = p?.rzp_order ? await c.io.rzp.orderPayment(p.rzp_order) : { payment: null };
      if (r.payment) await settle(c, p.rzp_order, r.payment, "sweep");
      else if (c.now - o.created > 15 * MIN && !r.busy)
        await cancelOrder(c, o.id, "cancel", "system", "The payment wasn't completed.");
    } catch (e) {
      console.error("sweep", o.code, e.message);
    }
  }
}

/* ---------- what each person may see of an order ---------- */
const firstName = n => String(n || "").split(" ")[0];
export const lineView = l => ({
  id: l.id,
  name: l.name,
  size: l.size,
  sizeId: l.sizeId,
  extras: l.extras,
  qty: l.qty,
  unit: l.unit,
  total: l.total,
  diet: l.diet,
  note: l.note,
  photo: l.photo
});
/** A customer sees the rider's first name, and the number only while the food is on its way. */
const riderCard = (r, live) =>
  r && {
    name: firstName(r.name),
    phone: live ? r.phone : "",
    vehicle: r.data.vehicle || "",
    plate: r.data.plate || "",
    photo: r.data.photo || "",
    stars: r.votes ? Math.round((r.stars / r.votes) * 10) / 10 : 0,
    trips: r.trips,
    checked: !!r.data.checkedAt // identity, licence and vehicle papers approved
  };
/** Who a message was written for. Rows from before `dest` existed were always between the customer and the rider. */
const destOf = m => m.dest || (m.sender === "user" ? "rider" : m.sender === "rider" ? "user" : "rider");
const talkFor = (messages, me) =>
  messages
    .filter(m => m.sender === me || destOf(m) === me)
    .map(m => ({ id: m.id, from: m.sender, to: destOf(m), text: m.body, at: m.created }));
export function customerView(c, o, { rest, rider, messages = [], review = null } = {}) {
  const d = o.data,
    live = LIVE_NOW.includes(o.status),
    spot =
      rider && live && c.now - rider.seen < 5 * MIN && rider.lat != null
        ? { lat: rider.lat, lng: rider.lng, seen: rider.seen }
        : null;
  return {
    id: o.id,
    code: o.code,
    status: o.status,
    stage: o.stage,
    text: o.status === "picked_up" && o.stage === "at_door" ? "At your door" : STATUS_TEXT[o.status],
    petals: petals(o),
    pay: o.pay,
    paid: o.paid,
    total: o.total,
    sample: o.sample,
    created: o.created,
    sched: o.sched_at,
    done: o.done_at || o.cancelled_at,
    placed: o.placed_at,
    accepted: o.accepted_at,
    picked: o.picked_at,
    prep: o.prep_min,
    eta: rest && (live || o.status === "scheduled") ? liveEta(o, rest, spot, c.s, c.now) : 0,
    promise: d.promise,
    rest: {
      id: o.rid,
      ...d.rest,
      phone: rest?.data?.publicPhone || "",
      lat: rest?.lat,
      lng: rest?.lng,
      address: rest?.data?.address || ""
    },
    lines: d.lines.map(lineView),
    bill: d.bill,
    km: d.road,
    addr: { ...d.addr, lat: o.lat, lng: o.lng },
    kitchen: d.kitchen,
    cutlery: d.cutlery,
    leave: d.leave,
    gift: d.gift,
    pin: live && !d.leave ? d.pin : "",
    share: d.share,
    rider: live || o.status === "delivered" ? riderCard(rider, live) : null,
    spot,
    messages: talkFor(messages, "user"),
    gone: d.gone || [],
    canCancel: canCancel(o, c.now),
    cancel: d.cancel || null,
    refunds: (d.refunds || []).map(({ by: _by, ...r }) => r), // which person at Agamani gave it stays with the team
    proof: d.proof || "",
    review: review && { food: review.food, ride: review.ride, body: review.body, reply: review.reply },
    log: (d.log || []).map(({ act, at }) => ({ act, at }))
  };
}
/** For a shared tracking link: progress only. No PIN, no phone numbers, no bill, no full address. */
export function shareView(c, o, { rest, rider }) {
  const v = customerView(c, o, { rest, rider });
  return {
    code: v.code,
    status: v.status,
    stage: v.stage,
    text: v.text,
    petals: v.petals,
    eta: v.eta,
    done: v.done,
    sched: v.sched,
    rest: { name: v.rest.name, area: v.rest.area, lat: v.rest.lat, lng: v.rest.lng },
    to: {
      name: firstName(o.data.addr.name),
      area: o.data.addr.area,
      lat: Math.round(o.lat * 500) / 500,
      lng: Math.round(o.lng * 500) / 500
    },
    rider: v.rider && { name: v.rider.name, vehicle: v.rider.vehicle },
    spot: v.spot
  };
}
export function kitchenView(c, o, { rider = null, messages = [], nth = 0 } = {}) {
  const d = o.data,
    b = d.bill,
    live = LIVE_NOW.includes(o.status);
  return {
    id: o.id,
    code: o.code,
    status: o.status,
    stage: o.stage,
    placed: o.placed_at,
    accepted: o.accepted_at,
    prep: o.prep_min,
    ready: o.ready_at,
    picked: o.picked_at,
    done: o.done_at || o.cancelled_at,
    sched: o.sched_at,
    by: o.placed_at + c.s.resto.acceptMin * MIN,
    readyBy: o.accepted_at + o.prep_min * MIN,
    delays: d.delays || 0,
    sample: o.sample,
    customer: firstName(d.customer),
    phone: live && c.s.resto.seePhone ? d.addr.phone : "",
    orders: nth,
    auto: !!d.auto,
    gone: d.gone || [],
    area: d.addr.area,
    km: d.road,
    lines: d.lines.map(lineView),
    kitchen: d.kitchen,
    cutlery: d.cutlery,
    items: b.items,
    packing: b.packing,
    off: b.offBy === "resto" ? b.off : 0,
    net: restaurantShare(b, d.commission, c.s).net,
    paid: o.pay === "online" ? "Paid online" : "Rider collects cash",
    pickup: live && o.status !== "picked_up" ? d.pickup : "",
    rider: rider && {
      name: rider.name,
      phone: rider.phone,
      stage: o.stage,
      vehicle: rider.data.vehicle || "",
      plate: rider.data.plate || "",
      photo: rider.data.photo || "",
      checked: !!rider.data.checkedAt
    },
    total: o.total,
    tax: b.gstFood,
    cancel: d.cancel || null,
    messages: talkFor(messages, "resto"),
    log: (d.log || []).map(({ act, at }) => ({ act, at }))
  };
}
export function tripView(c, o, { rest, messages = [] } = {}) {
  const d = o.data,
    live = LIVE_NOW.includes(o.status),
    carrying = o.status === "picked_up",
    cash = o.pay === "cod" && !d.qrPaid ? o.total : 0;
  return {
    id: o.id,
    code: o.code,
    status: o.status,
    stage: o.stage,
    accepted: o.accepted_at,
    readyBy: o.status === "ready" ? o.ready_at : o.accepted_at + o.prep_min * MIN,
    isReady: o.status !== "preparing",
    sample: o.sample,
    km: d.road,
    atShop: d.atShop || 0,
    atDoor: d.atDoor || 0,
    rest: {
      name: d.rest.name,
      address: rest?.data?.address || d.rest.area,
      note: rest?.data?.riderNote || "",
      phone: rest?.data?.publicPhone || rest?.phone || "",
      lat: rest?.lat,
      lng: rest?.lng
    },
    // The customer's name, number, address and position are shared only while the order is with this rider.
    to: {
      name: live ? d.addr.name : firstName(d.addr.name),
      phone: live ? d.addr.phone : "",
      line: live ? d.addr.line : "",
      area: d.addr.area,
      landmark: live ? d.addr.landmark : "",
      note: live ? d.addr.note : "",
      lat: live ? o.lat : 0,
      lng: live ? o.lng : 0
    },
    leave: d.leave,
    count: sum(d.lines, l => l.qty),
    lines: d.lines.map(l => ({ name: l.name, size: l.size, extras: l.extras.map(e => e.name), qty: l.qty })),
    cash,
    pay: o.pay,
    qr: carrying && o.pay === "cod" && !d.qrPaid && c.io.rzp.ready && c.io.rzp.qr && !o.sample,
    qrPaid: !!d.qrPaid,
    tip: d.bill.tip,
    pay_est: riderPay(c.s, { roadKm: d.road, surge: d.fees?.surge || 0 }).total + d.bill.tip,
    needProof: d.leave,
    pinTries: d.pinTries || 0,
    messages: talkFor(messages, "rider"),
    cancel: d.cancel || null,
    done: o.done_at || o.cancelled_at
  };
}
/** Loads the restaurant, rider and messages for a set of orders in three queries, not three per order. */
export async function withPeople(c, orders, { messages = false } = {}) {
  const ids = f => [...new Set(orders.map(f).filter(Boolean))];
  const [rests, riders, msgs] = await Promise.all([
    ids(o => o.rid).length ? c.db.all("restaurants", { id: ids(o => o.rid) }) : [],
    ids(o => o.did).length ? c.db.all("riders", { id: ids(o => o.did) }) : [],
    messages && orders.length
      ? c.db.all("messages", { oid: orders.map(o => o.id) }, { order: "created" })
      : []
  ]);
  const R = new Map(rests.map(r => [r.id, r])),
    D = new Map(riders.map(r => [r.id, r]));
  return orders.map(o => ({
    o,
    rest: R.get(o.rid),
    rider: D.get(o.did) || null,
    messages: msgs.filter(m => m.oid === o.id)
  }));
}
const WHO_ID = { user: o => o.uid, resto: o => o.rid, rider: o => o.did };
const FROM = {
  user: () => "Message from the customer",
  resto: o => `Message from ${o.data.rest.name}`,
  rider: () => "Message from the delivery partner",
  admin: () => "Message from Agamani"
};
/** One person on an order writes to another. dest: "user", "resto" or "rider". */
export async function addMessage(c, o, sender, text, dest = "") {
  text = clean(text, 300);
  dest ||= sender === "user" ? "rider" : sender === "rider" ? "user" : "rider";
  if (!WHO_ID[dest] || dest === sender) throw new Refuse("Choose who to write to.");
  if (!text) throw new Refuse("Type a message first.");
  if (!LIVE_NOW.includes(o.status)) throw new Refuse("This order is finished, so messages are closed.", 409);
  const who = WHO_ID[dest](o);
  if (!who) throw new Refuse("There's no rider on this order yet.", 409, "no_rider");
  const m = await c.db.add("messages", {
    id: newId(16),
    oid: o.id,
    sender,
    dest,
    body: text,
    created: c.now
  });
  await tell(c, dest, who, {
    title: dest === "resto" && sender === "user" ? `${o.code}: message from the customer` : FROM[sender](o),
    body: text,
    url: dest === "user" ? `/order/${o.id}` : "",
    tag: `msg-${o.id}`
  });
  return { id: m.id, from: sender, to: dest, text, at: m.created };
}
