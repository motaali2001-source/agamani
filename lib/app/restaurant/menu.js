import { HOUR, Refuse, clean, ist, toInt, uniq } from "../../core/util.js";
import { newId } from "../../core/crypto.js";
import { cleanTimes } from "../../core/hours.js";
import { MARKS } from "../../core/menu-list.js";
import { audit, need, photoUrl } from "../base.js";
import { dropCatalog } from "../catalog.js";
import { shop } from "./access.js";
import { tomorrow } from "./orders.js";
import { fullItem } from "./view.js";
// The menu: dishes one at a time, many at once, and from a list.

const DIETS = ["veg", "egg", "nonveg"],
  MOST = 400;
const rupees = (v, what, lo = 100, hi = 2000000) => {
  const n = toInt(v, -1);
  if (n < lo || n > hi) throw new Refuse(`Check the price for ${what}.`, 400, "bad_price");
  return n;
};
const cleanId = v => clean(v, 16).replace(/[^a-z0-9]/gi, "") || newId(6);

function readItem(c, b, old) {
  const name = clean(b.name, 80);
  if (name.length < 2) throw new Refuse("Give the dish a name.");
  const cat = clean(b.cat, 40) || "Menu",
    diet = DIETS.includes(b.diet) ? b.diet : null;
  if (!diet) throw new Refuse("Choose veg, egg or non-veg.");
  if (c.shop.veg && diet !== "veg")
    throw new Refuse("Your kitchen is marked pure veg, so only veg dishes can be added.", 409);
  const sizes = (Array.isArray(b.sizes) ? b.sizes : [])
    .slice(0, 8)
    .map(s => ({ id: cleanId(s.id), name: clean(s.name, 40), price: rupees(s.price, s.name || name) }));
  if (sizes.length === 1) throw new Refuse("Add at least two sizes, or none.");
  if (sizes.some(s => !s.name)) throw new Refuse("Every size needs a name.");
  const groups = (Array.isArray(b.groups) ? b.groups : []).slice(0, 6).map(g => {
    const options = (Array.isArray(g.options) ? g.options : [])
      .slice(0, 15)
      .map(o => ({
        id: cleanId(o.id),
        name: clean(o.name, 40),
        price: rupees(o.price || 0, o.name || "an add-on", 0),
        diet: DIETS.includes(o.diet) ? o.diet : "veg",
        ...(o.off ? { off: true } : {})
      }));
    if (!clean(g.name, 40) || !options.length || options.some(o => !o.name))
      throw new Refuse("Every choice needs a heading and at least one named option.");
    const max = toInt(g.max, options.length, 1, options.length);
    return { id: cleanId(g.id), name: clean(g.name, 40), min: toInt(g.min, 0, 0, max), max, options };
  });
  const ids = groups.flatMap(g => g.options.map(o => o.id));
  if (uniq(ids).length !== ids.length) for (const g of groups) for (const o of g.options) o.id = newId(6);
  const price = sizes.length ? Math.min(...sizes.map(s => s.price)) : rupees(b.price, name),
    was = sizes.length ? 0 : toInt(b.was, 0, 0, 2000000);
  if (was && was <= price) throw new Refuse("The usual price has to be higher than the price now.");
  return {
    name,
    cat,
    diet,
    descr: clean(b.descr, 200),
    photo: photoUrl(c, b.photo),
    best: !!b.best,
    price,
    data: {
      ...(old?.data || {}),
      sizes,
      groups,
      was,
      tags: clean(b.tags, 80),
      serves: toInt(b.serves, 0, 0, 12),
      most: toInt(b.most, 0, 0, 20),
      pack: toInt(b.pack, 0, 0, 10000),
      marks: Object.keys(MARKS).filter(m => (Array.isArray(b.marks) ? b.marks : []).includes(m)),
      times: cleanTimes(b.hours)
    }
  };
}
const countOf = c => c.db.count("items", { rid: c.shop.id });
const full = () => new Refuse(`A menu can have up to ${MOST} dishes.`, 409);

async function saveItem(c) {
  const old = c.body.id ? await c.db.get("items", String(c.body.id)) : null;
  if (old && old.rid !== c.shop.id) throw new Refuse("That dish wasn't found.", 404);
  const patch = readItem(c, c.body, old),
    n = old ? 0 : await countOf(c);
  if (n >= MOST) throw full();
  const it = old
    ? await c.db.set("items", old.id, patch)
    : await c.db.add("items", { id: newId(), rid: c.shop.id, active: true, pos: n, ...patch });
  await keepCats(c, [it.cat]);
  dropCatalog(c.db);
  return { item: fullItem(it) };
}
/** The same dish again, switched off, to change into another one. */
async function copyItem(c) {
  const old = need((await c.db.all("items", { id: c.params.id, rid: c.shop.id }))[0], "That dish"),
    n = await countOf(c);
  if (n >= MOST) throw full();
  const { id: _, ...row } = old,
    it = await c.db.add("items", {
      ...row,
      id: newId(),
      name: clean(`${old.name} copy`, 80),
      active: false,
      back_at: 0,
      best: false,
      sold: 0,
      pos: n
    });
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
/** When something switched off comes back by itself. */
const backAt = (c, when) =>
  ({ hour: c.now + HOUR, evening: ist(c.now).start + 17 * HOUR, tomorrow: tomorrow(c, c.shop), manual: 0 })[
    when
  ] ?? 0;
async function stock(c) {
  const on = !!c.body.on,
    back = backAt(c, c.body.back);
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
    for (const [i, id] of (Array.isArray(b.items) ? b.items : []).slice(0, MOST).entries())
      await t.set("items", { id: String(id), rid: r.id }, { pos: i });
  });
  dropCatalog(c.db);
  return { ok: true };
}

/* ---------- many dishes at once ---------- */
const round = paise => Math.max(100, Math.round(paise / 100) * 100);
/** A price moved by a percentage or an amount, in whole rupees. */
const moved = (price, { pct, add }) => round(pct ? price * (1 + pct / 100) : price + add);
function newPrices(i, by) {
  const sizes = (i.data.sizes || []).map(s => ({ ...s, price: moved(s.price, by) }));
  return {
    price: sizes.length ? Math.min(...sizes.map(s => s.price)) : moved(i.price, by),
    data: { ...i.data, sizes, was: 0 }
  };
}
/** act: on, off, price, cat, best, plain or delete. Answers with the dishes as they now are. */
async function bulk(c) {
  const b = c.body,
    ids = uniq((Array.isArray(b.ids) ? b.ids : []).map(String)).slice(0, MOST),
    mine = { rid: c.shop.id, id: ids };
  if (!ids.length) throw new Refuse("Choose the dishes first.");
  if (b.act === "delete") {
    const n = await c.db.del("items", mine);
    dropCatalog(c.db);
    await audit(c, "dishes deleted", c.shop.id, { count: n });
    return { items: [], gone: ids };
  }
  let items;
  if (b.act === "on") items = await c.db.set("items", mine, { active: true, back_at: 0 });
  else if (b.act === "off") {
    const back = backAt(c, b.back);
    items = await c.db.set("items", mine, { active: false, back_at: back > c.now ? back : 0 });
  } else if (b.act === "best" || b.act === "plain")
    items = await c.db.set("items", mine, { best: b.act === "best" });
  else if (b.act === "cat") {
    const cat = clean(b.cat, 40);
    if (!cat) throw new Refuse("Choose a heading.");
    items = await c.db.set("items", mine, { cat });
    await keepCats(c, [cat]);
  } else if (b.act === "price") {
    const by = { pct: toInt(b.pct, 0, -50, 100), add: toInt(b.add, 0, -100000, 100000) };
    if (!by.pct && !by.add) throw new Refuse("Say by how much.");
    items = await c.db.tx(async t => {
      const out = [];
      for (const i of await t.all("items", mine, { lock: true }))
        out.push(await t.set("items", i.id, newPrices(i, by)));
      return out;
    });
    await audit(c, "prices changed together", c.shop.id, { count: items.length, ...by });
  } else throw new Refuse("Unknown action.");
  dropCatalog(c.db);
  return { items: items.map(fullItem), gone: [] };
}
/** An extra such as "Extra cheese" that has run out, on every dish that offers it. */
async function extraStock(c) {
  const name = clean(c.body.name, 40).toLowerCase(),
    off = !c.body.on,
    out = [];
  if (!name) throw new Refuse("Choose an extra.");
  await c.db.tx(async t => {
    for (const i of await t.all("items", { rid: c.shop.id }, { lock: true })) {
      const groups = i.data.groups || [];
      if (!groups.some(g => g.options.some(o => o.name.toLowerCase() === name))) continue;
      const next = groups.map(g => ({
        ...g,
        options: g.options.map(({ off: was, ...o }) =>
          (o.name.toLowerCase() === name ? off : was) ? { ...o, off: true } : o
        )
      }));
      out.push(await t.set("items", i.id, { data: { ...i.data, groups: next } }));
    }
  });
  dropCatalog(c.db);
  return { items: out.map(fullItem) };
}
/** Adds dishes from a typed or pasted list. One that is already on the menu gets its new price and heading. */
async function importMenu(c) {
  const rows = (Array.isArray(c.body.rows) ? c.body.rows : []).slice(0, 200);
  if (!rows.length) throw new Refuse("There are no dishes in that list.");
  const have = await c.db.all("items", { rid: c.shop.id }),
    byName = new Map(have.map(i => [i.name.toLowerCase(), i])),
    ready = rows.map((r, n) => {
      try {
        return { r, patch: readItem(c, { ...r, sizes: [], groups: [] }, null) };
      } catch (e) {
        if (e instanceof Refuse)
          throw new Refuse(`Line ${n + 1}: ${e.message}`, 400, "bad_line", { line: n });
        throw e;
      }
    });
  const fresh = ready.filter(x => !byName.has(x.patch.name.toLowerCase()));
  if (have.length + fresh.length > MOST) throw full();
  let pos = have.length;
  await c.db.tx(async t => {
    for (const { patch } of ready) {
      const old = byName.get(patch.name.toLowerCase());
      if (old)
        await t.set("items", old.id, {
          cat: patch.cat,
          diet: patch.diet,
          ...(old.data.sizes?.length ? {} : { price: patch.price }),
          ...(patch.descr ? { descr: patch.descr } : {})
        });
      else await t.add("items", { id: newId(), rid: c.shop.id, active: true, pos: pos++, ...patch });
    }
  });
  await keepCats(
    c,
    ready.map(x => x.patch.cat)
  );
  dropCatalog(c.db);
  await audit(c, "menu list added", c.shop.id, { added: fresh.length, changed: ready.length - fresh.length });
  return {
    added: fresh.length,
    changed: ready.length - fresh.length,
    menu: (await c.db.all("items", { rid: c.shop.id }, { order: "pos" })).map(fullItem),
    cats: c.shop.data.cats || []
  };
}

export const menuRoutes = {
  "POST /shop/items": shop(saveItem, "menu"),
  "DELETE /shop/items/:id": shop(dropItem, "menu"),
  "POST /shop/items/:id/copy": shop(copyItem, "menu"),
  "POST /shop/items/:id/stock": shop(stock, "stock"),
  "POST /shop/menu": shop(arrangeMenu, "menu"),
  "POST /shop/menu/bulk": {
    who: "resto",
    need: "stock",
    run: c => {
      // The kitchen may switch dishes on and off together, but not change what they are or what they cost.
      if (!["on", "off"].includes(c.body.act) && c.as.job === "kitchen")
        throw new Refuse("Ask the owner or manager to do this.", 403, "no_access");
      return bulk(c);
    }
  },
  "POST /shop/menu/extra": shop(extraStock, "stock"),
  "POST /shop/menu/import": shop(importMenu, "menu")
};
