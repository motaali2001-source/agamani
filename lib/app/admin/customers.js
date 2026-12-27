import { DAY, Refuse, clean, dayStart, inr, phone10, sum, toInt } from "../../core/util.js";
import { newId } from "../../core/crypto.js";
import { audit, need, tell } from "../base.js";
import { refund, withPeople } from "../orders.js";
import { admin, historyOf } from "./access.js";
import { liveRow } from "./overview.js";
// Customers: finding them, seeing how things have gone for them, and making it right.

const userRow = (c, u) => ({
  id: u.id,
  name: u.name,
  phone: u.phone || "",
  email: u.email || "",
  orders: u.orders,
  credit: u.credit,
  plus: u.plus_until > c.now,
  plusUntil: u.plus_until > c.now ? u.plus_until : 0,
  blocked: u.blocked,
  created: u.created,
  seen: u.seen,
  note: u.data.note || ""
});
const SORTS = { new: "created desc", orders: "orders desc", seen: "seen desc", credit: "credit desc" };
async function customers(c) {
  const q = clean(c.query.q, 60),
    where = { gone: false };
  if (q)
    where.or = [
      { name: { like: q } },
      { email: { like: q } },
      ...(phone10(q).length >= 4 ? [{ phone: { like: phone10(q) } }] : [])
    ];
  if (c.query.only === "plus") where.plus_until = { gt: c.now };
  if (c.query.only === "blocked") where.blocked = true;
  if (c.query.only === "new") where.created = { gte: c.now - 7 * DAY };
  if (c.query.only === "away") Object.assign(where, { orders: { gt: 0 }, seen: { lt: c.now - 30 * DAY } });
  const rows = await c.db.all("users", where, { order: SORTS[c.query.sort] || SORTS.new, limit: 60 });
  return {
    total: await c.db.count("users", { gone: false }),
    found: await c.db.count("users", where),
    users: rows.map(u => userRow(c, u))
  };
}
async function customerPage(c) {
  const u = need(await c.db.get("users", c.params.id), "That customer");
  const [orders, addresses, ledger, tickets, reviews, friend, invited, log] = await Promise.all([
      c.db.all("orders", { uid: u.id }, { order: "created desc", limit: 300 }),
      c.db.all("addresses", { uid: u.id }),
      c.db.all("ledger", { party: "user", who: u.id }, { order: "created desc", limit: 30 }),
      c.db.all("tickets", { kind: "user", who: u.id }, { order: "updated desc", limit: 10 }),
      c.db.all("reviews", { uid: u.id }, { order: "created desc", limit: 10 }),
      u.ref_by ? c.db.get("users", u.ref_by) : null,
      c.db.count("users", { ref_by: u.id }),
      historyOf(c, u.id)
    ]),
    done = orders.filter(o => o.status === "delivered");
  return {
    user: userRow(c, u),
    spent: sum(done, o => o.total),
    average: done.length ? Math.round(sum(done, o => o.total) / done.length) : 0,
    cancelled: orders.filter(o => o.status === "cancelled").length,
    byThem: orders.filter(o => o.data.cancel?.by === "user").length,
    refunds: orders.filter(o => (o.data.refunds || []).some(r => r.ok && !r.short)).length,
    areas: [...new Set(addresses.map(a => a.area.split(",")[0]).filter(Boolean))], // where they are, not their door
    orders: (await withPeople(c, orders.slice(0, 15))).map(x => liveRow(c, x)),
    credit: ledger.map(l => ({
      id: l.id,
      kind: l.kind,
      amount: l.amount,
      at: l.created,
      note: l.data.note || l.data.code || l.data.friend || ""
    })),
    tickets: tickets.map(t => ({ id: t.id, topic: t.topic, status: t.status, at: t.updated })),
    reviews: reviews.map(r => ({ id: r.id, food: r.food, body: r.body, at: r.created, code: r.data.code })),
    invitedBy: friend?.name || "",
    invited,
    history: log
  };
}
/** Takes back the latest membership payment and the days it bought. */
async function endPlus(c, u) {
  if (u.plus_until <= c.now) throw new Refuse("This customer isn't a member right now.", 409);
  const paid = await c.db.one(
    "payments",
    { kind: "plus", uid: u.id, status: "paid" },
    { order: "created desc" }
  );
  const back =
    paid &&
    (await refund(c, { id: "", uid: u.id, code: "Plus" }, paid.amount, "Membership ended", paid.rzp_payment));
  if (paid && back?.status !== "done")
    throw new Refuse(
      "The refund didn't go through, so the membership is unchanged. Try again.",
      502,
      "pay_down"
    );
  await c.db.set("users", u.id, {
    plus_until: paid ? Math.max(c.now, u.plus_until - (paid.data.days || 90) * DAY) : c.now
  });
  if (paid) await c.db.set("payments", paid.id, { status: "returned", updated: c.now });
  await tell(c, "user", u.id, {
    title: "Your Agamani Plus has ended",
    body: paid ? `${inr(paid.amount)} is going back to the way you paid.` : "",
    url: "/plus"
  });
}
async function saveCustomer(c) {
  const u = need(await c.db.get("users", c.params.id), "That customer"),
    b = c.body;
  if (b.endPlus) await endPlus(c, u);
  if (b.teamNote !== undefined)
    await c.db.set("users", u.id, { data: { ...u.data, note: clean(b.teamNote, 300) } });
  if (b.blocked !== undefined) {
    await c.db.set("users", u.id, { blocked: !!b.blocked });
    if (b.blocked) await c.db.del("sessions", { kind: "user", who: u.id });
  }
  if (b.credit !== undefined) {
    const n = toInt(b.credit, 0, -1000000, 1000000),
      note = clean(b.note, 100);
    if (!n || !note) throw new Refuse("Enter an amount and a reason.");
    if (c.admin.refundMax && n > 0) {
      const gifts = { party: "user", who: u.id, kind: "gift", created: { gte: dayStart(c.now) } };
      if (n + (await c.db.sum("ledger", "amount", gifts)) > c.admin.refundMax)
        throw new Refuse(
          `You can give one customer up to ${inr(c.admin.refundMax)} a day. Ask the owner for more.`,
          403,
          "no_access"
        );
    }
    await c.db.tx(async t => {
      if (!(await t.inc("users", u.id, { credit: n }, n < 0 ? { credit: { gte: -n } } : {})))
        throw new Refuse("They don't have that much credit.");
      await t.add("ledger", {
        id: newId(16),
        party: "user",
        who: u.id,
        kind: "gift",
        amount: n,
        created: c.now,
        data: { note }
      });
    });
    if (n > 0)
      await tell(c, "user", u.id, { title: `${inr(n)} added to your credit`, body: note, url: "/account" });
  }
  await audit(c, "customer changed", u.id, { ...b });
  return customerPage(c);
}

export const customerRoutes = {
  "GET /admin/customers": admin("customers", customers),
  "GET /admin/customers/:id": admin("customers", customerPage),
  "POST /admin/customers/:id": admin("customers", saveCustomer)
};
