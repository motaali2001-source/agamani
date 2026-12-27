import test from "node:test";
import assert from "node:assert/strict";
import { DAY, HOUR, MIN, carry, closeWorld, market } from "../world.mjs";
import { readMenu } from "../../lib/core/menu-list.js";
// The restaurant's own controls: how orders come in, pausing, the menu's tools, and dishes that run out.

test.after(closeWorld);
const card = async (who, shop) => (await who.ok("get", `/place/${shop.id}`)).card;
const dishOf = async (who, shop, id) =>
  (await who.ok("get", `/place/${shop.id}`)).menu.flatMap(g => g.items).find(i => i.id === id);

test("with auto-accept on, an order goes straight to cooking", async () => {
  const { w, shop, ravi, dish } = await market();
  await shop.ok("post", "/shop/profile", { autoAccept: true, prep: 25 });
  const { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }]),
    o = await ravi.see(id);
  assert.deepEqual([o.status, o.prep], ["preparing", 25]);
  assert.equal((await shop.ok("get", "/shop/live")).orders[0].auto, true);
  assert.ok(
    w.told.some(t => t.kind === "resto" && /New order/.test(t.title)),
    "the kitchen still hears it"
  );
});
test("a kitchen that is full stops new orders, and opens again when one leaves", async () => {
  const { w, admin, shop, ravi, dish } = await market(),
    rider = await w.rider(admin);
  await shop.ok("post", "/shop/profile", { maxLive: 1 });
  const { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }]);
  assert.equal((await card(ravi, shop)).open, false);
  assert.equal((await shop.ok("get", "/shop/live")).pausedFor, "full");
  assert.equal((await ravi.order(shop.id, [{ id: dish, qty: 1 }])).status, 409);
  await carry({ w, shop, rider, id });
  assert.equal((await card(ravi, shop)).open, true);
});
test("a pause ends by itself, and busy time makes the promise longer", async () => {
  const { w, shop, ravi } = await market(),
    before = (await card(ravi, shop)).eta.hi;
  await shop.ok("post", "/shop/open", { on: false, minutes: 30 });
  assert.equal((await card(ravi, shop)).open, false);
  w.go(31 * MIN);
  assert.equal((await card(ravi, shop)).open, true);
  await shop.ok("post", "/shop/busy", { minutes: 60, extra: 15 });
  assert.equal((await card(ravi, shop)).eta.hi, before + 15);
  w.go(61 * MIN);
  assert.equal((await card(ravi, shop)).eta.hi, before);
});
test("a day can have its own hours, or none", async () => {
  const { w, shop, ravi } = await market(),
    today = new Date(w.now + 330 * MIN).toISOString().slice(0, 10);
  await shop.ok("post", "/shop/profile", { special: { [today]: [[18 * 60, 22 * 60]] } });
  assert.equal((await card(ravi, shop)).open, false, "it is half past twelve, and today starts at six");
  w.go(6 * HOUR);
  assert.equal((await card(ravi, shop)).open, true);
  await shop.ok("post", "/shop/profile", { special: {}, holidays: [today] });
  assert.equal((await card(ravi, shop)).open, false);
  w.go(DAY - 6 * HOUR);
  assert.equal((await card(ravi, shop)).open, true, "and tomorrow is as usual");
});

test("a dish keeps to its hours and its limit", async () => {
  const { w, shop, ravi } = await market(),
    luchi = await shop.dish("Luchi", 6000, { hours: [[7 * 60, 11 * 60]] }),
    cake = await shop.dish("Cake", 40000, { most: 2, price: 40000, was: 50000 }),
    now = await dishOf(ravi, shop, luchi);
  assert.deepEqual([now.on, now.later, now.times], [false, true, "7 am to 11 am"]);
  assert.equal((await ravi.order(shop.id, [{ id: luchi, qty: 1 }]).catch(e => e)).status ?? 409, 409);
  const seen = await dishOf(ravi, shop, cake);
  assert.deepEqual([seen.price, seen.was, seen.most], [40000, 50000, 2]);
  const { problems } = await ravi.ok("post", "/quote", ravi.cart(shop.id, [{ id: cake, qty: 3 }]));
  assert.deepEqual([problems[0].id, problems[0].text], [cake, "Cake is limited to 2 in one order."]);
  assert.equal((await ravi.order(shop.id, [{ id: cake, qty: 3 }])).status, 409);
  w.go(DAY - 4 * HOUR);
  assert.equal((await dishOf(ravi, shop, luchi)).on, true, "at half past eight the next morning");
});
test("many dishes change together, and only this restaurant's", async () => {
  const { w, admin, shop, dish, rice } = await market(),
    other = await w.shop(admin, "Second Kitchen", { lat: 22.41, lng: 87.75 }),
    theirs = await other.dish("Dal", 5000),
    ids = [dish, rice, theirs],
    price = async id => (await w.db.get("items", id)).price;
  await shop.ok("post", "/shop/menu/bulk", { ids, act: "price", pct: 10 });
  assert.deepEqual([await price(dish), await price(rice), await price(theirs)], [31800, 4400, 5000]);
  await shop.ok("post", "/shop/menu/bulk", { ids, act: "price", add: -400 });
  assert.equal(await price(rice), 4000);
  await shop.ok("post", "/shop/menu/bulk", { ids, act: "off", back: "tomorrow" });
  assert.equal((await w.db.get("items", dish)).active, false);
  assert.equal((await w.db.get("items", theirs)).active, true);
  w.go(DAY);
  await w.client().ok("get", "/tick");
  assert.equal((await w.db.get("items", dish)).active, true, "back by itself");
  await shop.ok("post", "/shop/menu/bulk", { ids, act: "delete" });
  assert.equal(await w.db.count("items", { rid: shop.id }), 0);
  assert.equal(await w.db.count("items", { rid: other.id }), 1);
});
test("a pasted list becomes a menu", async () => {
  const { w, shop, dish } = await market(),
    { rows, bad } = readMenu(
      'Rolls\nEgg roll 50\nChicken roll\t₹80\nMains\nKosha Mangsho, 310\n"Dal, thick", Rs. 90, Sides, veg, With ghee\nfree water 0'
    );
  assert.deepEqual(
    rows.map(r => [r.name, r.price, r.cat, r.diet]),
    [
      ["Egg roll", 5000, "Rolls", "egg"],
      ["Chicken roll", 8000, "Rolls", "nonveg"],
      ["Kosha Mangsho", 31000, "Mains", "nonveg"],
      ["Dal, thick", 9000, "Sides", "veg"]
    ]
  );
  assert.equal(bad.length, 1);
  const r = await shop.ok("post", "/shop/menu/import", { rows });
  assert.deepEqual([r.added, r.changed], [3, 1]);
  assert.equal((await w.db.get("items", dish)).price, 31000, "a dish already there gets the new price");
  const wrong = await shop.post("/shop/menu/import", { rows: [{ name: "Soup", price: 0, diet: "veg" }] });
  assert.match(wrong.error, /^Line 1:/);
});
test("a dish that has run out comes off an accepted order, and the money goes back", async () => {
  const { w, shop, ravi, dish, rice } = await market(),
    { id } = await ravi.order(shop.id, [
      { id: dish, qty: 1 },
      { id: rice, qty: 2 }
    ]),
    before = await ravi.see(id);
  await shop.ok("post", `/shop/orders/${id}/accept`, { prep: 20 });
  await shop.ok("post", `/shop/orders/${id}/short`, { picks: [{ at: 1, qty: 1 }], hide: true });
  const after = await ravi.see(id);
  assert.deepEqual(
    after.gone.map(g => [g.name, g.qty]),
    [["Rice", 1]]
  );
  assert.equal(before.total - after.total, 4000);
  assert.equal(after.lines.find(l => l.name === "Rice").qty, 1);
  assert.equal((await dishOf(ravi, shop, rice)).on, false, "and it is off the menu for today");
  assert.ok(w.told.some(t => t.kind === "user" && /Rice/.test(t.body + t.title)));
  assert.equal(
    (
      await shop.post(`/shop/orders/${id}/short`, {
        picks: [
          { at: 0, qty: 1 },
          { at: 1, qty: 1 }
        ]
      })
    ).code,
    "nothing_left"
  );
});
test("the customer and the kitchen can write to each other, and the rider isn't copied in", async () => {
  const { w, admin, shop, ravi, dish } = await market(),
    { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }]);
  await ravi.ok("post", `/orders/${id}/message`, { to: "resto", text: "Less spicy, please" });
  assert.equal((await shop.ok("get", "/shop/live")).orders[0].messages[0].text, "Less spicy, please");
  await shop.ok("post", `/shop/orders/${id}/message`, { to: "user", text: "Of course" });
  const { messages } = await ravi.see(id);
  assert.deepEqual(
    messages.map(m => [m.from, m.to]),
    [
      ["user", "resto"],
      ["resto", "user"]
    ]
  );
  const rider = await w.rider(admin);
  await carry({ w, shop, rider, id });
  assert.equal((await rider.ok("get", "/ride/live")).trips[0].messages.length, 0);
});
test("food for someone else carries their name and number, not the buyer's", async () => {
  const { w, admin, shop, ravi, dish } = await market(),
    bad = await ravi.order(shop.id, [{ id: dish, qty: 1 }], { other: { name: "Mita", phone: "123" } });
  assert.equal(bad.code, "bad_phone");
  const { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }], {
      other: { name: "Mita Sen", phone: "98300 55555" }
    }),
    rider = await w.rider(admin);
  await carry({ w, shop, rider, id });
  const trip = (await rider.ok("get", "/ride/live")).trips[0];
  assert.deepEqual([trip.to.name, trip.to.phone], ["Mita Sen", "9830055555"]);
  assert.equal((await ravi.see(id)).gift, true);
});
