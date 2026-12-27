import {
  DAY,
  Refuse,
  by,
  clean,
  clamp,
  fromIstDate,
  inr,
  km,
  okPhone,
  phone10,
  sum,
  toInt
} from "../../core/util.js";
import { newId } from "../../core/crypto.js";
import { audit, need, tell } from "../base.js";
import {
  LIVE_NOW,
  addMessage,
  cancelOrder,
  customerView,
  move,
  refund,
  sendRefund,
  takeOut,
  withPeople
} from "../orders.js";
import { finish } from "../rider/trip.js";
import { dropOrder, takeOrder } from "../tick.js";
import { admin } from "./access.js";
import { liveRow } from "./overview.js";
// Every order: finding it, seeing all of it, and putting it right.

const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v || "");
async function orders(c) {
  const { query: x } = c,
    q = clean(x.q, 40),
    page = clamp(toInt(x.page), 0, 500),
    where = {};
  if (x.status === "live") where.status = [...LIVE_NOW, "scheduled"];
  else if (x.status) where.status = clean(x.status, 20);
  if (isDay(x.day)) where.created = { gte: fromIstDate(x.day), lt: fromIstDate(x.day) + DAY };
  for (const k of ["rid", "did", "uid"]) if (x[k]) where[k] = clean(x[k], 40);
  if (["online", "cod"].includes(x.pay)) where.pay = x.pay;
  if (q) {
    const users = okPhone(phone10(q))
      ? await c.db.all("users", { phone: phone10(q) })
      : await c.db.all("users", { name: { like: q } }, { limit: 50 });
    where.or = [{ code: { like: q.toUpperCase() } }, { uid: users.map(u => u.id) }];
  }
  const rows = await c.db.all("orders", where, { order: "created desc", limit: 51, offset: page * 50 });
  return { orders: (await withPeople(c, rows.slice(0, 50))).map(x => liveRow(c, x)), more: rows.length > 50 };
}
/** What was already given back, not counting dishes taken out, which have lowered the total themselves. */
const givenBack = o =>
  sum(
    (o.data.refunds || []).filter(r => r.ok && !r.short),
    r => r.amount
  );
async function order(c) {
  const o = need(
      (await c.db.get("orders", c.params.id)) || (await c.db.one("orders", { code: c.params.id })),
      "That order"
    ),
    [x] = await withPeople(c, [o], { messages: true });
  const [user, pays, ledger, review, riders] = await Promise.all([
    c.db.get("users", o.uid),
    c.db.all("payments", { kind: "order", ref: o.id }),
    c.db.all("ledger", { oid: o.id }),
    c.db.one("reviews", { oid: o.id }),
    c.db.all("riders", { status: "live", online: true })
  ]);
  const refunds = pays.length ? await c.db.all("payments", { kind: "refund", ref: pays.map(p => p.id) }) : [];
  return {
    order: {
      ...customerView(c, o, { ...x, review }),
      messages: x.messages.map(m => ({ id: m.id, from: m.sender, to: m.dest, text: m.body, at: m.created })),
      notes: o.data.notes || [],
      left: leftFor(c, o),
      pin: o.data.pin,
      pickup: o.data.pickup,
      log: o.data.log,
      rest: { ...customerView(c, o, x).rest, phone: x.rest?.phone || "" },
      rider: x.rider && { id: x.rider.id, name: x.rider.name, phone: x.rider.phone },
      user: user && {
        id: user.id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        orders: user.orders
      }
    },
    payments: pays.map(p => ({
      id: p.id,
      amount: p.amount,
      status: p.status,
      method: p.data.method || "",
      ref: p.rzp_payment || p.rzp_order || "",
      at: p.created
    })),
    refunds: refunds.map(p => ({
      id: p.id,
      amount: p.amount,
      status: p.status,
      reason: p.data.reason,
      note: p.data.note || "",
      at: p.created
    })),
    ledger: ledger.map(l => ({ party: l.party, kind: l.kind, amount: l.amount })),
    riders: riders
      .map(r => ({
        id: r.id,
        name: r.name,
        away: r.lat == null || !x.rest ? null : Math.round(km(r, x.rest) * 10) / 10
      }))
      .sort(by("away"))
  };
}
const again = async (c, id) => {
  c.params = { id };
  return order(c);
};
async function orderAct(c) {
  const id = c.params.id,
    b = c.body,
    act = c.params.act,
    reason = clean(b.reason, 160);
  const o = need(await c.db.get("orders", id), "That order");
  if (act === "assign") {
    if (o.did && o.did !== b.rider) await dropOrder(c, id, null, "Changed by support", "admin");
    await takeOrder(c, String(b.rider || ""), id, { byAdmin: true });
  } else if (act === "unassign") await dropOrder(c, id, null, reason || "Changed by support", "admin");
  else if (act === "accept") await move(c, id, "accept", "admin", { prep: toInt(b.prep, 20, 5, 120) });
  else if (act === "ready") await move(c, id, "ready", "admin");
  else if (act === "pick") await move(c, id, "pick", "admin", { note: reason });
  else if (act === "deliver") {
    if (!reason) throw new Refuse("Say how you know it was delivered.");
    await finish(c, id, "admin", { how: "support", note: reason });
  } else if (act === "cancel") {
    if (!reason) throw new Refuse("Say why. The customer will see it.");
    await cancelOrder(c, id, "cancel", "admin", reason, null, { keepMoney: !!b.keepMoney });
  } else if (act === "refund") await partRefund(c, o, toInt(b.amount), reason, b.from);
  else if (act === "short") await takeOut(c, id, "admin", b.picks);
  else if (act === "delay") await move(c, id, "delay", "admin", { min: toInt(b.min, 5, 5, 30) });
  else if (act === "note") await addNote(c, id, clean(b.text, 400));
  else if (act === "message") await addMessage(c, o, "admin", b.text, String(b.to || ""));
  else if (act === "retry") {
    const p = need(await c.db.get("payments", String(b.payment || "")), "That refund"),
      paid = await c.db.get("payments", p.ref);
    if (p.kind !== "refund" || p.status !== "failed")
      throw new Refuse("That refund doesn't need another try.", 409);
    await sendRefund(c, p, paid.rzp_payment);
  } else throw new Refuse("Unknown action.", 404);
  if (act !== "note") await audit(c, `order ${act}`, o.code, { reason, amount: b.amount || 0 });
  return again(c, id);
}
/** A note for the team. Nobody outside the panel ever sees it. */
const addNote = (c, id, text) => {
  if (text.length < 2) throw new Refuse("Write the note first.");
  return c.db.tx(async t => {
    const o = await t.get("orders", id, { lock: true });
    await t.set("orders", id, {
      data: { ...o.data, notes: [...(o.data.notes || []), { by: c.admin.name, text, at: c.now }].slice(-50) }
    });
  });
};
/** How much may still be given back on an order. For someone with a limit, everything given by hand so far counts towards it. */
const leftFor = (c, o) =>
  Math.min(
    o.total + o.data.bill.credit - givenBack(o),
    c.admin.refundMax
      ? Math.max(
          0,
          c.admin.refundMax -
            sum(
              (o.data.refunds || []).filter(r => r.by),
              r => r.amount
            )
        )
      : Infinity
  );
/** Money back for part of an order: to the original payment or as credit, optionally taken from the restaurant's payout. */
async function partRefund(c, o, amount, reason, from) {
  if (amount < 100) throw new Refuse("Enter the amount to give back.");
  if (!reason) throw new Refuse("Say what the refund is for.");
  const { refundMax } = c.admin,
    most = leftFor({ admin: {} }, o);
  if (refundMax && amount > leftFor(c, o))
    throw new Refuse(
      `You can give back up to ${inr(refundMax)} on one order. Ask the owner for more.`,
      403,
      "no_access"
    );
  if (amount > most) throw new Refuse(`At most ${inr(most)} is left to give back on this order.`);
  const card = c.body.to === "source" && o.pay === "online" && o.paid;
  if (card) {
    const r = await refund(c, o, amount, reason, "", { by: c.admin.name });
    if (!r) throw new Refuse("Nothing is left to refund on the payment. Give credit instead.", 409);
  } else {
    await c.db.tx(async t => {
      const row = await t.get("orders", o.id, { lock: true });
      await t.inc("users", o.uid, { credit: amount });
      await t.add("ledger", {
        id: newId(16),
        party: "user",
        who: o.uid,
        kind: "refund",
        amount,
        oid: o.id,
        created: c.now,
        data: { code: o.code, note: reason }
      });
      await t.set("orders", o.id, {
        updated: c.now,
        data: {
          ...row.data,
          refunds: [
            ...(row.data.refunds || []),
            { id: newId(), amount, ok: true, credit: true, at: c.now, reason, by: c.admin.name }
          ]
        }
      });
    });
    await tell(c, "user", o.uid, {
      title: `${inr(amount)} added to your credit`,
      body: reason,
      url: "/account"
    });
  }
  if (from === "resto")
    await c.db.add("ledger", {
      id: newId(16),
      party: "resto",
      who: o.rid,
      kind: "refund",
      amount: -amount,
      oid: o.id,
      created: c.now,
      data: { code: o.code, note: reason, sample: o.sample }
    });
}

export const orderRoutes = {
  "GET /admin/orders": admin("orders", orders),
  "GET /admin/orders/:id": admin("orders", order),
  "POST /admin/orders/:id/:act": admin("orders", orderAct)
};
