import {
  DAY,
  MIN,
  Refuse,
  by,
  clean,
  cleanLines,
  clamp,
  dayStart,
  inr,
  ist,
  km,
  okPhone,
  phone10,
  slugify,
  sum,
  toInt,
  toNum,
  count
} from "../core/util.js";
import { hashPass, newId, newPassword } from "../core/crypto.js";

import { allWeek, restState } from "../core/hours.js";
import { seekFrom } from "../core/dispatch.js";
import { STATUS_TEXT } from "../core/flow.js";
import { audit, need, saveSettings, tell, wantName, wantPhone, wantSpot } from "./base.js";
import { dropCatalog, rating } from "./catalog.js";
import { LIVE_NOW, cancelOrder, customerView, move, refund, sendRefund, withPeople } from "./orders.js";
import { dropOrder, takeOrder, tick } from "./tick.js";
import { pushRoute } from "./customer.js";
import { saveOffer } from "./restaurant.js";
import { finish } from "./rider.js";
import { couponText } from "../core/pricing.js";
import { putSamples, removeSamples } from "./samples.js";
// The owner's panel. Every change that matters is written to the audit list with who did it.

/* ---------- opening the panel ---------- */
async function boot(c) {
  const [shops, riders, tickets] = await Promise.all([
    c.db.count("restaurants", { status: "applied" }),
    c.db.count("riders", { status: "applied" }),
    c.db.count("tickets", { status: "open" })
  ]);
  return {
    now: c.now,
    settings: c.s,
    push: await c.io.pushKey(),
    waiting: { shops, riders, tickets },
    setup: await setup(c)
  };
}
/** The list that has to be green before real customers order. */
async function setup(c) {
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

/* ---------- live operations ---------- */
async function live(c) {
  await tick(c);
  const [orders, riders, failed, tickets, applied] = await Promise.all([
    c.db.all(
      "orders",
      { status: [...LIVE_NOW, "scheduled", "pending_payment"] },
      { order: "created desc", limit: 200 }
    ),
    c.db.all("riders", { status: "live" }),
    c.db.all("payments", { kind: "refund", status: "failed" }, { limit: 20 }),
    c.db.all("tickets", { status: "open" }, { order: "updated desc", limit: 20 }),
    c.db.count("restaurants", { status: "applied" })
  ]);
  const people = await withPeople(c, orders),
    start = dayStart(c.now),
    today = await c.db.all("orders", { created: { gte: start } });
  const done = today.filter(o => o.status === "delivered");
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
      ...(applied
        ? [{ level: 1, id: "", text: `${count(applied, "restaurant application")} to check`, kind: "shops" }]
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
const liveRow = (c, { o, rest, rider }) => ({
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

/* ---------- orders ---------- */
async function orders(c) {
  const q = clean(c.query.q, 40),
    page = clamp(toInt(c.query.page), 0, 500),
    where = {};
  if (c.query.status === "live") where.status = [...LIVE_NOW, "scheduled"];
  else if (c.query.status) where.status = clean(c.query.status, 20);
  if (c.query.day && /^\d{4}-\d{2}-\d{2}$/.test(c.query.day)) {
    const a = Date.parse(c.query.day + "T00:00:00Z") - 330 * MIN;
    where.created = { gte: a, lt: a + DAY };
  }
  if (q) {
    const users = okPhone(phone10(q))
      ? await c.db.all("users", { phone: phone10(q) })
      : await c.db.all("users", { name: { like: q } }, { limit: 50 });
    where.or = [{ code: { like: q.toUpperCase() } }, { uid: users.map(u => u.id) }];
  }
  const rows = await c.db.all("orders", where, { order: "created desc", limit: 51, offset: page * 50 });
  return { orders: (await withPeople(c, rows.slice(0, 50))).map(x => liveRow(c, x)), more: rows.length > 50 };
}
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
  else if (act === "retry") {
    const p = need(await c.db.get("payments", String(b.payment || "")), "That refund"),
      paid = await c.db.get("payments", p.ref);
    if (p.kind !== "refund" || p.status !== "failed")
      throw new Refuse("That refund doesn't need another try.", 409);
    await sendRefund(c, p, paid.rzp_payment);
  } else throw new Refuse("Unknown action.", 404);
  await audit(c, `order ${act}`, o.code, { reason, amount: b.amount || 0 });
  return again(c, id);
}
/** Money back for part of an order: to the original payment or as credit, optionally taken from the restaurant's payout. */
async function partRefund(c, o, amount, reason, from) {
  if (amount < 100) throw new Refuse("Enter the amount to give back.");
  if (!reason) throw new Refuse("Say what the refund is for.");
  const given = sum(
      (o.data.refunds || []).filter(r => r.ok),
      r => r.amount
    ),
    most = o.total + o.data.bill.credit - given;
  if (amount > most) throw new Refuse(`At most ${inr(most)} is left to give back on this order.`);
  const card = c.body.to === "source" && o.pay === "online" && o.paid;
  if (card) {
    const r = await refund(c, o, amount, reason);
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
            { id: newId(), amount, ok: true, credit: true, at: c.now, reason }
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

/* ---------- restaurants ---------- */
const shopRow = (c, r, items = 0) => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  phone: r.phone || "",
  email: r.email || "",
  status: r.status,
  open: r.open,
  state: restState(r, c.now).open,
  sample: r.sample,
  veg: r.veg,
  area: r.data.area || "",
  address: r.data.address || "",
  owner: r.data.owner || "",
  cuisines: r.data.cuisines || [],
  fssai: r.data.fssai || "",
  gstin: r.data.gstin || "",
  upi: r.data.upi || "",
  commission: r.data.commission ?? c.s.resto.commission,
  note: r.data.reviewNote || "",
  rating: rating(r),
  votes: r.votes,
  orders: r.orders,
  items,
  lat: r.lat,
  lng: r.lng,
  photo: r.data.photo || "",
  created: r.created
});
async function shops(c) {
  const [rows, items] = await Promise.all([
    c.db.all("restaurants", {}, { order: "created desc", limit: 500 }),
    c.db.all("items", {}, { limit: 20000 })
  ]);
  const n = new Map();
  for (const i of items) n.set(i.rid, (n.get(i.rid) || 0) + 1);
  return {
    shops: rows
      .map(r => shopRow(c, r, n.get(r.id) || 0))
      .sort(
        (a, b) =>
          (b.status === "applied") - (a.status === "applied") || a.sample - b.sample || b.created - a.created
      )
  };
}
async function addShop(c) {
  const b = c.body,
    name = wantName(b.name, "the restaurant's name"),
    phone = wantPhone(b.phone),
    pass = newPassword(),
    base = slugify(name);
  if (await c.db.one("restaurants", { phone }))
    throw new Refuse("That number already has a restaurant account.", 409, "taken");
  const slug = (await c.db.one("restaurants", { slug: base })) ? `${base}-${newId(4)}` : base,
    fssai = String(b.fssai || "").replace(/\D/g, "");
  const r = await c.db.add("restaurants", {
    id: newId(),
    slug,
    name,
    phone,
    pass: await hashPass(pass),
    status: fssai.length === 14 ? "live" : "applied",
    open: true,
    veg: !!b.veg,
    ...wantSpot(b),
    created: c.now,
    data: {
      area: clean(b.area, 60),
      address: clean(b.address, 200),
      owner: clean(b.owner, 60),
      cuisines: [],
      hours: allWeek([600, 1320]),
      prep: 20,
      packing: 0,
      cats: [],
      fssai
    }
  });
  dropCatalog(c.db);
  await audit(c, "restaurant added", r.id, { name });
  return { shop: shopRow(c, r), password: pass };
}
async function saveShop(c) {
  const r = need(await c.db.get("restaurants", c.params.id), "That restaurant"),
    b = c.body,
    patch = {},
    data = { ...r.data };
  if (b.status !== undefined) {
    if (!["applied", "live", "blocked"].includes(b.status)) throw new Refuse("Unknown status.");
    if (b.status === "live" && !r.sample && String(data.fssai || "").length !== 14)
      throw new Refuse("A restaurant needs a 14-digit FSSAI number before it can go live.", 409, "no_fssai");
    patch.status = b.status;
    if (b.status === "live" && r.status !== "live") {
      patch.open = true;
      await tell(c, "resto", r.id, {
        title: "You're approved",
        body: "Your restaurant is live on Agamani.",
        ring: true
      });
    }
    if (b.status === "blocked") await c.db.del("sessions", { kind: "resto", who: r.id });
  }
  if (b.commission !== undefined) data.commission = toNum(b.commission, c.s.resto.commission, 0, 40);
  if (b.note !== undefined) data.reviewNote = clean(b.note, 300);
  if (b.fssai !== undefined) data.fssai = String(b.fssai).replace(/\D/g, "").slice(0, 14);
  if (b.lat !== undefined) Object.assign(patch, wantSpot(b));
  if (b.name !== undefined) patch.name = wantName(b.name, "the restaurant's name");
  const next = await c.db.set("restaurants", r.id, { ...patch, data });
  dropCatalog(c.db);
  await audit(c, "restaurant changed", r.id, { ...b });
  return { shop: shopRow(c, next) };
}
const newPass = (table, kind) => async c => {
  const row = need(await c.db.get(table, c.params.id), "That account"),
    pass = newPassword();
  if (!row.phone && c.body.phone) await c.db.set(table, row.id, { phone: wantPhone(c.body.phone) });
  else if (!row.phone)
    throw new Refuse("Add a mobile number first. It is what they sign in with.", 400, "bad_phone");
  await c.db.set(table, row.id, { pass: await hashPass(pass) });
  await c.db.del("sessions", { kind, who: row.id });
  await audit(c, "new password made", row.id, { kind });
  return { password: pass, phone: row.phone || c.body.phone };
};

/* ---------- riders and customers ---------- */
const riderRow = r => ({
  id: r.id,
  name: r.name,
  phone: r.phone || "",
  status: r.status,
  online: r.online,
  seen: r.seen,
  cash: r.cash,
  trips: r.trips,
  rating: r.votes ? Math.round((r.stars / r.votes) * 10) / 10 : 0,
  votes: r.votes,
  vehicle: r.data.vehicle || "",
  plate: r.data.plate || "",
  licence: r.data.licence || "",
  upi: r.data.upi || "",
  contact: r.data.contact || "",
  photo: r.data.photo || "",
  note: r.data.reviewNote || "",
  created: r.created,
  lat: r.lat,
  lng: r.lng
});
const riders = async c => ({
  riders: (await c.db.all("riders", { status: { not: "left" } }, { order: "created desc", limit: 500 }))
    .map(riderRow)
    .sort((a, b) => (b.status === "applied") - (a.status === "applied") || b.online - a.online)
});
async function addRider(c) {
  const name = wantName(c.body.name, "the rider's name"),
    phone = wantPhone(c.body.phone),
    pass = newPassword();
  if (await c.db.one("riders", { phone }))
    throw new Refuse("That number already has a rider account.", 409, "taken");
  const r = await c.db.add("riders", {
    id: newId(),
    name,
    phone,
    pass: await hashPass(pass),
    status: "live",
    created: c.now,
    data: {
      vehicle: clean(c.body.vehicle, 30) || "Motorcycle",
      plate: clean(c.body.plate, 14).toUpperCase(),
      licence: clean(c.body.licence, 20).toUpperCase()
    }
  });
  await audit(c, "rider added", r.id, { name });
  return { rider: riderRow(r), password: pass };
}
async function saveRider(c) {
  const r = need(await c.db.get("riders", c.params.id), "That rider"),
    b = c.body,
    patch = { data: { ...r.data } };
  if (b.status !== undefined) {
    if (!["applied", "live", "blocked"].includes(b.status)) throw new Refuse("Unknown status.");
    patch.status = b.status;
    if (b.status === "live" && r.status !== "live")
      await tell(c, "rider", r.id, {
        title: "You're approved",
        body: "Go on duty to start delivering.",
        ring: true
      });
    if (b.status === "blocked") {
      patch.online = false;
      await c.db.del("sessions", { kind: "rider", who: r.id });
    }
  }
  if (b.note !== undefined) patch.data.reviewNote = clean(b.note, 300);
  await audit(c, "rider changed", r.id, { ...b });
  return { rider: riderRow(await c.db.set("riders", r.id, patch)) };
}
/** Records cash the rider handed over. */
async function takeCash(c) {
  const amount = toInt(c.body.amount),
    id = c.params.id;
  if (amount < 100) throw new Refuse("Enter the amount received.");
  const r = await c.db.tx(async t => {
    const row = await t.inc("riders", id, { cash: -amount }, { cash: { gte: amount } });
    if (!row) throw new Refuse("That's more than this rider is holding.", 409);
    await t.add("ledger", {
      id: newId(16),
      party: "cash",
      who: id,
      kind: "deposit",
      amount: -amount,
      created: c.now,
      data: { note: clean(c.body.note, 100) }
    });
    return row;
  });
  await tell(c, "rider", id, {
    title: `${inr(amount)} deposit received`,
    body: `You're now holding ${inr(r.cash)}.`
  });
  await audit(c, "cash received from rider", id, { amount });
  return { rider: riderRow(r) };
}
async function customers(c) {
  const q = clean(c.query.q, 60),
    where = { gone: false };
  if (q)
    where.or = [
      { name: { like: q } },
      { email: { like: q } },
      ...(phone10(q).length >= 4 ? [{ phone: { like: phone10(q) } }] : [])
    ];
  const rows = await c.db.all("users", where, { order: "created desc", limit: 60 });
  return {
    total: await c.db.count("users", { gone: false }),
    users: rows.map(u => ({
      id: u.id,
      name: u.name,
      phone: u.phone || "",
      email: u.email || "",
      orders: u.orders,
      credit: u.credit,
      plus: u.plus_until > c.now,
      blocked: u.blocked,
      created: u.created,
      seen: u.seen
    }))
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
  if (b.blocked !== undefined) {
    await c.db.set("users", u.id, { blocked: !!b.blocked });
    if (b.blocked) await c.db.del("sessions", { kind: "user", who: u.id });
  }
  if (b.credit !== undefined) {
    const n = toInt(b.credit, 0, -1000000, 1000000),
      note = clean(b.note, 100);
    if (!n || !note) throw new Refuse("Enter an amount and a reason.");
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
  return { ok: true };
}

/* ---------- money ---------- */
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
async function makePayout(c) {
  const party = c.body.party === "rider" ? "rider" : "resto",
    who = String(c.body.who || "");
  const p = await c.db.tx(async t => {
    const row = need(await t.get(PARTY[party], who, { lock: true }), "That account"),
      open = (await t.all("ledger", { party, who, batch: null }, { limit: 5000 })).filter(
        r => !r.data.sample || c.env.demo
      ),
      due = sum(open, r => r.amount);
    if (due <= 0) throw new Refuse("Nothing is due.", 409);
    const held = party === "rider" && c.body.keepCash ? Math.min(row.cash, due) : 0,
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

/* ---------- help, reviews, offers ---------- */
const tickets = async c => ({
  tickets: (
    await c.db.all("tickets", c.query.all ? {} : { status: "open" }, { order: "updated desc", limit: 100 })
  ).map(t => ({
    id: t.id,
    kind: t.kind,
    who: t.who,
    name: t.data.name || "",
    code: t.data.code || "",
    oid: t.oid || "",
    topic: t.topic,
    status: t.status,
    at: t.created,
    updated: t.updated,
    talk: t.data.talk || []
  }))
});
async function answerTicket(c) {
  const text = cleanLines(c.body.text, 1000),
    t = await c.db.tx(async s => {
      const row = need(await s.get("tickets", c.params.id, { lock: true }), "That message");
      return s.set("tickets", row.id, {
        status: c.body.close ? "closed" : text ? "answered" : row.status,
        updated: c.now,
        data: { ...row.data, talk: text ? [...row.data.talk, { by: "us", text, at: c.now }] : row.data.talk }
      });
    });
  if (text)
    await tell(c, t.kind, t.who, {
      title: "Agamani support replied",
      body: text,
      url: t.kind === "user" ? "/help" : ""
    });
  return tickets(c);
}
const reviews = async c => {
  const rows = await c.db.all("reviews", {}, { order: "created desc", limit: 100 }),
    names = new Map((await c.db.all("restaurants", {})).map(r => [r.id, r.name]));
  return {
    reviews: rows.map(r => ({
      id: r.id,
      rest: names.get(r.rid) || "",
      food: r.food,
      ride: r.ride,
      body: r.body,
      reply: r.reply,
      hidden: r.hidden,
      name: r.data.name,
      code: r.data.code,
      oid: r.oid,
      at: r.created
    }))
  };
};
async function hideReview(c) {
  need(await c.db.set("reviews", c.params.id, { hidden: !!c.body.hidden }), "That review");
  await audit(c, c.body.hidden ? "review hidden" : "review shown", c.params.id);
  return reviews(c);
}
const offers = async c => ({
  offers: (await c.db.all("coupons", {}, { order: "created desc", limit: 200 })).map(k => ({
    code: k.id,
    rid: k.rid,
    on: k.active,
    used: k.used,
    text: couponText(k),
    ...k.data
  }))
});
async function putOffer(c) {
  const r = await saveOffer(c, null);
  await audit(c, "offer saved", r.offer.code);
  return offers(c);
}
async function dropOffer(c) {
  await c.db.del("coupons", c.params.code);
  dropCatalog(c.db);
  await audit(c, "offer deleted", c.params.code);
  return offers(c);
}

/* ---------- reports ---------- */
async function stats(c) {
  const days = clamp(toInt(c.query.days, 14), 1, 90),
    from = dayStart(c.now) - (days - 1) * DAY;
  const rows = (await c.db.all("orders", { placed_at: { gte: from } }, { limit: 20000 })).filter(
      o => c.env.demo || c.s.preview || !o.sample
    ),
    done = rows.filter(o => o.status === "delivered"),
    shopsBy = new Map();
  const earned = o => {
    const b = o.data.bill;
    return (
      Math.round(((b.items - (b.offBy === "resto" ? b.off : 0)) * o.data.commission) / 100) +
      b.delivery +
      b.surge +
      b.small +
      b.platform -
      (b.offBy === "platform" ? b.off : 0)
    );
  };
  for (const o of done) {
    const s = shopsBy.get(o.rid) || { name: o.data.rest.name, orders: 0, sales: 0 };
    s.orders++;
    s.sales += o.data.bill.items;
    shopsBy.set(o.rid, s);
  }
  const paid = (
      await c.db.all("ledger", { party: "rider", created: { gte: from } }, { limit: 20000 })
    ).filter(l => c.env.demo || c.s.preview || !l.data.sample),
    trip = sum(
      paid.filter(l => l.kind !== "tip"),
      l => l.amount
    ),
    on = l => (l.length ? Math.round(sum(l) / l.length) : 0);
  return {
    days,
    daily: Array.from({ length: days }, (_, i) => {
      const a = from + i * DAY,
        list = done.filter(o => o.placed_at >= a && o.placed_at < a + DAY);
      return { day: ist(a).date, orders: list.length, sales: sum(list, o => o.total) };
    }),
    orders: done.length,
    cancelled: rows.filter(o => o.status === "cancelled").length,
    sales: sum(done, o => o.total),
    food: sum(done, o => o.data.bill.items),
    income: sum(done, earned),
    riderPay: trip,
    left: sum(done, earned) - trip,
    gst: { food: sum(done, o => o.data.bill.gstFood), fees: sum(done, o => o.data.bill.gstFees) },
    minutes: on(done.map(o => (o.done_at - o.placed_at) / MIN)),
    onTime: done.length
      ? Math.round(
          (done.filter(o => o.done_at <= o.placed_at + (o.data.promise.hi + 5) * MIN).length / done.length) *
            100
        )
      : 0,
    average: done.length ? Math.round(sum(done, o => o.total) / done.length) : 0,
    newCustomers: await c.db.count("users", { created: { gte: from }, gone: false }),
    online: done.length ? Math.round((done.filter(o => o.pay === "online").length / done.length) * 100) : 0,
    shops: [...shopsBy.values()].sort(by("orders", -1)).slice(0, 10)
  };
}
/** Spreadsheet cells that start with = + - @ would run as formulas, so they get a leading apostrophe. */
const cell = v => {
  let s = String(v ?? "");
  if (/^[=+\-@\t]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const BOM = String.fromCharCode(0xfeff); // so Excel reads the file as UTF-8
const csv = rows => BOM + rows.map(r => r.map(cell).join(",")).join("\r\n");
async function exportFile(c) {
  const what = c.params.what,
    from = Number(c.query.from) || c.now - 31 * DAY,
    rs = p => (p / 100).toFixed(2),
    at = t => (t ? new Date(t + 330 * MIN).toISOString().slice(0, 16).replace("T", " ") : "");
  let rows;
  if (what === "orders")
    rows = [
      [
        "Order",
        "Placed",
        "Delivered",
        "Restaurant",
        "Status",
        "Payment",
        "Food",
        "Packing",
        "Delivery",
        "Other fees",
        "GST on food",
        "GST on fees",
        "Discount",
        "Paid by",
        "Tip",
        "Credit used",
        "Total",
        "Test"
      ],
      ...(await c.db.all("orders", { placed_at: { gte: from } }, { order: "placed_at", limit: 20000 })).map(
        o => {
          const b = o.data.bill;
          return [
            o.code,
            at(o.placed_at),
            at(o.done_at),
            o.data.rest.name,
            o.status,
            o.pay,
            rs(b.items),
            rs(b.packing),
            rs(b.delivery + b.surge),
            rs(b.platform + b.small),
            rs(b.gstFood),
            rs(b.gstFees),
            rs(b.off),
            b.off ? b.offBy : "",
            rs(b.tip),
            rs(b.credit),
            rs(o.total),
            o.sample ? "yes" : ""
          ];
        }
      )
    ];
  else if (what === "payouts") {
    const names = new Map(
      [...(await c.db.all("restaurants", {})), ...(await c.db.all("riders", {}))].map(r => [r.id, r])
    );
    rows = [
      ["Payout", "For", "Name", "UPI", "Amount", "Status", "Reference", "Made", "Paid"],
      ...(await c.db.all("payouts", { created: { gte: from } }, { order: "created", limit: 5000 })).map(p => [
        p.id,
        p.party === "resto" ? "Restaurant" : "Rider",
        names.get(p.who)?.name,
        names.get(p.who)?.data?.upi,
        rs(p.amount),
        p.status,
        p.ref,
        at(p.created),
        at(p.paid_at)
      ])
    ];
  } else throw new Refuse("Unknown report.", 404);
  c.out.file = {
    name: `agamani-${what}-${ist(c.now).date}.csv`,
    type: "text/csv; charset=utf-8",
    body: csv(rows)
  };
  await audit(c, `exported ${what}`);
}

/* ---------- settings ---------- */
async function putSettings(c) {
  const before = c.s;
  // Switching codes on with no way to send them would lock every customer out.
  if (c.body.signin?.code && !before.signin.code && !c.io.mail.ready && !c.io.sms.ready && !c.env.showCodes)
    throw new Refuse(
      "Add SMTP_USER and SMTP_PASS in Vercel first, so the codes can be sent.",
      409,
      "no_email"
    );
  const next = await saveSettings(c, c.body),
    changed = {};
  for (const k of Object.keys(next))
    if (JSON.stringify(next[k]) !== JSON.stringify(before[k])) changed[k] = next[k];
  dropCatalog(c.db);
  if (Object.keys(changed).length) await audit(c, "settings changed", "", changed);
  return { settings: next, setup: await setup(c) };
}
async function goLive(c) {
  if (c.body.on === false) {
    await saveSettings(c, { ...c.s, preview: true });
    await putSamples(c.db, c.now);
  } else {
    const missing = (await setup(c)).filter(x => x.must && !x.done);
    if (missing.length) throw new Refuse(`Finish this first: ${missing[0].text}.`, 409, "not_ready");
    if (c.body.sure !== "GO LIVE") throw new Refuse("Type GO LIVE to confirm.");
    await removeSamples(c);
    await saveSettings(c, { ...c.s, preview: false });
  }
  dropCatalog(c.db);
  await audit(c, c.body.on === false ? "preview mode on" : "went live");
  return boot(c);
}
const auditList = async c => ({ rows: await c.db.all("audit", {}, { order: "created desc", limit: 200 }) });

const admin = run => ({ who: "admin", run });
export const adminRoutes = Object.fromEntries(
  Object.entries({
    "GET /admin/boot": boot,
    "GET /admin/live": live,
    "GET /admin/orders": orders,
    "GET /admin/orders/:id": order,
    "POST /admin/orders/:id/:act": orderAct,
    "GET /admin/shops": shops,
    "POST /admin/shops": addShop,
    "POST /admin/shops/:id": saveShop,
    "POST /admin/shops/:id/password": newPass("restaurants", "resto"),
    "GET /admin/riders": riders,
    "POST /admin/riders": addRider,
    "POST /admin/riders/:id": saveRider,
    "POST /admin/riders/:id/password": newPass("riders", "rider"),
    "POST /admin/riders/:id/cash": takeCash,
    "GET /admin/customers": customers,
    "POST /admin/customers/:id": saveCustomer,
    "GET /admin/money": moneyList,
    "POST /admin/payouts": makePayout,
    "POST /admin/payouts/:id": closePayout,
    "GET /admin/tickets": tickets,
    "POST /admin/tickets/:id": answerTicket,
    "GET /admin/reviews": reviews,
    "POST /admin/reviews/:id": hideReview,
    "GET /admin/offers": offers,
    "POST /admin/offers": putOffer,
    "DELETE /admin/offers/:code": dropOffer,
    "GET /admin/stats": stats,
    "GET /admin/export/:what": exportFile,
    "POST /admin/settings": putSettings,
    "POST /admin/live": goLive,
    "GET /admin/audit": auditList
  }).map(([k, run]) => [k, admin(run)])
);
adminRoutes["POST /admin/push"] = pushRoute("admin", () => ({ id: "admin" }));
