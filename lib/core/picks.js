import { tallPhoto } from "./photos.js";
// What the home screen and the cart put forward: popular dishes, dishes under a price, collections, and what goes with a meal.
// places: [{ rest, items, card }], as the catalogue returns them. Everything here is a pure function.

const DISH_FOR = [
  [5, /roll|biryani|burger|pizza|chowmein|noodle/i],
  [11, /paratha|idli|dosa|poori|chai|tea|coffee|toast|sandwich/i],
  [16, /thali|biryani|rice|curry|dal|korma|paneer/i],
  [19, /momo|roll|samosa|puri|chai|coffee|chowmein|chaat|pav|cake|brownie/i],
  [24, /biryani|tikka|kebab|butter|pizza|burger|curry|korma|chilli/i]
];
const dishSuits = (item, hour) =>
  DISH_FOR.find(([until]) => hour < until)[1].test(`${item.name} ${item.cat}`) ? 1 : 0;

const priceFrom = item =>
  item.data?.sizes?.length ? Math.min(...item.data.sizes.map(s => s.price)) : item.price;
const wanted = (item, veg) => item.active && item.photo && (!veg || item.diet === "veg");
const liked = card => (card.rating ? card.rating - 3.5 : 0.5);

/** Dishes people order most around here, at most two from one kitchen, leaving out the ones already shown. */
export function popularDishes(places, { hour, veg = false, max = 12, skip = [] } = {}) {
  const shown = new Set(skip),
    perPlace = new Map();
  return places
    .filter(p => p.card.open && !p.card.far)
    .flatMap(({ rest, card, items }) =>
      items
        .filter(i => wanted(i, veg) && !shown.has(i.id))
        .map(item => ({
          item,
          rest,
          card,
          score:
            Math.log10(1 + item.sold) * 4 +
            (item.best ? 3 : 0) +
            dishSuits(item, hour) * 2 +
            liked(card) -
            card.km * 0.3
        }))
    )
    .sort((a, b) => b.score - a.score)
    .filter(({ rest }) => {
      const n = (perPlace.get(rest.id) || 0) + 1;
      perPlace.set(rest.id, n);
      return n <= 2;
    })
    .slice(0, max)
    .map(({ item, rest, card }) => ({ item, rest, card }));
}

/** Every open kitchen with something at or below a price, each with up to eight such dishes, best sellers first. */
export const dishesUnder = (places, most, { veg = false } = {}) =>
  places
    .filter(p => p.card.open && !p.card.far)
    .map(p => ({
      ...p,
      items: p.items
        .filter(i => wanted(i, veg) && priceFrom(i) <= most)
        .sort((a, b) => b.best - a.best || b.sold - a.sold || a.pos - b.pos)
        .slice(0, 8)
    }))
    .filter(p => p.items.length);

const kitchen = words => c => words.test(c.cuisines.join(" "));
/** Ways into the list that people recognise. A collection only shows while at least two kitchens are in it. */
export const COLLECTIONS = [
  { id: "quick", title: "Here in 30 minutes", photo: "steamed-momo", keep: c => c.open && c.eta.hi <= 30 },
  {
    id: "indian",
    title: "Thalis and curries",
    photo: "brass-thali",
    keep: kitchen(/thali|north indian|mughlai|dhaba/i)
  },
  {
    id: "value",
    title: "For two under ₹250",
    photo: "chicken-roll",
    keep: c => c.cost2 > 0 && c.cost2 <= 25000
  },
  { id: "loved", title: "Rated 4 and up", photo: "handi-biryani", keep: c => c.rating >= 4 },
  { id: "veg", title: "Pure veg restaurants", photo: "masala-dosa", keep: c => c.veg },
  {
    id: "sweet",
    title: "Something sweet",
    photo: "gulab-jamun",
    keep: kitchen(/sweet|cake|dessert|ice cream/i)
  },
  { id: "offers", title: "With an offer", photo: "cheese-pizza", keep: c => !!c.offer }
];
export const collection = id => COLLECTIONS.find(x => x.id === id) || null;
export const collectionsFor = cards =>
  COLLECTIONS.map(x => ({
    id: x.id,
    title: x.title,
    photo: tallPhoto(`/food/${x.photo}.webp`),
    count: cards.filter(x.keep).length
  })).filter(x => x.count > 1);

const SIDES =
  /drink|tea|chai|coffee|juice|shake|lassi|dessert|sweet|ice cream|cake|bread|roti|side|raita|chutney|salad|extra|snack/i;
/**
 * Dishes that round off what's in the cart: sides, drinks and sweets from the same kitchen first, then its favourites.
 * A cart without meat is never offered meat, and one without egg is never offered egg. Dishes with a photo stand
 * alone once there are three of them.
 */
export function goesWith(items, ids, max = 8) {
  const chosen = items.filter(i => ids.has(i.id)),
    meat = chosen.some(i => i.diet === "nonveg"),
    egg = meat || chosen.some(i => i.diet === "egg"),
    cats = new Set(chosen.map(i => i.cat)),
    dearest = Math.max(0, ...chosen.map(i => i.price));
  if (!chosen.length) return [];
  const fits = items.filter(
      i => i.active && !ids.has(i.id) && (meat || i.diet !== "nonveg") && (egg || i.diet !== "egg")
    ),
    pictured = fits.filter(i => i.photo);
  return (pictured.length > 2 ? pictured : fits)
    .map(item => ({
      item,
      score:
        (SIDES.test(`${item.cat} ${item.name}`) ? 4 : 0) +
        (cats.has(item.cat) ? 0 : 2) +
        (item.price < dearest ? 1.5 : 0) +
        (item.photo ? 3.5 : 0) +
        (item.best ? 1 : 0) +
        Math.min(1.5, Math.log10(1 + item.sold))
    }))
    .sort((a, b) => b.score - a.score || a.item.price - b.item.price)
    .slice(0, max)
    .map(x => x.item);
}

/** How a kitchen's ratings spread from 5 stars down to 1, and what people who liked it mention most. */
export function tasteOf(reviews) {
  const stars = [5, 4, 3, 2, 1].map(n => reviews.filter(r => Math.round(r.food) === n).length),
    said = new Map();
  for (const r of reviews)
    if (r.food >= 4) for (const t of r.data?.tags || []) said.set(t, (said.get(t) || 0) + 1);
  return {
    stars,
    said: [...said]
      .filter(([, n]) => n > 1)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([text, n]) => ({ text, n }))
  };
}
