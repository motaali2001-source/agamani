import { DAY, clamp, dayStart, ist, sum, toInt } from "../../core/util.js";
import { ride } from "./access.js";
// What a rider has earned, and the cash they are holding.

async function earnings(c) {
  const days = clamp(toInt(c.query.days, 7), 1, 60),
    from = dayStart(c.now) - (days - 1) * DAY,
    who = c.rider.id;
  const [rows, open, payouts] = await Promise.all([
    c.db.all("ledger", { party: "rider", who, created: { gte: from } }, { order: "created desc" }),
    c.db.all("ledger", { party: "rider", who, batch: null }),
    c.db.all("payouts", { party: "rider", who }, { order: "created desc", limit: 20 })
  ]);
  const kind = k =>
    sum(
      rows.filter(r => r.kind === k),
      r => r.amount
    );
  return {
    days,
    total: sum(rows, r => r.amount),
    trip: kind("trip"),
    tip: kind("tip"),
    bonus: kind("bonus"),
    trips: rows.filter(r => r.kind === "trip").length,
    due: sum(
      open.filter(r => !r.data.sample || c.env.demo),
      r => r.amount
    ),
    cash: c.rider.cash,
    cashLimit: c.s.rider.cashLimit,
    targets: c.s.rider,
    daily: Array.from({ length: days }, (_, i) => {
      const a = from + i * DAY,
        list = rows.filter(r => r.created >= a && r.created < a + DAY);
      return {
        day: ist(a).date,
        amount: sum(list, r => r.amount),
        trips: list.filter(r => r.kind === "trip").length
      };
    }),
    rows: rows
      .slice(0, 80)
      .map(r => ({
        id: r.id,
        kind: r.kind,
        amount: r.amount,
        at: r.created,
        code: r.data.code || "",
        km: r.data.km || 0,
        note: r.data.note || ""
      })),
    payouts: payouts.map(p => ({ id: p.id, amount: p.amount, status: p.status, ref: p.ref, at: p.created }))
  };
}

export const moneyRoutes = { "GET /ride/earn": ride(earnings) };
