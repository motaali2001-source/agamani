import {
  DAY,
  HOUR,
  MIN,
  by,
  clean,
  count,
  dayStart,
  inr,
  ist,
  okPhone,
  phone10,
  sum
} from "../../core/util.js";
import { restState } from "../../core/hours.js";
import { seekFrom } from "../../core/dispatch.js";
import { STATUS_TEXT } from "../../core/flow.js";
import { LIVE_NOW, customerView, withPeople } from "../orders.js";
import { tick } from "../tick.js";
import { admin, may } from "./access.js";
// What the panel opens with: who is signed in, what is waiting, what is happening now, and how today compares.

export async function boot(c) {
  const [shops, riders, papers, tickets] = await Promise.all([
    c.db.count("restaurants", { status: "applied" }),
    c.db.count("riders", { status: "applied" }),
    c.db.count("papers", { state: "checking", kind: { not: "duty" } }),
    c.db.count("tickets", { status: "open" })
  ]);
  const { id, name, role, areas, owner, refundMax } = c.admin;
  return {
    now: c.now,
    me: { id, name, role, areas, owner, refundMax },
    settings: c.s,
    push: await c.io.pushKey(),
    waiting: { shops, riders, papers, tickets },
    setup: owner || may(c, "settings") ? await setup(c) : []
  };
}
/** The list that has to be green before real customers order. */
export async function setup(c) {
  const real = await c.db.all("restaurants", { sample: false, status: "live" });
  const riders = await c.db.count("riders", { status: "live" });
  const ok = (id, text, done, help, must = true) => ({ id, text, done: !!done, help, must });
  return [
    c.s.signin.code
      ? ok(
          "mail",
          "Email or SMS for sign-in codes",
          c.io.mail.ready || c.io.sms.ready,
          "Add SMTP_USER and SMTP_PASS, or an SMS key, in Vercel."
        )
      : ok(
          "mail",
          "Sign-in codes by email",
          false,
          "Customers sign in with just their email for now, so anyone who types an address can open that account. Add SMTP_USER and SMTP_PASS in Vercel, then switch on sign-in codes in Settings.",
          false
        ),
    ok(
      "pay",
      "Online payment",
      c.io.rzp.ready && !c.io.rzp.test,
      c.io.rzp.ready
        ? "Razorpay is in test mode. Add the live keys."
        : "Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET. Cash works without them.",
      false
    ),
    ok(
      "hook",
      "Razorpay webhook",
      c.io.rzp.hook,
      "Add RAZORPAY_WEBHOOK_SECRET so a payment counts even if the customer closes the page.",
      false
    ),
    ok(
      "fssai",
      "Your FSSAI number",
      c.s.brand.fssai,
      "A delivery platform needs its own FSSAI licence. It is printed on every bill."
    ),
    ok("support", "Support phone", c.s.brand.supportPhone, "Customers and riders call this number."),
    ok(
      "legal",
      "Legal name and address",
      c.s.brand.legalName && c.s.brand.address,
      "Printed on bills and policies."
    ),
    ok(
      "gst",
      "GSTIN",
      c.s.brand.gstin,
      "No GST is charged until this is filled in. Ask your CA when you need it.",
      false
    ),
    ok("shops", "At least one real restaurant", real.length, "Approve an application or add one."),
    ok("riders", "At least one approved rider", riders, "Approve an application or add one."),
    ok("codes", "Sign-in codes are not shown on screen", !c.env.showCodes, "Remove OTP_TEST_MODE in Vercel.")
  ];
}

/* ---------- right now ---------- */
async function live(c) {
  await tick(c);
  const see = { orders: may(c, "orders"), riders: may(c, "riders") || may(c, "orders") },
    [orders, riders, failed, tickets, applied, papers] = await Promise.all([
      see.orders
        ? c.db.all(
            "orders",
            { status: [...LIVE_NOW, "scheduled", "pending_payment"] },
            { order: "created desc", limit: 200 }
          )
        : [],
      see.riders ? c.db.all("riders", { status: "live" }) : [],
      may(c, "money") || see.orders
        ? c.db.all("payments", { kind: "refund", status: "failed" }, { limit: 20 })
        : [],
      may(c, "support") ? c.db.all("tickets", { status: "open" }, { order: "updated desc", limit: 20 }) : [],
      may(c, "shops") ? c.db.count("restaurants", { status: "applied" }) : 0,
      may(c, "riders") || may(c, "shops")
        ? c.db.all("papers", { state: "checking", kind: { not: "duty" } }, { limit: 200 })
        : []
    ]);
  const people = await withPeople(c, orders),
    start = dayStart(c.now),
    today = see.orders ? await c.db.all("orders", { created: { gte: start } }, { limit: 20000 }) : [],
    done = today.filter(o => o.status === "delivered"),
    ofParty = p => new Set(papers.filter(x => x.party === p).map(x => x.who)).size;
  return {
    now: c.now,
    orders: people.map(x => liveRow(c, x)),
    alerts: [
      ...people.flatMap(x => alertsFor(c, x)),
      ...failed.map(p => ({
        level: 3,
        id: p.data.oid,
        text: `Refund of ${inr(p.amount)} failed for ${p.data.code}`,
        kind: "order"
      })),
      ...tickets.map(t => ({
        level: t.topic === "SOS" ? 4 : 1,
        id: t.id,
        text: `${t.topic}: ${t.data.name || ""}`,
        kind: "ticket"
      })),
      ...(may(c, "riders") && ofParty("rider")
        ? [
            {
              level: 1,
              id: "",
              text: `${count(ofParty("rider"), "rider")} with papers to check`,
              kind: "papers"
            }
          ]
        : []),
      ...(may(c, "shops") && applied + ofParty("resto")
        ? [
            {
              level: 1,
              id: "",
              text: `${count(applied || ofParty("resto"), applied ? "restaurant application" : "restaurant")} to check`,
              kind: "shops"
            }
          ]
        : [])
    ].sort(by("level", -1)),
    riders: riders
      .filter(r => r.online || people.some(x => x.o.did === r.id))
      .map(r => ({
        id: r.id,
        name: r.name,
        phone: r.phone,
        lat: r.lat,
        lng: r.lng,
        seen: r.seen,
        cash: r.cash,
        break: r.data.break > c.now ? r.data.break : 0,
        load: people.filter(x => x.o.did === r.id && LIVE_NOW.includes(x.o.status)).length
      })),
    today: {
      orders: today.filter(o => o.status !== "pending_payment").length,
      delivered: done.length,
      cancelled: today.filter(o => o.status === "cancelled").length,
      sales: sum(done, o => o.total),
      minutes: done.length ? Math.round(sum(done, o => o.done_at - o.placed_at) / done.length / MIN) : 0
    }
  };
}
export const liveRow = (c, { o, rest, rider }) => ({
  id: o.id,
  code: o.code,
  status: o.status,
  stage: o.stage,
  text: STATUS_TEXT[o.status],
  placed: o.placed_at || o.created,
  sched: o.sched_at,
  total: o.total,
  pay: o.pay,
  paid: o.paid,
  sample: o.sample,
  rest: { id: o.rid, name: o.data.rest.name, lat: rest?.lat, lng: rest?.lng },
  to: { name: o.data.addr.name, area: o.data.addr.area, lat: o.lat, lng: o.lng },
  rider: rider && { id: rider.id, name: rider.name },
  eta: customerView(c, o, { rest, rider }).eta,
  promise: o.placed_at ? o.placed_at + o.data.promise.hi * MIN : 0
});
/** Orders that need a person to look at them, and why. */
function alertsFor(c, { o, rest, rider }) {
  const out = [],
    add = (level, text) => out.push({ level, id: o.id, text: `${o.code}: ${text}`, kind: "order" }),
    late = (t, mins) => t && c.now - t > mins * MIN;
  if (o.status === "placed" && late(o.placed_at, 4))
    add(3, `${o.data.rest.name} hasn't answered. Call ${rest?.phone || "them"}.`);
  if (
    ["preparing", "ready"].includes(o.status) &&
    !o.did &&
    late(Math.max(seekFrom(o, c.s), o.accepted_at), 5)
  )
    add(3, "no rider yet");
  if (o.status === "preparing" && late(o.accepted_at + o.prep_min * MIN, 10))
    add(2, "the kitchen is more than 10 minutes late");
  if (o.status === "ready" && o.did && late(o.ready_at, 15))
    add(2, "packed 15 minutes ago and still not collected");
  if (o.status === "picked_up" && late(o.placed_at + o.data.promise.hi * MIN, 15))
    add(2, "more than 15 minutes past the promised time");
  if (o.did && rider && LIVE_NOW.includes(o.status) && late(rider.seen, 6))
    add(2, `${rider.name}'s phone has been silent for 6 minutes`);
  if ((o.data.pinTries || 0) >= 6) add(3, "delivery PIN locked after wrong tries");
  return out;
}

/** Today against the same day last week, up to the same minute, and whether there are enough kitchens and riders. */
async function pulse(c) {
  const start = dayStart(c.now),
    week = start - 7 * DAY,
    counts = o => c.env.demo || c.s.preview || !o.sample;
  const [now, then, shops, riders, live] = await Promise.all([
    c.db.all("orders", { placed_at: { gte: start } }, { limit: 20000 }),
    c.db.all("orders", { placed_at: { gte: week, lt: week + DAY } }, { limit: 20000 }),
    c.db.all("restaurants", { status: "live" }),
    c.db.all("riders", { status: "live" }),
    c.db.all("orders", { status: ["preparing", "ready"], did: null }, { limit: 200 })
  ]);
  const a = now.filter(counts),
    b = then.filter(counts),
    sameTime = b.filter(o => o.placed_at - week <= c.now - start),
    hour = o => ist(o.placed_at).hour,
    ok = l => l.filter(o => o.status === "delivered"),
    real = shops.filter(s => c.s.preview || !s.sample),
    on = riders.filter(r => r.online && c.now - r.seen < 10 * MIN);
  const top = new Map();
  for (const o of a.filter(o => o.status !== "cancelled")) {
    const t = top.get(o.rid) || { id: o.rid, name: o.data.rest.name, orders: 0, sales: 0 };
    t.orders++;
    t.sales += o.data.bill.items;
    top.set(o.rid, t);
  }
  const late = ok(a).filter(o => o.done_at > o.placed_at + (o.data.promise.hi + 5) * MIN).length;
  return {
    now: {
      orders: a.length,
      sales: sum(ok(a), o => o.total),
      cancelled: a.length - a.filter(o => o.status !== "cancelled").length
    },
    then: { orders: sameTime.length, sales: sum(ok(sameTime), o => o.total) },
    hours: Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      now: a.filter(o => hour(o) === h).length,
      then: b.filter(o => hour(o) === h).length
    })),
    onTime: ok(a).length ? Math.round((1 - late / ok(a).length) * 100) : 0,
    shops: { open: real.filter(s => restState(s, c.now).open).length, all: real.length },
    riders: { on: on.length, free: on.filter(r => !(r.data.break > c.now)).length, all: riders.length },
    waiting: live.filter(o => c.now - Math.max(seekFrom(o, c.s), o.accepted_at) > 2 * MIN).length,
    top: [...top.values()].sort(by("orders", -1)).slice(0, 5),
    newPeople: await c.db.count("users", { created: { gte: start }, gone: false }),
    since: c.now - HOUR
  };
}

/* ---------- finding anyone and anything ---------- */
async function find(c) {
  const q = clean(c.query.q, 60),
    phone = phone10(q),
    isPhone = okPhone(phone),
    like = { like: q };
  if (q.length < 2) return { rows: [] };
  const byWho = isPhone ? { phone } : { name: like };
  const [orders, shops, riders, users] = await Promise.all([
    may(c, "orders")
      ? c.db.all("orders", { code: { like: q.toUpperCase() } }, { order: "created desc", limit: 6 })
      : [],
    may(c, "shops") ? c.db.all("restaurants", byWho, { limit: 6 }) : [],
    may(c, "riders") ? c.db.all("riders", { ...byWho, status: { not: "left" } }, { limit: 6 }) : [],
    may(c, "customers")
      ? c.db.all("users", isPhone ? { phone } : { gone: false, or: [{ name: like }, { email: like }] }, {
          limit: 6
        })
      : []
  ]);
  return {
    rows: [
      ...orders.map(o => ({
        kind: "order",
        id: o.id,
        title: o.code,
        text: `${o.data.rest.name}, ${STATUS_TEXT[o.status].toLowerCase()}, ${inr(o.total)}`
      })),
      ...shops.map(r => ({
        kind: "shop",
        id: r.id,
        title: r.name,
        text: r.data.area || r.phone || "",
        photo: r.data.photo || ""
      })),
      ...riders.map(r => ({
        kind: "rider",
        id: r.id,
        title: r.name,
        text: [r.data.vehicle, r.phone].filter(Boolean).join(", ")
      })),
      ...users.map(u => ({
        kind: "customer",
        id: u.id,
        title: u.name || "No name yet",
        text: [u.phone, u.email].filter(Boolean).join(", ")
      }))
    ]
  };
}
export const overviewRoutes = {
  "GET /admin/boot": admin("", boot),
  "GET /admin/live": admin("", live),
  "GET /admin/pulse": admin("reports", pulse),
  "GET /admin/find": admin("", find)
};
