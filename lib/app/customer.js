import {
  DAY,
  HOUR,
  Refuse,
  clean,
  cleanLines,
  ist,
  km,
  okPhone,
  phone10,
  toInt,
  count
} from "../core/util.js";
import { newId, sha256 } from "../core/crypto.js";
import { publicSettings } from "../core/settings.js";
import { CRAVINGS } from "../core/seed.js";
import { arrange, isA, search } from "../core/rank.js";
import { decide } from "../core/decide.js";
import { collection, collectionsFor, dishesUnder, goesWith, popularDishes, tasteOf } from "../core/picks.js";
import { slots } from "../core/hours.js";
import { travelMin, prepOf } from "../core/eta.js";
import { LIVE } from "../core/flow.js";
import {
  closeSession,
  dropPhotos,
  limit,
  need,
  photoUrl,
  tell,
  wantEmail,
  wantName,
  wantPhone,
  wantSpot
} from "./base.js";
import { signInWays } from "./auth.js";
import { dishThumb, itemView, menuOf, onePlace, placesNear, spotOf } from "./catalog.js";
import {
  addMessage,
  cancelOrder,
  couponsFor,
  customerView,
  lineView,
  place,
  quote,
  quoteView,
  settle,
  shareView,
  startPayment,
  withPeople
} from "./orders.js";
import { couponText } from "../core/pricing.js";
import { canCancel } from "../core/flow.js";
import { tick } from "./tick.js";

const userView = (c, u) =>
  u && {
    id: u.id,
    name: u.name,
    phone: u.phone || "",
    email: u.email || "",
    veg: u.veg,
    credit: u.credit,
    plusUntil: u.plus_until > c.now ? u.plus_until : 0,
    refCode: u.ref_code,
    orders: u.orders,
    since: u.created
  };
const addressView = a => ({
  id: a.id,
  label: a.label,
  line: a.line,
  area: a.area,
  landmark: a.landmark,
  name: a.name,
  phone: a.phone,
  note: a.note,
  lat: a.lat,
  lng: a.lng
});

/* ---------- opening the app ---------- */
async function boot(c) {
  const u = c.user,
    base = {
      now: c.now,
      settings: publicSettings(c.s),
      signIn: signInWays(c),
      user: userView(c, u),
      addresses: [],
      favs: [],
      live: [],
      push: await c.io.pushKey(),
      cravings: CRAVINGS.map(([name, photo]) => ({ name, photo: `/food/small/${photo}.webp` })),
      pay: { online: c.io.rzp.ready && c.s.online.on, test: c.io.rzp.test }
    };
  if (!u) return base;
  const [addresses, favs, live] = await Promise.all([
    c.db.all("addresses", { uid: u.id }, { order: "used desc", limit: 20 }),
    c.db.all("favs", { uid: u.id }),
    c.db.all("orders", { uid: u.id, status: LIVE }, { order: "created desc", limit: 5 })
  ]);
  return {
    ...base,
    addresses: addresses.map(addressView),
    favs: favs.map(f => f.rid),
    live: await viewAll(c, live)
  };
}
async function viewAll(c, orders, more = {}) {
  const [people, reviews] = await Promise.all([
    withPeople(c, orders, more),
    orders.length ? c.db.all("reviews", { oid: orders.map(o => o.id) }) : []
  ]);
  return people.map(x => customerView(c, x.o, { ...x, review: reviews.find(r => r.oid === x.o.id) }));
}

/* ---------- browsing ---------- */
/** Restaurants that serve a kind of food, each card showing its own dishes of that kind: pizza photos for "Pizza". */
const serving = (places, food, veg) =>
  places
    .map(({ card, items }) => {
      const dishes = items
        .filter(i => i.active && (!veg || i.diet === "veg") && isA(i, food))
        .sort((a, b) => !!b.photo - !!a.photo || b.best - a.best || b.sold - a.sold);
      return { ...card, matches: dishes.length, dishes: dishes.slice(0, 5).map(dishThumb) };
    })
    .filter(card => card.matches);
async function home(c) {
  const spot = spotOf(c, c.query),
    all = await placesNear(c, spot),
    q = c.query,
    veg = q.veg === "1",
    only = collection(q.pick),
    food = clean(q.food, 40);
  const from = food ? serving(all, food, veg) : all.map(p => p.card);
  const cards = arrange(
    from.filter(card => !only || only.keep(card)),
    {
      sort: q.sort,
      open: q.open === "1",
      fast: q.fast === "1",
      veg: veg && !food, // looking for a dish shows every kitchen that makes it without meat
      offers: q.offers === "1",
      rated: q.rated === "1",
      under: toInt(q.under),
      cuisine: clean(q.cuisine, 40),
      hour: ist(c.now).hour
    }
  );
  const offers = (await couponsFor(c, "-", c.user))
    .filter(x => !x.row.rid && !(x.row.data.first && !x.ctx.firstOrder))
    .map(x => ({
      code: x.row.id,
      title: x.row.data.title,
      text: couponText(x.row),
      ends: x.row.data.ends || 0
    }));
  return { cards, offers, cuisines: [...new Set(all.flatMap(p => p.card.cuisines))].sort() };
}
/** What a dish needs to be shown, and ordered, away from its menu. */
const dishView = ({ item, rest, card }) => ({
  item: itemView(item),
  rest: { id: rest.id, slug: rest.slug, name: rest.name, photo: card.photo },
  open: card.open && !card.far,
  reason: card.far ? "Too far to deliver" : card.reason,
  opensAt: card.opensAt,
  eta: card.eta,
  rating: card.rating,
  km: card.km
});
/** The rows on the home screen between the filters and the list. Filters don't change them, so they are asked for once. */
async function shelves(c) {
  const places = await placesNear(c, spotOf(c, c.query));
  return {
    popular: popularDishes(places, { hour: ist(c.now).hour, veg: c.query.veg === "1" }).map(dishView),
    picks: collectionsFor(places.map(p => p.card)),
    again: c.user ? await mealsAgain(c) : []
  };
}
/** Restaurants with dishes at or below a price, for the "Under ₹250" screen. */
async function under(c) {
  const most = toInt(c.query.most, 25000, 5000, 100000),
    groups = dishesUnder(await placesNear(c, spotOf(c, c.query)), most, { veg: c.query.veg === "1" }),
    order = arrange(
      groups.map(g => g.card),
      { hour: ist(c.now).hour }
    );
  return {
    most,
    groups: order.map(card => ({ card, items: groups.find(g => g.card.id === card.id).items.map(itemView) }))
  };
}
/** The last meal someone had from each kitchen, newest first, ready to go back in the cart. */
async function mealsAgain(c) {
  const [orders, near] = await Promise.all([
    c.db.all("orders", { uid: c.user.id, status: "delivered" }, { order: "created desc", limit: 20 }),
    placesNear(c, spotOf(c, c.query), { far: true })
  ]);
  const last = new Map();
  for (const o of orders) if (!last.has(o.rid)) last.set(o.rid, o);
  return [...last.values()]
    .map(o => ({ o, card: near.find(p => p.rest.id === o.rid)?.card }))
    .filter(x => x.card)
    .slice(0, 8)
    .map(({ o, card }) => ({
      id: o.id,
      at: o.done_at || o.created,
      total: o.total,
      rest: { id: card.id, slug: card.slug, name: card.name, photo: card.photo },
      lines: o.data.lines.map(lineView),
      open: card.open && !card.far,
      reason: card.far ? "Too far to deliver" : card.reason,
      eta: card.eta
    }));
}
async function placePage(c) {
  const p = need(await onePlace(c, c.params.slug, spotOf(c, c.query)), "This restaurant"),
    { rest, items, card } = p,
    d = rest.data;
  const [reviews, offers, mine] = await Promise.all([
    c.db.all("reviews", { rid: rest.id, hidden: false }, { order: "created desc", limit: 150 }),
    couponsFor(c, rest.id, c.user),
    c.user
      ? c.db.all(
          "orders",
          { uid: c.user.id, rid: rest.id, status: "delivered" },
          { order: "created desc", limit: 10 }
        )
      : []
  ]);
  const again = [...new Set(mine.flatMap(o => o.data.lines.map(l => l.id)))].slice(0, 8);
  return {
    card,
    again,
    menu: menuOf(rest, items),
    offers: offers.map(({ row }) => ({
      code: row.id,
      title: row.data.title,
      text: couponText(row),
      own: !!row.rid
    })),
    slots: slots(d.hours, c.now, prepOf(rest, c.now) + travelMin(card.km, c.s.speed), d.holidays).slice(
      0,
      40
    ),
    info: {
      about: d.about || "",
      address: d.address || "",
      hours: d.hours,
      fssai: d.fssai || "",
      legal: d.legalName || "",
      gstin: d.gstin || "",
      lat: rest.lat,
      lng: rest.lng,
      minOrder: d.minOrder || 0
    },
    taste: tasteOf(reviews),
    reviews: reviews
      .slice(0, 20)
      .map(r => ({
        id: r.id,
        food: r.food,
        body: r.body,
        reply: r.reply,
        name: r.data.name || "Customer",
        tags: r.data.tags || [],
        at: r.created
      }))
  };
}
async function find(c) {
  const q = clean(c.query.q, 80);
  if (q.length < 2) return { places: [], dishes: [] };
  const r = search(await placesNear(c, spotOf(c, c.query)), q, { veg: c.query.veg === "1" }),
    exact = r.dishes.filter(d => isA(d.item, q)); // "pizza" lists pizzas, not everything a pizzeria sells
  return { places: r.places.slice(0, 20), dishes: (exact.length ? exact : r.dishes).map(dishView) };
}
async function pickForMe(c) {
  const q = c.query,
    places = await placesNear(c, spotOf(c, q));
  const meals = decide(places, {
    people: toInt(q.people, 2, 1, 10),
    budget: toInt(q.budget, 40000, 5000, 1000000),
    diet: ["veg", "egg", "nonveg"].includes(q.diet) ? q.diet : "any",
    now: c.now,
    turn: toInt(q.turn, 0, 0, 50)
  });
  return {
    meals: meals.map(m => ({
      ...m,
      picks: m.picks.map(p => ({
        item: itemView(p.item),
        qty: p.qty,
        size: p.size,
        sizeName: p.sizeName,
        price: p.price
      }))
    }))
  };
}
async function geo(c) {
  // Someone has started typing a place: get ready, so the first suggestions come back fast.
  if (c.query.warm !== undefined) {
    await c.io.geo.warm?.(c.s.city);
    return {};
  }
  if (c.query.q !== undefined) {
    // Suggestions come as people type, so a search uses more of these than naming a pin does.
    await limit(c, `find:${c.ip}`, 600, HOUR, "Too many map searches. Please wait a little.");
    const q = clean(c.query.q, 100);
    if (q.length < 3) throw new Refuse("Type at least three letters.");
    return { results: await c.io.geo.find(q, c.s.city).catch(() => []) };
  }
  await limit(c, `geo:${c.ip}`, 120, HOUR, "Too many map searches. Please wait a little.");
  return c.io.geo.name(wantSpot(c.query)).catch(() => ({ label: "", area: "", full: "" }));
}

/* ---------- profile ---------- */
async function saveMe(c) {
  const b = c.body,
    patch = {},
    u = c.user;
  if (b.name !== undefined) patch.name = wantName(b.name);
  if (b.veg !== undefined) patch.veg = !!b.veg;
  if (b.phone !== undefined && phone10(b.phone) !== u.phone)
    patch.phone = await claimPhone(c, u, wantPhone(b.phone));
  if (b.email !== undefined && !u.email && b.email) {
    const email = wantEmail(b.email);
    if (await c.db.one("users", { email }))
      throw new Refuse("That email is on another account.", 409, "taken");
    patch.data = { ...u.data, billEmail: email };
  }
  if (patch.phone) patch.data = { ...(patch.data || u.data), phoneOk: false };
  return { user: userView(c, Object.keys(patch).length ? await c.db.set("users", u.id, patch) : u) };
}
/** Moves an unproven number to whoever is using it now; a number proven by SMS stays where it is. */
async function claimPhone(c, u, phone) {
  const other = await c.db.one("users", { phone });
  if (other && other.id !== u.id) {
    if (other.data.phoneOk)
      throw new Refuse("This number has its own account. Sign in with it instead.", 409, "taken");
    await c.db.set("users", other.id, { phone: null });
  }
  return phone;
}
/** Deletes the account. Bills stay for tax records with the personal details removed. */
async function forgetMe(c) {
  const u = c.user;
  if (await c.db.count("orders", { uid: u.id, status: LIVE }))
    throw new Refuse("You have an order on the way. Delete the account once it's finished.", 409);
  const orders = await c.db.all("orders", { uid: u.id }),
    tickets = await c.db.all("tickets", { kind: "user", who: u.id });
  await c.db.tx(async t => {
    await t.set("users", u.id, {
      gone: true,
      name: "Deleted account",
      phone: null,
      email: null,
      credit: 0,
      plus_until: 0,
      ref_code: "",
      data: {}
    });
    for (const table of ["addresses", "favs"]) await t.del(table, { uid: u.id });
    for (const table of ["sessions", "pushes"]) await t.del(table, { kind: "user", who: u.id });
    await t.del("tickets", { kind: "user", who: u.id });
    if (orders.length) await t.del("messages", { oid: orders.map(o => o.id) });
    for (const o of orders)
      await t.set("orders", o.id, {
        lat: 0,
        lng: 0,
        data: {
          ...o.data,
          customer: "Deleted account",
          kitchen: "",
          proof: "",
          addr: {
            area: o.data.addr.area,
            label: "",
            line: "",
            landmark: "",
            note: "",
            name: "Deleted account",
            phone: ""
          }
        }
      });
    for (const r of await t.all("reviews", { uid: u.id }))
      await t.set("reviews", r.id, { data: { ...r.data, name: "Customer" } });
  });
  await dropPhotos(c, [
    ...orders.map(o => o.data.proof),
    ...tickets.flatMap(t => t.data.talk.map(m => m.photo))
  ]);
  await closeSession(c, "user");
  return { ok: true };
}
async function saveAddress(c) {
  const b = c.body,
    spot = wantSpot(b),
    line = clean(b.line, 160);
  if (line.length < 3)
    throw new Refuse(
      "Add the house, floor or building so the delivery partner can find you.",
      400,
      "no_line"
    );
  if (km(spot, c.s.city) > c.s.city.radiusKm * 1.5)
    throw new Refuse(`We deliver around ${c.s.city.name} for now. This place is too far.`, 409, "far");
  const phone = b.phone ? phone10(b.phone) : "";
  if (phone && !okPhone(phone)) throw new Refuse("Enter a 10-digit mobile number.", 400, "bad_phone");
  const row = {
    ...spot,
    line,
    label: clean(b.label, 24) || "Home",
    area: clean(b.area, 120),
    landmark: clean(b.landmark, 120),
    name: clean(b.name, 60),
    phone,
    note: clean(b.note, 140),
    used: c.now
  };
  const old = b.id ? await c.db.get("addresses", String(b.id)) : null;
  if (old && old.uid === c.user.id) return { address: addressView(await c.db.set("addresses", old.id, row)) };
  if ((await c.db.count("addresses", { uid: c.user.id })) >= 20)
    throw new Refuse("You can save up to 20 addresses. Delete one first.", 409);
  return {
    address: addressView(await c.db.add("addresses", { id: newId(), uid: c.user.id, created: c.now, ...row }))
  };
}
async function dropAddress(c) {
  await c.db.del("addresses", { id: c.params.id, uid: c.user.id });
  return { ok: true };
}
async function favourite(c) {
  const rid = String(c.body.rid || ""),
    id = `${c.user.id}:${rid}`;
  if (c.body.on) {
    need(await c.db.get("restaurants", rid), "This restaurant");
    await c.db.addOnce("favs", { id, uid: c.user.id, rid, created: c.now });
  } else await c.db.del("favs", id);
  return { ok: true };
}
async function favourites(c) {
  const ids = (await c.db.all("favs", { uid: c.user.id }, { order: "created desc" })).map(f => f.rid);
  const near = await placesNear(c, spotOf(c, c.query), { far: true });
  return { cards: ids.map(id => near.find(p => p.rest.id === id)?.card).filter(Boolean) };
}
async function wallet(c) {
  const rows = await c.db.all(
    "ledger",
    { party: "user", who: c.user.id },
    { order: "created desc", limit: 60 }
  );
  return {
    credit: c.user.credit,
    code: c.user.ref_code,
    give: c.s.refer.give,
    get: c.s.refer.get,
    min: c.s.refer.min,
    on: c.s.refer.on,
    invited: await c.db.count("users", { ref_by: c.user.id }),
    rows: rows.map(r => ({
      id: r.id,
      kind: r.kind,
      amount: r.amount,
      at: r.created,
      note: r.data.note || r.data.friend || "",
      code: r.data.code || ""
    }))
  };
}

/* ---------- ordering ---------- */
async function priceCart(c) {
  const q = await quote(c, c.body, { user: c.user }),
    menu = await onePlace(c, q.rest.id, q.spot || c.s.city);
  return {
    ...quoteView(c, q, c.user),
    more: goesWith(menu?.items || [], new Set(q.lines.map(l => l.id))).map(itemView)
  };
}
async function placeOrder(c) {
  await limit(c, `order:${c.user.id}`, 15, HOUR);
  const r = await place(c, c.user, c.body);
  return { id: r.order.id, code: r.order.code, status: r.order.status, pay: r.pay || null };
}
const myOrder = async c => {
  const o = need(await c.db.get("orders", c.params.id), "That order");
  if (o.uid !== c.user.id) throw new Refuse("That order wasn't found.", 404, "not_found");
  return o;
};
async function listOrders(c) {
  const before = Number(c.query.before) || c.now + DAY;
  const rows = await c.db.all(
    "orders",
    { uid: c.user.id, created: { lt: before }, status: { not: "pending_payment" } },
    { order: "created desc", limit: 20 }
  );
  return { orders: await viewAll(c, rows), more: rows.length === 20 ? rows[19].created : 0 };
}
async function showOrder(c) {
  await tick(c);
  const o = await myOrder(c);
  return { order: (await viewAll(c, [o], { messages: true }))[0], now: c.now };
}
async function cancelMine(c) {
  await myOrder(c);
  const o = await cancelOrder(
    c,
    c.params.id,
    "cancel",
    "user",
    clean(c.body.reason, 120) || "Changed my mind",
    now => {
      if (!canCancel(now, c.now))
        throw new Refuse(
          "The kitchen has started, so this can't be cancelled here. Ask support for help.",
          409,
          "too_late"
        );
    }
  );
  return { order: (await viewAll(c, [o]))[0] };
}
async function payAgain(c) {
  const o = await myOrder(c);
  if (o.status !== "pending_payment") throw new Refuse("This order isn't waiting for payment.", 409);
  return {
    pay: await startPayment(c, {
      kind: "order",
      ref: o.id,
      uid: c.user.id,
      amount: o.total,
      receipt: o.code,
      user: c.user
    })
  };
}
async function verifyPay(c) {
  const { order, payment, signature } = c.body;
  if (!(await c.io.rzp.signatureOk(String(order || ""), String(payment || ""), String(signature || ""))))
    throw new Refuse(
      "The payment couldn't be confirmed. If money left your account, it will come back or the order will go through in a few minutes.",
      400,
      "bad_signature"
    );
  const p = await c.io.rzp.payment(String(payment));
  if (!p || p.order_id !== order || p.status !== "captured")
    throw new Refuse(
      "The payment is still being confirmed. This page will update by itself.",
      409,
      "pay_wait"
    );
  return settle(c, order, p, "app");
}
async function payHook(c) {
  if (!(await c.io.rzp.webhookOk(c.raw || "", c.header("x-razorpay-signature"))))
    throw new Refuse("Bad signature.", 400);
  const p = c.body.payload?.payment?.entity;
  if (["payment.captured", "order.paid"].includes(c.body.event) && p?.order_id)
    await settle(c, p.order_id, p, "webhook");
  return { ok: true };
}
async function rate(c) {
  const o = await myOrder(c),
    b = c.body,
    food = toInt(b.food, 0, 0, 5),
    ride = o.did ? toInt(b.ride, 0, 0, 5) : 0;
  if (o.status !== "delivered") throw new Refuse("You can rate an order once it's delivered.", 409);
  if (!food) throw new Refuse("Choose from one to five stars for the food.");
  if (c.now - o.done_at > 14 * DAY) throw new Refuse("Ratings close two weeks after delivery.", 409);
  const tags = (Array.isArray(b.tags) ? b.tags : [])
    .slice(0, 6)
    .map(t => clean(t, 24))
    .filter(Boolean);
  await c.db.tx(async t => {
    if (
      !(await t.addOnce("reviews", {
        id: newId(),
        oid: o.id,
        rid: o.rid,
        did: o.did,
        uid: c.user.id,
        food,
        ride,
        body: cleanLines(b.body, 500),
        created: c.now,
        data: { name: c.user.name.split(" ")[0], tags, code: o.code, sample: o.sample }
      }))
    )
      throw new Refuse("You've already rated this order.", 409);
    await t.inc("restaurants", o.rid, { stars: food, votes: 1 });
    if (ride) await t.inc("riders", o.did, { stars: ride, votes: 1 });
  });
  await tell(c, "resto", o.rid, {
    title: `${count(food, "star")} for order ${o.code}`,
    body: b.body ? clean(b.body, 120) : tags.join(", ")
  });
  return { ok: true };
}
async function track(c) {
  await tick(c);
  const token = clean(c.params.share, 40),
    id = clean(c.params.id, 20),
    o = need(await c.db.get("orders", id), "That order");
  if (!token || o.data.share !== token) throw new Refuse("This link isn't valid.", 404, "not_found");
  if (o.done_at && c.now - o.done_at > 6 * HOUR)
    throw new Refuse("This tracking link has expired.", 410, "expired");
  const [x] = await withPeople(c, [o]);
  return { order: shareView(c, o, x), now: c.now };
}

/* ---------- membership, help, notifications ---------- */
async function buyPlus(c) {
  if (!c.s.plus.on) throw new Refuse("Membership isn't on offer right now.", 409);
  if (!c.io.rzp.ready)
    throw new Refuse("Online payment isn't set up yet, so membership can't be bought.", 409, "no_online");
  if (!c.user.phone) throw new Refuse("Add your mobile number first.", 400, "need_phone");
  return {
    pay: await startPayment(c, {
      kind: "plus",
      ref: c.user.id,
      uid: c.user.id,
      amount: c.s.plus.price,
      receipt: `PLUS-${newId(8)}`,
      user: c.user,
      data: { days: c.s.plus.days }
    })
  };
}
const ticketView = t => ({
  id: t.id,
  topic: t.topic,
  oid: t.oid || "",
  code: t.data.code || "",
  status: t.status,
  at: t.created,
  updated: t.updated,
  talk: t.data.talk || []
});
export function helpRoutes(kind, prefix, me) {
  return {
    [`GET ${prefix}/tickets`]: {
      who: kind,
      run: async c => ({
        tickets: (
          await c.db.all("tickets", { kind, who: me(c).id }, { order: "updated desc", limit: 30 })
        ).map(ticketView)
      })
    },
    [`POST ${prefix}/tickets`]: {
      who: kind,
      run: async c => {
        await limit(c, `ticket:${me(c).id}`, 10, DAY);
        const text = cleanLines(c.body.text, 1000),
          topic = clean(c.body.topic, 60) || "Help",
          photo = photoUrl(c, c.body.photo);
        if (text.length < 5) throw new Refuse("Tell us a little about the problem.");
        const o = c.body.oid ? await c.db.get("orders", String(c.body.oid)) : null,
          mine = o && [o.uid, o.rid, o.did].includes(me(c).id) ? o : null;
        const t = await c.db.add("tickets", {
          id: newId(),
          kind,
          who: me(c).id,
          oid: mine?.id || null,
          topic,
          status: "open",
          created: c.now,
          updated: c.now,
          data: {
            code: mine?.code || "",
            name: me(c).name,
            talk: [{ by: "them", text, at: c.now, ...(photo ? { photo } : {}) }]
          }
        });
        await tell(c, "admin", "admin", { title: `Help: ${topic}`, body: text, ring: true });
        return { ticket: ticketView(t) };
      }
    },
    [`POST ${prefix}/tickets/:id`]: {
      who: kind,
      run: async c => {
        const text = cleanLines(c.body.text, 1000);
        if (!text) throw new Refuse("Type a message first.");
        const t = await c.db.tx(async s => {
          const row = need(await s.get("tickets", c.params.id, { lock: true }), "That message");
          if (row.kind !== kind || row.who !== me(c).id) throw new Refuse("That message wasn't found.", 404);
          return s.set("tickets", row.id, {
            status: "open",
            updated: c.now,
            data: { ...row.data, talk: [...row.data.talk, { by: "them", text, at: c.now }].slice(-100) }
          });
        });
        await tell(c, "admin", "admin", { title: `Reply: ${t.topic}`, body: text });
        return { ticket: ticketView(t) };
      }
    }
  };
}
/** Remembers this browser for notifications. */
export const pushRoute = (kind, me) => ({
  who: kind,
  run: async c => {
    const sub = c.body.sub,
      url = String(sub?.endpoint || "");
    if (!/^https:\/\//.test(url) || url.length > 600 || !sub.keys?.p256dh || !sub.keys?.auth)
      throw new Refuse("This browser can't receive notifications.");
    const id = await sha256(url),
      row = {
        kind,
        who: me(c).id,
        created: c.now,
        data: {
          endpoint: url,
          keys: { p256dh: clean(sub.keys.p256dh, 200), auth: clean(sub.keys.auth, 100) }
        }
      };
    if (!(await c.db.set("pushes", id, row))) await c.db.addOnce("pushes", { id, ...row });
    return { ok: true };
  }
});

const mine = c => c.user;
export const customerRoutes = {
  "GET /boot": boot,
  "GET /home": home,
  "GET /shelves": shelves,
  "GET /under": under,
  "GET /place/:slug": placePage,
  "GET /search": find,
  "GET /decide": pickForMe,
  "GET /geo": geo,
  "GET /track/:id/:share": track,
  "POST /quote": priceCart,
  "POST /pay/hook": payHook,
  "POST /me": { who: "user", run: saveMe },
  "DELETE /me": { who: "user", run: forgetMe },
  "POST /addresses": { who: "user", run: saveAddress },
  "DELETE /addresses/:id": { who: "user", run: dropAddress },
  "GET /favs": { who: "user", run: favourites },
  "POST /favs": { who: "user", run: favourite },
  "GET /wallet": { who: "user", run: wallet },
  "GET /orders": { who: "user", run: listOrders },
  "POST /orders": { who: "user", run: placeOrder },
  "GET /orders/:id": { who: "user", run: showOrder },
  "POST /orders/:id/cancel": { who: "user", run: cancelMine },
  "POST /orders/:id/pay": { who: "user", run: payAgain },
  "POST /orders/:id/rate": { who: "user", run: rate },
  "POST /orders/:id/message": {
    who: "user",
    run: async c => ({ message: await addMessage(c, await myOrder(c), "user", c.body.text) })
  },
  "POST /pay/verify": { who: "user", run: verifyPay },
  "POST /plus": { who: "user", run: buyPlus },
  "POST /push": pushRoute("user", mine),
  ...helpRoutes("user", "", mine)
};
