// Reads a menu that someone typed or pasted, one dish to a line, so a whole card can be added in a minute.

/** Labels a restaurant can put on a dish. */
export const MARKS = { new: "New", spicy: "Spicy", chef: "Chef's special", jain: "Jain" };

const KIND = {
    veg: "veg",
    v: "veg",
    vegetarian: "veg",
    egg: "egg",
    e: "egg",
    nonveg: "nonveg",
    nv: "nonveg",
    n: "nonveg"
  },
  MEAT = /chicken|mutton|fish|prawn|chingri|keema|kebab|mangsho|maach|macher|ilish|bhetki|meat|lamb|crab/i,
  EGG = /\beggs?\b|\bdimer\b|omelette/i;
const letters = s => s.toLowerCase().replace(/[^a-z]/g, "");
/** Cuts a line at tabs or commas, keeping commas that are inside "quotes". */
const cells = line =>
  (line.includes("\t")
    ? line.split("\t")
    : line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map(x => x.replace(/,$/, ""))
  ).map(x =>
    x
      .trim()
      .replace(/^'(?=[=+@-])|^"|"$/g, "")
      .replace(/""/g, '"')
      .trim()
  );
const priceIn = s => Number(String(s || "").replace(/₹|rs\.?|inr|\/-|[,\s]/gi, ""));
/** A guess from the name, for lists that don't say. The person checks it before anything is saved. */
export const guessKind = name => (MEAT.test(name) ? "nonveg" : EGG.test(name) ? "egg" : "veg");
/**
 * Each line is: name, price, heading, veg/egg/non-veg, description. Only the name and price are needed, and
 * "Chicken roll 80" works too. A line without a price becomes the heading for the ones below it.
 * Returns { rows, bad }, where bad holds the numbers of the lines that couldn't be read.
 */
export function readMenu(text, veg = false) {
  const rows = [],
    bad = [];
  let cat = "Menu";
  for (const [n, raw] of String(text).split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    const parts = cells(line);
    let name = parts[0],
      price = priceIn(parts[1]);
    if (!parts[1]) {
      const typed = /^(.*?)[\s,:-]+(?:₹|rs\.?|inr)?\s*(\d{1,5}(?:\.\d{1,2})?)\s*(?:\/-)?$/i.exec(line);
      if (!typed) {
        cat = line.replace(/[:,]+$/, "").slice(0, 40);
        continue;
      }
      name = typed[1].trim();
      price = Number(typed[2]);
    }
    if (letters(name) === "dish" && !price) continue; // the first line of a downloaded sheet
    if (!name || !(price > 0)) {
      bad.push(n + 1);
      continue;
    }
    rows.push({
      name,
      price: Math.round(price * 100),
      cat: parts[2] || cat,
      diet: veg ? "veg" : KIND[letters(parts[3] || "")] || guessKind(name),
      descr: parts[4] || ""
    });
  }
  return { rows, bad };
}
