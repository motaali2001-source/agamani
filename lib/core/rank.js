// Search that forgives spelling. Handles typos, the many English spellings of Indian words, regional names for the same dish
// (phuchka, golgappa and pani puri are one thing) and Hindi or Bengali voice input.
const SPOKEN = {
  বিরিয়ানি: "biryani",
  মোমো: "momo",
  রোল: "roll",
  চাউমিন: "chowmein",
  পিজা: "pizza",
  পিৎজা: "pizza",
  মিষ্টি: "sweet",
  রসগোল্লা: "rasgulla",
  সন্দেশ: "sandesh",
  দই: "curd",
  মাছ: "fish",
  মাছের: "fish",
  ঝোল: "curry",
  মাংস: "mutton",
  মাটন: "mutton",
  চিকেন: "chicken",
  মুরগি: "chicken",
  ডিম: "egg",
  ডিমের: "egg",
  ভাত: "rice",
  লুচি: "poori",
  আলু: "aloo",
  ফুচকা: "pani puri",
  চা: "chai",
  কফি: "coffee",
  কেক: "cake",
  আইসক্রিম: "ice cream",
  থালি: "thali",
  পনির: "paneer",
  ধোসা: "dosa",
  ইডলি: "idli",
  সিঙ্গারা: "samosa",
  চিংড়ি: "prawn",
  পরোটা: "paratha",
  নিরামিষ: "veg",
  बिरयानी: "biryani",
  मोमो: "momo",
  रोल: "roll",
  पिज़्ज़ा: "pizza",
  पिज्जा: "pizza",
  मिठाई: "sweet",
  रसगुल्ला: "rasgulla",
  मछली: "fish",
  चिकन: "chicken",
  मटन: "mutton",
  अंडा: "egg",
  चावल: "rice",
  चाय: "chai",
  कॉफी: "coffee",
  केक: "cake",
  थाली: "thali",
  पनीर: "paneer",
  डोसा: "dosa",
  इडली: "idli",
  समोसा: "samosa",
  गोलगप्पे: "pani puri",
  पराठा: "paratha",
  बर्गर: "burger",
  नूडल्स: "noodles",
  rosogolla: "rasgulla",
  rasagulla: "rasgulla",
  rosgulla: "rasgulla",
  rasogolla: "rasgulla",
  roshogolla: "rasgulla",
  golgappa: "pani puri",
  golgappe: "pani puri",
  panipuri: "pani puri",
  phuchka: "pani puri",
  puchka: "pani puri",
  fuchka: "pani puri",
  luchi: "poori",
  alu: "aloo",
  alur: "aloo",
  jhol: "curry",
  shingara: "samosa",
  singara: "samosa",
  dim: "egg",
  mach: "fish",
  macher: "fish",
  mangsho: "mutton",
  mangso: "mutton",
  chingri: "prawn",
  shrimp: "prawn",
  doi: "curd",
  dahi: "curd",
  yogurt: "curd",
  yoghurt: "curd",
  chowmein: "noodles",
  mishti: "sweet",
  tea: "chai",
  cha: "chai",
  mithai: "sweet",
  dessert: "sweet",
  desserts: "sweet",
  sweets: "sweet",
  noodle: "noodles",
  frenchfries: "fries",
  vegetarian: "veg",
  coke: "drink",
  juice: "juice"
};
export const norm = s =>
  String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
/** Both spellings of a Bengali letter (one code point or two) end up the same after norm(). */
const WORDS = Object.fromEntries(Object.entries(SPOKEN).map(([word, meaning]) => [norm(word), meaning]));
const singular = w => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
/** The one name a word goes by here, whatever region or script it came in. May be two words. */
const known = w => (WORDS[w] || WORDS[singular(w)] || w).split(" ");
/** Collapses the many ways an Indian word gets spelt in English letters. */
export const sound = w =>
  w
    .replace(/ph/g, "f")
    .replace(/([bcdgjkpst])h/g, "$1")
    .replace(/w/g, "v")
    .replace(/z/g, "j")
    .replace(/q|ck/g, "k")
    .replace(/x/g, "ks")
    .replace(/y/g, "i")
    .replace(/ee|ea/g, "i")
    .replace(/oo|ou/g, "u")
    .replace(/[ou]/g, "a")
    .replace(/e/g, "i")
    .replace(/(.)\1+/g, "$1")
    .replace(/[ai]+$/, "");
export function distance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p2 = [],
    p1 = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(p1[j] + 1, row[j - 1] + 1, p1[j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        row[j] = Math.min(row[j], p2[j - 2] + 1);
    }
    if (Math.min(...row) > max) return max + 1;
    p2 = p1;
    p1 = row;
  }
  return p1[b.length];
}
const STOP = new Set([
  "the",
  "and",
  "with",
  "of",
  "a",
  "an",
  "in",
  "for",
  "me",
  "near",
  "i",
  "want",
  "order",
  "some",
  "please",
  "food",
  "restaurant",
  "restaurants"
]);
export function tokens(q) {
  const raw = norm(q).split(" ").filter(Boolean),
    kept = raw.filter(w => !STOP.has(w));
  return (kept.length ? kept : raw).slice(0, 6).flatMap(known);
}
const cache = new Map();
function wordsOf(text) {
  let v = cache.get(text);
  if (!v) {
    v = norm(text)
      .split(" ")
      .filter(Boolean)
      .flatMap(w => [...new Set([w, ...known(w)])])
      .map(w => ({ w: singular(w), s: sound(singular(w)) }));
    if (cache.size > 6000) cache.clear();
    cache.set(text, v);
  }
  return v;
}
/** 0 for no match, up to 10 for an exact word. */
export function match(token, text) {
  const t = singular(token),
    s = sound(t);
  let best = 0;
  for (const { w, s: ws } of wordsOf(text)) {
    if (w === t) return 10;
    let v = 0;
    if (t.length >= 2 && w.startsWith(t)) v = 8;
    else if (s.length >= 3 && ws === s) v = 7;
    else if (t.length >= 4 && w.includes(t)) v = 5;
    else if (s.length >= 3 && ws.startsWith(s) && t.length >= 4) v = 5;
    else if (t.length >= 4 && distance(t, w, 1) <= 1) v = 5;
    else if (t.length >= 7 && distance(t, w, 2) <= 2) v = 3;
    if (v > best) best = v;
  }
  return best;
}
/** Whether a dish really is the thing asked for: the word is in its name, menu section or tags, not just in the kitchen's cuisine. */
export const isA = (item, q) =>
  tokens(q).every(t => [item.name, item.cat, item.data?.tags || ""].some(text => match(t, text) >= 5));
/**
 * places: [{ rest, items, card }] where card has { open, eta, km, rating }. Returns { places, dishes }, best first.
 * Every word of the query has to match something, so "chicken roll" never returns plain chicken curry above a roll.
 */
export function search(places, q, { veg = false } = {}) {
  const ts = tokens(q);
  if (!ts.length) return { places: [], dishes: [] };
  const onlyVeg = veg || ts.includes("veg"),
    words = ts.filter(t => t !== "veg"); // "veg" picks the diet; it isn't a word to look for
  const foundPlaces = [],
    dishes = [];
  for (const p of places) {
    const { rest, items, card } = p,
      cuisine = (rest.data.cuisines || []).join(" ");
    const lift =
      (card.open ? 4 : 0) - Math.min(3, card.km * 0.4) + (card.rating ? (card.rating - 3) * 0.8 : 0);
    let hit = 0,
      all = true;
    for (const t of words) {
      const m = Math.max(match(t, rest.name) * 1.4, match(t, cuisine), match(t, rest.data.area || "") * 0.6);
      if (!m) all = false;
      hit += m;
    }
    const found = [];
    for (const it of items) {
      if (onlyVeg && it.diet !== "veg") continue;
      let score = 0,
        ok = true;
      for (const t of words) {
        const m = Math.max(
          match(t, it.name) * 1.2,
          it.data?.tags ? match(t, it.data.tags) : 0,
          match(t, it.cat) * 0.7,
          match(t, cuisine) * 0.35,
          match(t, rest.name) * 0.5,
          t === "sweet" && /sweet|dessert|cake/i.test(it.cat) ? 8 : 0
        );
        if (!m) {
          ok = false;
          break;
        }
        score += m;
      }
      if (ok)
        found.push({
          item: it,
          rest,
          card,
          score:
            score / Math.max(1, words.length) +
            lift * 0.5 +
            (it.best ? 1 : 0) +
            (it.photo ? 0.5 : 0) -
            (it.active ? 0 : 5)
        });
    }
    found.sort((a, b) => b.score - a.score);
    dishes.push(...found.slice(0, 6));
    if ((all && hit) || found.length)
      foundPlaces.push({
        rest,
        card,
        score: (all ? (hit / Math.max(1, words.length)) * 1.5 : 0) + (found[0]?.score || 0) * 0.6 + lift
      });
  }
  return {
    places: foundPlaces.sort((a, b) => b.score - a.score).map(x => x.card),
    dishes: dishes
      .sort((a, b) => b.score - a.score)
      .slice(0, 40)
      .map(({ item, rest, card }) => ({
        item,
        rest: { id: rest.id, slug: rest.slug, name: rest.name },
        card
      }))
  };
}

const MEAL_FOR = [
  [5, /burger|roll|pizza|biryani|chinese/i],
  [11, /breakfast|tea|south indian|sweets|snacks/i],
  [16, /thali|biryani|north indian|seafood|dhaba|chinese|pure veg/i],
  [19, /snacks|tea|chaat|rolls|momo|cakes|street food/i],
  [24, /biryani|north indian|mughlai|dhaba|pizza|chinese|rolls|burgers/i]
];
/** Kitchens that suit the time of day come a little earlier: tea and snacks at five, thali and biryani at one. */
export const suitsHour = (card, hour) =>
  MEAL_FOR.find(([until]) => hour < until)[1].test(card.cuisines.join(" ")) ? 1 : 0;

/** Filter and sort the home list. hour is the time of day in India, 0 to 23. */
export function arrange(
  cards,
  {
    sort = "best",
    open = false,
    fast = false,
    veg = false,
    offers = false,
    rated = false,
    under = 0,
    cuisine = "",
    hour = 13
  } = {}
) {
  const keep = c =>
    (!open || c.open) &&
    (!fast || c.eta.hi <= 30) &&
    (!veg || c.veg) &&
    (!offers || c.offer) &&
    (!rated || c.rating >= 4) &&
    (!under || c.cost2 <= under) &&
    (!cuisine || c.cuisines.includes(cuisine));
  const score = c =>
    (c.rating || 3.8) * 4 -
    c.eta.mid * 0.3 -
    c.km * 0.6 +
    (c.offer ? 1.5 : 0) +
    (c.featured ? 4 : 0) + // chosen by the owner, and marked so on the card
    Math.min(3, Math.log10(1 + c.orders)) +
    suitsHour(c, hour) * 5;
  const key =
    {
      best: c => -score(c),
      fast: c => c.eta.mid,
      rating: c => -(c.rating || 0),
      near: c => c.km,
      low: c => c.cost2,
      high: c => -c.cost2
    }[sort] || (c => -score(c));
  return cards.filter(keep).sort((a, b) => b.open - a.open || key(a) - key(b)); // closed kitchens always come last
}
