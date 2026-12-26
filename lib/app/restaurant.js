import {
  DAY,
  HOUR,
  MIN,
  Refuse,
  by,
  clean,
  cleanLines,
  clamp,
  dayStart,
  fromIstDate,
  ist,
  km,
  okPhone,
  phone10,
  slugify,
  sum,
  toInt,
  toNum,
  uniq
} from "../core/util.js";
import { hashPass, checkPass, newId } from "../core/crypto.js";
import { cleanHours, openUntil, nextOpen, restState } from "../core/hours.js";
import { couponText } from "../core/pricing.js";
import {
  audit,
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
import { dropCatalog, itemView, rating } from "./catalog.js";
import { LIVE_NOW, addMessage, cancelOrder, kitchenView, move, withPeople } from "./orders.js";
import { helpRoutes, pushRoute } from "./customer.js";
import { tick } from "./tick.js";
// Everything the restaurant app does. Each route only ever touches the signed-in restaurant's own rows.

const DIETS = ["veg", "egg", "nonveg"];
const rupees = (v, what, lo = 100, hi = 2000000) => {
  const n = toInt(v, -1);
  if (n < lo || n > hi) throw new Refuse(`Check the price for ${what}.`, 400, "bad_price");
  return n;
};

const shopView = (c, r) => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  phone: r.phone || "",
  email: r.email || "",
  status: r.status,
  open: r.open,
  veg: r.veg,
  lat: r.lat,
  lng: r.lng,
  sample: r.sample,
  rating: rating(r),
  votes: r.votes,
  orders: r.orders,
  since: r.created,
  state: restState(r, c.now),
  area: r.data.area || "",
  address: r.data.address || "",
  cuisines: r.data.cuisines || [],
  photo: r.data.photo || "",
  about: r.data.about || "",
  cost2: r.data.cost2 || 0,
  hours: r.data.hours || cleanHours([]),
  holidays: r.data.holidays || [],
  prep: r.data.prep || 20,
  packing: r.data.packing || 0,
  minOrder: r.data.minOrder || 0,
  radiusKm: r.data.radiusKm || c.s.fees.maxKm,
  publicPhone: r.data.publicPhone || "",
  owner: r.data.owner || "",
  legalName: r.data.legalName || "",
  fssai: r.data.fssai || "",
  gstin: r.data.gstin || "",
  upi: r.data.upi || "",
  bank: r.data.bank || null,
  commission: r.data.commission ?? c.s.resto.commission,
  cats: r.data.cats || [],
  pausedUntil: r.data.pausedUntil > c.now ? r.data.pausedUntil : 0,
  busyUntil: r.data.busyUntil > c.now ? r.data.busyUntil : 0,
  busyExtra: r.data.busyExtra || 0,
  note: r.data.reviewNote || ""
});
const fullItem = i => ({ ...itemView(i), base: i.price, pos: i.pos, sold: i.sold, tags: i.data.tags || "" });

/* ---------- joining ---------- */
async function apply(c) {
  const b = c.body;
  await limit(c, `apply:${c.ip}`, 6, DAY);
  const name = wantName(b.name, "the restaurant's name"),
    phone = wantPhone(b.phone),
    email = b.email ? await freeEmail(c, "restaurants", b.email) : null,
    spot = wantSpot(b),
    pass = wantPassword(b.password),
    fssai = String(b.fssai || "").replace(/\D/g, "");
  if (fssai.length !== 14)
    throw new Refuse("Enter the 14-digit FSSAI licence or registration number.", 400, "bad_fssai");
  if (km(spot, c.s.city) > c.s.city.radiusKm * 1.5)
    throw new Refuse(
      `Agamani delivers around ${c.s.city.name} for now, and this place is too far.`,
      409,
      "far"
    );
  if (await c.db.one("restaurants", { phone }))
    throw new Refuse("This number already has a restaurant account. Sign in instead.", 409, "taken");
  const base = slugify(name);
  const slug = (await c.db.one("restaurants", { slug: base })) ? `${base}-${newId(4)}` : base;
  const row = await c.db.add("restaurants", {
    id: newId(),
    slug,
    name,
    phone,
    email,
    pass: await hashPass(pass),
    status: "applied",
    open: false,
    veg: !!b.veg,
    ...spot,
    created: c.now,
    data: {
      ...profile(c, b),
      owner: wantName(b.owner, "the owner's name"),
      fssai,
      hours: cleanHours(b.hours),
      prep: 20,
      packing: 0,
      cats: []
    }
  });
  await openSession(c, "resto", row.id);
  await tell(c, "admin", "admin", {
    title: "New restaurant application",
    body: `${name}, ${row.data.area}`,
    ring: true
  });
  return { ok: true };
}
/** The descriptive fields, cleaned. Only fields that were sent are returned. */
function profile(c, b) {
  const out = {},
    text = { area: 60, address: 200, about: 300, owner: 60, legalName: 100 };
  for (const [k, max] of Object.entries(text)) if (b[k] !== undefined) out[k] = clean(b[k], max);
  if (b.cuisines !== undefined)
    out.cuisines = uniq(
      (Array.isArray(b.cuisines) ? b.cuisines : String(b.cuisines).split(","))
        .map(x => clean(x, 24))
        .filter(Boolean)
    ).slice(0, 5);
  if (b.photo !== undefined) out.photo = photoUrl(c, b.photo);
  if (b.cost2 !== undefined) out.cost2 = toInt(b.cost2, 0, 0, 2000000);
  if (b.prep !== undefined) out.prep = toInt(b.prep, 20, 5, 90);
  if (b.packing !== undefined) out.packing = toInt(b.packing, 0, 0, 10000);
  if (b.minOrder !== undefined) out.minOrder = toInt(b.minOrder, 0, 0, 200000);
  if (b.radiusKm !== undefined) out.radiusKm = toNum(b.radiusKm, c.s.fees.maxKm, 1, c.s.fees.maxKm);
  if (b.publicPhone !== undefined) {
    const p = phone10(b.publicPhone);
    if (p && !okPhone(p)) throw new Refuse("Enter a 10-digit phone number.");
    out.publicPhone = p;
  }
  if (b.gstin !== undefined) {
    const g = clean(b.gstin, 15).toUpperCase();
    if (g && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(g))
      throw new Refuse("That GSTIN doesn't look right. It has 15 letters and digits.");
    out.gstin = g;
  }
  if (b.upi !== undefined) {
    const u = clean(b.upi, 60);
    if (u && !/^[\w.-]{2,}@[a-z]{2,}$/i.test(u))
      throw new Refuse("That UPI ID doesn't look right. It looks like name@bank.");
    out.upi = u;
  }
  if (b.holidays !== undefined)
    out.holidays = uniq(
      (Array.isArray(b.holidays) ? b.holidays : []).filter(
        d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= ist(c.now).date
      )
    )
      .sort()
      .slice(0, 40);
  return out;
}

/* ---------- opening the app ---------- */
async function boot(c) {
  const r = c.shop,
    items = await c.db.all("items", { rid: r.id }, { order: "pos" });
  return {
    now: c.now,
    shop: shopView(c, r),
    menu: items.map(fullItem),
    push: await c.io.pushKey(),
    brand: c.s.brand,
    preview: c.s.preview,
    acceptMin: c.s.resto.acceptMin,
    gst: !!c.s.brand.gstin,
    canPhoto: true,
    todo: todo(r, items)
  };
}
/** What still needs doing before a new restaurant can go live. */
const todo = (r, items) =>
  [
    ["photo", "Add a cover photo", !!r.data.photo],
    ["menu", "Add at least five dishes", items.length >= 5],
    ["hours", "Set your opening hours", (r.data.hours || []).some(d => d.length)],
    ["pay", "Add a UPI ID for payouts", !!r.data.upi]
  ].map(([id, text, done]) => ({ id, text, done }));

async function live(c) {
  await tick(c);
  const r = c.shop,
    start = dayStart(c.now);
  const [orders, today, scheduled] = await Promise.all([
    c.db.all("orders", { rid: r.id, status: LIVE_NOW }, { order: "placed_at" }),
    c.db.all("orders", { rid: r.id, placed_at: { gte: start }, status: ["delivered", "cancelled"] }),
    c.db.all("orders", { rid: r.id, status: "scheduled" }, { order: "sched_at" })
  ]);
  const people = await withPeople(c, [...orders, ...scheduled], { messages: true }),
    done = today.filter(o => o.status === "delivered");
  return {
    now: c.now,
    state: restState(r, c.now),
    open: r.open,
    pausedUntil: r.data.pausedUntil > c.now ? r.data.pausedUntil : 0,
    busyUntil: r.data.busyUntil > c.now ? r.data.busyUntil : 0,
    orders: people.filter(x => x.o.status !== "scheduled").map(x => kitchenView(c, x.o, x)),
    later: people.filter(x => x.o.status === "scheduled").map(x => kitchenView(c, x.o, x)),
    today: {
      orders: done.length,
      sales: sum(done, o => o.data.bill.items),
      cancelled: today.length - done.length
    }
  };
}

/* ---------- orders ---------- */
const own = c => o => {
  if (o.rid !== c.shop.id) throw new Refuse("That order wasn't found.", 404, "not_found");
};
const answer = async (c, o) => {
  const [x] = await withPeople(c, [o], { messages: true });
  return { order: kitchenView(c, x.o, x) };
};
async function accept(c) {
  const o = await move(
    c,
    c.params.id,
    "accept",
    "resto",
    { prep: toInt(c.body.prep, 20, 5, 120) },
    t => t.set("restaurants", c.shop.id, { missed: 0 }),
    own(c)
  );
  c.after(() => tick(c)); // a short order may need a rider straight away
  return answer(c, o);
}
async function reject(c) {
  const out = (Array.isArray(c.body.items) ? c.body.items : []).map(String).slice(0, 20),
    names = [];
  if (out.length)
    for (const i of await c.db.set(
      "items",
      { rid: c.shop.id, id: out },
      { active: false, back_at: tomorrow(c, c.shop) }
    ))
      names.push(i.name);
  if (names.length) dropCatalog(c.db);
  const reason = names.length
    ? `${names.join(", ")} ${names.length > 1 ? "have" : "has"} run out.`
    : clean(c.body.reason, 120) || "The restaurant couldn't take this order.";
  return answer(c, await cancelOrder(c, c.params.id, "reject", "resto", reason, own(c)));
}
async function cancelCooking(c) {
  const reason = clean(c.body.reason, 120);
  if (reason.length < 4) throw new Refuse("Say why, so the customer knows.");
  const o = await cancelOrder(c, c.params.id, "cancel", "resto", reason, o => {
    own(c)(o);
    if (!["preparing", "ready"].includes(o.status))
      throw new Refuse("This order can't be cancelled here. Call support.", 409);
  });
  await audit(c, "restaurant cancelled after accepting", o.code, { reason });
  return answer(c, o);
}
const step =
  (act, extra = () => ({})) =>
  async c =>
    answer(c, await move(c, c.params.id, act, "resto", extra(c), null, own(c)));
async function history(c) {
  const before = Number(c.query.before) || c.now + DAY,
    rows = await c.db.all(
      "orders",
      { rid: c.shop.id, status: ["delivered", "cancelled"], created: { lt: before } },
      { order: "created desc", limit: 25 }
    );
  return {
    orders: (await withPeople(c, rows)).map(x => kitchenView(c, x.o, x)),
    more: rows.length === 25 ? rows[24].created : 0
  };
}

/* ---------- menu ---------- */
const tomorrow = (c, r) => nextOpen(r.data.hours, dayStart(c.now) + DAY - 1) || dayStart(c.now) + DAY;
function readItem(c, b, old) {
  const name = clean(b.name, 80);
  if (name.length < 2) throw new Refuse("Give the dish a name.");
  const cat = clean(b.cat, 40) || "Menu",
    diet = DIETS.includes(b.diet) ? b.diet : null;
  if (!diet) throw new Refuse("Choose veg, egg or non-veg.");
  const sizes = (Array.isArray(b.sizes) ? b.sizes : [])
    .slice(0, 8)
    .map(s => ({
      id: clean(s.id, 16).replace(/[^a-z0-9]/gi, "") || newId(6),
      name: clean(s.name, 40),
      price: rupees(s.price, s.name || name)
    }));
  if (sizes.length === 1) throw new Refuse("Add at least two sizes, or none.");
  if (sizes.some(s => !s.name)) throw new Refuse("Every size needs a name.");
  const groups = (Array.isArray(b.groups) ? b.groups : []).slice(0, 6).map(g => {
    const options = (Array.isArray(g.options) ? g.options : [])
      .slice(0, 15)
      .map(o => ({
        id: clean(o.id, 16).replace(/[^a-z0-9]/gi, "") || newId(6),
        name: clean(o.name, 40),
        price: rupees(o.price || 0, o.name || "an add-on", 0),
        diet: DIETS.includes(o.diet) ? o.diet : "veg",
        ...(o.off ? { off: true } : {})
      }));
    if (!clean(g.name, 40) || !options.length || options.some(o => !o.name))
      throw new Refuse("Every choice needs a heading and at least one named option.");
    const max = toInt(g.max, options.length, 1, options.length);
    return {
      id: clean(g.id, 16).replace(/[^a-z0-9]/gi, "") || newId(6),
      name: clean(g.name, 40),
      min: toInt(g.min, 0, 0, max),
      max,
      options
    };
  });
  const ids = groups.flatMap(g => g.options.map(o => o.id));
  if (uniq(ids).length !== ids.length) for (const g of groups) for (const o of g.options) o.id = newId(6);
  return {
    name,
    cat,
    diet,
    descr: clean(b.descr, 200),
    photo: photoUrl(c, b.photo),
    best: !!b.best,
    price: sizes.length ? Math.min(...sizes.map(s => s.price)) : rupees(b.price, name),
    data: { ...(old?.data || {}), sizes, groups, tags: clean(b.tags, 80), serves: toInt(b.serves, 0, 0, 12) }
  };
}
async function saveItem(c) {
  const old = c.body.id ? await c.db.get("items", String(c.body.id)) : null;
  if (old && old.rid !== c.shop.id) throw new Refuse("That dish wasn't found.", 404);
  const patch = readItem(c, c.body, old);
  if (!old && (await c.db.count("items", { rid: c.shop.id })) >= 400)
    throw new Refuse("A menu can have up to 400 dishes.", 409);
  const it = old
    ? await c.db.set("items", old.id, patch)
    : await c.db.add("items", {
        id: newId(),
        rid: c.shop.id,
        active: true,
        pos: await c.db.count("items", { rid: c.shop.id }),
        ...patch
      });
  await keepCats(c, [it.cat]);
  dropCatalog(c.db);
  return { item: fullItem(it) };
}
async function keepCats(c, add) {
  const cats = c.shop.data.cats || [],
    next = uniq([...cats, ...add]);
  if (next.length !== cats.length)
    c.shop = await c.db.set("restaurants", c.shop.id, { data: { ...c.shop.data, cats: next } });
}
async function dropItem(c) {
  await c.db.del("items", { id: c.params.id, rid: c.shop.id });
  dropCatalog(c.db);
  return { ok: true };
}
async function stock(c) {
  const on = !!c.body.on,
    back =
      { hour: c.now + HOUR, evening: ist(c.now).start + 17 * HOUR, tomorrow: tomorrow(c, c.shop), manual: 0 }[
        c.body.back
      ] ?? 0;
  const rows = await c.db.set(
    "items",
    { id: c.params.id, rid: c.shop.id },
    { active: on, back_at: on || back <= c.now ? 0 : back }
  );
  dropCatalog(c.db);
  return { item: fullItem(need(rows[0], "That dish")) };
}
/** Saves the order of headings and dishes, and renames headings. */
async function arrangeMenu(c) {
  const b = c.body,
    from = clean(b.from, 40),
    to = clean(b.to, 40);
  await c.db.tx(async t => {
    const r = await t.get("restaurants", c.shop.id, { lock: true });
    let cats = Array.isArray(b.cats)
      ? uniq(b.cats.map(x => clean(x, 40)).filter(Boolean)).slice(0, 60)
      : r.data.cats || [];
    if (from && to && from !== to) {
      await t.set("items", { rid: r.id, cat: from }, { cat: to });
      cats = uniq(cats.map(x => (x === from ? to : x)));
    }
    await t.set("restaurants", r.id, { data: { ...r.data, cats } });
    for (const [i, id] of (Array.isArray(b.items) ? b.items : []).slice(0, 400).entries())
      await t.set("items", { id: String(id), rid: r.id }, { pos: i });
  });
  dropCatalog(c.db);
  return { ok: true };
}

/* ---------- the shop itself ---------- */
async function saveShop(c) {
  const b = c.body,
    r = c.shop,
    patch = {},
    data = { ...r.data, ...profile(c, b) };
  if (b.name !== undefined) {
    const n = wantName(b.name, "the restaurant's name");
    if (r.status === "live" && n !== r.name)
      await audit(c, "restaurant renamed", r.id, { from: r.name, to: n });
    patch.name = n;
  }
  if (b.veg !== undefined) patch.veg = !!b.veg;
  if (b.lat !== undefined) Object.assign(patch, wantSpot(b));
  if (b.email) patch.email = await freeEmail(c, "restaurants", b.email, r.id);
  if (b.hours !== undefined) data.hours = cleanHours(b.hours);
  if (patch.veg && (await c.db.count("items", { rid: r.id, diet: { not: "veg" } })))
    throw new Refuse(
      "Your menu has egg or non-veg dishes. Remove them before marking the kitchen pure veg.",
      409
    );
  if (b.fssai !== undefined && b.fssai !== r.data.fssai) {
    const f = String(b.fssai).replace(/\D/g, "");
    if (f.length !== 14) throw new Refuse("Enter the 14-digit FSSAI number.");
    data.fssai = f;
    await audit(c, "FSSAI number changed", r.id, { from: r.data.fssai, to: f });
  }
  if (data.upi !== r.data.upi)
    await audit(c, "restaurant payout UPI changed", r.id, { from: r.data.upi || "", to: data.upi });
  c.shop = await c.db.set("restaurants", r.id, { ...patch, data });
  dropCatalog(c.db);
  return { shop: shopView(c, c.shop) };
}
async function setOpen(c) {
  const r = c.shop,
    on = !!c.body.on,
    mins = toInt(c.body.minutes, 0, 0, 1440);
  if (r.status !== "live")
    throw new Refuse(
      r.status === "applied"
        ? "You can open once your application is approved."
        : "This restaurant is on hold. Contact support.",
      409
    );
  if (on && !openUntil(r.data.hours, c.now))
    throw new Refuse("It's outside your opening hours. Change the hours to open now.", 409, "hours");
  const patch = on
    ? { open: true, missed: 0, data: { ...r.data, pausedUntil: 0 } }
    : mins
      ? { data: { ...r.data, pausedUntil: c.now + mins * MIN } }
      : { open: false };
  c.shop = await c.db.set("restaurants", r.id, patch);
  dropCatalog(c.db);
  return { shop: shopView(c, c.shop) };
}
async function setBusy(c) {
  const mins = toInt(c.body.minutes, 0, 0, 240),
    extra = toInt(c.body.extra, 10, 5, 40);
  c.shop = await c.db.set("restaurants", c.shop.id, {
    data: { ...c.shop.data, busyUntil: mins ? c.now + mins * MIN : 0, busyExtra: extra }
  });
  dropCatalog(c.db);
  return { shop: shopView(c, c.shop) };
}
async function changePassword(c) {
  await limit(c, `newpass:${c.shop.id}`, 8, HOUR);
  if (!(await checkPass(String(c.body.old || ""), c.shop.pass)))
    throw new Refuse("The current password isn't right.", 400, "bad_login");
  await c.db.set("restaurants", c.shop.id, { pass: await hashPass(wantPassword(c.body.password)) });
  return { ok: true };
}

/* ---------- numbers ---------- */
async function sales(c) {
  const days = clamp(toInt(c.query.days, 7), 1, 90),
    from = dayStart(c.now) - (days - 1) * DAY;
  const [rows, before] = await Promise.all([
    c.db.all("orders", { rid: c.shop.id, placed_at: { gte: from }, status: ["delivered", "cancelled"] }),
    c.db.all("orders", {
      rid: c.shop.id,
      placed_at: { gte: from - days * DAY, lt: from },
      status: "delivered"
    })
  ]);
  const done = rows.filter(o => o.status === "delivered"),
    value = o => o.data.bill.items,
    dishes = new Map(),
    hours = Array(24).fill(0);
  for (const o of done) {
    hours[ist(o.placed_at).hour]++;
    for (const l of o.data.lines) {
      const d = dishes.get(l.name) || { name: l.name, photo: l.photo, qty: 0, sales: 0 };
      d.qty += l.qty;
      d.sales += l.total;
      dishes.set(l.name, d);
    }
  }
  const daily = Array.from({ length: days }, (_, i) => {
    const a = from + i * DAY,
      list = done.filter(o => o.placed_at >= a && o.placed_at < a + DAY);
    return { day: ist(a).date, orders: list.length, sales: sum(list, value) };
  });
  const cook = done.filter(o => o.ready_at > o.accepted_at).map(o => (o.ready_at - o.accepted_at) / MIN);
  return {
    days,
    daily,
    hours,
    orders: done.length,
    sales: sum(done, value),
    before: { orders: before.length, sales: sum(before, value) },
    cancelled: rows.filter(o => o.status === "cancelled").length,
    missed: rows.filter(o => o.data.cancel?.by === "system").length,
    average: done.length ? Math.round(sum(done, value) / done.length) : 0,
    cook: cook.length ? Math.round(sum(cook) / cook.length) : 0,
    late: done.filter(o => o.ready_at > o.accepted_at + (o.prep_min + 5) * MIN).length,
    top: [...dishes.values()].sort(by("qty", -1)).slice(0, 8),
    rating: rating(c.shop),
    votes: c.shop.votes
  };
}
async function money(c) {
  const [open, payouts, recent] = await Promise.all([
    c.db.all(
      "ledger",
      { party: "resto", who: c.shop.id, batch: null },
      { order: "created desc", limit: 1000 }
    ),
    c.db.all("payouts", { party: "resto", who: c.shop.id }, { order: "created desc", limit: 30 }),
    c.db.all("ledger", { party: "resto", who: c.shop.id }, { order: "created desc", limit: 60 })
  ]);
  const real = open.filter(r => !r.data.sample || c.env.demo);
  return {
    due: sum(real, r => r.amount),
    orders: real.filter(r => r.kind === "order").length,
    commission: c.shop.data.commission ?? c.s.resto.commission,
    upi: c.shop.data.upi || "",
    payouts: payouts.map(p => ({
      id: p.id,
      amount: p.amount,
      status: p.status,
      ref: p.ref,
      at: p.created,
      paid: p.paid_at,
      count: p.data.count || 0
    })),
    rows: recent.map(r => ({
      id: r.id,
      kind: r.kind,
      amount: r.amount,
      at: r.created,
      code: r.data.code || "",
      note: r.data.note || "",
      gross: r.data.gross || 0,
      commission: (r.data.commission || 0) + (r.data.gst || 0),
      test: !!r.data.sample
    }))
  };
}
async function reviews(c) {
  const rows = await c.db.all("reviews", { rid: c.shop.id }, { order: "created desc", limit: 100 });
  const tags = new Map();
  for (const r of rows) for (const t of r.data.tags || []) tags.set(t, (tags.get(t) || 0) + 1);
  return {
    rating: rating(c.shop),
    votes: c.shop.votes,
    spread: [5, 4, 3, 2, 1].map(n => rows.filter(r => r.food === n).length),
    tags: [...tags].sort((a, b) => b[1] - a[1]).slice(0, 8),
    rows: rows.map(r => ({
      id: r.id,
      food: r.food,
      body: r.body,
      reply: r.reply,
      name: r.data.name || "Customer",
      tags: r.data.tags || [],
      at: r.created,
      code: r.data.code
    }))
  };
}
async function reply(c) {
  const rows = await c.db.set(
      "reviews",
      { id: c.params.id, rid: c.shop.id },
      { reply: cleanLines(c.body.reply, 400) }
    ),
    r = need(rows[0], "That review");
  if (r.reply)
    await tell(c, "user", r.uid, {
      title: `${c.shop.name} replied to your review`,
      body: r.reply,
      url: `/order/${r.oid}`
    });
  return { ok: true };
}

/* ---------- the restaurant's own offers ---------- */
const offerView = k => ({
  code: k.id,
  on: k.active,
  used: k.used,
  title: k.data.title,
  text: couponText(k),
  ...k.data
});
const offers = async c => ({
  offers: (await c.db.all("coupons", { rid: c.shop.id }, { order: "created desc" })).map(offerView)
});
export function readOffer(c, b) {
  const kind = ["pct", "flat", "freedel"].includes(b.kind) ? b.kind : null,
    title = clean(b.title, 60);
  if (!kind) throw new Refuse("Choose the kind of offer.");
  if (title.length < 3) throw new Refuse("Give the offer a short name.");
  const value =
    kind === "pct" ? toInt(b.value, 0, 0, 100) : kind === "flat" ? toInt(b.value, 0, 0, 200000) : 0;
  if (kind === "pct" && (value < 5 || value > 80)) throw new Refuse("Choose between 5% and 80%.");
  if (kind === "flat" && value < 1000) throw new Refuse("The discount should be ₹10 or more.");
  const min = toInt(b.min, 0, 0, 1000000);
  if (kind === "flat" && min < value) throw new Refuse("The minimum order has to be more than the discount.");
  const ends = b.ends && /^\d{4}-\d{2}-\d{2}$/.test(b.ends) ? fromIstDate(b.ends) + DAY - 1 : 0;
  if (ends && ends < c.now) throw new Refuse("Choose an end date in the future.");
  return {
    title,
    kind,
    value,
    min,
    max: kind === "pct" ? toInt(b.max, 0, 0, 200000) : 0,
    perUser: toInt(b.perUser, 0, 0, 50),
    limit: toInt(b.limit, 0, 0, 1000000),
    first: !!b.first,
    online: !!b.online,
    hidden: !!b.hidden,
    ends,
    endsOn: ends ? b.ends : ""
  };
}
export async function saveOffer(c, rid) {
  const code = clean(c.body.code, 16)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (code.length < 4) throw new Refuse("The code needs at least four letters or digits.");
  const old = await c.db.get("coupons", code),
    data = readOffer(c, c.body);
  if (old && old.rid !== rid) throw new Refuse("That code is already in use. Choose another.", 409, "taken");
  const active = c.body.on !== false,
    k = old
      ? await c.db.set("coupons", code, { active, data })
      : await c.db.add("coupons", { id: code, rid, active, created: c.now, data });
  dropCatalog(c.db);
  return { offer: offerView(k) };
}
async function dropOffer(c) {
  await c.db.del("coupons", { id: c.params.code, rid: c.shop.id });
  dropCatalog(c.db);
  return { ok: true };
}

const shop = run => ({ who: "resto", run }),
  me = c => c.shop;
export const restaurantRoutes = {
  "POST /shop/apply": apply,
  "GET /shop/boot": shop(boot),
  "GET /shop/live": shop(live),
  "GET /shop/history": shop(history),
  "POST /shop/orders/:id/accept": shop(accept),
  "POST /shop/orders/:id/reject": shop(reject),
  "POST /shop/orders/:id/cancel": shop(cancelCooking),
  "POST /shop/orders/:id/ready": shop(step("ready")),
  "POST /shop/orders/:id/delay": shop(step("delay", c => ({ min: toInt(c.body.min, 5, 5, 30) }))),
  "POST /shop/orders/:id/message": shop(async c => {
    const o = need(await c.db.get("orders", c.params.id), "That order");
    own(c)(o);
    return { message: await addMessage(c, o, "resto", c.body.text) };
  }),
  "POST /shop/items": shop(saveItem),
  "DELETE /shop/items/:id": shop(dropItem),
  "POST /shop/items/:id/stock": shop(stock),
  "POST /shop/menu": shop(arrangeMenu),
  "POST /shop/profile": shop(saveShop),
  "POST /shop/open": shop(setOpen),
  "POST /shop/busy": shop(setBusy),
  "POST /shop/password": shop(changePassword),
  "GET /shop/sales": shop(sales),
  "GET /shop/money": shop(money),
  "GET /shop/reviews": shop(reviews),
  "POST /shop/reviews/:id": shop(reply),
  "GET /shop/offers": shop(offers),
  "POST /shop/offers": shop(c => saveOffer(c, c.shop.id)),
  "DELETE /shop/offers/:code": shop(dropOffer),
  "POST /shop/push": pushRoute("resto", me),
  ...helpRoutes("resto", "/shop", me)
};
