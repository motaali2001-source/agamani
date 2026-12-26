import { ist, DAY, MIN, clock, when } from "./util.js";
// hours: 7 lists (Sunday first) of [openMinute, closeMinute]. A close after 1440 runs past midnight.
export const allWeek = (...spans) => Array.from({ length: 7 }, () => spans.map(s => [...s]));

/** Up to three openings a day, in order. Wrong ones are dropped, and ones that touch become a single opening. */
export function cleanHours(h) {
  return Array.from({ length: 7 }, (_, d) => {
    const spans = (Array.isArray(h?.[d]) ? h[d] : [])
      .map(s => [Math.round(Number(s?.[0])), Math.round(Number(s?.[1]))])
      .filter(([a, b]) => a >= 0 && a < 1440 && b > a && b <= 1440 + 360)
      .sort((x, y) => x[0] - y[0]);
    const joined = [];
    for (const [a, b] of spans) {
      const last = joined.at(-1);
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else joined.push([a, b]);
    }
    return joined.slice(0, 3);
  });
}
/** When the current opening ends, or 0 if the hours say closed. */
export function openUntil(hours, t) {
  const p = ist(t);
  for (const [a, b] of hours?.[p.dow] || []) if (p.min >= a && p.min < b) return p.start + b * MIN;
  for (const [, b] of hours?.[(p.dow + 6) % 7] || [])
    if (b > 1440 && p.min < b - 1440) return p.start + (b - 1440) * MIN;
  return 0;
}
export function nextOpen(hours, t) {
  const p = ist(t);
  for (let i = 0; i < 8; i++)
    for (const [a] of hours?.[(p.dow + i) % 7] || []) {
      const at = p.start + i * DAY + a * MIN;
      if (at > t) return at;
    }
  return 0;
}
/** Whether a restaurant takes orders at time t, and the words to show when it doesn't. */
export function restState(r, t) {
  const d = r.data || {},
    until = openUntil(d.hours, t);
  const closed = (reason, at) => ({ open: false, reason, opensAt: at || 0, closesAt: 0 });
  if (r.status !== "live") return closed("Not taking orders", 0);
  if ((d.holidays || []).includes(ist(t).date))
    return closed("Closed today", nextOpen(d.hours, ist(t).start + DAY - 1));
  if (!until) {
    const at = nextOpen(d.hours, t);
    return closed(
      at ? `Opens ${when(at, t).replace("Today, ", "at ").replace("Tomorrow, ", "tomorrow, ")}` : "Closed",
      at
    );
  }
  if (!r.open) return closed("Closed for now", 0);
  if (d.pausedUntil > t) return closed(`Back at ${clock(d.pausedUntil)}`, d.pausedUntil);
  return { open: true, reason: "", opensAt: 0, closesAt: until };
}
/** Half-hour delivery slots for today and tomorrow, each far enough ahead to cook and ride. */
export function slots(hours, t, leadMin, holidays = []) {
  const out = [],
    p = ist(t);
  for (let i = 0; i < 2; i++) {
    const start = p.start + i * DAY,
      q = ist(start);
    if (holidays.includes(q.date)) continue;
    for (const [a, b] of hours?.[q.dow] || []) {
      for (let m = Math.ceil((a + leadMin) / 30) * 30; m <= Math.min(b + leadMin - 15, 1439); m += 30) {
        const at = start + m * MIN;
        if (at >= t + (leadMin + 20) * MIN && !out.includes(at)) out.push(at);
      }
    }
  }
  return out.sort((x, y) => x - y);
}
