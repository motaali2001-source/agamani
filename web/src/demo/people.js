import { DAY, MIN, ist } from "../../../lib/core/util.js";
import { PAPERS, papersFor } from "../../../lib/core/papers.js";
import { newId, sha256 } from "../../../lib/core/crypto.js";
import { makeBill, priceLine, restaurantShare, riderPay } from "../../../lib/core/pricing.js";
import { DEFAULTS } from "../../../lib/core/settings.js";
import { COOKIE } from "../../../lib/app/base.js";
// People and a fortnight of practice orders, so charts and ratings aren't empty in the demo. None of it reaches a live site.

export const DEMO_TOKENS = {
  [COOKIE.resto]: "demo-resto",
  [COOKIE.rider]: "demo-rider",
  [COOKIE.admin]: "demo-admin"
};
export const ROBOT_RIDERS = ["d_1", "d_2", "d_3"];
export const ROBOT_CUSTOMER = { id: "u_robot", token: "demo-robot-customer" };

/** The same numbers every time: a small repeatable random source. */
function dice(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}
/** Invented names, so the owner's lists look the way they will with real people in them. */
const NAMES =
  "Ananya Maity,Subrata Jana,Rimi Samanta,Arindam Bera,Moumita Das,Sourav Pal,Tanushree Manna,Bikash Dolai,Piyali Ghorai,Amit Sasmal,Rakhi Adak,Joydeep Maji,Shreya Kar,Debasish Pradhan".split(
    ","
  );
const PLACES = ["Station Road", "Old Bazar", "Tamluk Road", "College Road", "Library Road", "Hospital More"];
const TAGS = {
  good: ["Tasty", "Hot and fresh", "Good portion", "Well packed", "Great value"],
  poor: ["Cold", "Too oily", "Small portion"]
};

export async function addPeople(db, now) {
  const rider = (id, name, lat, lng, vehicle) => ({
    id,
    name,
    phone: null,
    pass: "",
    status: "live",
    online: false,
    lat,
    lng,
    seen: now,
    idle: now,
    cash: 0,
    trips: 0,
    stars: 0,
    votes: 0,
    created: now - 60 * DAY,
    data: {
      vehicle,
      plate: "WB 33 A 0000",
      born: "1998-04-12",
      home: "Practice lane, Panskura",
      contact: "9000000001",
      contactName: "Practice Contact",
      safety: now - 59 * DAY,
      checkedAt: now - 58 * DAY,
      graceTill: 0
    }
  });
  for (const r of [
    rider("d_me", "Demo Rider", 22.3992, 87.7435, "Scooter"),
    rider("d_1", "Sona Practice", 22.4035, 87.7395, "Motorcycle"),
    rider("d_2", "Montu Practice", 22.3925, 87.7478, "Scooter"),
    rider("d_3", "Bapi Practice", 22.397, 87.752, "Electric scooter")
  ]) {
    await db.add("riders", r);
    await papersOf(db, r, "ok", now - 58 * DAY, now);
  }
  await waiting(db, now);
  await db.add("users", {
    id: ROBOT_CUSTOMER.id,
    phone: "9000000000",
    name: "Practice Customer",
    ref_code: "ROBOT1",
    created: now - 30 * DAY,
    data: { phoneOk: true }
  });
  await db.add("addresses", {
    id: "a_robot",
    uid: ROBOT_CUSTOMER.id,
    label: "Home",
    line: "Practice house 7",
    area: "Library Road, Panskura",
    landmark: "Beside the reading room",
    lat: 22.4021,
    lng: 87.7441,
    created: now,
    used: now
  });
  const session = async (token, kind, who) =>
    db.add("sessions", {
      id: await sha256(token),
      kind,
      who,
      created: now,
      expires: now + 3650 * DAY,
      label: "demo"
    });
  await session("demo-resto", "resto", "r_handi");
  await session("demo-rider", "rider", "d_me");
  await session("demo-admin", "admin", "admin");
  await session(ROBOT_CUSTOMER.token, "user", ROBOT_CUSTOMER.id);
  await pastOrders(db, now);
}
/** A picture that is plainly not a real paper. */
const drawing = (title, name) =>
  btoa(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 380"><rect width="600" height="380" fill="#e9eef7"/><rect x="34" y="96" width="140" height="180" rx="10" fill="#c3cde0"/><circle cx="104" cy="160" r="34" fill="#8b98b3"/><path d="M48 270c6-50 106-50 112 0z" fill="#8b98b3"/><g font-family="sans-serif" fill="#1b1b1f"><text x="34" y="58" font-size="30" font-weight="700">PRACTICE</text><text x="206" y="130" font-size="25">${title}</text><text x="206" y="172" font-size="25" font-weight="700">${name}</text></g></svg>`
  );
const NUMBER = { id: "4F2K", licence: "WB33 2020 0012345", rc: "WB 33 A 0000" };
/** Every paper a rider needs, with a drawing for each side. */
async function papersOf(db, r, state, at, now) {
  for (const [i, kind] of papersFor(r.data.vehicle).entries()) {
    const files = {};
    for (const [side] of PAPERS[kind].sides) {
      files[side] = `v_${r.id}_${kind}_${side}`;
      await db.add("vault", {
        id: files[side],
        party: "rider",
        who: r.id,
        kind,
        type: "image/svg+xml",
        body: drawing(PAPERS[kind].title.replace(/&|<|>/g, ""), r.name),
        created: at
      });
    }
    await db.add("papers", {
      id: `p_${r.id}_${kind}`,
      party: "rider",
      who: r.id,
      kind,
      state,
      number: NUMBER[kind] || "",
      expires: PAPERS[kind].expires ? now + (300 + i * 90) * DAY : 0,
      by: state === "ok" ? "Owner" : "",
      checked: state === "ok" ? at : 0,
      created: at + i,
      data: { files, ...(kind === "id" ? { type: "Voter ID" } : {}) }
    });
  }
}
/** One rider and one restaurant still to be approved, so the owner's panel has something to decide. */
async function waiting(db, now) {
  const r = {
    id: "d_new",
    name: "Rohit Practice",
    phone: "9000000050",
    pass: "",
    status: "applied",
    created: now - 5 * 60 * MIN,
    data: {
      vehicle: "Motorcycle",
      plate: "WB 34 B 1122",
      born: "2001-09-03",
      home: "Practice road 4, Panskura",
      contact: "9000000051",
      contactName: "Practice Brother",
      safety: now - 4 * 60 * MIN
    }
  };
  await db.add("riders", r);
  await papersOf(db, r, "checking", now - 3 * 60 * MIN, now);
  await db.add("restaurants", {
    id: "r_new",
    slug: "practice-kitchen",
    name: "Practice Kitchen",
    phone: "9000000060",
    pass: "",
    status: "applied",
    open: false,
    veg: false,
    lat: 22.3952,
    lng: 87.7461,
    created: now - 26 * 60 * MIN,
    data: {
      owner: "Practice Owner",
      area: "School Ground, Panskura",
      address: "Practice lane 2, School Ground",
      cuisines: ["Rolls", "Chinese"],
      hours: Array(7).fill([[660, 1320]]),
      fssai: "10020042000000",
      prep: 20,
      cats: []
    }
  });
  await db.add("vault", {
    id: "v_new_fssai",
    party: "resto",
    who: "r_new",
    kind: "fssai",
    type: "image/svg+xml",
    body: drawing("FSSAI certificate", "Practice Kitchen"),
    created: now - 25 * 60 * MIN
  });
  await db.add("papers", {
    id: "p_new_fssai",
    party: "resto",
    who: "r_new",
    kind: "fssai",
    state: "checking",
    number: "10020042000000",
    expires: now + 400 * DAY,
    created: now - 25 * 60 * MIN,
    data: { files: { front: "v_new_fssai" } }
  });
  await db.add("banners", {
    id: "b_1",
    active: true,
    pos: 0,
    created: now,
    data: {
      title: "Weekend biryani",
      text: "From three kitchens near you",
      cta: "See them",
      link: "/on/Biryani",
      photo: "/food/tall/mutton-biryani.webp",
      tone: "red",
      starts: 0,
      ends: 0
    }
  });
  await db.add("blasts", {
    id: "n_1",
    party: "user",
    who: "Owner",
    created: now - 2 * DAY,
    data: {
      title: "New kitchens this week",
      body: "Two new places now deliver to you.",
      url: "/",
      phones: 0,
      day: ist(now).date
    }
  });
  await db.add("tickets", {
    id: "t_1",
    kind: "resto",
    who: "r_handi",
    topic: "A payout",
    status: "open",
    created: now - 90 * MIN,
    updated: now - 90 * MIN,
    data: {
      name: "Handi Mahal",
      code: "",
      talk: [{ by: "them", text: "When does this week's payout come?", at: now - 90 * MIN }]
    }
  });
}
async function pastOrders(db, now) {
  const roll = dice(20261226),
    pick = list => list[Math.floor(roll() * list.length)],
    people = NAMES.map((name, i) => ({ id: `u_${i}`, name, area: PLACES[i % PLACES.length], orders: 0 })),
    crew = new Map(ROBOT_RIDERS.map(id => [id, { trips: 0, stars: 0, votes: 0 }])),
    shops = await db.all("restaurants", { status: "live" }),
    items = await db.all("items", {});
  const rows = { orders: [], reviews: [], ledger: [] },
    sold = new Map(),
    stars = new Map();
  for (let i = 0; i < 260; i++) {
    const rest = pick(shops),
      menu = items.filter(x => x.rid === rest.id && !(x.data.groups || []).some(g => g.min)),
      at = now - Math.floor(roll() * roll() * 14 * DAY) - 3 * 60 * MIN - Math.floor(roll() * 120) * MIN;
    const lines = Array.from({ length: 1 + Math.floor(roll() * 2.6) }, () =>
      priceLine(pick(menu.length ? menu : items.filter(x => x.rid === rest.id)), {
        qty: 1 + Math.floor(roll() * 2)
      })
    );
    const road = 0.6 + roll() * 3,
      bill = makeBill({ lines, rest, settings: DEFAULTS, roadKm: road, now: at }),
      id = `past_${i}`,
      cook = 9 + Math.floor(roll() * 16),
      ride = 8 + Math.floor(roll() * 14),
      did = pick(ROBOT_RIDERS),
      who = pick(people),
      code = `AG${(10000 + i * 37).toString(36).toUpperCase()}`,
      pay = roll() < 0.62 ? "online" : "cod";
    rows.orders.push({
      id,
      code,
      idem: id,
      uid: who.id,
      rid: rest.id,
      did,
      status: "delivered",
      stage: "done",
      pay,
      paid: true,
      total: bill.total,
      sample: true,
      prep_min: cook,
      lat: 22.4021,
      lng: 87.7441,
      created: at,
      placed_at: at,
      accepted_at: at + MIN,
      ready_at: at + (cook + 1) * MIN,
      picked_at: at + (cook + 3) * MIN,
      done_at: at + (cook + 3 + ride) * MIN,
      updated: at,
      data: {
        rest: {
          name: rest.name,
          area: rest.data.area,
          slug: rest.slug,
          photo: rest.data.photo,
          fssai: "",
          gstin: ""
        },
        lines,
        bill,
        road,
        promise: { lo: 30, hi: 35, mid: 32, text: "30–35 min" },
        addr: { label: "Home", line: "", area: who.area, landmark: "", note: "", name: who.name, phone: "" },
        customer: who.name,
        kitchen: "",
        cutlery: false,
        leave: false,
        pin: "0000",
        pickup: "0000",
        share: newId(),
        commission: 15,
        log: []
      }
    });
    who.orders++;
    crew.get(did).trips++;
    const share = restaurantShare(bill, 15, DEFAULTS);
    rows.ledger.push({
      id: `pl_${i}`,
      party: "resto",
      who: rest.id,
      kind: "order",
      amount: share.net,
      oid: id,
      created: at + 40 * MIN,
      data: { ...share, code, sample: true }
    });
    const trip = riderPay(DEFAULTS, { roadKm: road });
    rows.ledger.push({
      id: `pt_${i}`,
      party: "rider",
      who: did,
      kind: "trip",
      amount: trip.total,
      oid: id,
      created: at + 40 * MIN,
      data: { ...trip, km: Math.round(road * 10) / 10, code, sample: true }
    });
    for (const l of lines) sold.set(l.id, (sold.get(l.id) || 0) + l.qty);
    if (roll() < 0.6) {
      const food = roll() < 0.62 ? 5 : roll() < 0.7 ? 4 : 3,
        ride = roll() < 0.8 ? 5 : 4,
        s = stars.get(rest.id) || [0, 0];
      stars.set(rest.id, [s[0] + food, s[1] + 1]);
      crew.get(did).stars += ride;
      crew.get(did).votes++;
      rows.reviews.push({
        id: `pr_${i}`,
        oid: id,
        rid: rest.id,
        did,
        uid: who.id,
        food,
        ride,
        body: "",
        created: at + 60 * MIN,
        data: {
          name: who.name.split(" ")[0],
          tags: [pick(food > 3 ? TAGS.good : TAGS.poor)],
          code,
          sample: true
        }
      });
    }
  }
  for (const [table, list] of Object.entries(rows)) await db.addAll(table, list);
  for (const [i, p] of people.entries())
    await db.add("users", {
      id: p.id,
      phone: `90000000${10 + i}`,
      name: p.name,
      orders: p.orders,
      ref_code: `DEMO${10 + i}`,
      created: now - (15 + i * 2) * DAY,
      seen: now - i * 7 * 60 * MIN,
      data: { phoneOk: true }
    });
  for (const [id, numbers] of crew) await db.inc("riders", id, numbers);
  for (const [id, n] of sold) await db.inc("items", id, { sold: n });
  for (const r of shops) {
    const s = stars.get(r.id) || [0, 0];
    await db.set("restaurants", r.id, {
      stars: s[0],
      votes: s[1],
      orders: rows.orders.filter(o => o.rid === r.id).length
    });
  }
}
