import { DAY, MIN, Refuse, km } from "../core/util.js";
import { newId } from "../core/crypto.js";
import { offersAtOnce, rankRiders, seekFrom } from "../core/dispatch.js";
import { riderPay } from "../core/pricing.js";
import { audit, need, tell } from "./base.js";
import { warnPapers } from "./papers.js";
import { LIVE_NOW, cancelOrder, move, reachedKitchen, releaseTime, sweepPayments } from "./orders.js";
// Everything that happens on its own. There is no always-on server, so each open app nudges this along
// (at most once every three seconds across all servers), and /api/tick can be called by a cron job as well.

/** True for one caller per interval, decided by a single conditional update in the database. */
async function myTurn(c, name, every) {
  if ((await c.db.set("limits", { id: name, reset: { lte: c.now } }, { reset: c.now + every })).length)
    return true;
  return !!(await c.db.addOnce("limits", { id: name, n: 0, reset: c.now + every }));
}

export async function tick(c) {
  if (!(await myTurn(c, "tick", 3000))) return;
  for (const job of [releaseScheduled, expireUnanswered, dispatch, sweepPayments, restock, restRiders]) {
    try {
      await job(c);
    } catch (e) {
      console.error("tick", job.name, e);
    }
  }
  if (await myTurn(c, "tidy", DAY))
    for (const job of [tidy, warnPapers]) await job(c).catch(e => console.error(job.name, e));
}

async function releaseScheduled(c) {
  for (const o of await c.db.all(
    "orders",
    { status: "scheduled", sched_at: { lt: c.now + 3 * 60 * MIN } },
    { order: "sched_at", limit: 20 }
  ))
    if ((await releaseTime(c, o)) <= c.now)
      await reachedKitchen(c, await move(c, o.id, "release", "system").catch(ignoreRefusal));
}
const ignoreRefusal = e => {
  if (!(e instanceof Refuse)) throw e;
};

/** A restaurant that doesn't answer loses the order; after three in a row it is paused for an hour. */
async function expireUnanswered(c) {
  const wait = c.s.resto.acceptMin * MIN;
  for (const o of await c.db.all(
    "orders",
    { status: "placed", placed_at: { lt: c.now - Math.min(wait, 2 * MIN) } },
    { order: "placed_at", limit: 20 }
  )) {
    if (o.placed_at < c.now - wait) {
      const done = await cancelOrder(
        c,
        o.id,
        "reject",
        "system",
        `${o.data.rest.name} didn't answer in time.`
      ).catch(ignoreRefusal);
      if (!done) continue;
      const rest = await c.db.inc("restaurants", o.rid, { missed: 1 });
      if (rest?.missed >= 3) await pauseForMissing(c, rest);
    } else if (!o.data.nudged) {
      await c.db.tx(async t => {
        const now = await t.get("orders", o.id, { lock: true });
        if (now.status === "placed") await t.set("orders", o.id, { data: { ...now.data, nudged: true } });
      });
      await tell(c, "resto", o.rid, {
        title: `Order ${o.code} is waiting`,
        body: "Accept it now or it will be cancelled.",
        ring: true,
        tag: `order-${o.id}`
      });
    }
  }
}
async function pauseForMissing(c, rest) {
  await c.db.set("restaurants", rest.id, {
    missed: 0,
    data: { ...rest.data, pausedUntil: c.now + 60 * MIN }
  });
  await tell(c, "resto", rest.id, {
    title: "Orders are paused for an hour",
    body: "Three orders in a row weren't answered. Open the app to start again.",
    ring: true
  });
  await tell(c, "admin", "admin", {
    title: `${rest.name} was paused`,
    body: "It missed three orders in a row."
  });
  await audit(c, "restaurant paused after missed orders", rest.id);
}

/* ---------- finding a rider ---------- */
/** Riders on duty, each with the orders they already carry. */
async function ridersOnDuty(c) {
  const riders = (
    await c.db.all("riders", { online: true, status: "live", seen: { gt: c.now - 5 * MIN } })
  ).filter(r => !(r.data.break > c.now)); // on a break: finishes what they carry, gets nothing new
  if (!riders.length) return [];
  const tasks = await c.db.all("orders", { did: riders.map(r => r.id), status: LIVE_NOW });
  const skipped = await c.db.all("asks", {
    did: riders.map(r => r.id),
    state: ["declined", "expired"],
    created: { gt: c.now - 60 * MIN }
  });
  return riders.map(r => ({
    ...r,
    idleSince: r.idle,
    tasks: tasks.filter(o => o.did === r.id),
    skips: skipped.filter(a => a.did === r.id).length
  }));
}
async function dispatch(c) {
  await c.db.set("asks", { state: "sent", expires: { lte: c.now } }, { state: "expired" });
  const waiting = (
    await c.db.all(
      "orders",
      { status: ["preparing", "ready"], did: null },
      { order: "accepted_at", limit: 30 }
    )
  ).filter(o => seekFrom(o, c.s) <= c.now);
  if (!waiting.length) return;
  const riders = await ridersOnDuty(c);
  if (!riders.length) return;
  for (const o of waiting) await askRiders(c, o, riders);
}
async function askRiders(c, o, riders) {
  const [asks, shop] = await Promise.all([c.db.all("asks", { oid: o.id }), c.db.get("restaurants", o.rid)]);
  if (asks.some(a => a.state === "sent") || !shop) return;
  const asked = new Set(asks.map(a => a.did));
  const busy = new Set(
    (await c.db.all("asks", { state: "sent", did: riders.map(r => r.id) })).map(a => a.did)
  );
  const best = rankRiders({
    order: o,
    shop,
    riders: riders.filter(r => !busy.has(r.id)),
    asked,
    settings: c.s,
    now: c.now
  }).slice(0, offersAtOnce(asked.size));
  const pay = riderPay(c.s, { roadKm: o.data.road, surge: o.data.fees?.surge || 0 }).total + o.data.bill.tip;
  for (const r of best) {
    await c.db.add("asks", {
      id: newId(14),
      oid: o.id,
      did: r.id,
      state: "sent",
      pay,
      away: r.km,
      created: c.now,
      expires: c.now + c.s.dispatch.offerSec * 1000
    });
    await tell(c, "rider", r.id, {
      title: "New delivery",
      body: `${o.data.rest.name}, ${r.km} km away`,
      ring: true,
      tag: `ask-${o.id}`
    });
  }
}
/** Orders nobody took within two minutes are open to every rider nearby. */
export async function openOrders(c, rider) {
  if (rider.lat == null) return [];
  const list = (
    await c.db.all(
      "orders",
      { status: ["preparing", "ready"], did: null },
      { order: "accepted_at", limit: 20 }
    )
  ).filter(o => c.now - Math.max(seekFrom(o, c.s), o.accepted_at) > 2 * MIN);
  const shops = list.length ? await c.db.all("restaurants", { id: [...new Set(list.map(o => o.rid))] }) : [];
  return list
    .map(o => ({ o, shop: shops.find(s => s.id === o.rid) }))
    .filter(x => x.shop && km(rider, x.shop) <= c.s.dispatch.far)
    .map(x => ({ ...x, away: Math.round(km(rider, x.shop) * 10) / 10 }));
}
/** Gives an order to a rider. Both rows are locked, so two riders can't take one order and one rider can't take three. */
export async function takeOrder(c, riderId, oid, { byAdmin = false } = {}) {
  const o = await c.db.tx(async t => {
    const order = need(await t.get("orders", oid, { lock: true }), "That order");
    const rider = need(await t.get("riders", riderId, { lock: true }), "That rider");
    if (order.did === riderId) return order;
    if (order.did) throw new Refuse("Another rider has taken this order.", 409, "taken");
    if (!["preparing", "ready"].includes(order.status))
      throw new Refuse("This order isn't available any more.", 409, "too_late");
    if (rider.status !== "live") throw new Refuse("This rider account isn't active.", 403);
    if ((await t.count("orders", { did: riderId, status: LIVE_NOW })) >= 2 && !byAdmin)
      throw new Refuse("Finish one of your deliveries first.", 409, "full");
    if (order.pay === "cod" && rider.cash + order.total > c.s.rider.cashLimit && !byAdmin)
      throw new Refuse(
        "You're carrying a lot of cash. Deposit it before taking another cash order.",
        409,
        "cash_limit"
      );
    await t.set("asks", { oid, state: "sent", did: { not: riderId } }, { state: "gone" });
    await t.set("asks", { oid, did: riderId }, { state: "taken" });
    return t.set("orders", oid, {
      did: riderId,
      stage: "to_shop",
      updated: c.now,
      data: {
        ...order.data,
        atShop: 0,
        log: [...order.data.log, { act: "rider", who: byAdmin ? "admin" : "rider", at: c.now }]
      }
    });
  });
  await tell(c, "resto", o.rid, {
    title: `Rider found for ${o.code}`,
    body: "They're on the way to you.",
    tag: `order-${o.id}`
  });
  if (byAdmin)
    await tell(c, "rider", riderId, {
      title: "You've been given a delivery",
      body: o.data.rest.name,
      ring: true
    });
  return o;
}
/** Takes the order away from its rider before pickup and starts looking for another. */
export async function dropOrder(c, oid, riderId, reason, who = "rider") {
  const o = await c.db.tx(async t => {
    const order = need(await t.get("orders", oid, { lock: true }), "That order");
    if (riderId && order.did !== riderId) throw new Refuse("This isn't your delivery.", 403);
    if (!["preparing", "ready"].includes(order.status))
      throw new Refuse("You already have the food. Call support if you can't finish.", 409, "too_late");
    await t.set("asks", { oid, did: order.did }, { state: "declined" });
    if (order.did) await t.set("riders", order.did, { idle: c.now });
    return t.set("orders", oid, {
      did: null,
      stage: "none",
      updated: c.now,
      data: {
        ...order.data,
        atShop: 0,
        log: [...order.data.log, { act: "rider_left", who, at: c.now, note: reason }]
      }
    });
  });
  await tell(c, "resto", o.rid, {
    title: `Finding another rider for ${o.code}`,
    body: "The first rider can't make it.",
    tag: `order-${o.id}`
  });
  await audit(c, "rider left order", o.code, { reason });
  return o;
}

/* ---------- housekeeping ---------- */
async function restock(c) {
  await c.db.set("items", { active: false, back_at: { gt: 0, lte: c.now } }, { active: true, back_at: 0 });
}
/** Riders whose phone has been silent for ten minutes go off duty unless they're mid-delivery. */
const SILENT = 10 * MIN;
async function restRiders(c) {
  for (const r of await c.db.all("riders", { online: true, seen: { lt: c.now - SILENT } }, { limit: 50 }))
    await restRider(c, r);
}
async function restRider(c, r) {
  if (await c.db.count("orders", { did: r.id, status: LIVE_NOW })) return false;
  return (await c.db.set("riders", { id: r.id, seen: r.seen }, { online: false })).length > 0;
}
/**
 * Called before a rider's phone is heard again. If it was silent all night, yesterday's shift is over, even when no
 * other app was open to notice: starting again means today's photo and papers that are still in date.
 */
export async function backFromSilence(c) {
  const r = c.rider;
  if (r.online && c.now - r.seen > SILENT && (await restRider(c, r))) c.rider = { ...r, online: false };
}
async function tidy(c) {
  await c.db.del("sessions", { expires: { lt: c.now } });
  await c.db.del("codes", { created: { lt: c.now - DAY } });
  await c.db.del("limits", { reset: { lt: c.now - DAY } });
  await c.db.del("asks", { created: { lt: c.now - 14 * DAY } });
  await c.db.del("messages", { created: { lt: c.now - 90 * DAY } });
  await c.db.del("photos", { kind: ["proof", "help"], created: { lt: c.now - 90 * DAY } });
  await c.io.photos.clear(["proof", "help"], c.now - 90 * DAY);
  // Photos taken before a day's work are only needed for a while, and old versions of a paper not for long after the new one.
  await c.db.del("papers", { kind: "duty", created: { lt: c.now - 45 * DAY } });
  await c.db.del("vault", { kind: "duty", created: { lt: c.now - 45 * DAY } });
  await c.db.del("vault", { kind: "loose", created: { lt: c.now - DAY } });
  await c.db.del("blasts", { created: { lt: c.now - 90 * DAY } });
}
