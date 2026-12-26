import { SAMPLES, sampleNames, seedRows } from "../core/seed.js";
// Sample restaurants, menus and offers for preview mode.

export async function putSamples(db, now) {
  const { restaurants, items, coupons } = seedRows(now);
  await db.addAll("restaurants", restaurants);
  await db.addAll("items", items);
  await db.addAll("coupons", coupons);
}
/** The first start of an empty database: default settings and the samples, all of it or nothing. */
export async function ensureStart(db, now) {
  const main = await db.get("settings", "main");
  if (main) return main.data.preview === false ? false : renewSamples(db, main, now);
  return db.tx(async t => {
    if (!(await t.addOnce("settings", { id: "main", data: { samples: SAMPLES } }))) return false; // another server got here first
    await putSamples(t, now);
    return true;
  });
}
/** Gives samples from an older version what is new in this one. One the owner has renamed is theirs now, and stays. */
async function renewSamples(db, main, now) {
  if ((main.data.samples || 1) >= SAMPLES) return false;
  const next = seedRows(now),
    was = sampleNames();
  return db.tx(async t => {
    const { data } = await t.get("settings", "main", { lock: true }),
      from = data.samples || 1;
    if (from >= SAMPLES) return false; // another server did it a moment ago
    const shops = await t.all("restaurants", { sample: true }),
      dishes = shops.length ? await t.all("items", { rid: shops.map(r => r.id) }) : [];
    if (from < 2) await renameShops(t, shops, next, was);
    for (const i of dishes) {
      const n = next.items.find(x => x.id === i.id),
        old = from < 2 && i.name === was[i.id];
      if (!n || (!old && i.name !== n.name)) continue;
      const fresh = Object.fromEntries(
        ["tags", "was", "marks", "times"].filter(k => n.data[k]).map(k => [k, n.data[k]])
      );
      await t.set("items", i.id, {
        ...(old ? { name: n.name, descr: n.descr, cat: n.cat, sold: i.sold + n.sold } : {}),
        data: { ...i.data, ...fresh }
      });
    }
    await t.set("settings", "main", { data: { ...data, samples: SAMPLES } });
    return true;
  });
}
/** Version 1 had other names, hours and offers. */
async function renameShops(t, shops, next, was) {
  for (const r of shops) {
    const n = next.restaurants.find(x => x.id === r.id);
    if (!n || r.name !== was[r.id]) continue;
    const { area, address, cuisines, about, cats, hours } = n.data;
    await t.set("restaurants", r.id, {
      name: n.name,
      slug: n.slug,
      stars: r.stars + n.stars,
      votes: r.votes + n.votes,
      data: { ...r.data, area, address, cuisines, about, cats, hours }
    });
  }
  const coupons = (await t.all("coupons", {})).filter(k => k.data.sample),
    codes = new Set(next.coupons.map(k => k.id));
  if (!coupons.length) return;
  for (const k of coupons) if (!codes.has(k.id)) await t.del("coupons", k.id);
  for (const k of next.coupons) await t.addOnce("coupons", k);
}
/** Going live removes every sample restaurant and every test order, with the test money that came from them. */
export async function removeSamples(c) {
  await c.db.tx(async t => {
    const orders = await t.all("orders", { sample: true }, { limit: 20000 }),
      ids = orders.map(o => o.id),
      shops = (await t.all("restaurants", { sample: true })).map(r => r.id);
    for (const table of ["asks", "messages", "reviews", "ledger", "coupon_uses"])
      if (ids.length) await t.del(table, { oid: ids });
    if (ids.length) await t.del("orders", { id: ids });
    if (shops.length) {
      await t.del("items", { rid: shops });
      await t.del("coupons", { rid: shops });
      await t.del("restaurants", { id: shops });
      await t.del("favs", { rid: shops });
    }
    for (const k of await t.all("coupons", {})) if (k.data.sample) await t.del("coupons", k.id);
    for (const r of await t.all("riders", {})) {
      const mine = orders.filter(o => o.did === r.id && o.status === "delivered").length;
      await t.set("riders", r.id, {
        cash: await t.sum("ledger", "amount", { party: "cash", who: r.id }),
        trips: Math.max(0, r.trips - mine)
      });
    }
    for (const u of await t.all("users", {}, { limit: 20000 })) {
      const mine = orders.filter(o => o.uid === u.id && o.status === "delivered").length;
      if (mine) await t.set("users", u.id, { orders: Math.max(0, u.orders - mine) });
    }
  });
}
