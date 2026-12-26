import { clean, toInt, toNum, phone10 } from "./util.js";
// Everything the owner can change without touching code. Money is in paise.
export const DEFAULTS = {
  brand: {
    name: "Agamani",
    legalName: "",
    address: "",
    supportPhone: "",
    supportWhatsapp: "",
    supportEmail: "",
    fssai: "",
    gstin: ""
  },
  city: { name: "Panskura", lat: 22.3967, lng: 87.7447, radiusKm: 15 },
  open: { ordering: true, note: "" },
  signin: { code: false }, // off: customers sign in with just their email, until email codes are set up and switched on
  preview: true, // sample restaurants are visible and their orders are tests
  samples: 1, // which version of the samples this database holds; see lib/app/samples.js
  fees: { base: 2500, baseKm: 2, perKm: 800, maxKm: 8, platform: 500, smallBelow: 9900, small: 1500 },
  surge: { on: false, amount: 1500, label: "Rain" },
  gst: { food: 5, delivery: 5, platform: 18 }, // charged only once brand.gstin is filled in
  cod: { on: true, max: 150000 },
  online: { on: true },
  plus: { on: true, price: 9900, days: 90, freeAbove: 19900, maxKm: 7 },
  refer: { on: true, give: 5000, get: 5000, min: 19900 },
  rider: {
    base: 2500,
    baseKm: 2,
    perKm: 700,
    waitFree: 10,
    waitPer: 100,
    cashLimit: 200000,
    target1: 8,
    bonus1: 6000,
    target2: 14,
    bonus2: 15000
  },
  resto: { commission: 15, acceptMin: 7, seePhone: false }, // seePhone: a kitchen may call the customer while an order is live
  verify: { papers: true, safety: true, selfie: true, grace: 7 }, // what riders have to do before and during work
  home: { notice: "" }, // one line at the top of the customer app
  dispatch: { offerSec: 40, near: 3, wide: 6, far: 12, lead: 12 },
  speed: 18
};
const TEXT = { brand: 200, city: 60, open: 160, surge: 30, home: 160 };
const RANGE = {
  "city.lat": [-90, 90],
  "city.lng": [-180, 180],
  "city.radiusKm": [1, 60],
  "fees.base": [0, 50000],
  "fees.baseKm": [0, 20],
  "fees.perKm": [0, 10000],
  "fees.maxKm": [1, 40],
  "fees.platform": [0, 10000],
  "fees.smallBelow": [0, 100000],
  "fees.small": [0, 20000],
  "surge.amount": [0, 20000],
  "gst.food": [0, 28],
  "gst.delivery": [0, 28],
  "gst.platform": [0, 28],
  "cod.max": [0, 2000000],
  "plus.price": [100, 500000],
  "plus.days": [1, 730],
  "plus.freeAbove": [0, 500000],
  "plus.maxKm": [1, 40],
  "refer.give": [0, 50000],
  "refer.get": [0, 50000],
  "refer.min": [0, 500000],
  "rider.base": [0, 50000],
  "rider.baseKm": [0, 20],
  "rider.perKm": [0, 10000],
  "rider.waitFree": [0, 60],
  "rider.waitPer": [0, 5000],
  "rider.cashLimit": [0, 5000000],
  "rider.target1": [1, 100],
  "rider.bonus1": [0, 200000],
  "rider.target2": [1, 100],
  "rider.bonus2": [0, 500000],
  "resto.commission": [0, 40],
  "resto.acceptMin": [2, 30],
  "verify.grace": [0, 60],
  "dispatch.offerSec": [15, 180],
  "dispatch.near": [0.5, 30],
  "dispatch.wide": [1, 40],
  "dispatch.far": [2, 60],
  "dispatch.lead": [0, 45],
  speed: [6, 60]
};
const DECIMAL = /lat|lng|Km$|maxKm|commission|gst\.|dispatch\.(near|wide|far)/;
/** Saved settings over the defaults: unknown keys dropped, numbers kept inside their range. */
export function mergeSettings(saved, base = DEFAULTS) {
  const out = structuredClone(base);
  for (const [k, d] of Object.entries(DEFAULTS)) {
    const v = saved?.[k];
    if (v === undefined) continue;
    if (typeof d !== "object") {
      out[k] = typeof d === "boolean" ? !!v : toNum(v, out[k], ...(RANGE[k] || []));
      continue;
    }
    if (!v || typeof v !== "object") continue;
    for (const [f, dv] of Object.entries(d)) {
      if (v[f] === undefined) continue;
      const path = `${k}.${f}`;
      if (typeof dv === "boolean") out[k][f] = !!v[f];
      else if (typeof dv === "number")
        out[k][f] = (DECIMAL.test(path) ? toNum : toInt)(v[f], out[k][f], ...(RANGE[path] || []));
      else out[k][f] = /Phone|Whatsapp/.test(f) ? phone10(v[f]) : clean(v[f], TEXT[k] || 120);
    }
  }
  return out;
}
/** The part every visitor may see. */
export const publicSettings = s => ({
  brand: s.brand,
  city: s.city,
  open: s.open,
  preview: s.preview,
  fees: s.fees,
  surge: s.surge,
  gst: { ...s.gst, on: !!s.brand.gstin },
  cod: s.cod,
  online: s.online,
  plus: s.plus,
  refer: s.refer,
  speed: s.speed,
  acceptMin: s.resto.acceptMin,
  notice: s.home.notice,
  checked: s.verify.papers // delivery partners' papers are checked, and the app may say so
});
