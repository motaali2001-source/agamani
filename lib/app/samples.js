import { seedRows } from "../core/seed.js";
// Sample restaurants, menus and offers for preview mode.

export async function putSamples(db, now) {
  const { restaurants, items, coupons } = seedRows(now);
  await db.addAll("restaurants", restaurants);
  await db.addAll("items", items);
  await db.addAll("coupons", coupons);
}
/** The first start of an empty database: default settings and the samples, all of it or nothing. */
export async function ensureStart(db, now) {
  if (await db.get("settings", "main")) return false;
  return db.tx(async t => {
    if (!(await t.addOnce("settings", { id: "main", data: {} }))) return false; // another server got here first
    await putSamples(t, now);
    return true;
  });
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
