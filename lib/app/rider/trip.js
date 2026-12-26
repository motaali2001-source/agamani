import { MIN, Refuse, clean, km, kmText } from "../../core/util.js";
import { newId, sameText } from "../../core/crypto.js";
import { limit, need, photoUrl } from "../base.js";
import { addMessage, delivered, move, tripView, withPeople } from "../orders.js";
import { dropOrder } from "../tick.js";
import { ride } from "./access.js";
// The delivery, step by step. A rider never receives a delivery PIN or a pickup code; they have to be told them in person.

export async function trip(c, o) {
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

export const tripRoutes = {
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
    return {
      message: await addMessage(c, o, "rider", c.body.text, c.body.to === "resto" ? "resto" : "user")
    };
  })
};
