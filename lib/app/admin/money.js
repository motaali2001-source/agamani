import { DAY, Refuse, by, clean, dayStart, inr, sum } from "../../core/util.js";
import { newId } from "../../core/crypto.js";
import { audit, need, tell } from "../base.js";
import { admin } from "./access.js";
// Paying restaurants and riders, the cash riders carry, and refunds that didn't go through.

const PARTY = { resto: "restaurants", rider: "riders" };
async function moneyList(c) {
  const party = c.query.party === "rider" ? "rider" : "resto",
    rows = (await c.db.all("ledger", { party, batch: null }, { limit: 20000 })).filter(
      r => !r.data.sample || c.env.demo
    ),
    names = new Map((await c.db.all(PARTY[party], {})).map(r => [r.id, r])),
    due = new Map();
  for (const r of rows) {
    const d = due.get(r.who) || { who: r.who, amount: 0, count: 0, since: r.created };
    d.amount += r.amount;
    d.count++;
    d.since = Math.min(d.since, r.created);
    due.set(r.who, d);
  }
  const payouts = await c.db.all("payouts", { party }, { order: "created desc", limit: 100 }),
    card = id => {
      const x = names.get(id);
      return {
        name: x?.name || "Closed account",
        upi: x?.data?.upi || "",
        bank: x?.data?.bank || null,
        fresh: x?.data?.payAt > c.now - 2 * DAY ? x.data.payAt : 0, // the account was changed a moment ago: look twice
        phone: x?.phone || "",
        cash: party === "rider" ? x?.cash || 0 : 0
      };
    };
  return {
    party,
    due: [...due.values()].map(d => ({ ...d, ...card(d.who) })).sort(by("amount", -1)),
    payouts: payouts.map(p => ({
      id: p.id,
      who: p.who,
      amount: p.amount,
      status: p.status,
      ref: p.ref,
      at: p.created,
      paid: p.paid_at,
      count: p.data.count,
      held: p.data.held || 0,
      ...card(p.who)
    }))
  };
}
/** Closes the open ledger rows for one restaurant or rider into a payout. Cash a rider still holds is taken off first. */
async function payoutFor(c, party, who, keepCash) {
  const p = await c.db.tx(async t => {
    const row = need(await t.get(PARTY[party], who, { lock: true }), "That account"),
      open = (await t.all("ledger", { party, who, batch: null }, { limit: 5000 })).filter(
        r => !r.data.sample || c.env.demo
      ),
      due = sum(open, r => r.amount);
    if (due <= 0) throw new Refuse("Nothing is due.", 409);
    const held = party === "rider" && keepCash ? Math.min(row.cash, due) : 0,
      id = newId();
    if (held) {
      await t.inc("riders", who, { cash: -held });
      await t.add("ledger", {
        id: newId(16),
        party: "cash",
        who,
        kind: "kept",
        amount: -held,
        created: c.now,
        data: { payout: id }
      });
    }
    await t.set("ledger", { id: open.map(r => r.id) }, { batch: id });
    return t.add("payouts", {
      id,
      party,
      who,
      amount: due - held,
      status: due - held ? "ready" : "paid",
      created: c.now,
      paid_at: due - held ? 0 : c.now,
      data: { count: open.length, held }
    });
  });
  await audit(c, "payout made", p.id, { party, who, amount: p.amount });
  return p;
}
async function makePayout(c) {
  const party = c.body.party === "rider" ? "rider" : "resto";
  await payoutFor(c, party, String(c.body.who || ""), !!c.body.keepCash);
  return moneyList({ ...c, query: { party } });
}
/** Payouts for everyone who is owed at least `least`, in one go. */
async function makeAll(c) {
  const party = c.body.party === "rider" ? "rider" : "resto",
    least = Math.max(100, Math.round(Number(c.body.least) || 0)),
    { due } = await moneyList({ ...c, query: { party } });
  const list = due.filter(d => d.amount >= least).slice(0, 200);
  if (!list.length) throw new Refuse("Nobody is owed that much.", 409);
  for (const d of list) await payoutFor(c, party, d.who, true);
  return moneyList({ ...c, query: { party } });
}
async function closePayout(c) {
  const p = need(await c.db.get("payouts", c.params.id), "That payout"),
    ref = clean(c.body.ref, 60);
  if (p.status !== "ready") throw new Refuse("This payout is already closed.", 409);
  if (c.body.undo)
    await c.db.tx(async t => {
      await t.set("ledger", { batch: p.id }, { batch: null });
      if (p.data.held) {
        await t.inc("riders", p.who, { cash: p.data.held });
        await t.add("ledger", {
          id: newId(16),
          party: "cash",
          who: p.who,
          kind: "undone",
          amount: p.data.held,
          created: c.now,
          data: {}
        });
      }
      await t.del("payouts", p.id);
    });
  else {
    if (ref.length < 4) throw new Refuse("Enter the bank or UPI reference number.");
    await c.db.set("payouts", p.id, { status: "paid", ref, paid_at: c.now });
    await tell(c, p.party === "resto" ? "resto" : "rider", p.who, {
      title: `${inr(p.amount)} paid to you`,
      body: `Reference ${ref}`
    });
  }
  await audit(c, c.body.undo ? "payout undone" : "payout marked paid", p.id, { ref });
  return moneyList({ ...c, query: { party: p.party } });
}

/** Who is holding customers' cash, and what has come in. */
async function cashBook(c) {
  const from = dayStart(c.now) - 13 * DAY,
    [riders, rows] = await Promise.all([
      c.db.all("riders", { cash: { gt: 0 } }, { order: "cash desc" }),
      c.db.all("ledger", { party: "cash", created: { gte: from } }, { order: "created desc", limit: 300 })
    ]),
    names = new Map(
      (rows.length ? await c.db.all("riders", { id: [...new Set(rows.map(r => r.who))] }) : []).map(r => [
        r.id,
        r.name
      ])
    );
  return {
    limit: c.s.rider.cashLimit,
    total: sum(riders, r => r.cash),
    riders: riders.map(r => ({
      id: r.id,
      name: r.name,
      phone: r.phone || "",
      cash: r.cash,
      online: r.online,
      over: r.cash >= c.s.rider.cashLimit
    })),
    rows: rows
      .filter(r => r.kind !== "collected")
      .slice(0, 60)
      .map(r => ({
        id: r.id,
        name: names.get(r.who) || "",
        kind: r.kind,
        amount: r.amount,
        at: r.created,
        note: r.data.note || ""
      }))
  };
}
async function refunds(c) {
  const rows = await c.db.all("payments", { kind: "refund" }, { order: "created desc", limit: 100 });
  return {
    rows: rows.map(p => ({
      id: p.id,
      oid: p.data.oid,
      code: p.data.code,
      amount: p.amount,
      status: p.status,
      reason: p.data.reason || "",
      note: p.data.note || "",
      at: p.created
    }))
  };
}
export const moneyRoutes = {
  "GET /admin/money": admin("money", moneyList),
  "POST /admin/payouts": admin("money", makePayout),
  "POST /admin/payouts-all": admin("money", makeAll),
  "POST /admin/payouts/:id": admin("money", closePayout),
  "GET /admin/cash": admin("money", cashBook),
  "GET /admin/refunds": admin("money", refunds)
};
