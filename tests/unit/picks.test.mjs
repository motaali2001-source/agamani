import test from "node:test";
import assert from "node:assert/strict";
import { HOME, NOON, carry, closeWorld, market, world } from "../world.mjs";
import { collectionsFor, dishesUnder, goesWith, popularDishes, tasteOf } from "../../lib/core/picks.js";
import { couponWorth } from "../../lib/core/pricing.js";
// What the customer app puts forward: popular dishes, dishes under a price, collections, past meals and what goes with a cart.

test.after(closeWorld);
const here = `lat=${HOME.lat}&lng=${HOME.lng}`;
const card = (more = {}) => ({
  open: true,
  far: false,
  opensAt: 0,
  km: 1,
  rating: 4.2,
  cuisines: ["Biryani"],
  cost2: 40000,
  eta: { lo: 25, hi: 30, mid: 27 },
  ...more
});
const dish = (id, more = {}) => ({
  id,
  name: id,
  cat: "Mains",
  diet: "veg",
  price: 10000,
  photo: `/uploads/${id}.webp`,
  active: true,
  best: false,
  sold: 0,
  ...more
});
const place = (id, items, more) => ({ rest: { id, name: id }, items, card: card(more) });

test("popular dishes are the ones people buy, two from a kitchen at most", () => {
  const spots = [
    place("a", [dish("one", { sold: 300 }), dish("two", { sold: 200 }), dish("three", { sold: 100 })]),
    place("b", [
      dish("four", { sold: 5 }),
      dish("out", { sold: 999, active: false }),
      dish("bare", { photo: "" })
    ])
  ];
  assert.deepEqual(
    popularDishes(spots, { hour: 13 }).map(d => d.item.id),
    ["one", "two", "four"]
  );
  assert.deepEqual(
    popularDishes(spots, { hour: 13, skip: ["one"] }).map(d => d.item.id),
    ["two", "three", "four"]
  );
});
test("dishes under a price count the smallest size, and skip closed kitchens", () => {
  const sizes = [
      { id: "s", price: 9000 },
      { id: "l", price: 40000 }
    ],
    spots = [
      place("a", [dish("Pizza", { price: 9000, data: { sizes } }), dish("Feast", { price: 60000 })]),
      place("b", [dish("Roll", { diet: "nonveg", price: 8000 })]),
      place("shut", [dish("Tea", { price: 1000 })], { open: false })
    ];
  const names = more => dishesUnder(spots, 25000, more).flatMap(p => p.items.map(i => i.name));
  assert.deepEqual(names(), ["Pizza", "Roll"]);
  assert.deepEqual(names({ veg: true }), ["Pizza"]);
});
test("a collection shows once two kitchens are in it", () => {
  const one = collectionsFor([card({ veg: true }), card()]).map(x => x.id),
    two = collectionsFor([card({ veg: true }), card({ veg: true })]).map(x => x.id);
  assert.ok(!one.includes("veg") && two.includes("veg"));
});
test("once three sides have a photo, the cart leaves out those without", () => {
  const cart = dish("Paneer", { price: 20000 }),
    sides = ["Raita", "Lassi", "Phirni"].map(n => dish(n, { price: 5000, cat: "Sides" })),
    plain = dish("Papad", { price: 1000, cat: "Sides", photo: "" }),
    names = menu => goesWith([cart, ...menu], new Set([cart.id])).map(i => i.name);
  assert.ok(!names([...sides, plain]).includes("Papad"));
  assert.ok(names([sides[0], plain]).includes("Papad"));
});
test("a cart without meat is never offered meat", () => {
  const menu = [
    dish("Paneer", { price: 20000 }),
    dish("Chicken", { diet: "nonveg", best: true }),
    dish("Omelette", { diet: "egg", best: true }),
    dish("Mishti Doi", { cat: "Sweets", price: 4000 }),
    dish("Sold out lassi", { cat: "Drinks", active: false })
  ];
  assert.deepEqual(
    goesWith(menu, new Set(["Paneer"])).map(i => i.id),
    ["Mishti Doi"]
  );
  assert.deepEqual(goesWith(menu, new Set(["Chicken"])).map(i => i.id)[0], "Mishti Doi", "sides come first");
  assert.deepEqual(goesWith(menu, new Set()), []);
});
test("ratings spread from five stars to one, with what people liked", () => {
  const r = (food, ...tags) => ({ food, data: { tags } });
  assert.deepEqual(tasteOf([r(5, "Tasty"), r(5, "Tasty", "Hot and fresh"), r(4), r(1, "Cold")]), {
    stars: [2, 1, 0, 0, 1],
    said: [{ text: "Tasty", n: 2 }]
  });
});
test("an offer says how much more would unlock it, only when that is all that's missing", () => {
  const k = more => ({ id: "X", active: true, data: { kind: "flat", value: 5000, min: 30000, ...more } }),
    cart = { items: 26000, delivery: 2500, now: NOON, rid: "a" };
  assert.equal(couponWorth(k(), cart).short, 4000);
  assert.equal(couponWorth(k({ online: true }), { ...cart, pay: "cod" }).short, 0);
  assert.equal(couponWorth(k(), { ...cart, items: 30000 }).off, 5000);
});

test("the home shelves work for a visitor, and every collection opens the list it promises", async () => {
  const w = await world(),
    s = await w.client().ok("get", `/shelves?${here}`);
  assert.ok(s.popular.length >= 6 && s.picks.length >= 3);
  assert.deepEqual(s.again, []);
  for (const { id, count } of s.picks) {
    const list = await w.client().ok("get", `/home?${here}&pick=${id}`);
    assert.equal(list.cards.length, count, id);
  }
});
test("choosing a food shows who makes it, with their own photos of it", async () => {
  const w = await world(),
    get = more => w.client().ok("get", `/home?${here}&${more}`);
  const pizza = await get("food=Pizza");
  assert.ok(pizza.cards.length && pizza.cards.length < (await get("")).cards.length);
  assert.ok(pizza.cards.every(c => c.dishes.every(d => /pizza/i.test(d.name))));
  const veg = await get("food=Biryani&veg=1");
  assert.ok(veg.cards.length && veg.cards.every(c => c.dishes.every(d => d.diet === "veg")));
  assert.equal((await get("food=Unicorn")).cards.length, 0);
});
test("the under-a-price screen lists only what fits", async () => {
  const w = await world(),
    r = await w.client().ok("get", `/under?${here}&most=10000`);
  assert.ok(r.groups.length > 3 && r.groups.every(g => g.items.every(i => i.price <= 10000)));
});
test("a delivered meal can be ordered again from the home screen", async () => {
  const s = await market(),
    { w, admin, shop, ravi, dish: mutton } = s,
    rider = await w.rider(admin),
    { id } = await ravi.order(shop.id, [{ id: mutton, qty: 2 }]);
  assert.deepEqual((await ravi.ok("get", `/shelves?${here}`)).again, [], "not before it has arrived");
  const row = await carry({ ...s, rider, id });
  await rider.ok("post", `/ride/orders/${id}/deliver`, { pin: row.data.pin, cash: true });
  const [meal] = (await ravi.ok("get", `/shelves?${here}`)).again;
  assert.deepEqual([meal.id, meal.rest.id, meal.open], [id, shop.id, true]);
  assert.deepEqual([meal.lines[0].id, meal.lines[0].qty], [mutton, 2]);
  assert.deepEqual((await w.client().ok("get", `/shelves?${here}`)).again, [], "nobody else sees it");
});
test("the cart suggests more from the same kitchen", async () => {
  const { shop, ravi, dish: mutton, rice } = await market(),
    q = await ravi.ok("post", "/quote", ravi.cart(shop.id, [{ id: mutton, qty: 1 }]));
  assert.deepEqual(
    q.more.map(i => i.id),
    [rice]
  );
});
