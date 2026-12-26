import { allWeek } from "./hours.js";
// Sample restaurants for trying the platform. Every name is invented. They are marked sample: true, are visible only in preview mode, and are never cooked or delivered for real.
const h = (a, b) => a * 60 + (b || 0);
/** Most samples never close, so the apps can be tried at any hour. Two keep shop hours, to show what a closed restaurant looks like. */
const ALWAYS = allWeek([0, 1440]);
const LAT = 22.3967,
  LNG = 87.7447;
const size = (id, name, price) => ({ id, name, price: price * 100 });
const group = (id, name, min, max, options) => ({
  id,
  name,
  min,
  max,
  options: options.map(([oid, n, p, diet]) => ({ id: oid, name: n, price: p * 100, diet: diet || "veg" }))
});
const spice = group("spice", "How spicy?", 1, 1, [
  ["mild", "Mild", 0],
  ["medium", "Medium", 0],
  ["hot", "Hot", 0]
]);
const rollAdd = group("add", "Make it bigger", 0, 3, [
  ["egg", "Extra egg", 15, "egg"],
  ["cheese", "Cheese slice", 20],
  ["chicken", "Extra chicken", 40, "nonveg"]
]);
const pizzaAdd = group("add", "Extra toppings", 0, 4, [
  ["cheese", "Extra cheese", 49],
  ["corn", "Sweet corn", 29],
  ["olive", "Black olives", 35],
  ["paneer", "Paneer cubes", 45]
]);
const dip = group("dip", "Choose a dip", 1, 1, [
  ["red", "Red chilli chutney", 0],
  ["garlic", "Garlic mayo", 10],
  ["sesame", "Peanut sesame", 10]
]);
const rice = group("rice", "Add on the side", 0, 3, [
  ["rice", "Steamed rice", 40],
  ["raita", "Raita", 35],
  ["papad", "Papad", 15]
]);

// [name, category, price in rupees, diet, photo, description, extras]
const MENU = [
  {
    id: "shiuli",
    name: "The Thali Company",
    was: "Shiuli Rannaghar",
    area: "Station Road",
    at: [0.0042, -0.0061],
    cuisines: ["Thali", "North Indian", "Seafood"],
    cost2: 380,
    prep: 22,
    packing: 10,
    photo: "brass-thali",
    hours: ALWAYS,
    rated: [4.3, 412],
    about: "Full thalis and home-style curries, cooked fresh for lunch and dinner.",
    items: [
      [
        "Chicken Thali",
        "Thali",
        199,
        "nonveg",
        "brass-thali",
        "Chicken curry, dal, vegetables, rice, naan and salad",
        { was: "Bengali Chicken Thali", best: 1, serves: 1 }
      ],
      [
        "Mutton Curry",
        "Main course",
        289,
        "nonveg",
        "kosha-mangsho",
        "Slow-cooked mutton in a dark, spicy masala. 4 pieces",
        { was: "Kosha Mangsho", best: 1, marks: ["chef", "spicy"], groups: [rice] }
      ],
      [
        "Fish Curry",
        "Seafood",
        169,
        "nonveg",
        "macher-jhol",
        "Fish and potato in a light cumin gravy. 2 pieces",
        { was: "Macher Jhol", tags: "fish rohu rui", groups: [rice] }
      ],
      [
        "Prawn Malai Curry",
        "Seafood",
        279,
        "nonveg",
        "chingri-malai",
        "Large prawns in coconut milk",
        { was: "Chingri Malai Curry", tags: "prawn fish", best: 1, groups: [rice] }
      ],
      [
        "Egg Masala",
        "Eggs",
        99,
        "egg",
        "egg-curry",
        "Two fried eggs in a thick onion gravy",
        { was: "Dim Kosha" }
      ],
      [
        "Poori (4 pieces)",
        "Breads and rice",
        48,
        "veg",
        "luchi",
        "Puffed breads, fried to order",
        { was: "Luchi (4 pieces)" }
      ],
      [
        "Dum Aloo",
        "Vegetables",
        79,
        "veg",
        "alur-dom",
        "Baby potatoes with green chilli and cumin",
        { was: "Alur Dom" }
      ],
      ["Steamed Rice", "Breads and rice", 40, "veg", "steamed-rice", "One portion", {}],
      [
        "Sweet Curd",
        "Sweets",
        45,
        "veg",
        "mishti-doi",
        "Set in a clay pot, 100 g",
        { was: "Mishti Doi", tags: "curd sweet" }
      ]
    ]
  },
  {
    id: "handi",
    name: "Handi Mahal",
    area: "Tamluk Road",
    at: [-0.0075, 0.0088],
    cuisines: ["Biryani", "Mughlai", "Kebab"],
    cost2: 450,
    prep: 18,
    packing: 15,
    photo: "handi-biryani",
    hours: ALWAYS,
    rated: [4.5, 1260],
    about: "Dum biryani, sealed and steamed in a handi.",
    items: [
      [
        "Chicken Dum Biryani",
        "Biryani",
        179,
        "nonveg",
        "chicken-biryani",
        "With potato and a boiled egg",
        {
          was: "Kolkata Chicken Biryani",
          best: 1,
          sizes: [
            size("half", "Half", 129),
            size("full", "Full", 179),
            size("family", "Family (serves 4)", 649)
          ],
          groups: [
            group("side", "Goes well with", 0, 3, [
              ["raita", "Raita", 35],
              ["salan", "Extra gravy", 30],
              ["egg", "Boiled egg", 15, "egg"]
            ])
          ]
        }
      ],
      [
        "Mutton Biryani",
        "Biryani",
        279,
        "nonveg",
        "mutton-biryani",
        "Tender mutton, potato and saffron rice",
        { best: 1, sizes: [size("full", "Full", 279), size("family", "Family (serves 4)", 999)] }
      ],
      [
        "Special Handi Biryani",
        "Biryani",
        229,
        "nonveg",
        "handi-biryani",
        "Chicken leg biryani finished in a clay handi",
        { usual: 269, marks: ["chef"] }
      ],
      [
        "Veg Biryani",
        "Biryani",
        149,
        "veg",
        "veg-biryani",
        "Vegetables, paneer and fried onions",
        { was: "Subz Biryani" }
      ],
      [
        "Chicken Tikka (6 pieces)",
        "Kebab",
        189,
        "nonveg",
        "chicken-tikka",
        "Charcoal grilled, with mint chutney",
        { best: 1 }
      ],
      [
        "Paneer Tikka (6 pieces)",
        "Kebab",
        169,
        "veg",
        "paneer-tikka",
        "Smoky paneer, onion and capsicum",
        { usual: 199 }
      ],
      [
        "Chicken Korma",
        "Gravy",
        159,
        "nonveg",
        "chicken-curry",
        "Chicken leg in a creamy cashew gravy",
        { was: "Chicken Chaap", groups: [rice] }
      ],
      ["Phirni", "Sweets", 60, "veg", "", "Ground rice pudding with cardamom", { tags: "sweet dessert" }]
    ]
  },
  {
    id: "railgate",
    name: "Roll Express",
    was: "Rail Gate Rolls",
    area: "Market Road",
    at: [0.0011, 0.0027],
    cuisines: ["Rolls", "Chinese", "Street food"],
    cost2: 180,
    prep: 12,
    packing: 5,
    photo: "egg-roll",
    hours: ALWAYS,
    rated: [4.2, 980],
    about: "Flaky paratha rolls and quick chowmein.",
    items: [
      [
        "Egg Roll",
        "Rolls",
        49,
        "egg",
        "egg-roll",
        "Layered paratha, egg, onion, green chilli and lime",
        { best: 1, groups: [rollAdd] }
      ],
      [
        "Chicken Roll",
        "Rolls",
        89,
        "nonveg",
        "chicken-roll",
        "Chicken tikka, onion and house sauce",
        { best: 1, groups: [rollAdd] }
      ],
      ["Paneer Roll", "Rolls", 79, "veg", "", "Paneer, capsicum and mint chutney", { groups: [rollAdd] }],
      [
        "Chicken Chowmein",
        "Chinese",
        109,
        "nonveg",
        "chowmein",
        "Wok-tossed noodles with chicken and spring onion",
        { best: 1, sizes: [size("half", "Half", 69), size("full", "Full", 109)] }
      ],
      [
        "Egg Chowmein",
        "Chinese",
        89,
        "egg",
        "noodles",
        "Noodles, egg and vegetables",
        { sizes: [size("half", "Half", 55), size("full", "Full", 89)] }
      ],
      ["Chicken Fried Rice", "Chinese", 129, "nonveg", "fried-rice", "Long-grain rice, chicken and egg", {}],
      [
        "Chilli Chicken (8 pieces)",
        "Chicken",
        149,
        "nonveg",
        "chilli-chicken",
        "Crisp chicken in soy and green chilli",
        { marks: ["spicy"], groups: [spice] }
      ]
    ]
  },
  {
    id: "momo",
    name: "The Momo House",
    was: "Momo Para",
    area: "Old Market",
    at: [-0.0028, -0.0037],
    cuisines: ["Momo", "Chinese", "Tibetan"],
    cost2: 200,
    prep: 14,
    packing: 8,
    photo: "steamed-momo",
    hours: ALWAYS,
    rated: [4.4, 735],
    about: "Momos folded by hand through the day.",
    items: [
      [
        "Chicken Steamed Momo (8 pieces)",
        "Steamed",
        99,
        "nonveg",
        "steamed-momo",
        "Thin skins, juicy chicken, hot chutney",
        { best: 1, groups: [dip] }
      ],
      [
        "Veg Steamed Momo (8 pieces)",
        "Steamed",
        79,
        "veg",
        "dumplings",
        "Cabbage, carrot and paneer",
        { groups: [dip] }
      ],
      [
        "Kurkure Momo Platter",
        "Fried",
        159,
        "nonveg",
        "momo-platter",
        "Twelve pieces, crumb-fried and pan-fried",
        { best: 1, usual: 189, marks: ["new"], groups: [dip] }
      ],
      ["Hakka Noodles", "Noodles", 99, "veg", "noodles", "Thin noodles with vegetables", { groups: [spice] }],
      ["Tomato Coriander Soup", "Soups", 69, "veg", "tomato-soup", "Light and tangy", {}]
    ]
  },
  {
    id: "mishti",
    name: "Sweet Story",
    was: "Mishti Mukh",
    area: "Bus Stand",
    at: [0.0025, -0.0012],
    cuisines: ["Sweets", "Desserts", "Snacks"],
    cost2: 150,
    prep: 8,
    packing: 5,
    photo: "rosogolla",
    hours: ALWAYS,
    rated: [4.6, 524],
    about: "Indian sweets made fresh every morning.",
    items: [
      [
        "Rasgulla (4 pieces)",
        "Sweets",
        60,
        "veg",
        "rosogolla",
        "Soft paneer balls in light syrup",
        { was: "Rosogolla (4 pieces)", best: 1 }
      ],
      [
        "Sandesh (4 pieces)",
        "Sweets",
        100,
        "veg",
        "sandesh",
        "Fresh paneer sweets with jaggery",
        { was: "Nolen Gur Sandesh (4 pieces)", best: 1 }
      ],
      [
        "Sweet Curd (250 g)",
        "Sweets",
        90,
        "veg",
        "mishti-doi",
        "Caramel yoghurt in a clay pot",
        { was: "Mishti Doi (250 g)", tags: "curd" }
      ],
      ["Gulab Jamun (4 pieces)", "Sweets", 80, "veg", "gulab-jamun", "Served warm", {}],
      [
        "Samosa (2 pieces)",
        "Snacks",
        24,
        "veg",
        "samosa",
        "Potato, peas and peanuts",
        { was: "Shingara (2 pieces)", tags: "samosa singara" }
      ]
    ]
  },
  {
    id: "tiffin",
    name: "Dosa Junction",
    was: "Tiffin Tala",
    area: "College Road",
    at: [0.0091, 0.0049],
    cuisines: ["South Indian", "Breakfast", "Pure veg"],
    veg: 1,
    cost2: 220,
    prep: 15,
    packing: 8,
    photo: "masala-dosa",
    hours: allWeek([h(7, 30), h(21, 30)]),
    rated: [4.3, 648],
    about: "Dosa batter ground fresh each night.",
    items: [
      [
        "Masala Dosa",
        "Dosa",
        99,
        "veg",
        "masala-dosa",
        "Crisp dosa, potato filling, sambar and three chutneys",
        {
          best: 1,
          groups: [
            group("add", "Add", 0, 3, [
              ["ghee", "Ghee", 20],
              ["cheese", "Cheese", 30],
              ["chutney", "Extra chutney", 10]
            ])
          ]
        }
      ],
      [
        "Idli (3 pieces)",
        "Idli and vada",
        59,
        "veg",
        "idli",
        "Steamed idli with coconut chutney",
        { best: 1 }
      ],
      [
        "Pav Bhaji",
        "More",
        109,
        "veg",
        "pav-bhaji-butter",
        "Buttery bhaji with two pav",
        { groups: [group("pav", "Extra pav", 0, 1, [["pav", "Two more pav", 25]])] }
      ],
      ["Mini Tiffin", "More", 139, "veg", "pav-bhaji", "Small pav bhaji, idli and a sweet", {}],
      ["Filter Coffee", "Drinks", 35, "veg", "", "Strong, with hot milk", {}]
    ]
  },
  {
    id: "cheesy",
    name: "Cheesy Crust",
    was: "Cheesy Adda",
    area: "Station Road",
    at: [-0.0013, 0.0071],
    cuisines: ["Pizza", "Burgers", "Fast food"],
    cost2: 420,
    prep: 20,
    packing: 12,
    photo: "cheese-pizza",
    hours: ALWAYS,
    rated: [4.1, 890],
    about: "Hand-stretched pizza and stacked burgers.",
    items: [
      [
        "Cheese Pizza",
        "Pizza",
        169,
        "veg",
        "cheese-pizza",
        "Mozzarella, tomato and oregano",
        {
          best: 1,
          sizes: [
            size("s", "Regular 7 inch", 169),
            size("m", "Medium 10 inch", 299),
            size("l", "Large 12 inch", 429)
          ],
          groups: [pizzaAdd]
        }
      ],
      [
        "Smoked Chicken Pizza",
        "Pizza",
        229,
        "nonveg",
        "chicken-pizza",
        "Chicken, onion and herbs",
        {
          best: 1,
          sizes: [
            size("s", "Regular 7 inch", 229),
            size("m", "Medium 10 inch", 379),
            size("l", "Large 12 inch", 519)
          ],
          groups: [pizzaAdd]
        }
      ],
      [
        "Crispy Chicken Burger",
        "Burgers",
        139,
        "nonveg",
        "burger",
        "Fried chicken, cheese, lettuce and house sauce",
        {
          groups: [
            group("meal", "Make it a meal", 0, 2, [
              ["fries", "Fries", 59],
              ["cola", "Cold drink", 40]
            ])
          ]
        }
      ],
      ["Red Sauce Pasta", "Pasta", 149, "veg", "pasta", "Penne in tomato and garlic", {}],
      [
        "Fried Chicken (4 pieces)",
        "Chicken",
        199,
        "nonveg",
        "fried-chicken",
        "Double-coated, with a dip",
        { best: 1 }
      ],
      [
        "Honey Chilli Wings (6 pieces)",
        "Chicken",
        179,
        "nonveg",
        "wings",
        "Sticky, sweet and hot",
        { usual: 219, marks: ["spicy"] }
      ],
      ["Loaded Fries", "Sides", 99, "veg", "fries", "Cheese, herbs and garlic mayo", {}],
      ["Chocolate Shake", "Drinks", 119, "veg", "chocolate-shake", "Thick shake with cookie crumbs", {}]
    ]
  },
  {
    id: "roshni",
    name: "Roshni Dhaba",
    area: "NH 16",
    at: [-0.0142, -0.0118],
    cuisines: ["North Indian", "Dhaba", "Tandoor"],
    cost2: 400,
    prep: 25,
    packing: 12,
    photo: "butter-chicken",
    hours: ALWAYS,
    rated: [3.9, 356],
    about: "Highway dhaba food with a tandoor that never goes cold.",
    items: [
      [
        "Butter Chicken",
        "Chicken",
        239,
        "nonveg",
        "butter-chicken",
        "Tomato, butter and cream",
        { best: 1, sizes: [size("half", "Half", 239), size("full", "Full", 429)] }
      ],
      [
        "Chicken Curry with Naan",
        "Chicken",
        199,
        "nonveg",
        "chicken-curry",
        "Dhaba curry and one butter naan",
        {}
      ],
      [
        "Tandoori Chicken",
        "Tandoor",
        249,
        "nonveg",
        "roast-chicken",
        "Half chicken, charred outside and juicy inside",
        { best: 1 }
      ],
      [
        "Paneer Butter Masala",
        "Vegetarian",
        189,
        "veg",
        "paneer-butter",
        "Soft paneer in a rich gravy",
        { best: 1 }
      ],
      ["Chicken Roti Thali", "Thali", 179, "nonveg", "steel-thali", "Four rotis, chicken, sabzi and dal", {}],
      ["Aloo Paratha (2 pieces)", "Breads", 99, "veg", "aloo-paratha", "With curd and pickle", {}]
    ]
  },
  {
    id: "sobuj",
    name: "Green Leaf Kitchen",
    was: "Sobuj Pata",
    area: "Hospital Road",
    at: [0.0118, -0.0092],
    cuisines: ["Pure veg", "North Indian", "Healthy"],
    veg: 1,
    cost2: 300,
    prep: 20,
    packing: 10,
    photo: "curry-spread",
    hours: ALWAYS,
    rated: [4.4, 287],
    about: "Pure vegetarian kitchen, no onion or garlic on request.",
    items: [
      [
        "Mixed Vegetable Curry with Rice",
        "Meals",
        149,
        "veg",
        "curry-spread",
        "Cauliflower, peas and carrot in cashew gravy",
        { best: 1, groups: [group("jain", "Prefer it without?", 0, 1, [["nog", "No onion or garlic", 0]])] }
      ],
      [
        "Paneer Rice Bowl",
        "Meals",
        169,
        "veg",
        "paneer-rice",
        "Spiced paneer over steamed rice",
        { best: 1 }
      ],
      [
        "Vegetable Pulao",
        "Meals",
        139,
        "veg",
        "veg-biryani",
        "Fragrant rice, vegetables and fried onion",
        {}
      ],
      [
        "Aloo Paratha Plate",
        "Breakfast",
        89,
        "veg",
        "aloo-paratha",
        "Two parathas, curd and pickle",
        { times: [[h(7), h(12)]], marks: ["jain"] }
      ],
      ["Rainbow Salad Bowl", "Healthy", 159, "veg", "salad", "Chickpeas, avocado, tomato and greens", {}],
      ["Roasted Tomato Soup", "Healthy", 89, "veg", "tomato-soup", "With pumpkin seeds", {}]
    ]
  },
  {
    id: "cha",
    name: "The Chai Room",
    was: "Cha Golpo",
    area: "Library Road",
    at: [0.0066, 0.0008],
    cuisines: ["Tea", "Snacks", "Cafe"],
    cost2: 160,
    prep: 10,
    packing: 5,
    photo: "kulhad-chai",
    hours: ALWAYS,
    rated: [4.5, 1120],
    about: "Tea in clay cups, and things to eat with it.",
    items: [
      [
        "Kulhad Chai (2 cups)",
        "Hot drinks",
        50,
        "veg",
        "kulhad-chai",
        "Ginger and cardamom milk tea",
        { best: 1 }
      ],
      ["Darjeeling Black Tea", "Hot drinks", 40, "veg", "black-tea", "Second flush, no milk", {}],
      ["Iced Coffee", "Cold drinks", 89, "veg", "iced-coffee", "Cold milk poured over strong coffee", {}],
      ["Fresh Orange Juice", "Cold drinks", 79, "veg", "orange-juice", "Nothing added", {}],
      [
        "Mini Samosa Platter",
        "Snacks",
        89,
        "veg",
        "samosa-platter",
        "Five small samosas with two chutneys",
        { best: 1 }
      ],
      ["Corn Cheese Sandwich", "Snacks", 79, "veg", "sandwich", "Grilled, cut in triangles", {}],
      ["Chocolate Brownie", "Snacks", 69, "veg", "brownie", "Dense and fudgy", { tags: "sweet dessert cake" }]
    ]
  },
  {
    id: "phuchka",
    name: "Chaat Corner",
    was: "Phuchka Phataphat",
    area: "School Road",
    at: [-0.0049, 0.0021],
    cuisines: ["Street food", "Chaat"],
    cost2: 120,
    prep: 8,
    packing: 5,
    photo: "phuchka",
    hours: allWeek([h(15), h(22)]),
    rated: [4.2, 463],
    about: "Tamarind water packed separately so every puri stays crisp.",
    items: [
      [
        "Pani Puri (8 pieces)",
        "Pani puri",
        40,
        "veg",
        "phuchka",
        "Potato filling, tamarind water packed apart",
        { was: "Phuchka (8 pieces)", best: 1, tags: "golgappa phuchka", groups: [spice] }
      ],
      [
        "Dahi Puri (6 pieces)",
        "Pani puri",
        60,
        "veg",
        "",
        "Filled with sweet curd and chutney",
        { was: "Doi Phuchka (6 pieces)" }
      ],
      [
        "Samosa Chaat",
        "Chaat",
        55,
        "veg",
        "samosa",
        "Crushed samosa, chickpeas, curd and chutney",
        { was: "Shingara Chaat" }
      ],
      ["Pav Bhaji", "Chaat", 89, "veg", "pav-bhaji", "With extra butter", {}]
    ]
  },
  {
    id: "cakebari",
    name: "The Cake Studio",
    was: "Cake Bari",
    area: "New Market",
    at: [-0.0095, -0.0019],
    cuisines: ["Cakes", "Desserts", "Ice cream"],
    cost2: 300,
    prep: 15,
    packing: 15,
    photo: "chocolate-cake",
    hours: ALWAYS,
    about: "Cakes baked in the morning, sundaes built to order.",
    items: [
      [
        "Chocolate Truffle Cake",
        "Cakes",
        449,
        "egg",
        "chocolate-cake",
        "Half kilo. Tell us the name to write on it",
        {
          best: 1,
          sizes: [size("half", "Half kg", 449), size("one", "1 kg", 849)],
          groups: [
            group("candle", "Extras", 0, 2, [
              ["candle", "Candles", 20],
              ["knife", "Cake knife", 10]
            ])
          ]
        }
      ],
      ["Fudge Brownie", "Desserts", 89, "egg", "brownie", "Warm, with chocolate drizzle", { best: 1 }],
      [
        "Brownie Sundae",
        "Ice cream",
        149,
        "egg",
        "sundae",
        "Vanilla, brownie and hot chocolate",
        { best: 1 }
      ],
      [
        "Ice Cream Cone (2 scoops)",
        "Ice cream",
        99,
        "veg",
        "ice-cream",
        "Vanilla, berry or mango",
        {
          groups: [
            group("flavour", "Choose a flavour", 1, 1, [
              ["vanilla", "Vanilla", 0],
              ["berry", "Berry", 0],
              ["mango", "Mango", 0]
            ])
          ]
        }
      ],
      ["Thick Chocolate Shake", "Drinks", 129, "veg", "chocolate-shake", "With whipped cream", {}]
    ]
  }
];

/** The samples' own version. Raise it with every rename, so databases that already hold samples catch up. */
export const SAMPLES = 3;
/** What a renamed sample was called before, by id: how an older database's rows are recognised. */
export function sampleNames() {
  const names = {};
  for (const m of MENU) {
    names[`r_${m.id}`] = m.was || m.name;
    m.items.forEach(([name, , , , , , x], i) => (names[`i_${m.id}_${i + 1}`] = x.was || name));
  }
  return names;
}
/** Rows for a new site. Ratings and order counts are made up like everything else here, and the apps say so. */
export function seedRows(now, { base = "/food/" } = {}) {
  const restaurants = [],
    items = [];
  MENU.forEach((m, i) => {
    const pic = p => (p ? `${base}${p}.webp` : "");
    restaurants.push({
      id: `r_${m.id}`,
      slug: m.id === "handi" ? "handi-mahal" : m.name.toLowerCase().replace(/[^a-z]+/g, "-"),
      name: m.name,
      phone: null,
      email: null,
      pass: "",
      status: "live",
      open: true,
      veg: !!m.veg,
      sample: true,
      lat: LAT + m.at[0],
      lng: LNG + m.at[1],
      stars: Math.round((m.rated?.[0] || 0) * (m.rated?.[1] || 0)),
      votes: m.rated?.[1] || 0,
      orders: 0,
      missed: 0,
      created: now - i * 1000,
      data: {
        area: m.area,
        address: `${m.area}, Panskura`,
        cuisines: m.cuisines,
        photo: pic(m.photo),
        about: m.about,
        cost2: m.cost2 * 100,
        hours: m.hours,
        prep: m.prep,
        packing: m.packing * 100,
        radiusKm: 8,
        fssai: "",
        gstin: "",
        cats: [...new Set(m.items.map(x => x[1]))]
      }
    });
    m.items.forEach(([name, cat, price, diet, photo, descr, x], j) =>
      items.push({
        id: `i_${m.id}_${j + 1}`,
        rid: `r_${m.id}`,
        cat,
        name,
        descr,
        price: price * 100,
        diet,
        photo: pic(photo),
        active: true,
        back_at: 0,
        best: !!x.best,
        pos: j,
        sold: x.best ? 160 + ((i * 53 + j * 91) % 340) : 10 + ((i * 29 + j * 47) % 110),
        data: {
          ...(x.sizes ? { sizes: x.sizes } : {}),
          ...(x.groups ? { groups: x.groups } : {}),
          ...(x.tags ? { tags: x.tags } : {}),
          ...(x.serves ? { serves: x.serves } : {}),
          ...(x.usual ? { was: x.usual * 100 } : {}),
          ...(x.marks ? { marks: x.marks } : {}),
          ...(x.times ? { times: x.times } : {})
        }
      })
    );
  });
  const coupons = [
    {
      id: "WELCOME100",
      rid: null,
      active: true,
      used: 0,
      created: now,
      data: {
        sample: true,
        title: "Welcome to Agamani",
        kind: "flat",
        value: 10000,
        min: 24900,
        first: true,
        perUser: 1
      }
    },
    {
      id: "YUM50",
      rid: null,
      active: true,
      used: 0,
      created: now - 1,
      data: {
        sample: true,
        title: "Half off your meal",
        kind: "pct",
        value: 50,
        max: 12500,
        min: 29900,
        perUser: 3
      }
    },
    {
      id: "HANDI20",
      rid: "r_handi",
      active: true,
      used: 0,
      created: now - 2,
      data: { sample: true, title: "Biryani for everyone", kind: "pct", value: 20, max: 10000, min: 34900 }
    },
    {
      id: "CHEESY75",
      rid: "r_cheesy",
      active: true,
      used: 0,
      created: now - 3,
      data: { sample: true, title: "Pizza night", kind: "flat", value: 7500, min: 39900 }
    },
    {
      id: "CHAIFREE",
      rid: "r_cha",
      active: true,
      used: 0,
      created: now - 4,
      data: { sample: true, title: "Tea travels free", kind: "freedel", value: 0, min: 14900 }
    }
  ];
  return { restaurants, items, coupons };
}
export const CRAVINGS = [
  ["Biryani", "chicken-biryani"],
  ["Pizza", "cheese-pizza"],
  ["Chicken", "butter-chicken"],
  ["Burger", "burger"],
  ["Rolls", "chicken-roll"],
  ["Thali", "brass-thali"],
  ["Paneer", "paneer-butter"],
  ["Momo", "steamed-momo"],
  ["Dosa", "masala-dosa"],
  ["Noodles", "chowmein"],
  ["Cake", "chocolate-cake"],
  ["Fried rice", "fried-rice"],
  ["Ice cream", "ice-cream"],
  ["Samosa", "samosa"],
  ["Pasta", "pasta"],
  ["Shakes", "chocolate-shake"],
  ["Coffee", "iced-coffee"]
];
