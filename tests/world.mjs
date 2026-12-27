// A small world for tests: the real router and rules, a store, a clock we can move, and fakes for email, SMS, push and Razorpay.
import crypto from "node:crypto";
import { memoryStore } from "../lib/store/memory.js";
import { TABLES } from "../lib/store/schema.js";
import { handle, runAfter } from "../lib/app/router.js";
import { ensureStart } from "../lib/app/samples.js";
import { forgetSettings } from "../lib/app/base.js";
import { dropCatalog } from "../lib/app/catalog.js";

export const MIN = 60e3,
  HOUR = 36e5,
  DAY = 864e5;
export const NOON = Date.parse("2026-12-26T07:00:00Z"); // 12:30 pm in India, a Saturday
export const HOME = { lat: 22.399, lng: 87.746 };
/** The smallest real picture there is. */
export const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

export function fakeRazorpay() {
  const orders = {},
    payments = {},
    refunds = [];
  let n = 1;
  return {
    ready: true,
    test: false,
    hook: true,
    qr: true,
    keyId: "rzp_fake",
    orders,
    payments,
    refunds,
    failRefunds: false,
    createOrder: async ({ amount, receipt }) =>
      (orders[`order_${n}`] = { id: `order_${n++}`, amount, receipt }),
    pay(orderId, { amount } = {}) {
      const id = `pay_${n++}`;
      payments[id] = {
        id,
        order_id: orderId,
        amount: amount ?? orders[orderId].amount,
        status: "captured",
        method: "upi"
      };
      return { order: orderId, payment: id, signature: sign(`${orderId}|${id}`) };
    },
    payment: async id => payments[id] || null,
    orderPayment: async id => ({
      payment: Object.values(payments).find(p => p.order_id === id) || null,
      busy: false
    }),
    signatureOk: async (o, p, s) => s === sign(`${o}|${p}`),
    webhookOk: async (raw, s) => s === sign(raw),
    async refund(pid, amount, note) {
      if (this.failRefunds) throw new Error("Insufficient balance");
      refunds.push({ pid, amount, ...note });
      return { id: `rfnd_${n++}`, status: "processed" };
    },
    createQr: async ({ amount }) => ({ id: `qr_${n++}`, image_url: "https://example.test/qr.png", amount }),
    paidQr: null,
    qrPayment: async function (id) {
      return this.paidQr === id ? { id: `pay_${n++}`, amount: 1, status: "captured" } : null;
    }
  };
}
export const sign = text => crypto.createHmac("sha256", "secret").update(text).digest("hex");

/** A fresh store: in memory, or an emptied Postgres when WORLD_DB points at a throwaway database. */
async function freshStore() {
  if (!process.env.WORLD_DB) return memoryStore();
  const { postgresStore } = await import("../lib/store/postgres.js");
  const db = await postgresStore(process.env.WORLD_DB);
  for (const t of Object.keys(TABLES)) await db.del(t, t === "settings" ? { id: { not: "schema" } } : {});
  return db;
}
export async function world({ db = null, now = NOON, preview = true } = {}) {
  db ||= await freshStore();
  const w = { db, now, told: [], codes: {}, dropped: [], rzp: fakeRazorpay() };
  w.io = {
    rzp: w.rzp,
    pushKey: async () => "key",
    push: async () => "sent",
    photos: { save: async () => "", drop: async urls => w.dropped.push(...urls), clear: async () => {} },
    onTell: (kind, who, msg) => w.told.push({ kind, who, ...msg }),
    mail: {
      ready: true,
      sendCode: async (to, code) => {
        w.codes[to] = code;
      }
    },
    sms: {
      ready: true,
      sendCode: async (to, code) => {
        w.codes[to] = code;
      }
    },
    geo: {
      find: async () => [],
      warm: async () => {},
      name: async () => ({ label: "Station Road", area: "Panskura", full: "" })
    }
  };
  forgetSettings(db);
  dropCatalog(db);
  await ensureStart(db, now);
  w.go = ms => {
    w.now += ms;
    forgetSettings(db);
    dropCatalog(db);
  };
  w.client = (ip = "1.1.1." + Math.floor(Math.random() * 1e6)) => {
    const jar = {};
    const call =
      method =>
      async (path, body, { headers = {}, raw } = {}) => {
        const [p, q] = path.split("?");
        const r = await handle({
          db,
          io: w.io,
          env: { adminPassword: "correct horse", showCodes: false },
          now: w.now,
          req: {
            method,
            path: p,
            query: Object.fromEntries(new URLSearchParams(q || "")),
            body,
            raw,
            headers,
            cookies: jar,
            ip,
            ua: "test",
            host: "test"
          }
        });
        for (const k of r.cookies) k.value ? (jar[k.name] = k.value) : delete jar[k.name];
        await runAfter(r.after);
        return { ...(r.body || {}), status: r.status, file: r.file, go: r.go };
      };
    const me = { jar, get: call("GET"), post: call("POST"), del: call("DELETE") };
    /** Fails the test with the server's own words when a call that should work doesn't. */
    me.ok = async (method, path, body, opts) => {
      const r = await me[method](path, body, opts);
      if (r.status !== 200) throw new Error(`${method} ${path}: ${r.status} ${r.error}`);
      return r;
    };
    return me;
  };
  w.customer = async (
    name = "Ravi Das",
    phone = "98300" + String(Math.floor(Math.random() * 1e5)).padStart(5, "0"),
    spot = HOME,
    ref = ""
  ) => {
    const me = w.client();
    await me.ok("post", "/auth/code", { kind: "user", to: phone });
    await me.ok("post", "/auth/check", { kind: "user", to: phone, code: w.codes[phone], ref });
    await me.ok("post", "/me", { name });
    me.address = (
      await me.ok("post", "/addresses", {
        ...spot,
        line: "12, Lake Lane",
        area: "Station Road",
        landmark: "Near the pond"
      })
    ).address.id;
    me.id = (await me.ok("get", "/boot")).user.id;
    me.spot = spot;
    let n = 0;
    me.cart = (rid, lines, extra = {}) => ({
      rid,
      lines,
      spot,
      address: me.address,
      pay: "cod",
      key: `cart-key-${n}`,
      ...extra
    });
    /** Prices the cart, then orders at exactly that price, the way the app does. */
    me.order = async (rid, lines, extra = {}) => {
      n++;
      const cart = me.cart(rid, lines, extra),
        q = await me.ok("post", "/quote", cart);
      return me.post("/orders", { ...cart, expect: q.bill.total });
    };
    me.see = async id => (await me.ok("get", `/orders/${id}`)).order;
    return me;
  };
  w.admin = async () => {
    const me = w.client();
    await me.ok("post", "/auth/admin", { password: "correct horse" });
    return me;
  };
  w.shop = async (admin, name = "Real Kitchen", at = { lat: 22.4, lng: 87.745 }) => {
    const phone = "97000" + String(Math.floor(Math.random() * 1e5)).padStart(5, "0"),
      r = await admin.ok("post", "/admin/shops", {
        name,
        phone,
        ...at,
        fssai: "12345678901234",
        area: "Station Road",
        address: "1 Station Road"
      });
    const me = w.client();
    await me.ok("post", "/auth/password", { kind: "resto", phone, password: r.password });
    me.id = r.shop.id;
    me.dish = async (n, price, more = {}) =>
      (await me.ok("post", "/shop/items", { name: n, cat: "Mains", price, diet: "veg", ...more })).item.id;
    return me;
  };
  w.rider = async (admin, name = "Sona Roy", at = { lat: 22.401, lng: 87.7455 }) => {
    const phone = "96000" + String(Math.floor(Math.random() * 1e5)).padStart(5, "0"),
      r = await admin.ok("post", "/admin/riders", { name, phone, checked: true }); // papers seen in person
    const me = w.client();
    await me.ok("post", "/auth/password", { kind: "rider", phone, password: r.password });
    me.id = r.rider.id;
    me.at = spot => me.ok("post", "/ride/spot", { ...spot, acc: 10 });
    await me.ok("post", "/ride/duty-photo", { data: PIXEL });
    await me.ok("post", "/ride/online", { on: true, ...at });
    return me;
  };
  if (!preview) await db.set("settings", "main", { data: { preview: false } });
  return w;
}

/** An owner, a kitchen with two dishes and a customer: where most stories start. */
export async function market(opts = {}) {
  const w = await world(opts),
    admin = await w.admin(),
    shop = await w.shop(admin),
    ravi = await w.customer();
  const dish = await shop.dish("Kosha Mangsho", 28900, { diet: "nonveg" }),
    rice = await shop.dish("Rice", 4000);
  return { w, admin, shop, ravi, dish, rice };
}
/** Takes a placed order all the way to the customer's door. */
export async function carry({ w, shop, rider, id }) {
  await shop.ok("post", `/shop/orders/${id}/accept`, { prep: 10 });
  const ask =
    (await rider.ok("get", "/ride/live")).asks[0] ||
    (w.go(4000), (await rider.ok("get", "/ride/live")).asks[0]);
  await rider.ok("post", `/ride/asks/${ask.id}/take`);
  await shop.ok("post", `/shop/orders/${id}/ready`);
  await rider.ok("post", `/ride/orders/${id}/at-shop`, { sure: true });
  const row = await w.db.get("orders", id);
  await rider.ok("post", `/ride/orders/${id}/pick`, { code: row.data.pickup });
  await rider.ok("post", `/ride/orders/${id}/at-door`, { sure: true });
  return row;
}
/** Closes the database when the tests ran on a real one, so the process can end. */
export async function closeWorld() {
  if (process.env.WORLD_DB)
    await (await (await import("../lib/store/postgres.js")).postgresStore(process.env.WORLD_DB)).end();
}
