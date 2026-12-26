import { DAY, Refuse, by, clean, dayStart, fromIstDate, sum, toInt } from "../../core/util.js";
import { newId } from "../../core/crypto.js";
import { nextOpen, restState } from "../../core/hours.js";
import { audit, need, tell } from "../base.js";
import { dropCatalog } from "../catalog.js";
import { LIVE_NOW, addMessage, cancelOrder, kitchenView, move, takeOut, withPeople } from "../orders.js";
import { tick } from "../tick.js";
import { shop } from "./access.js";
// Orders as the kitchen sees them. Every route only ever touches the signed-in restaurant's own rows.

const own = c => o => {
  if (o.rid !== c.shop.id) throw new Refuse("That order wasn't found.", 404, "not_found");
};
/** How many meals each of these customers has already had from here, so regulars can be greeted as such. */
async function timesHere(c, orders) {
  const uids = [...new Set(orders.map(o => o.uid))];
  if (!uids.length) return new Map();
  const past = await c.db.all("orders", { rid: c.shop.id, uid: uids, status: "delivered" }, { limit: 1000 }),
    n = new Map();
  for (const o of past) n.set(o.uid, (n.get(o.uid) || 0) + 1);
  return n;
}
async function live(c) {
  await tick(c);
  const r = (c.shop = { ...(await c.db.get("restaurants", c.shop.id)), as: c.as }),
    start = dayStart(c.now);
  const [orders, today, scheduled] = await Promise.all([
    c.db.all("orders", { rid: r.id, status: LIVE_NOW }, { order: "placed_at" }),
    c.db.all("orders", { rid: r.id, placed_at: { gte: start }, status: ["delivered", "cancelled"] }),
    c.db.all("orders", { rid: r.id, status: "scheduled" }, { order: "sched_at" })
  ]);
  const [people, times] = await Promise.all([
      withPeople(c, [...orders, ...scheduled], { messages: true }),
      timesHere(c, [...orders, ...scheduled])
    ]),
    view = x => kitchenView(c, x.o, { ...x, nth: (times.get(x.o.uid) || 0) + 1 }),
    done = today.filter(o => o.status === "delivered");
  return {
    now: c.now,
    state: restState(r, c.now),
    open: r.open,
    pausedUntil: r.data.pausedUntil > c.now ? r.data.pausedUntil : 0,
    pausedFor: r.data.pausedUntil > c.now ? r.data.pausedFor || "" : "",
    busyUntil: r.data.busyUntil > c.now ? r.data.busyUntil : 0,
    busyExtra: r.data.busyExtra || 0,
    autoAccept: !!r.data.autoAccept,
    orders: people.filter(x => x.o.status !== "scheduled").map(view),
    later: people.filter(x => x.o.status === "scheduled").map(view),
    today: {
      orders: done.length,
      sales: sum(done, o => o.data.bill.items),
      cancelled: today.length - done.length
    }
  };
}
const answer = async (c, o) => {
  const [x] = await withPeople(c, [o], { messages: true });
  return { order: kitchenView(c, x.o, x) };
};
async function accept(c) {
  const o = await move(
    c,
    c.params.id,
    "accept",
    "resto",
    { prep: toInt(c.body.prep, 20, 5, 120) },
    t => t.set("restaurants", c.shop.id, { missed: 0 }),
    own(c)
  );
  c.after(() => tick(c)); // a short order may need a rider straight away
  return answer(c, o);
}
export const tomorrow = (c, r) =>
  nextOpen(r.data.hours, dayStart(c.now) + DAY - 1, r.data.special, r.data.holidays) || dayStart(c.now) + DAY;
/** Takes dishes off the menu until tomorrow. Returns their names. */
async function runOut(c, ids) {
  if (!ids.length) return [];
  const rows = await c.db.set(
    "items",
    { rid: c.shop.id, id: ids },
    { active: false, back_at: tomorrow(c, c.shop) }
  );
  dropCatalog(c.db);
  return rows.map(i => i.name);
}
const listOf = v => (Array.isArray(v) ? v : []).map(String).slice(0, 20);
async function reject(c) {
  const names = await runOut(c, listOf(c.body.items)),
    reason = names.length
      ? `${names.join(", ")} ${names.length > 1 ? "have" : "has"} run out.`
      : clean(c.body.reason, 120) || "The restaurant couldn't take this order.";
  return answer(c, await cancelOrder(c, c.params.id, "reject", "resto", reason, own(c)));
}
async function cancelCooking(c) {
  const reason = clean(c.body.reason, 120);
  if (reason.length < 4) throw new Refuse("Say why, so the customer knows.");
  const o = await cancelOrder(c, c.params.id, "cancel", "resto", reason, o => {
    own(c)(o);
    if (!["preparing", "ready"].includes(o.status))
      throw new Refuse("This order can't be cancelled here. Call support.", 409);
  });
  await audit(c, "restaurant cancelled after accepting", o.code, { reason });
  return answer(c, o);
}
/** Some dishes aren't there after all: the rest is still made, and the customer gets the difference back. */
async function short(c) {
  const o = await takeOut(c, c.params.id, "resto", c.body.picks, own(c));
  if (c.body.hide)
    await runOut(
      c,
      o.data.gone.filter(g => g.at === c.now).map(g => g.id)
    );
  await audit(c, "dishes taken out of an order", o.code, { gone: o.data.gone });
  return answer(c, o);
}
const step =
  (act, extra = () => ({})) =>
  async c =>
    answer(c, await move(c, c.params.id, act, "resto", extra(c), null, own(c)));
async function write(c) {
  const o = need(await c.db.get("orders", c.params.id), "That order");
  own(c)(o);
  return { message: await addMessage(c, o, "resto", c.body.text, c.body.to === "user" ? "user" : "rider") };
}
/** Something is wrong with an order: support hears about it with the order attached. */
async function problem(c) {
  const o = need(await c.db.get("orders", c.params.id), "That order"),
    topic = clean(c.body.topic, 60),
    text = clean(c.body.text, 500);
  own(c)(o);
  if (topic.length < 3) throw new Refuse("Choose what is wrong.");
  await c.db.add("tickets", {
    id: newId(),
    kind: "resto",
    who: c.shop.id,
    oid: o.id,
    topic,
    status: "open",
    created: c.now,
    updated: c.now,
    data: { code: o.code, name: c.shop.name, talk: [{ by: "them", text: text || topic, at: c.now }] }
  });
  await tell(c, "admin", "admin", {
    title: `${c.shop.name}: ${topic}`,
    body: `${o.code}. ${text}`,
    ring: true,
    url: `/admin/orders?open=${o.id}`
  });
  return { ok: true };
}
async function history(c) {
  const q = clean(c.query.q, 12).toUpperCase(),
    where = {
      rid: c.shop.id,
      status: ["delivered", "cancelled"].includes(c.query.status)
        ? c.query.status
        : ["delivered", "cancelled"],
      created: { lt: Number(c.query.before) || c.now + DAY }
    };
  if (/^\d{4}-\d{2}-\d{2}$/.test(c.query.day || "")) {
    const a = fromIstDate(c.query.day);
    where.created = { gte: a, lt: Math.min(a + DAY, where.created.lt) };
  }
  if (q) where.code = { like: q };
  const rows = await c.db.all("orders", where, { order: "created desc", limit: 25 });
  return {
    orders: (await withPeople(c, rows)).map(x => kitchenView(c, x.o, x)),
    more: rows.length === 25 ? rows[24].created : 0
  };
}
/** What one day came to, the way a till prints it at closing time. */
async function daySheet(c) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(c.query.date || "") ? c.query.date : "",
    from = date ? fromIstDate(date) : dayStart(c.now),
    rows = await c.db.all(
      "orders",
      { rid: c.shop.id, placed_at: { gte: from, lt: from + DAY }, status: ["delivered", "cancelled"] },
      { order: "placed_at", limit: 2000 }
    );
  const done = rows.filter(o => o.status === "delivered"),
    dishes = new Map();
  for (const o of done)
    for (const l of o.data.lines) {
      const name = l.size ? `${l.name}, ${l.size}` : l.name,
        d = dishes.get(name) || { name, qty: 0, sales: 0 };
      d.qty += l.qty;
      d.sales += l.total;
      dishes.set(name, d);
    }
  const bill = f => sum(done, o => f(o.data.bill));
  return {
    from,
    orders: done.length,
    cancelled: rows.length - done.length,
    food: bill(b => b.items),
    packing: bill(b => b.packing),
    offers: bill(b => (b.offBy === "resto" ? b.off : 0)),
    online: done.filter(o => o.pay === "online").length,
    cash: done.filter(o => o.pay === "cod").length,
    commission: sum(done, o => {
      const v = kitchenView(c, o);
      return v.items + v.packing - v.off - v.net;
    }),
    net: sum(done, o => kitchenView(c, o).net),
    dishes: [...dishes.values()].sort(by("qty", -1))
  };
}

export const orderRoutes = {
  "GET /shop/live": shop(live, "orders"),
  "GET /shop/history": shop(history, "orders"),
  "GET /shop/day": shop(daySheet, "numbers"),
  "POST /shop/orders/:id/accept": shop(accept, "orders"),
  "POST /shop/orders/:id/reject": shop(reject, "orders"),
  "POST /shop/orders/:id/cancel": shop(cancelCooking, "orders"),
  "POST /shop/orders/:id/ready": shop(step("ready"), "orders"),
  "POST /shop/orders/:id/delay": shop(
    step("delay", c => ({ min: toInt(c.body.min, 5, 5, 30) })),
    "orders"
  ),
  "POST /shop/orders/:id/short": shop(short, "orders"),
  "POST /shop/orders/:id/message": shop(write, "orders"),
  "POST /shop/orders/:id/problem": shop(problem, "orders")
};
