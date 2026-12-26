// One description of the data, used by the Postgres store (which creates the tables) and the in-memory store (tests and the demo).
// Types: text, int, big (whole numbers, also times in epoch ms), num, bool, json. A trailing ? allows null.
export const TABLES = {
  settings: { id: "text", data: "json" },
  users: {
    id: "text",
    phone: "text?",
    email: "text?",
    name: "text",
    veg: "bool",
    credit: "int",
    plus_until: "big",
    ref_code: "text",
    ref_by: "text?",
    orders: "int",
    blocked: "bool",
    gone: "bool",
    created: "big",
    seen: "big",
    data: "json"
  },
  // sub is the person inside a shared account: a restaurant's staff member, or "admin" when support has opened its app.
  sessions: {
    id: "text",
    kind: "text",
    who: "text",
    sub: "text",
    created: "big",
    expires: "big",
    label: "text"
  },
  codes: {
    id: "text",
    dest: "text",
    kind: "text",
    hash: "text",
    tries: "int",
    used: "bool",
    created: "big",
    expires: "big"
  },
  limits: { id: "text", n: "int", reset: "big" },
  addresses: {
    id: "text",
    uid: "text",
    label: "text",
    line: "text",
    area: "text",
    landmark: "text",
    name: "text",
    phone: "text",
    note: "text",
    lat: "num",
    lng: "num",
    created: "big",
    used: "big"
  },
  restaurants: {
    id: "text",
    slug: "text",
    name: "text",
    phone: "text?",
    email: "text?",
    pass: "text",
    status: "text",
    open: "bool",
    veg: "bool",
    sample: "bool",
    lat: "num",
    lng: "num",
    stars: "int",
    votes: "int",
    orders: "int",
    missed: "int",
    created: "big",
    data: "json"
  },
  items: {
    id: "text",
    rid: "text",
    cat: "text",
    name: "text",
    descr: "text",
    price: "int",
    diet: "text",
    photo: "text",
    active: "bool",
    back_at: "big",
    best: "bool",
    pos: "int",
    sold: "int",
    data: "json"
  },
  riders: {
    id: "text",
    name: "text",
    phone: "text?",
    email: "text?",
    pass: "text",
    status: "text",
    online: "bool",
    lat: "num?",
    lng: "num?",
    seen: "big",
    idle: "big",
    cash: "int",
    trips: "int",
    stars: "int",
    votes: "int",
    created: "big",
    data: "json"
  },
  orders: {
    id: "text",
    code: "text",
    idem: "text",
    uid: "text",
    rid: "text",
    did: "text?",
    status: "text",
    stage: "text",
    pay: "text",
    paid: "bool",
    total: "int",
    sample: "bool",
    prep_min: "int",
    lat: "num",
    lng: "num",
    created: "big",
    placed_at: "big",
    sched_at: "big",
    accepted_at: "big",
    ready_at: "big",
    picked_at: "big",
    done_at: "big",
    cancelled_at: "big",
    updated: "big",
    data: "json"
  },
  asks: {
    id: "text",
    oid: "text",
    did: "text",
    state: "text",
    pay: "int",
    away: "num",
    created: "big",
    expires: "big"
  },
  payments: {
    id: "text",
    kind: "text",
    ref: "text",
    uid: "text",
    amount: "int",
    status: "text",
    rzp_order: "text?",
    rzp_payment: "text?",
    created: "big",
    updated: "big",
    data: "json"
  },
  ledger: {
    id: "text",
    party: "text",
    who: "text",
    kind: "text",
    amount: "int",
    oid: "text?",
    batch: "text?",
    created: "big",
    data: "json"
  },
  payouts: {
    id: "text",
    party: "text",
    who: "text",
    amount: "int",
    status: "text",
    ref: "text",
    created: "big",
    paid_at: "big",
    data: "json"
  },
  coupons: { id: "text", rid: "text?", active: "bool", used: "int", created: "big", data: "json" },
  coupon_uses: { id: "text", coupon: "text", uid: "text", oid: "text", created: "big" },
  reviews: {
    id: "text",
    oid: "text",
    rid: "text",
    did: "text?",
    uid: "text",
    food: "int",
    ride: "int",
    body: "text",
    reply: "text",
    hidden: "bool",
    created: "big",
    data: "json"
  },
  // dest is who a message is for. Older rows have none and were between the customer and the rider.
  messages: { id: "text", oid: "text", sender: "text", dest: "text", body: "text", created: "big" },
  tickets: {
    id: "text",
    kind: "text",
    who: "text",
    oid: "text?",
    topic: "text",
    status: "text",
    created: "big",
    updated: "big",
    data: "json"
  },
  favs: { id: "text", uid: "text", rid: "text", created: "big" },
  pushes: { id: "text", kind: "text", who: "text", created: "big", data: "json" },
  photos: { id: "text", kind: "text", who: "text", type: "text", body: "text", created: "big" },
  audit: { id: "text", who: "text", what: "text", ref: "text", created: "big", data: "json" },
  // The owner's own people, each with the parts of the panel they may open.
  team: {
    id: "text",
    name: "text",
    email: "text",
    pass: "text",
    role: "text",
    active: "bool",
    created: "big",
    seen: "big",
    data: "json"
  },
  // People who work at a restaurant and sign in with their own number.
  staff: {
    id: "text",
    rid: "text",
    name: "text",
    phone: "text",
    pass: "text",
    role: "text",
    active: "bool",
    created: "big",
    seen: "big",
    data: "json"
  },
  // One row for every paper someone sends to be checked, and for each photo taken before a day's work. The pictures are in vault.
  papers: {
    id: "text",
    party: "text",
    who: "text",
    kind: "text",
    state: "text",
    number: "text",
    expires: "big",
    note: "text",
    by: "text",
    created: "big",
    checked: "big",
    data: "json"
  },
  // Pictures of papers. Unlike photos, these are only ever shown to their owner and to the people who check them.
  vault: { id: "text", party: "text", who: "text", kind: "text", type: "text", body: "text", created: "big" },
  banners: { id: "text", active: "bool", pos: "int", created: "big", data: "json" },
  blasts: { id: "text", party: "text", who: "text", created: "big", data: "json" }
};
export const UNIQUE = {
  users: ["phone", "email", "ref_code"],
  restaurants: ["slug", "phone", "email"],
  riders: ["phone", "email"],
  orders: ["code", "idem"],
  payments: ["rzp_payment"],
  reviews: ["oid"],
  team: ["email"],
  staff: ["phone"]
};
export const INDEXES = {
  sessions: ["kind, who"],
  codes: ["dest, created desc"],
  addresses: ["uid, used desc"],
  items: ["rid, pos"],
  orders: [
    "uid, created desc",
    "rid, status, created desc",
    "did, status",
    "status, updated",
    "created desc"
  ],
  asks: ["oid", "did, state"],
  payments: ["ref", "rzp_order"],
  ledger: ["party, who, created desc", "batch"],
  payouts: ["party, who, created desc"],
  coupon_uses: ["coupon, uid"],
  reviews: ["rid, created desc", "uid"],
  messages: ["oid, created"],
  tickets: ["status, updated desc", "kind, who"],
  favs: ["uid"],
  pushes: ["kind, who"],
  audit: ["created desc", "ref, created desc"],
  staff: ["rid"],
  papers: ["party, who, created desc", "state, party"],
  vault: ["party, who"],
  blasts: ["party, created desc"]
};
const ZERO = { text: "", int: 0, big: 0, num: 0, bool: false, json: null };
export function fill(table, row) {
  const cols = TABLES[table],
    out = {};
  for (const k of Object.keys(row)) if (!cols[k]) throw new Error(`${table} has no column ${k}`);
  for (const [k, t] of Object.entries(cols)) {
    const v = row[k];
    out[k] = v !== undefined && v !== null ? v : t.endsWith("?") ? null : t === "json" ? {} : ZERO[t];
  }
  return out;
}
