import test from "node:test";
import assert from "node:assert/strict";
import { HOME, NOON, closeWorld, world } from "../world.mjs";
import { ensureStart } from "../../lib/app/samples.js";
import { sampleNames, seedRows } from "../../lib/core/seed.js";
// An older database holds samples under their old names. The next start renames them, once, and leaves the owner's changes alone.

test.after(closeWorld);
const here = `lat=${HOME.lat}&lng=${HOME.lng}`;

/** Puts the samples back the way an older version wrote them. */
async function older(w) {
  const was = sampleNames();
  for (const r of await w.db.all("restaurants", {}))
    await w.db.set("restaurants", r.id, {
      name: was[r.id],
      slug: `old-${r.id}`,
      stars: 9,
      votes: 2,
      data: { ...r.data, hours: Array(7).fill([[660, 1380]]) }
    });
  for (const i of await w.db.all("items", {})) await w.db.set("items", i.id, { name: was[i.id] });
  await w.db.del("coupons", "WELCOME100");
  await w.db.add("coupons", { ...seedRows(w.now).coupons[0], id: "NOTUN100" });
  await w.db.set("settings", "main", { data: {} });
}

test("older samples get their current names, keep their ratings, and are renamed once", async () => {
  const w = await world();
  await older(w);
  await w.db.set("restaurants", "r_momo", { name: "My own kitchen" });
  await w.db.set("items", "i_shiuli_2", { name: "My own curry", price: 12300 });
  assert.equal(await ensureStart(w.db, w.now), true);
  const shop = await w.db.get("restaurants", "r_shiuli");
  assert.deepEqual([shop.name, shop.slug], ["The Thali Company", "the-thali-company"]);
  const fresh = seedRows(w.now).restaurants.find(r => r.id === "r_shiuli");
  assert.deepEqual(
    [shop.stars, shop.votes],
    [fresh.stars + 9, fresh.votes + 2],
    "real test ratings count too"
  );
  assert.deepEqual(shop.data.hours[0], [[0, 1440]]);
  assert.equal((await w.db.get("items", "i_shiuli_1")).name, "Chicken Thali");
  assert.equal((await w.db.get("restaurants", "r_momo")).name, "My own kitchen");
  const mine = await w.db.get("items", "i_shiuli_2");
  assert.deepEqual([mine.name, mine.price], ["My own curry", 12300]);
  assert.equal(await w.db.get("coupons", "NOTUN100"), null);
  assert.ok(await w.db.get("coupons", "WELCOME100"));
  assert.equal(await ensureStart(w.db, w.now), false, "nothing left to do");
  w.go(20e3);
  const names = (await w.client().ok("get", `/home?${here}`)).cards.map(c => c.name);
  assert.ok(names.includes("The Thali Company") && names.includes("My own kitchen"));
});
test("samples from the last version gain what is new, and their ratings aren't counted twice", async () => {
  const w = await world(),
    before = await w.db.get("restaurants", "r_handi"),
    { was: _w, marks: _m, ...plain } = (await w.db.get("items", "i_handi_3")).data;
  await w.db.set("items", "i_handi_3", { data: plain, price: 21000 });
  await w.db.set("settings", "main", { data: { samples: 2 } });
  assert.equal(await ensureStart(w.db, w.now), true);
  const after = await w.db.get("restaurants", "r_handi"),
    dish = await w.db.get("items", "i_handi_3");
  assert.deepEqual([after.stars, after.votes], [before.stars, before.votes]);
  assert.deepEqual([dish.price, dish.data.was, dish.data.marks], [21000, 26900, ["chef"]]);
});
test("most samples are open at any hour, so the apps can be tried at night", async () => {
  const at3am = NOON - 9 * 3600e3,
    w = await world({ now: at3am }),
    { cards } = await w.client().ok("get", `/home?${here}`),
    open = cards.filter(c => c.open).length;
  assert.ok(open >= 9 && open < cards.length, `${open} of ${cards.length}`);
  assert.ok(
    cards.slice(0, open).every(c => c.open),
    "the closed ones come last"
  );
});
test("a site that has gone live is never given samples again", async () => {
  const w = await world({ preview: false });
  await older(w);
  await w.db.set("settings", "main", { data: { preview: false } });
  assert.equal(await ensureStart(w.db, w.now), false);
  assert.equal((await w.db.get("restaurants", "r_shiuli")).name, "Shiuli Rannaghar");
});
