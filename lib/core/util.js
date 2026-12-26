// Small pure helpers shared by the server, the four apps and the in-browser demo. Money is always in whole paise.
export const MIN = 60e3,
  HOUR = 36e5,
  DAY = 864e5;
const IST = 330 * MIN; // India has one time zone and no daylight saving

export class Refuse extends Error {
  constructor(message, status = 400, code = "", extra = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const clean = (v, max = 200) =>
  String(v ?? "")
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, max);
export const cleanLines = (v, max = 600) =>
  String(v ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]/g, " ")
    .trim()
    .slice(0, max);
export const toInt = (v, d = 0, lo = -1e12, hi = 1e12) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? clamp(n, lo, hi) : d;
};
export const toNum = (v, d = 0, lo = -1e12, hi = 1e12) => {
  const n = Number(v);
  return v !== "" && v != null && Number.isFinite(n) ? clamp(n, lo, hi) : d;
};
export const uniq = list => [...new Set(list)];
/** "1 order", "3 orders". */
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const by =
  (key, dir = 1) =>
  (a, b) =>
    a[key] < b[key] ? -dir : a[key] > b[key] ? dir : 0;
export const sum = (list, f = x => x) => list.reduce((a, x) => a + f(x), 0);
export const pct = (amount, percent) => Math.round((amount * percent) / 100);
export const slugify = s =>
  String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50) || "restaurant";

export function inr(paise) {
  const n = Math.round(Number(paise) || 0),
    neg = n < 0,
    a = Math.abs(n);
  const whole = Math.floor(a / 100),
    part = a % 100;
  return (
    (neg ? "-" : "") + "₹" + whole.toLocaleString("en-IN") + (part ? "." + String(part).padStart(2, "0") : "")
  );
}
export const phone10 = v =>
  String(v || "")
    .replace(/\D/g, "")
    .replace(/^(0|91)(?=\d{10}$)/, "")
    .slice(0, 10);
export const okPhone = p => /^[6-9]\d{9}$/.test(p);
export const okEmail = e => /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(e) && e.length <= 120;

/* ---------- time in India ---------- */
/** Wall-clock parts in IST for an epoch time. dow 0 is Sunday; min counts minutes since midnight. */
export function ist(t) {
  const d = new Date(t + IST);
  return {
    date: d.toISOString().slice(0, 10),
    dow: d.getUTCDay(),
    min: d.getUTCHours() * 60 + d.getUTCMinutes(),
    hour: d.getUTCHours(),
    start: Math.floor((t + IST) / DAY) * DAY - IST
  };
}
export const dayStart = t => ist(t).start;
export const fromIstDate = s => Date.parse(s + "T00:00:00Z") - IST;
export function clock(t) {
  const { min } = ist(t),
    h = Math.floor(min / 60),
    m = min % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
export function clockMin(min) {
  const m = ((min % 1440) + 1440) % 1440,
    h = Math.floor(m / 60);
  return `${h % 12 || 12}${m % 60 ? ":" + String(m % 60).padStart(2, "0") : ""} ${h < 12 ? "am" : "pm"}`;
}
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function day(t) {
  const p = ist(t);
  return `${Number(p.date.slice(8))} ${MON[Number(p.date.slice(5, 7)) - 1]}`;
}
/** "14 Mar 2028", for dates that may be years away. */
export const fullDay = t => `${day(t)} ${ist(t).date.slice(0, 4)}`;
export function when(t, now) {
  const a = dayStart(t),
    b = dayStart(now);
  if (a === b) return `Today, ${clock(t)}`;
  if (a === b + DAY) return `Tomorrow, ${clock(t)}`;
  if (a === b - DAY) return `Yesterday, ${clock(t)}`;
  return `${DOW[ist(t).dow]} ${day(t)}, ${clock(t)}`;
}
/** The same, for the middle of a sentence: "Coming tomorrow, 7:30 pm". */
export const whenIn = (t, now) => when(t, now).replace(/^(Today|Tomorrow|Yesterday)/, d => d.toLowerCase());
export const DAYS = DOW;

/** 860, 1.2K+, 12K+: rounded down, so it is always true. */
export const roundCount = n =>
  n < 1000 ? String(n) : `${n < 10000 ? Math.floor(n / 100) / 10 : Math.floor(n / 1000)}K+`;

/* ---------- distance ---------- */
export function km(a, b) {
  const R = 6371,
    r = x => (x * Math.PI) / 180,
    dLat = r(b.lat - a.lat),
    dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** Straight-line distance stretched to what a road usually takes in a small town. */
export const roadKm = (a, b) => Math.round(km(a, b) * 1.3 * 100) / 100;
export const okSpot = p =>
  p &&
  Number.isFinite(p.lat) &&
  Number.isFinite(p.lng) &&
  Math.abs(p.lat) <= 90 &&
  Math.abs(p.lng) <= 180 &&
  !(p.lat === 0 && p.lng === 0);
export const kmText = k =>
  k < 1
    ? `${Math.max(50, Math.round(k * 20) * 50)} m`
    : `${k < 10 ? Math.round(k * 10) / 10 : Math.round(k)} km`;
