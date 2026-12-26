import { handle, runAfter } from "../../../lib/app/router.js";
import { memoryStore } from "../../../lib/store/memory.js";
import { ensureStart } from "../../../lib/app/samples.js";
import { COOKIE } from "../../../lib/app/base.js";
import { newId } from "../../../lib/core/crypto.js";
import { DEFAULTS } from "../../../lib/core/settings.js";
import { km } from "../../../lib/core/util.js";
import { addPeople, DEMO_TOKENS } from "./people.js";
import { robots } from "./robots.js";
// The whole server, running inside the browser. It is the same router and the same rules as the live site, with the data kept
// in this browser's storage, so the apps can be tried before a database is connected. All open tabs share one world.

const DATA = "ag-demo-data-4", // raise the number when the stored shape changes, so old demos start fresh
  STAMP = "ag-demo-stamp",
  JAR = "ag-demo-jar";
const read = (key, other = null) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? other;
  } catch {
    return other;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn("demo storage is full", e.name);
  }
};

let store = null,
  stamp = "",
  dirty = false;
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("agamani-demo");
/** One tab at a time. Browsers without Web Locks just take turns inside the tab. */
let turn = Promise.resolve();
const alone = job =>
  navigator.locks ? navigator.locks.request("agamani-demo", job) : (turn = turn.then(job, job));

async function pull() {
  const now = localStorage.getItem(STAMP) || "";
  if (store && now === stamp) return;
  const data = read(DATA);
  store = memoryStore(data, t => {
    if (t !== "limits") dirty = true;
  });
  stamp = now;
  if (!data) {
    await ensureStart(store, Date.now());
    await addPeople(store, Date.now());
    keep();
  }
}
function keep() {
  write(DATA, store.dump());
  stamp = newId();
  localStorage.setItem(STAMP, stamp);
  dirty = false;
}
/** The demo is set in one town. Someone trying it from elsewhere is placed in the middle of it. */
const inTown = p => {
  const { city } = DEFAULTS;
  return km(p, city) <= city.radiusKm
    ? p
    : { lat: city.lat + 0.002, lng: city.lng + 0.001, acc: 20, moved: true };
};

/* ---------- stand-ins for the outside world ---------- */
const payments = new Map();
const AREAS = [
  ["Station Road", 22.4009, 87.7386],
  ["Old Bazar", 22.3939, 87.741],
  ["Tamluk Road", 22.3892, 87.7535],
  ["College Road", 22.4058, 87.7496],
  ["Library Road", 22.4033, 87.7455],
  ["Hospital More", 22.4085, 87.7355],
  ["New Market", 22.3872, 87.7428],
  ["School Ground", 22.3918, 87.7468],
  ["Level Crossing", 22.3978, 87.7474],
  ["Bus Stand", 22.3992, 87.7435]
].map(([label, lat, lng]) => ({
  label,
  area: "Panskura",
  full: `${label}, Panskura, West Bengal`,
  lat,
  lng
}));
const io = {
  mail: { ready: false },
  sms: { ready: false },
  push: async () => "sent",
  pushKey: async () => "",
  photos: {
    save: async ({ type, base64 }) => `data:${type};base64,${base64}`,
    drop: async () => {},
    clear: async () => {}
  },
  geo: {
    find: async q => AREAS.filter(a => a.full.toLowerCase().includes(q.toLowerCase())),
    name: async p => {
      const a = [...AREAS].sort((x, y) => km(p, x) - km(p, y))[0];
      return { label: a.label, area: a.area, full: a.full };
    }
  },
  rzp: {
    ready: true,
    test: true,
    hook: true,
    qr: true,
    keyId: "demo",
    createOrder: async ({ amount }) => {
      const id = `order_${newId()}`;
      payments.set(id, { amount });
      return { id };
    },
    payment: async id => [...payments.values()].find(p => p.id === id),
    orderPayment: async id => ({ payment: payments.get(id)?.id ? payments.get(id) : null, busy: false }),
    signatureOk: async () => true,
    webhookOk: async () => false,
    refund: async () => ({ id: `rfnd_${newId()}`, status: "processed" }),
    createQr: async () => ({ id: `qr_${newId()}`, image_url: "/icons/demo-qr.svg" }),
    qrPayment: async () => ({ id: `pay_${newId()}`, amount: 0 })
  },
  onTell(kind, who, msg) {
    const event = { kind, who, ...msg };
    hear(event);
    channel?.postMessage(event);
  }
};
const hear = event => {
  window.dispatchEvent(new CustomEvent("agamani:tell", { detail: event }));
  window.dispatchEvent(new Event("agamani:poke"));
};
if (channel) channel.onmessage = e => hear(e.data);

/** Runs one request exactly as the server would. `as` lets the robots act for someone without disturbing who is signed in here. */
export async function request(method, path, body, as = null) {
  const [p, q] = path.split("?"),
    jar = as ? { [COOKIE[as.kind]]: as.token } : { ...DEMO_TOKENS, ...read(JAR, {}) };
  const out = await handle({
    db: store,
    io,
    env: { adminPassword: "", showCodes: true, demo: true },
    now: Date.now(),
    req: {
      method,
      path: p,
      query: Object.fromEntries(new URLSearchParams(q || "")),
      body: structuredClone(body || {}),
      cookies: jar,
      ip: "demo",
      ua: "demo",
      host: location.host,
      headers: {}
    }
  });
  if (!as && out.cookies.length) {
    const next = read(JAR, {});
    for (const k of out.cookies) next[k.name] = k.value;
    write(JAR, next);
  }
  await runAfter(out.after);
  return { status: out.status, data: structuredClone(out.body), file: out.file };
}
async function call(method, path, body) {
  return alone(async () => {
    await pull();
    if (path === "/shop/boot") await followOrders();
    if (path.startsWith("/shop/")) localStorage.setItem("ag-hands-resto", String(Date.now()));
    const r = await request(method, path, body);
    if (dirty) keep();
    return r;
  });
}
/** The restaurant app opens as the kitchen that has something to cook. */
async function followOrders() {
  const row = await store.one("sessions", { kind: "resto" }),
    picked = localStorage.getItem("ag-demo-shop"),
    live = await store.one("orders", { status: ["placed", "preparing", "ready"] }, { order: "created desc" });
  const who = picked || live?.rid;
  if (row && who && row.who !== who) {
    await store.set("sessions", row.id, { who });
    dirty = true;
  }
}

/** A practice payment window, clearly marked. No card details, no real money. */
function pay({ order, amount, name }) {
  return new Promise(done => {
    const box = document.createElement("dialog");
    box.className = "demo-pay";
    box.innerHTML = `<form method="dialog"><h2>Practice payment</h2><p>This is where Razorpay opens on the live site. No real money moves here.</p><strong></strong><button value="pay" class="btn btn-main btn-wide">Pay</button><button value="" class="btn btn-quiet btn-wide">Close without paying</button></form>`;
    box.querySelector("strong").textContent = `₹${(amount / 100).toLocaleString("en-IN")} to ${name}`;
    box.addEventListener("close", () => {
      box.remove();
      if (box.returnValue !== "pay") return done(null);
      const id = `pay_${newId()}`;
      payments.set(order, { id, order_id: order, amount, status: "captured", method: "upi" });
      done({ order, payment: id, signature: "demo" });
    });
    document.body.append(box);
    box.showModal();
  });
}

export async function startDemo() {
  await alone(pull);
  const crew = robots({
    run: job =>
      alone(async () => {
        await pull();
        await job(store);
        if (dirty) keep();
      }),
    request
  });
  return {
    call,
    pay,
    crew,
    inTown,
    shops: () =>
      alone(async () => {
        await pull();
        return (await store.all("restaurants", { status: "live" })).map(r => ({ id: r.id, name: r.name }));
      }),
    pickShop: id => {
      if (id) localStorage.setItem("ag-demo-shop", id);
      else localStorage.removeItem("ag-demo-shop");
    },
    reset: () => {
      for (const k of Object.keys(localStorage)) if (k.startsWith("ag-")) localStorage.removeItem(k);
      location.href = "/";
    }
  };
}
