import { km, MIN } from "./util.js";
/**
 * Who should be offered an order next. riders: rows with { id, lat, lng, seen, cash, load, tasks: [{ rid, status, lat, lng }], idleSince, skips }.
 * asked: ids already offered this order. Returns [{ id, km, score }], best first.
 */
export function rankRiders({ order, shop, riders, asked = new Set(), settings: s, now }) {
  const d = s.dispatch,
    waves = asked.size,
    reach = waves < 2 ? d.near : waves < 5 ? d.wide : d.far;
  const cash = order.pay === "cod" ? order.total : 0;
  const out = [];
  for (const r of riders) {
    if (asked.has(r.id) || !Number.isFinite(r.lat) || now - r.seen > 5 * MIN) continue;
    if (cash && r.cash + cash > s.rider.cashLimit) continue;
    const tasks = r.tasks || [];
    if (tasks.length >= 2) continue;
    let carry = 0;
    if (tasks.length === 1) {
      const t = tasks[0]; // a second order only from the same kitchen, not yet collected, going the same way
      if (t.rid !== order.rid || !["preparing", "ready"].includes(t.status) || km(t, order) > 2) continue;
      carry = -1.5;
    }
    const away = km(r, shop);
    if (away > reach) continue;
    const idle = Math.min(1, Math.max(0, now - (r.idleSince || now)) / (60 * MIN)); // waiting longer counts as being up to 1 km closer
    out.push({
      id: r.id,
      km: Math.round(away * 10) / 10,
      score: away + carry - idle + Math.min(1, (r.skips || 0) * 0.2)
    });
  }
  return out.sort((a, b) => a.score - b.score);
}
/** When to start looking for a rider, so the rider and the food are ready together. */
export function seekFrom(o, s) {
  return o.status === "ready" ? 0 : o.accepted_at + Math.max(0, o.prep_min - s.dispatch.lead) * MIN;
}
export const offersAtOnce = waves => (waves < 2 ? 1 : 3);
