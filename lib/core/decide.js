import { DAY, clamp, ist, uniq } from "./util.js";
import { suitsHour } from "./rank.js";
// "Decide for me": turns people, budget and diet into whole meals from kitchens that are open now.

const ROLES = [
  ["drink", /\b(tea|chai|coffee|juice|shake|lassi|drink|beverage|cola|soda)/i],
  [
    "sweet",
    /(sweet|dessert|mishti|rasgulla|rosogolla|sandesh|jamun|phirni|cake|brownie|sundae|ice ?cream|doi\b)/i
  ],
  ["side", /\b(naan|roti|poori|luchi|paratha|bread|pav)\b|^(steamed )?rice/i],
  [
    "snack",
    /(momo|roll|samosa|pani ?puri|phuchka|fries|snack|starter|tikka|wings|soup|salad|kebab|sandwich|chaat)/i
  ]
];
const WHOLE_MEAL = /thali|biryani|meal|combo|curry with|with rice|bowl/i;
/** What part a dish plays in a meal: main, snack, side, sweet or drink. */
export function roleOf(item) {
  if (WHOLE_MEAL.test(item.name)) return "main";
  return ROLES.find(([, words]) => words.test(`${item.name} ${item.cat}`))?.[0] || "main";
}
const EATS = { any: () => true, veg: d => d === "veg", egg: d => d !== "nonveg", nonveg: () => true };
const smallest = it => [...(it.data?.sizes || [])].sort((a, b) => a.price - b.price)[0] || null;
const priceOf = it => smallest(it)?.price ?? it.price;
const needsChoice = it => (it.data?.groups || []).some(g => g.min > 0);

/** One kitchen's meal: a main dish each, then something to share, sides, sweets and drinks while the money lasts. */
function mealFrom(items, { people, budget, diet, first }) {
  const menu = items.filter(it => it.active && !needsChoice(it) && EATS[diet](it.diet)),
    part = role => menu.filter(it => roleOf(it) === role),
    mains = part("main"),
    snacks = part("snack");
  const plates = (mains.length ? mains : snacks)
    .filter(it => diet !== "nonveg" || it.diet === "nonveg")
    .sort((a, b) => b.best - a.best || b.sold - a.sold || a.pos - b.pos);
  if (!plates.length) return null;
  const from = first % Math.min(3, plates.length),
    order = [...plates.slice(from), ...plates.slice(0, from)],
    picks = new Map();
  let left = budget;
  const add = (it, qty) => {
    const size = smallest(it),
      old = picks.get(it.id);
    picks.set(it.id, {
      item: it,
      qty: (old?.qty || 0) + qty,
      size: size?.id || "",
      sizeName: size?.name || "",
      price: priceOf(it)
    });
    left -= priceOf(it) * qty;
  };
  for (let i = 0; i < people; i++) {
    const share = left / (people - i),
      plate = [order[i % Math.min(2, order.length)], ...order].find(it => priceOf(it) <= share);
    if (!plate) return null;
    add(plate, 1);
  }
  for (const [list, qty] of [
    [mains.length ? snacks : [], 1],
    [part("side"), people],
    [part("sweet"), people],
    [part("drink"), people]
  ]) {
    const extra = list
      .filter(it => priceOf(it) * qty <= left)
      .sort((a, b) => b.best - a.best || priceOf(b) - priceOf(a))[0];
    if (extra) add(extra, qty);
  }
  return { picks: [...picks.values()], total: budget - left, hasMains: mains.length > 0 };
}
/** Fuller meals from quick, well-rated kitchens that suit the time of day come first. */
const worth = (meal, card, budget, hour) =>
  (meal.total / budget) * 6 +
  (card.rating || 3.8) -
  card.eta.mid * 0.05 +
  uniq(meal.picks.map(p => p.item.cat)).length * 0.6 +
  (meal.hasMains ? 2 : 0) +
  suitsHour(card, hour) * 3;

/**
 * places as in search(). turn: how many times "Show others" was tapped.
 * Returns up to three { rest, card, picks: [{ item, qty, size, sizeName, price }], total, each }.
 */
export function decide(places, { people = 2, budget = 40000, diet = "any", now = 0, turn = 0 }) {
  people = clamp(people, 1, 10);
  const first = turn + Math.floor(now / DAY), // a different first choice each day, and each time others are asked for
    { hour } = ist(now);
  return places
    .filter(p => p.card.open)
    .map(({ rest, items, card }) => ({ rest, card, ...mealFrom(items, { people, budget, diet, first }) }))
    .filter(m => m.picks)
    .sort((a, b) => worth(b, b.card, budget, hour) - worth(a, a.card, budget, hour))
    .slice(0, 3)
    .map(({ rest, card, picks, total }) => ({
      rest: { id: rest.id, slug: rest.slug, name: rest.name },
      card,
      picks,
      total,
      each: Math.round(total / people / 100) * 100
    }));
}
