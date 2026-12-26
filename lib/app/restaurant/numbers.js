import { DAY, MIN, by, clamp, cleanLines, dayStart, ist, sum, toInt } from "../../core/util.js";
import { need, tell } from "../base.js";
import { rating } from "../catalog.js";
import { fromDays, rupeesCell, sendCsv, timeCell } from "../csv.js";
import { LIVE_NOW } from "../orders.js";
import { shop } from "./access.js";
// How the place is doing: sales, regulars, payouts and reviews, and the files to take away.

const value = o => o.data.bill.items;
async function sales(c) {
  const days = clamp(toInt(c.query.days, 7), 1, 90),
    from = dayStart(c.now) - (days - 1) * DAY;
  const [rows, before, menu] = await Promise.all([
    c.db.all(
      "orders",
      { rid: c.shop.id, placed_at: { gte: from }, status: ["delivered", "cancelled"] },
      { limit: 20000 }
    ),
    c.db.all(
      "orders",
      { rid: c.shop.id, placed_at: { gte: from - days * DAY, lt: from }, status: "delivered" },
      { limit: 20000 }
    ),
    c.db.all("items", { rid: c.shop.id })
  ]);
  const done = rows.filter(o => o.status === "delivered"),
    lost = rows.filter(o => o.status === "cancelled"),
    dishes = new Map(),
    hours = Array(24).fill(0),
    people = new Map();
  for (const o of done) {
    hours[ist(o.placed_at).hour]++;
    people.set(o.uid, (people.get(o.uid) || 0) + 1);
    for (const l of o.data.lines) {
      const d = dishes.get(l.name) || { name: l.name, photo: l.photo, qty: 0, sales: 0 };
      d.qty += l.qty;
      d.sales += l.total;
      dishes.set(l.name, d);
    }
  }
  const daily = Array.from({ length: days }, (_, i) => {
    const a = from + i * DAY,
      list = done.filter(o => o.placed_at >= a && o.placed_at < a + DAY);
    return { day: ist(a).date, orders: list.length, sales: sum(list, value) };
  });
  const cook = done.filter(o => o.ready_at > o.accepted_at).map(o => (o.ready_at - o.accepted_at) / MIN),
    why = new Map();
  for (const o of lost) {
    const who = { user: "By the customer", system: "Not answered in time", admin: "By Agamani" }[
        o.data.cancel?.by
      ],
      k = who || o.data.cancel?.why || "Other";
    why.set(k, (why.get(k) || 0) + 1);
  }
  const older = new Set(before.map(o => o.uid));
  return {
    days,
    daily,
    hours,
    orders: done.length,
    sales: sum(done, value),
    before: { orders: before.length, sales: sum(before, value) },
    cancelled: lost.length,
    lost: sum(lost, value),
    why: [...why].map(([text, n]) => ({ text, n })).sort(by("n", -1)),
    missed: rows.filter(o => o.data.cancel?.by === "system").length,
    average: done.length ? Math.round(sum(done, value) / done.length) : 0,
    cook: cook.length ? Math.round(sum(cook) / cook.length) : 0,
    late: done.filter(o => o.ready_at > o.accepted_at + (o.prep_min + 5) * MIN).length,
    online: done.length ? Math.round((done.filter(o => o.pay === "online").length / done.length) * 100) : 0,
    people: people.size,
    back: [...people].filter(([id, n]) => n > 1 || older.has(id)).length,
    top: [...dishes.values()].sort(by("qty", -1)).slice(0, 8),
    unsold: menu
      .filter(i => i.active && !dishes.has(i.name))
      .slice(0, 8)
      .map(i => ({ id: i.id, name: i.name, photo: i.photo })),
    rating: rating(c.shop),
    votes: c.shop.votes
  };
}
/** People who keep coming back. First names only: a restaurant never sees numbers or addresses here. */
async function regulars(c) {
  const rows = await c.db.all(
      "orders",
      { rid: c.shop.id, status: "delivered", placed_at: { gte: c.now - 180 * DAY } },
      { order: "placed_at", limit: 20000 }
    ),
    people = new Map();
  for (const o of rows) {
    const p = people.get(o.uid) || { name: "", orders: 0, spent: 0, last: 0, dishes: new Map() };
    p.name = String(o.data.customer || "Customer").split(" ")[0];
    p.orders++;
    p.spent += value(o);
    p.last = o.placed_at;
    for (const l of o.data.lines) p.dishes.set(l.name, (p.dishes.get(l.name) || 0) + l.qty);
    people.set(o.uid, p);
  }
  const list = [...people.values()].filter(p => p.orders > 1).sort(by("orders", -1));
  return {
    all: people.size,
    regulars: list.length,
    away: list.filter(p => c.now - p.last > 30 * DAY).length,
    rows: list
      .slice(0, 40)
      .map(({ dishes, ...p }) => ({ ...p, usual: [...dishes].sort((a, b) => b[1] - a[1])[0]?.[0] || "" }))
  };
}
async function money(c) {
  const [open, payouts, recent, waiting] = await Promise.all([
    c.db.all(
      "ledger",
      { party: "resto", who: c.shop.id, batch: null },
      { order: "created desc", limit: 1000 }
    ),
    c.db.all("payouts", { party: "resto", who: c.shop.id }, { order: "created desc", limit: 30 }),
    c.db.all("ledger", { party: "resto", who: c.shop.id }, { order: "created desc", limit: 60 }),
    c.db.count("orders", { rid: c.shop.id, status: LIVE_NOW })
  ]);
  const real = open.filter(r => !r.data.sample || c.env.demo),
    d = c.shop.data,
    of = f => sum(real, r => f(r.data) || 0);
  return {
    due: sum(real, r => r.amount),
    orders: real.filter(r => r.kind === "order").length,
    gross: of(x => x.gross),
    cut: of(x => x.commission),
    tax: of(x => x.gst),
    back: -sum(
      real.filter(r => r.kind === "refund"),
      r => r.amount
    ),
    waiting,
    commission: d.commission ?? c.s.resto.commission,
    upi: d.upi || "",
    bank: !!d.bank,
    payouts: payouts.map(p => ({
      id: p.id,
      amount: p.amount,
      status: p.status,
      ref: p.ref,
      at: p.created,
      paid: p.paid_at,
      count: p.data.count || 0
    })),
    rows: recent.map(r => ({
      id: r.id,
      kind: r.kind,
      amount: r.amount,
      at: r.created,
      code: r.data.code || "",
      note: r.data.note || "",
      gross: r.data.gross || 0,
      commission: (r.data.commission || 0) + (r.data.gst || 0),
      test: !!r.data.sample
    }))
  };
}
async function reviews(c) {
  const rows = await c.db.all("reviews", { rid: c.shop.id }, { order: "created desc", limit: 100 }),
    tags = new Map();
  for (const r of rows) for (const t of r.data.tags || []) tags.set(t, (tags.get(t) || 0) + 1);
  return {
    rating: rating(c.shop),
    votes: c.shop.votes,
    spread: [5, 4, 3, 2, 1].map(n => rows.filter(r => r.food === n).length),
    tags: [...tags].sort((a, b) => b[1] - a[1]).slice(0, 8),
    unanswered: rows.filter(r => !r.reply && (r.body || r.food < 4)).length,
    rows: rows.map(r => ({
      id: r.id,
      oid: r.oid,
      food: r.food,
      body: r.body,
      reply: r.reply,
      name: r.data.name || "Customer",
      tags: r.data.tags || [],
      at: r.created,
      code: r.data.code
    }))
  };
}
async function reply(c) {
  const rows = await c.db.set(
      "reviews",
      { id: c.params.id, rid: c.shop.id },
      { reply: cleanLines(c.body.reply, 400) }
    ),
    r = need(rows[0], "That review");
  if (r.reply)
    await tell(c, "user", r.uid, {
      title: `${c.shop.name} replied to your review`,
      body: r.reply,
      url: `/order/${r.oid}`
    });
  return { ok: true };
}

/* ---------- files ---------- */
async function orderFile(c) {
  const rows = await c.db.all(
    "orders",
    { rid: c.shop.id, placed_at: { gte: fromDays(c) }, status: ["delivered", "cancelled"] },
    { order: "placed_at", limit: 20000 }
  );
  sendCsv(c, "orders", [
    ["Order", "Placed", "Delivered", "Status", "Dishes", "Food", "Packing", "Your offer", "Payment", "Test"],
    ...rows.map(o => {
      const b = o.data.bill;
      return [
        o.code,
        timeCell(o.placed_at),
        timeCell(o.done_at),
        o.status,
        o.data.lines.map(l => `${l.qty} x ${l.name}${l.size ? `, ${l.size}` : ""}`).join("; "),
        rupeesCell(b.items),
        rupeesCell(b.packing),
        rupeesCell(b.offBy === "resto" ? b.off : 0),
        o.pay === "online" ? "Online" : "Cash",
        o.sample ? "yes" : ""
      ];
    })
  ]);
}
async function payoutFile(c) {
  const rows = await c.db.all(
    "ledger",
    { party: "resto", who: c.shop.id, created: { gte: fromDays(c, 92) } },
    { order: "created", limit: 20000 }
  );
  sendCsv(c, "earnings", [
    [
      "Date",
      "Order",
      "Kind",
      "Food and packing",
      "Commission",
      "GST on commission",
      "You earn",
      "Note",
      "Test"
    ],
    ...rows.map(r => [
      timeCell(r.created),
      r.data.code || "",
      r.kind === "order" ? "Order" : "Refund to customer",
      rupeesCell(r.data.gross || 0),
      rupeesCell(r.data.commission || 0),
      rupeesCell(r.data.gst || 0),
      rupeesCell(r.amount),
      r.data.note || "",
      r.data.sample ? "yes" : ""
    ])
  ]);
}
const DIET = { veg: "Veg", egg: "Egg", nonveg: "Non-veg" };
/** The same columns the menu list is read from, so it can be changed in a sheet and pasted back. */
async function menuFile(c) {
  const rows = await c.db.all("items", { rid: c.shop.id }, { order: "pos" });
  sendCsv(c, "menu", [
    ["Dish", "Price", "Heading", "Veg, Egg or Non-veg", "Description", "On sale"],
    ...rows.map(i => [i.name, rupeesCell(i.price), i.cat, DIET[i.diet], i.descr, i.active ? "Yes" : "No"])
  ]);
}

export const numberRoutes = {
  "GET /shop/sales": shop(sales, "numbers"),
  "GET /shop/regulars": shop(regulars, "numbers"),
  "GET /shop/reviews": shop(reviews, "numbers"),
  "POST /shop/reviews/:id": shop(reply, "numbers"),
  "GET /shop/money": shop(money, "money"),
  "GET /shop/file/orders": shop(orderFile, "numbers"),
  "GET /shop/file/earnings": shop(payoutFile, "money"),
  "GET /shop/file/menu": shop(menuFile, "menu")
};
