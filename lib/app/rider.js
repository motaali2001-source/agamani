import { DAY, HOUR, MIN, Refuse, clean, clamp, dayStart, ist, km, kmText, sum, toInt } from "../core/util.js";
import { checkPass, hashPass, newId, sameText } from "../core/crypto.js";
import {
  audit,
  closeSession,
  dropPhotos,
  freeEmail,
  limit,
  need,
  openSession,
  photoUrl,
  tell,
  wantName,
  wantPassword,
  wantPhone,
  wantSpot
} from "./base.js";
import { LIVE_NOW, addMessage, delivered, move, tripView, withPeople } from "./orders.js";
import { dropOrder, openOrders, takeOrder, tick } from "./tick.js";
import { helpRoutes, pushRoute } from "./customer.js";
// Everything the rider app does. A rider never receives a delivery PIN or a pickup code; they have to be told them in person.

const VEHICLES = ["Bicycle", "Electric scooter", "Scooter", "Motorcycle"];
const riderView = (c, r) => ({
  id: r.id,
  name: r.name,
  phone: r.phone || "",
  email: r.email || "",
  status: r.status,
  online: r.online,
  cash: r.cash,
  cashLimit: c.s.rider.cashLimit,
  trips: r.trips,
  rating: r.votes ? Math.round((r.stars / r.votes) * 10) / 10 : 0,
  votes: r.votes,
  since: r.created,
  vehicle: r.data.vehicle || "",
  plate: r.data.plate || "",
  licence: r.data.licence || "",
  upi: r.data.upi || "",
  photo: r.data.photo || "",
  contact: r.data.contact || "",
  note: r.data.reviewNote || ""
});
function profile(c, b) {
  const out = {};
  if (b.vehicle !== undefined) {
    if (!VEHICLES.includes(b.vehicle)) throw new Refuse("Choose your vehicle.");
    out.vehicle = b.vehicle;
  }
  if (b.plate !== undefined) out.plate = clean(b.plate, 14).toUpperCase();
  if (b.licence !== undefined) out.licence = clean(b.licence, 20).toUpperCase();
  if (b.contact !== undefined) out.contact = b.contact ? wantPhone(b.contact) : "";
  if (b.photo) out.photo = photoUrl(c, b.photo);
  if (b.upi !== undefined) {
    const u = clean(b.upi, 60);
    if (u && !/^[\w.-]{2,}@[a-z]{2,}$/i.test(u))
      throw new Refuse("That UPI ID doesn't look right. It looks like name@bank.");
    out.upi = u;
  }
  return out;
}
async function apply(c) {
  const b = c.body;
  await limit(c, `ride-apply:${c.ip}`, 6, DAY);
  const name = wantName(b.name),
    phone = wantPhone(b.phone),
    pass = wantPassword(b.password),
    data = profile(c, {
      vehicle: b.vehicle,
      plate: b.plate,
      licence: b.licence,
      upi: b.upi,
      contact: b.contact
    });
  if (
    /Scooter|Motorcycle/.test(data.vehicle) &&
    data.vehicle !== "Electric scooter" &&
    ((data.plate || "").length < 6 || (data.licence || "").length < 8)
  )
    throw new Refuse("Add your number plate and driving licence number.", 400, "need_licence");
  if (await c.db.one("riders", { phone }))
    throw new Refuse("This number already has a rider account. Sign in instead.", 409, "taken");
  const row = await c.db.add("riders", {
    id: newId(),
    name,
    phone,
    email: b.email ? await freeEmail(c, "riders", b.email) : null,
    pass: await hashPass(pass),
    status: "applied",
    created: c.now,
    data
  });
  await openSession(c, "rider", row.id);
  await tell(c, "admin", "admin", { title: "New rider application", body: `${name}, ${data.vehicle}` });
  return { ok: true };
}
const boot = async c => ({
  now: c.now,
  rider: riderView(c, c.rider),
  push: await c.io.pushKey(),
  brand: c.s.brand,
  city: c.s.city,
  preview: c.s.preview,
  vehicles: VEHICLES,
  pay: c.s.rider,
  speed: c.s.speed
});

/* ---------- on duty ---------- */
async function setOnline(c) {
  const on = !!c.body.on,
    r = c.rider;
  if (r.status !== "live")
    throw new Refuse(
      r.status === "applied"
        ? "You can start once your application is approved."
        : "This account is on hold. Contact support.",
      409
    );
  if (!on && (await c.db.count("orders", { did: r.id, status: LIVE_NOW })))
    throw new Refuse("Finish your delivery before going off duty.", 409);
  const spot = on ? wantSpot(c.body) : {};
  if (!on) await c.db.set("asks", { did: r.id, state: "sent" }, { state: "expired" });
  c.rider = await c.db.set("riders", r.id, {
    online: on,
    seen: c.now,
    ...(on && !r.online ? { idle: c.now } : {}),
    ...spot
  });
  return { rider: riderView(c, c.rider) };
}
async function ping(c) {
  const spot = wantSpot(c.body),
    blurry = Number(c.body.acc) > 400;
  await c.db.set("riders", c.rider.id, { seen: c.now, ...(blurry ? {} : spot) });
  return { ok: true };
}
async function live(c) {
  if (c.rider.online) await c.db.set("riders", c.rider.id, { seen: c.now });
  await tick(c);
  const r = c.rider,
    start = dayStart(c.now);
  const [trips, asks, today, open] = await Promise.all([
    c.db.all("orders", { did: r.id, status: LIVE_NOW }, { order: "accepted_at" }),
    c.db.all("asks", { did: r.id, state: "sent", expires: { gt: c.now } }),
    c.db.all("ledger", { party: "rider", who: r.id, created: { gte: start } }),
    r.online ? openOrders(c, r) : []
  ]);
  const people = await withPeople(c, trips, { messages: true }),
    offered = asks.length ? await withPeople(c, await c.db.all("orders", { id: asks.map(a => a.oid) })) : [];
  return {
    now: c.now,
    online: r.online,
    cash: r.cash,
    trips: people.map(x => tripView(c, x.o, x)),
    asks: asks
      .map(a => ({ a, x: offered.find(x => x.o.id === a.oid) }))
      .filter(y => y.x && !y.x.o.did)
      .map(({ a, x }) => ({
        id: a.id,
        pay: a.pay,
        away: a.away,
        expires: a.expires,
        ...jobView(c, x.o, x.rest)
      })),
    open: open
      .filter(({ o }) => !asks.some(a => a.oid === o.id))
      .map(({ o, shop, away }) => ({
        away,
        pay: tripView(c, o, { rest: shop }).pay_est,
        ...jobView(c, o, shop)
      })),
    today: {
      trips: today.filter(l => l.kind === "trip").length,
      earned: sum(today, l => l.amount),
      tips: sum(
        today.filter(l => l.kind === "tip"),
        l => l.amount
      )
    }
  };
}
/** What a rider sees before accepting: where from, roughly where to, how far, how paid. No customer details yet. */
const jobView = (c, o, shop) => ({
  oid: o.id,
  code: o.code,
  rest: {
    name: o.data.rest.name,
    address: shop?.data?.address || o.data.rest.area,
    lat: shop?.lat,
    lng: shop?.lng
  },
  to: { area: o.data.addr.area, lat: Math.round(o.lat * 400) / 400, lng: Math.round(o.lng * 400) / 400 },
  km: o.data.road,
  count: sum(o.data.lines, l => l.qty),
  cash: o.pay === "cod" ? o.total : 0,
  tip: o.data.bill.tip,
  readyBy: o.accepted_at + o.prep_min * MIN,
  sample: o.sample
});
async function takeAsk(c) {
  const a = need(await c.db.get("asks", c.params.id), "That offer");
  if (a.did !== c.rider.id) throw new Refuse("That offer wasn't found.", 404);
  if (a.state !== "sent" || a.expires < c.now - 3000)
    throw new Refuse(
      a.state === "gone" ? "Another rider has taken this order." : "This offer has ended.",
      409,
      "taken"
    );
  return trip(c, await takeOrder(c, c.rider.id, a.oid));
}
async function skipAsk(c) {
  await c.db.set("asks", { id: c.params.id, did: c.rider.id, state: "sent" }, { state: "declined" });
  c.after(() => tick(c));
  return { ok: true };
}
async function takeOpen(c) {
  if (!c.rider.online) throw new Refuse("Go on duty first.", 409);
  if (!(await openOrders(c, c.rider)).some(x => x.o.id === c.params.id))
    throw new Refuse("This order isn't available any more.", 409, "taken");
  return trip(c, await takeOrder(c, c.rider.id, c.params.id));
}

/* ---------- the delivery, step by step ---------- */
async function trip(c, o) {
  const [x] = await withPeople(c, [o], { messages: true });
  return { trip: tripView(c, x.o, x) };
}
const own = c => o => {
  if (o.did !== c.rider.id) throw new Refuse("This isn't your delivery.", 403, "not_yours");
};
/** Being marked as arrived from far away needs a second, deliberate tap, and is written on the order. */
function arrived(c, target, name) {
  const away = c.rider.lat == null ? 0 : km(c.rider, target);
  if (away > 0.5 && !c.body.sure)
    throw new Refuse(
      `Your location shows you're still ${kmText(away)} from ${name}. Have you really arrived?`,
      409,
      "far"
    );
  return away > 0.5 ? `marked from ${kmText(away)} away` : "";
}
async function atShop(c) {
  const o = need(await c.db.get("orders", c.params.id), "That order"),
    shop = await c.db.get("restaurants", o.rid);
  own(c)(o);
  return trip(
    c,
    await move(c, o.id, "at_shop", "rider", { note: arrived(c, shop, shop.name) }, null, own(c))
  );
}
async function pick(c) {
  await limit(
    c,
    `pick:${c.params.id}`,
    8,
    10 * MIN,
    "Too many wrong codes. Ask the restaurant to check, or call support."
  );
  const code = String(c.body.code || "").replace(/\D/g, "");
  return trip(
    c,
    await move(c, c.params.id, "pick", "rider", {}, null, o => {
      own(c)(o);
      if (!sameText(code, o.data.pickup))
        throw new Refuse("That isn't the code on the restaurant's ticket.", 400, "bad_code");
    })
  );
}
async function atDoor(c) {
  const o = need(await c.db.get("orders", c.params.id), "That order");
  own(c)(o);
  return trip(
    c,
    await move(c, o.id, "at_door", "rider", { note: arrived(c, o, "the customer") }, null, own(c))
  );
}
async function deliver(c) {
  const seen = need(await c.db.get("orders", c.params.id), "That order"),
    pin = String(c.body.pin || "").replace(/\D/g, ""),
    photo = photoUrl(c, c.body.photo);
  own(c)(seen);
  if (seen.data.leave) {
    if (!photo) throw new Refuse("Take a photo of the food at the door first.", 400, "need_photo");
  } else {
    if ((seen.data.pinTries || 0) >= 6)
      throw new Refuse("Too many wrong PINs. Call support to finish this delivery.", 409, "locked");
    if (!sameText(pin, seen.data.pin)) {
      await countWrongPin(c, seen.id);
      throw new Refuse("That PIN isn't right. Ask the customer to read it from their app.", 400, "bad_pin");
    }
  }
  if (seen.pay === "cod" && !seen.data.qrPaid && !c.body.cash)
    throw new Refuse("Collect the cash first, then confirm it.", 400, "need_cash");
  return trip(
    c,
    await finish(c, seen.id, "rider", { proof: photo, how: seen.data.leave ? "photo" : "pin" }, own(c))
  );
}
const countWrongPin = (c, id) =>
  c.db.tx(async t => {
    const o = await t.get("orders", id, { lock: true });
    await t.set("orders", id, { data: { ...o.data, pinTries: (o.data.pinTries || 0) + 1 } });
  });
/** Marks an order delivered and books the earnings in one transaction. */
export const finish = (c, id, who, x, check = null) =>
  move(c, id, "deliver", who, x, (t, before, patch) => delivered(c, t, { ...before, ...patch }), check);
async function drop(c) {
  const reason = clean(c.body.reason, 120);
  if (reason.length < 3) throw new Refuse("Say why you can't do this delivery.");
  await dropOrder(c, c.params.id, c.rider.id, reason);
  return { ok: true };
}

/* ---------- UPI at the door: a one-time QR for the exact amount ---------- */
async function showQr(c) {
  const o = need(await c.db.get("orders", c.params.id), "That order");
  own(c)(o);
  if (o.status !== "picked_up" || o.pay !== "cod" || o.data.qrPaid || o.sample)
    throw new Refuse("This order doesn't need a UPI payment.", 409);
  if (!c.io.rzp.ready || !c.io.rzp.qr)
    throw new Refuse("UPI at the door isn't set up. Please collect cash.", 409, "no_qr");
  if (o.data.qr?.until > c.now + 2 * MIN) return { qr: o.data.qr };
  const r = await c.io.rzp.createQr({ amount: o.total, code: o.code }).catch(e => {
    console.error("qr", e.message);
    throw new Refuse("The QR couldn't be made. Please collect cash.", 502, "no_qr");
  });
  const qr = { id: r.id, image: r.image_url, until: c.now + 28 * MIN, amount: o.total };
  await patchData(c, o.id, { qr });
  return { qr };
}
async function checkQr(c) {
  const o = need(await c.db.get("orders", c.params.id), "That order");
  own(c)(o);
  if (o.data.qrPaid) return { paid: true };
  const p = o.data.qr ? await c.io.rzp.qrPayment(o.data.qr.id).catch(() => null) : null;
  if (!p) return { paid: false };
  await c.db.addOnce("payments", {
    id: newId(16),
    kind: "order",
    ref: o.id,
    uid: o.uid,
    amount: o.total,
    status: "paid",
    rzp_payment: p.id,
    created: c.now,
    updated: c.now,
    data: { method: "upi", via: "qr", got: Number(p.amount) }
  });
  await patchData(c, o.id, { qrPaid: true }, { paid: true });
  return { paid: true };
}
const patchData = (c, id, add, cols = {}) =>
  c.db.tx(async t => {
    const o = await t.get("orders", id, { lock: true });
    return t.set("orders", id, { ...cols, updated: c.now, data: { ...o.data, ...add } });
  });

/* ---------- money and account ---------- */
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
async function saveProfile(c) {
  const b = c.body,
    data = { ...c.rider.data, ...profile(c, b) },
    patch = { data };
  if (b.email) patch.email = await freeEmail(c, "riders", b.email, c.rider.id);
  if (data.upi !== c.rider.data.upi)
    await audit(c, "rider payout UPI changed", c.rider.id, { from: c.rider.data.upi || "", to: data.upi });
  if (b.password !== undefined) {
    await limit(c, `newpass:${c.rider.id}`, 8, HOUR);
    if (!(await checkPass(String(b.old || ""), c.rider.pass)))
      throw new Refuse("The current password isn't right.", 400, "bad_login");
    patch.pass = await hashPass(wantPassword(b.password));
  }
  c.rider = await c.db.set("riders", c.rider.id, patch);
  return { rider: riderView(c, c.rider) };
}
async function sos(c) {
  const r = c.rider,
    spot = r.lat == null ? "location unknown" : `https://maps.google.com/?q=${r.lat},${r.lng}`;
  const live = await c.db.one("orders", { did: r.id, status: LIVE_NOW });
  await c.db.add("tickets", {
    id: newId(),
    kind: "rider",
    who: r.id,
    oid: live?.id || null,
    topic: "SOS",
    status: "open",
    created: c.now,
    updated: c.now,
    data: {
      name: r.name,
      code: live?.code || "",
      talk: [{ by: "them", text: `Emergency. ${r.name}, ${r.phone}. ${spot}`, at: c.now }]
    }
  });
  await tell(c, "admin", "admin", {
    title: `SOS from ${r.name}`,
    body: `${r.phone}. ${spot}`,
    ring: true,
    tag: "sos"
  });
  await audit(c, "rider SOS", r.id, { spot });
  return { ok: true, call: "112", support: c.s.brand.supportPhone };
}
async function leave(c) {
  const r = c.rider;
  if (await c.db.count("orders", { did: r.id, status: LIVE_NOW }))
    throw new Refuse("Finish your delivery first.", 409);
  if (r.cash > 0)
    throw new Refuse("Deposit the cash you're holding first, then delete the account.", 409, "cash");
  await c.db.set("riders", r.id, {
    status: "left",
    online: false,
    name: "Former rider",
    phone: null,
    email: null,
    pass: "",
    lat: null,
    lng: null,
    data: {}
  });
  for (const table of ["sessions", "pushes", "tickets"]) await c.db.del(table, { kind: "rider", who: r.id });
  await dropPhotos(c, [r.data.photo]);
  await closeSession(c, "rider");
  return { ok: true };
}

const ride = run => ({ who: "rider", run }),
  me = c => c.rider;
export const riderRoutes = {
  "POST /ride/apply": apply,
  "GET /ride/boot": ride(boot),
  "GET /ride/live": ride(live),
  "POST /ride/online": ride(setOnline),
  "POST /ride/spot": ride(ping),
  "POST /ride/asks/:id/take": ride(takeAsk),
  "POST /ride/asks/:id/skip": ride(skipAsk),
  "POST /ride/orders/:id/take": ride(takeOpen),
  "POST /ride/orders/:id/at-shop": ride(atShop),
  "POST /ride/orders/:id/pick": ride(pick),
  "POST /ride/orders/:id/at-door": ride(atDoor),
  "POST /ride/orders/:id/deliver": ride(deliver),
  "POST /ride/orders/:id/drop": ride(drop),
  "POST /ride/orders/:id/qr": ride(showQr),
  "GET /ride/orders/:id/qr": ride(checkQr),
  "POST /ride/orders/:id/message": ride(async c => {
    const o = need(await c.db.get("orders", c.params.id), "That order");
    own(c)(o);
    return { message: await addMessage(c, o, "rider", c.body.text) };
  }),
  "GET /ride/earn": ride(earnings),
  "POST /ride/profile": ride(saveProfile),
  "POST /ride/sos": ride(sos),
  "DELETE /ride/me": ride(leave),
  "POST /ride/push": pushRoute("rider", me),
  ...helpRoutes("rider", "/ride", me)
};
