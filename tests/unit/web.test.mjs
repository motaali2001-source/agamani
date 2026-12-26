import http from "node:http";
import crypto from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
// The web layer as Vercel runs it: real requests in, real answers out, with a stand-in for Razorpay's own server.

const KEY = "rzp_test_key",
  SECRET = "key-secret",
  HOOK = "hook-secret",
  hmac = (text, key) => crypto.createHmac("sha256", key).update(text).digest("hex");
const paid = new Map(),
  refunds = [];
const razorpay = http.createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const answer = (status, value) =>
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
  if (req.headers.authorization !== "Basic " + Buffer.from(`${KEY}:${SECRET}`).toString("base64"))
    return answer(401, { error: { description: "Authentication failed" } });
  const input = body ? JSON.parse(body) : {},
    [, what, id, act] = req.url.split("/");
  if (what === "orders" && !id)
    return answer(200, { id: `order_${paid.size + refunds.length + 1}x`, ...input });
  if (what === "payments" && act === "capture") {
    paid.get(id).status = "captured";
    return answer(200, paid.get(id));
  }
  if (what === "payments" && act === "refund") {
    refunds.push({ id, ...input, key: req.headers["x-refund-idempotency"] });
    return answer(200, { id: "rfnd_1", status: "processed" });
  }
  if (what === "payments")
    return paid.has(id)
      ? answer(200, paid.get(id))
      : answer(404, { error: { description: "No such payment" } });
  return answer(404, {});
});
await new Promise(done => razorpay.listen(0, "127.0.0.1", done));
Object.assign(process.env, {
  RAZORPAY_KEY_ID: KEY,
  RAZORPAY_KEY_SECRET: SECRET,
  RAZORPAY_WEBHOOK_SECRET: HOOK,
  RAZORPAY_API_BASE: `http://127.0.0.1:${razorpay.address().port}`,
  ADMIN_PASSWORD: "owner password",
  OTP_TEST_MODE: "1"
});
for (const name of [
  "DATABASE_URL",
  "POSTGRES_URL",
  "DATABASE_URL_UNPOOLED",
  "POSTGRES_URL_NON_POOLING",
  "VERCEL"
])
  delete process.env[name];
const { respond, start } = await import("../../lib/node/http.js");
test.after(() => razorpay.close());

const SITE = "https://agamani.test";
function browser(headers = {}) {
  const jar = {};
  return async (method, path, body, more = {}) => {
    const answer = await respond(
      new Request(
        `${SITE}/api/index?__path=${encodeURIComponent(path.split("?")[0].slice(1))}${path.includes("?") ? "&" + path.split("?")[1] : ""}`,
        {
          method,
          headers: {
            host: "agamani.test",
            "sec-fetch-site": "same-origin",
            "x-forwarded-proto": "https",
            cookie: Object.entries(jar)
              .map(p => p.join("="))
              .join("; "),
            ...headers,
            ...more
          },
          ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) })
        }
      )
    );
    for (const line of answer.headers.getSetCookie()) {
      const [name, value] = line.split(";")[0].split("=");
      jar[name] = value;
    }
    const type = answer.headers.get("content-type") || "";
    return {
      status: answer.status,
      headers: answer.headers,
      body: type.includes("json") ? await answer.json() : await answer.text()
    };
  };
}

test("other websites can't act for someone who is signed in", async () => {
  const ask = browser();
  assert.equal((await ask("GET", "/health")).status, 200);
  assert.equal((await ask("POST", "/quote", {}, { "sec-fetch-site": "cross-site" })).body.code, "origin");
  assert.equal(
    (await ask("POST", "/quote", {}, { "sec-fetch-site": "", origin: "https://evil.example" })).body.code,
    "origin"
  );
  assert.notEqual(
    (await ask("POST", "/quote", {}, { "sec-fetch-site": "", origin: SITE })).body.code,
    "origin"
  );
});
test("broken and oversized requests get a clear answer", async () => {
  const ask = browser();
  assert.equal((await ask("POST", "/quote", "{oops")).body.code, "bad_json");
  assert.equal((await ask("POST", "/quote", `"${"x".repeat(300_000)}"`)).status, 413);
  assert.equal((await ask("GET", "/nothing")).status, 404);
  assert.equal((await ask("DELETE", "/boot", {})).status, 405);
  assert.equal((await ask("GET", "/health")).headers.get("cache-control"), "no-store");
});
test("cookies are out of reach of scripts and other sites", async () => {
  const { headers } = await browser()("POST", "/auth/admin", { password: "owner password" }),
    [cookie] = headers.getSetCookie();
  for (const part of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/"]) assert.ok(cookie.includes(part), part);
});

/** A signed-in customer with an address, a real kitchen and one dish. */
async function shopper() {
  const owner = browser(),
    me = browser(),
    shop = browser(),
    n = String(Math.floor(Math.random() * 1e5)).padStart(5, "0");
  await owner("POST", "/auth/admin", { password: "owner password" });
  const made = (
    await owner("POST", "/admin/shops", {
      name: `Web Kitchen ${n}`,
      phone: `97111${n}`,
      lat: 22.4,
      lng: 87.745,
      fssai: "12345678901234"
    })
  ).body;
  await shop("POST", "/auth/password", { kind: "resto", phone: `97111${n}`, password: made.password });
  await shop("POST", "/shop/profile", { hours: Array(7).fill([[0, 1440]]) });
  const dish = (await shop("POST", "/shop/items", { name: "Thali", cat: "Meals", price: 15000, diet: "veg" }))
    .body.item.id;
  const { code } = (await me("POST", "/auth/code", { kind: "user", to: `98222${n}` })).body;
  await me("POST", "/auth/check", { kind: "user", to: `98222${n}`, code });
  await me("POST", "/me", { name: "Web Tester" });
  const address = (
    await me("POST", "/addresses", { lat: 22.399, lng: 87.746, line: "1 Test Lane", area: "Station Road" })
  ).body.address.id;
  const cart = {
    rid: made.shop.id,
    lines: [{ id: dish, qty: 1 }],
    spot: { lat: 22.399, lng: 87.746 },
    address,
    pay: "online"
  };
  const order = async () => {
    const { bill } = (await me("POST", "/quote", cart)).body;
    return (await me("POST", "/orders", { ...cart, key: crypto.randomUUID(), expect: bill.total })).body;
  };
  return { me, owner, order, slug: made.shop.slug };
}
test("an online payment, confirmed by the browser and checked with Razorpay", async () => {
  const { me, order } = await shopper(),
    o = await order();
  assert.equal(o.status, "pending_payment");
  assert.equal(o.pay.key, KEY);
  paid.set("pay_1", {
    id: "pay_1",
    order_id: o.pay.order,
    amount: o.pay.amount,
    status: "authorized",
    method: "upi"
  });
  const signature = hmac(`${o.pay.order}|pay_1`, SECRET);
  assert.equal(
    (await me("POST", "/pay/verify", { order: o.pay.order, payment: "pay_1", signature: "0".repeat(64) }))
      .body.code,
    "bad_signature"
  );
  assert.equal(
    (await me("POST", "/pay/verify", { order: o.pay.order, payment: "pay_1", signature })).body.ok,
    true
  );
  assert.equal(paid.get("pay_1").status, "captured", "money that was only held is collected");
  assert.equal((await me("GET", `/orders/${o.id}`)).body.order.status, "placed");
  await me("POST", `/orders/${o.id}/cancel`, { reason: "Changed my mind" });
  assert.equal(refunds.at(-1).amount, o.pay.amount);
  assert.ok(refunds.at(-1).key, "refunds carry a key, so a retry can't pay twice");
});
test("Razorpay's webhook is checked against the exact bytes it sent", async () => {
  const { me, order } = await shopper(),
    o = await order(),
    hook = browser({ "sec-fetch-site": "" });
  // Spacing and escapes that would not survive being parsed and written again.
  const raw = `{ "event":"payment.captured",  "payload": {"payment":{"entity":{"id":"pay_hook","order_id":"${o.pay.order}","amount":${o.pay.amount},"status":"captured","method":"upi","notes":"\\u0986\\/b"}}} }`;
  assert.equal(
    (await hook("POST", "/pay/hook", raw, { "x-razorpay-signature": hmac(raw + " ", HOOK) })).status,
    400
  );
  assert.equal((await me("GET", `/orders/${o.id}`)).body.order.status, "pending_payment");
  const send = () => hook("POST", "/pay/hook", raw, { "x-razorpay-signature": hmac(raw, HOOK) });
  assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 200, "a repeat is accepted and changes nothing");
  assert.equal((await me("GET", `/orders/${o.id}`)).body.order.status, "placed");
});
test("shared restaurant links carry the right title, photo and menu, safely", async t => {
  const shell =
    '<!doctype html><html><head><title>Agamani</title><meta name="description" content="x"></head><body><div id="root"><!--start--><p>plain</p><!--end--></div></body></html>';
  t.mock.method(globalThis, "fetch", async () => new Response(shell));
  const { owner, slug } = await shopper(),
    { db } = await start(),
    row = await db.one("restaurants", { slug });
  await owner("POST", `/admin/shops/${row.id}`, { name: 'Ma & Sons <script>alert("x")</script>' });
  const page = await browser()("GET", `/page/r/${slug}`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type"), /text\/html/);
  assert.match(page.body, /<title>Ma &amp; Sons &lt;script&gt;/);
  assert.ok(!page.body.includes("<script>alert"));
  assert.match(page.body, /<li>Thali, ₹150<\/li>/);
  assert.match(page.body, /"@type":"Restaurant"/);
  assert.equal((await browser()("GET", "/page/r/nobody")).status, 302);
  assert.match((await browser()("GET", "/page/sitemap")).body, new RegExp(`/r/${slug}</loc>`));
});
test("photos come back as pictures, never as pages", async () => {
  const { owner } = await shopper(),
    data =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    { url } = (await owner("POST", "/photo", { data })).body,
    picture = await browser()("GET", url.replace("/api", ""));
  assert.equal(picture.headers.get("content-type"), "image/png");
  assert.equal(picture.headers.get("x-content-type-options"), "nosniff");
});

test("on Vercel the site stays a demo until it has a database and an owner's password", async () => {
  const kept = { ...process.env },
    ask = async path => {
      const answer = await respond(new Request(`https://agamani.test${path}`));
      return [answer.status, (await answer.json()).code];
    };
  try {
    Object.assign(process.env, { VERCEL: "1", DATABASE_URL: "", ADMIN_PASSWORD: "" });
    assert.deepEqual(await ask("/api/boot"), [503, "not_set_up"]);
    assert.deepEqual(await ask("/api/health"), [503, "not_set_up"]);
    process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/none"; // never opened: there is no password yet
    assert.deepEqual(await ask("/api/boot"), [503, "not_set_up"]);
  } finally {
    for (const k of ["VERCEL", "DATABASE_URL", "ADMIN_PASSWORD"])
      if (kept[k] === undefined) delete process.env[k];
      else process.env[k] = kept[k];
  }
});
