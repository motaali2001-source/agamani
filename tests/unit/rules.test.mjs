import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, mergeSettings } from "../../lib/core/settings.js";
import {
  couponWorth,
  makeBill,
  priceLine,
  restaurantShare,
  riderPay,
  targetBonus
} from "../../lib/core/pricing.js";
import { allWeek, cleanHours, nextOpen, openUntil, restState, slots } from "../../lib/core/hours.js";
import { promise } from "../../lib/core/eta.js";
import { rankRiders } from "../../lib/core/dispatch.js";
import { arrange, match, search, tokens } from "../../lib/core/rank.js";
import { decide, roleOf } from "../../lib/core/decide.js";
import { advance, canCancel, petals } from "../../lib/core/flow.js";
import { clean, inr, ist, kmText, okEmail, phone10, slugify, when } from "../../lib/core/util.js";
// The rules on their own: no database, no network. Money is in paise and times are in India.

const at = text => Date.parse(`2026-12-26T${text}:00+05:30`); // a Saturday
const NOON = at("12:30");
const dish = (name, price, more = {}) => ({
  id: name.toLowerCase().replace(/\W+/g, "-"),
  name,
  price,
  diet: "veg",
  cat: "Mains",
  active: true,
  best: false,
  sold: 0,
  pos: 0,
  photo: "",
  data: {},
  ...more
});
const bill = (more = {}) =>
  makeBill({
    lines: [{ total: 30000 }],
    rest: { id: "r1", data: { packing: 1000 } },
    settings: DEFAULTS,
    roadKm: 1.5,
    now: NOON,
    ...more
  });

test("the bill adds up line by line", () => {
  const b = bill({ tip: 2000 });
  assert.equal(b.delivery, 2500);
  assert.equal(b.total, 30000 + 1000 + 2500 + 500 + 2000);
  assert.equal(b.gstFood + b.gstFees, 0, "no GST before a GSTIN is filled in");
  assert.equal(bill({ roadKm: 4.2 }).delivery, 2500 + 3 * 800, "part of a km counts as one");
  assert.equal(bill({ lines: [{ total: 8000 }] }).small, 1500);
});
test("GST: 5% on food after the restaurant's own discount, 5% on delivery, 18% on platform fees", () => {
  const settings = mergeSettings({ brand: { gstin: "19ABCDE1234F1Z5" } }),
    b = bill({ settings });
  assert.equal(b.gstFood, 1550);
  assert.equal(b.gstFees, 125 + 90);
  const own = { id: "OWN50", rid: "r1", active: true, used: 0, data: { kind: "flat", value: 5000 } },
    c = bill({ settings, coupon: own });
  assert.equal(c.gstFood, 1300, "a restaurant's discount lowers the value of the food");
  assert.equal(
    bill({ settings, coupon: { ...own, rid: null } }).gstFood,
    1550,
    "Agamani's own discount doesn't"
  );
});
test("the total is always whole rupees, and the difference is shown", () => {
  const b = bill({ lines: [{ total: 10033 }], credit: 1234 });
  assert.equal(b.total % 100, 0);
  assert.equal(b.items + b.packing + b.delivery + b.small + b.platform - b.credit + b.round, b.total);
  assert.equal(bill({ credit: 9999999 }).total, 0, "credit never makes a bill negative");
});
test("coupons: every condition has its own answer", () => {
  const worth = (data, ctx = {}, row = {}) =>
    couponWorth(
      { active: true, used: 0, rid: null, data, ...row },
      { items: 30000, delivery: 2500, now: NOON, rid: "r1", firstOrder: true, ...ctx }
    );
  assert.deepEqual(worth({ kind: "pct", value: 50, max: 12500 }).off, 12500);
  assert.equal(worth({ kind: "pct", value: 33 }).off, 9900);
  assert.equal(worth({ kind: "flat", value: 50000 }).off, 30000, "never more than the food");
  assert.equal(worth({ kind: "freedel" }).freeDelivery, true);
  assert.match(worth({ kind: "freedel" }, { delivery: 0 }).why, /already free/);
  assert.match(worth({ kind: "flat", value: 1000, min: 40000 }).why, /₹100 more/);
  assert.match(worth({ kind: "flat", value: 1000, first: true }, { firstOrder: false }).why, /first order/);
  assert.match(worth({ kind: "flat", value: 1000, online: true }, { pay: "cod" }).why, /online/);
  assert.match(worth({ kind: "flat", value: 1000, ends: NOON - 1 }).why, /ended/);
  assert.match(worth({ kind: "flat", value: 1000, limit: 5 }, {}, { used: 5 }).why, /used up/);
  assert.match(worth({ kind: "flat", value: 1000 }, {}, { rid: "r2" }).why, /another restaurant/);
  assert.match(worth({ kind: "flat", value: 1000, perUser: 1 }, { usedByUser: 1 }).why, /already used/);
});
test("members ride free above their limit, but not very far", () => {
  assert.equal(bill({ plus: true }).delivery, 0);
  assert.equal(bill({ plus: true, lines: [{ total: 15000 }] }).delivery, 2500);
  assert.ok(bill({ plus: true, roadKm: 7.5 }).delivery > 0);
});
test("sizes and choices are priced from the menu and checked", () => {
  const momo = dish("Momo", 9900, {
    data: {
      sizes: [
        { id: "half", name: "Half", price: 5900 },
        { id: "full", name: "Full", price: 9900 }
      ],
      groups: [
        {
          id: "dip",
          name: "Dip",
          min: 1,
          max: 1,
          options: [
            { id: "red", name: "Red", price: 0, diet: "veg" },
            { id: "egg", name: "Mayo", price: 1000, diet: "nonveg" },
            { id: "out", name: "Green", price: 0, diet: "veg", off: true }
          ]
        }
      ]
    }
  });
  const line = priceLine(momo, { qty: 2, size: "half", extras: ["egg"] });
  assert.equal(line.total, 2 * (5900 + 1000));
  assert.equal(line.diet, "nonveg", "one non-veg extra makes the dish non-veg");
  for (const [pick, words] of [
    [{ size: "half" }, /Choose one from Dip/],
    [{ size: "huge", extras: ["red"] }, /Choose a size/],
    [{ size: "half", extras: ["red", "egg"] }, /at most 1/],
    [{ size: "half", extras: ["out"] }, /run out/],
    [{ size: "half", extras: ["red", "ghost"] }, /have changed/]
  ])
    assert.throws(() => priceLine(momo, { qty: 1, ...pick }), words);
  assert.equal(priceLine(dish("Rice", 4000), { qty: 9999 }).qty, 20);
});
test("what the restaurant and the rider earn", () => {
  const b = bill(),
    s = restaurantShare(b, 15, DEFAULTS);
  assert.deepEqual([s.gross, s.commission, s.gst, s.net], [31000, 4500, 0, 26500]);
  const taxed = restaurantShare(b, 15, mergeSettings({ brand: { gstin: "19ABCDE1234F1Z5" } }));
  assert.equal(taxed.net, 31000 - 4500 - 810);
  assert.equal(riderPay(DEFAULTS, { roadKm: 1 }).total, 2500);
  assert.equal(riderPay(DEFAULTS, { roadKm: 4, waitMin: 15 }).total, 2500 + 1400 + 500);
  assert.deepEqual(
    [7, 8, 14].map(n => targetBonus(DEFAULTS, n)),
    [0, 6000, 15000]
  );
});

test("opening hours past midnight, holidays, breaks and pauses", () => {
  const late = allWeek([660, 900], [1080, 1500]); // 11 am to 3 pm, 6 pm to 1 am
  assert.equal(openUntil(late, at("12:00")), at("15:00"));
  assert.equal(openUntil(late, at("16:00")), 0);
  assert.equal(openUntil(late, at("00:30")), at("01:00"), "still last night's shift");
  assert.equal(nextOpen(late, at("16:00")), at("18:00"));
  const rest = more => ({ status: "live", open: true, data: { hours: late, ...more } });
  assert.equal(restState(rest(), at("16:00")).reason, "Opens at 6:00 pm");
  assert.equal(restState(rest({ holidays: ["2026-12-26"] }), NOON).reason, "Closed today");
  assert.equal(restState(rest({ pausedUntil: at("13:00") }), NOON).reason, "Back at 1:00 pm");
  assert.equal(restState({ ...rest(), open: false }, NOON).open, false);
  assert.equal(restState({ ...rest(), status: "applied" }, NOON).open, false);
  assert.deepEqual(
    cleanHours([
      [
        [60, 30],
        [0, 9000],
        ["x", 5],
        [600, 700]
      ]
    ])[0],
    [[600, 700]]
  );
  assert.deepEqual(
    cleanHours([
      [
        [600, 900],
        [840, 1320]
      ]
    ])[0],
    [[600, 1320]],
    "openings that overlap become one"
  );
});
test("delivery slots leave time to cook and ride, and skip holidays", () => {
  const list = slots(allWeek([660, 1320]), NOON, 45);
  assert.ok(list[0] >= NOON + 65 * 60e3);
  assert.ok(list.every(t => t % (30 * 60e3) === 0));
  assert.ok(list.some(t => ist(t).date === "2026-12-27"));
  assert.ok(slots(allWeek([660, 1320]), NOON, 45, ["2026-12-26"]).every(t => ist(t).date === "2026-12-27"));
});
test("the promise is an honest five-minute range", () => {
  assert.equal(promise({ prep: 20, road: 2, speed: 18 }).text, "30–35 min");
  assert.ok(
    promise({ prep: 20, road: 4, speed: 18, slow: true }).lo > promise({ prep: 20, road: 4, speed: 18 }).lo
  );
});

test("the nearest free rider is asked first, and nobody is overloaded", () => {
  const shop = { lat: 22.4, lng: 87.745 },
    order = { rid: "r1", total: 30000, pay: "cod", lat: 22.41, lng: 87.75 },
    rider = (id, more = {}) => ({
      id,
      lat: 22.401,
      lng: 87.745,
      seen: NOON,
      cash: 0,
      tasks: [],
      idleSince: NOON,
      ...more
    }),
    ask = (riders, asked) =>
      rankRiders({ order, shop, riders, asked, settings: DEFAULTS, now: NOON }).map(r => r.id);
  assert.deepEqual(ask([rider("far", { lat: 22.42 }), rider("near")]), ["near", "far"]);
  assert.deepEqual(ask([rider("silent", { seen: NOON - 6 * 60e3 })]), []);
  assert.deepEqual(ask([rider("rich", { cash: 190000 })]), [], "too much cash for a cash order");
  assert.deepEqual(ask([rider("a"), rider("b")], new Set(["a"])), ["b"]);
  const carrying = (rid, status) => ({ rid, status, lat: 22.411, lng: 87.751 });
  assert.deepEqual(
    ask([rider("same", { tasks: [carrying("r1", "ready")] })]),
    ["same"],
    "two from one kitchen, one way"
  );
  assert.deepEqual(ask([rider("other", { tasks: [carrying("r2", "ready")] })]), []);
  assert.deepEqual(ask([rider("gone", { tasks: [carrying("r1", "picked_up")] })]), []);
  assert.deepEqual(ask([rider("waited", { idleSince: NOON - 36e5 }), rider("fresh")])[0], "waited");
});

const places = [
  [
    "Handi Mahal",
    ["Biryani", "Mughlai"],
    [
      dish("Chicken Biryani", 18900, { diet: "nonveg", cat: "Biryani" }),
      dish("Subz Biryani", 14900, { cat: "Biryani" })
    ]
  ],
  [
    "Mishti Mukh",
    ["Sweets"],
    [dish("Rosogolla", 6000, { cat: "Sweets" }), dish("Mishti Doi", 4000, { cat: "Sweets" })]
  ],
  [
    "Rail Gate Rolls",
    ["Rolls", "Chinese"],
    [
      dish("Chicken Roll", 7900, { diet: "nonveg", cat: "Rolls" }),
      dish("Egg Roll", 4900, { diet: "egg", cat: "Rolls" })
    ]
  ]
].map(([name, cuisines, items], i) => ({
  rest: { id: `r${i}`, slug: slugify(name), name, data: { cuisines, area: "Station Road" } },
  items,
  card: {
    open: true,
    km: 1 + i,
    rating: 4.2,
    eta: { mid: 25 + i, hi: 30 },
    cuisines,
    orders: 10,
    cost2: 30000
  }
}));
test("search forgives spelling and understands Bengali and Hindi", () => {
  const top = q => search(places, q).dishes[0]?.item.name;
  assert.match(top("biriyani"), /Biryani/);
  assert.match(top("briyani"), /Biryani/);
  assert.equal(top("rasgulla"), "Rosogolla");
  assert.equal(top("rosogola"), "Rosogolla");
  assert.equal(top("রসগোল্লা"), "Rosogolla");
  assert.match(top("बिरयानी"), /Biryani/);
  assert.match(top("chiken rol"), /Chicken Roll/);
  assert.equal(top("dim roll"), "Egg Roll");
  assert.deepEqual(search(places, "pizza").dishes, []);
  assert.deepEqual(search(places, "handi mahal").places[0].cuisines, ["Biryani", "Mughlai"]);
});
test("veg means veg", () => {
  for (const found of [
    search(places, "veg biryani"),
    search(places, "biryani", { veg: true }),
    search(places, "veg")
  ]) {
    assert.ok(found.dishes.length);
    assert.ok(found.dishes.every(d => d.item.diet === "veg"));
  }
  assert.deepEqual(
    tokens("I want some food near me"),
    ["i", "want", "some", "food", "near", "me"],
    "all small words are kept when there is nothing else"
  );
  assert.equal(match("roll", "Chicken Roll"), 10);
  assert.equal(match("roll", "Rice"), 0);
});
test("the home list: open kitchens first, then the ones that suit the hour", () => {
  const cards = places.map(p => p.card),
    first = hour => arrange(cards, { hour })[0].cuisines[0];
  assert.equal(first(13), "Biryani");
  assert.equal(first(8), "Sweets");
  const shut = cards.map((c, i) => ({ ...c, open: i > 0 }));
  assert.equal(arrange(shut, { hour: 13 }).at(-1).cuisines[0], "Biryani");
  assert.equal(arrange(cards, { sort: "near" })[0].km, 1);
  assert.equal(arrange(cards, { cuisine: "Rolls" }).length, 1);
});
test("deciding for people: a full meal each, inside the budget, of the right kind", () => {
  const meals = decide(places, { people: 2, budget: 40000, now: NOON });
  assert.ok(meals.length >= 2);
  for (const m of meals) {
    assert.ok(m.total <= 40000);
    assert.equal(
      m.total,
      m.picks.reduce((a, p) => a + p.price * p.qty, 0)
    );
    assert.ok(m.picks.reduce((a, p) => a + p.qty, 0) >= 2);
  }
  assert.ok(decide(places, { diet: "veg", now: NOON }).every(m => m.picks.every(p => p.item.diet === "veg")));
  assert.ok(
    decide(places, { diet: "nonveg", now: NOON }).every(m => m.picks.some(p => p.item.diet === "nonveg"))
  );
  assert.deepEqual(decide(places, { people: 4, budget: 5000, now: NOON }), []);
  assert.deepEqual(
    decide(
      places.map(p => ({ ...p, card: { ...p.card, open: false } })),
      { now: NOON }
    ),
    []
  );
  assert.deepEqual(
    ["Masala Chai", "Mishti Doi", "Butter Naan", "Egg Roll", "Veg Thali", "Kosha Mangsho"].map(n =>
      roleOf(dish(n, 1))
    ),
    ["drink", "sweet", "side", "snack", "main", "main"]
  );
});

test("an order can only move the way real orders do", () => {
  const order = (status, more = {}) => ({
      status,
      stage: "none",
      code: "AGTEST1",
      placed_at: NOON,
      accepted_at: NOON,
      prep_min: 20,
      data: { rest: { name: "Handi" }, lines: [{ name: "Biryani" }], pin: "1234" },
      ...more
    }),
    go = (o, act, who, x = {}) => advance(o, act, who, x, NOON + 60e3).patch;
  assert.equal(go(order("placed"), "accept", "resto", { prep: 500 }).prep_min, 120);
  assert.throws(() => go(order("delivered"), "accept", "resto"), /already been answered/);
  assert.throws(() => go(order("placed"), "deliver", "rider"), /isn't on the way/);
  assert.throws(() => go(order("placed"), "accept", "rider"), /can't do that/);
  assert.throws(() => go(order("cancelled"), "ready", "resto"), /was cancelled/);
  assert.equal(go(order("preparing"), "delay", "resto", { min: 10 }).prep_min, 30);
  assert.equal(canCancel(order("preparing"), NOON + 59e3), true);
  assert.equal(canCancel(order("preparing"), NOON + 61e3), false);
  assert.deepEqual(
    ["placed", "preparing", "ready", "picked_up", "delivered"].map(s => petals(order(s))),
    [1, 2, 3, 4, 6]
  );
});

test("words and numbers", () => {
  assert.equal(inr(12345678), "₹1,23,456.78");
  assert.equal(inr(-5000), "-₹50");
  assert.equal(phone10("+91 98300-12345"), "9830012345");
  assert.equal(phone10("09830012345"), "9830012345");
  assert.equal(kmText(0.34), "350 m");
  assert.equal(when(NOON, NOON), "Today, 12:30 pm");
  assert.equal(when(at("00:10") + 864e5, NOON), "Tomorrow, 12:10 am");
  assert.equal(clean("  a\u0000b\n c  "), "a b c");
  assert.ok(okEmail("a@b.in") && !okEmail("a@b") && !okEmail("<a@b.in>"));
});
test("settings: junk is dropped and numbers stay in range", () => {
  const s = mergeSettings({
    fees: { base: "abc", perKm: -5, maxKm: 999 },
    cod: { on: 0 },
    evil: 1,
    brand: { supportPhone: "+91 98300 12345" }
  });
  assert.equal(s.fees.base, DEFAULTS.fees.base);
  assert.equal(s.fees.perKm, 0);
  assert.equal(s.fees.maxKm, 40);
  assert.equal(s.cod.on, false);
  assert.equal(s.evil, undefined);
  assert.equal(s.brand.supportPhone, "9830012345");
});
