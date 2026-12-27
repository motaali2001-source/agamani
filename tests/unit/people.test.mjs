import test from "node:test";
import assert from "node:assert/strict";
import { carry, closeWorld, market, world, DAY, HOUR, MIN } from "../world.mjs";
// Signing in, who may see what, and what happens to people's details.

test.after(closeWorld);
const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

test("a sign-in code works once, five tries, ten minutes", async () => {
  const w = await world(),
    me = w.client(),
    to = "9830011111",
    check = code => me.post("/auth/check", { kind: "user", to, code });
  await me.ok("post", "/auth/code", { kind: "user", to });
  const good = w.codes[to],
    bad = good === "000000" ? "000001" : "000000";
  for (let i = 0; i < 5; i++) assert.equal((await check(bad)).code, "bad_code");
  assert.equal((await check(good)).code, "bad_code", "the right code is refused after five wrong ones");
  assert.equal((await me.post("/auth/code", { kind: "user", to })).status, 429, "asking again too soon");
  w.go(MIN);
  await me.ok("post", "/auth/code", { kind: "user", to });
  w.go(11 * MIN);
  assert.equal((await check(w.codes[to])).code, "bad_code", "expired");
  await me.ok("post", "/auth/code", { kind: "user", to });
  assert.equal((await check(w.codes[to])).status, 200);
  assert.equal(
    (await w.client().post("/auth/check", { kind: "user", to, code: w.codes[to] })).code,
    "bad_code",
    "used"
  );
  assert.match(me.jar.ag_user, /^[0-9a-f]{64}$/);
  assert.equal(
    await w.db.count("sessions", { id: me.jar.ag_user }),
    0,
    "only a hash of the session is stored"
  );
});
test("codes can't be asked for endlessly", async () => {
  const w = await world(),
    me = w.client();
  for (let i = 0; i < 6; i++) {
    await me.ok("post", "/auth/code", { kind: "user", to: "9830022222" });
    w.go(MIN);
  }
  assert.equal((await me.post("/auth/code", { kind: "user", to: "9830022222" })).status, 429);
});
test("nobody can find out which partner accounts exist", async () => {
  const { w, admin } = await market(),
    r = await admin.ok("post", "/admin/riders", { name: "Sona", phone: "9600000001" }),
    a = w.client(),
    known = await a.post("/auth/code", { kind: "rider", to: "9600000001" }),
    unknown = await a.post("/auth/code", { kind: "rider", to: "9600000002" });
  assert.deepEqual({ ...known, to: "" }, { ...unknown, to: "" });
  assert.equal(w.codes["9600000002"], undefined);
  const wrong = await a.post("/auth/password", { kind: "rider", phone: "9600000001", password: "nope nope" }),
    nobody = await a.post("/auth/password", { kind: "rider", phone: "9600000002", password: "nope nope" });
  assert.deepEqual(wrong, nobody);
  assert.equal(
    (await a.post("/auth/password", { kind: "rider", phone: "9600000001", password: r.password })).status,
    200
  );
});
test("guessing passwords locks the door for a while", async () => {
  const { w } = await market(),
    thief = w.client("6.6.6.6");
  let last;
  for (let i = 0; i < 9; i++) last = await thief.post("/auth/admin", { password: `guess ${i}` });
  assert.equal(last.status, 429);
  assert.equal((await thief.post("/auth/admin", { password: "correct horse" })).status, 429);
  assert.equal((await thief.get("/admin/boot")).status, 401);
  w.go(16 * MIN);
  assert.equal((await thief.post("/auth/admin", { password: "correct horse" })).status, 200);
});
test("a new password signs every other device out", async () => {
  const { w, shop } = await market(),
    row = await w.db.get("restaurants", shop.id),
    phone = row.phone,
    me = w.client();
  await me.ok("post", "/auth/code", { kind: "resto", to: phone });
  await me.ok("post", "/auth/reset", {
    kind: "resto",
    to: phone,
    code: w.codes[phone],
    password: "a new password"
  });
  assert.equal((await me.get("/shop/boot")).status, 200);
  assert.equal((await shop.get("/shop/boot")).status, 401);
});
test("a number typed by one person still belongs to whoever holds the phone", async () => {
  const w = await world(),
    byMail = w.client(),
    holder = w.client();
  await byMail.ok("post", "/auth/code", { kind: "user", to: "asha@example.com" });
  await byMail.ok("post", "/auth/check", {
    kind: "user",
    to: "asha@example.com",
    code: w.codes["asha@example.com"]
  });
  await byMail.ok("post", "/me", { name: "Asha", phone: "9830033333" });
  await holder.ok("post", "/auth/code", { kind: "user", to: "9830033333" });
  await holder.ok("post", "/auth/check", { kind: "user", to: "9830033333", code: w.codes["9830033333"] });
  assert.equal((await holder.ok("get", "/boot")).user.name, "", "a fresh account, not Asha's");
  assert.equal((await byMail.ok("get", "/boot")).user.phone, "");
  assert.equal(
    (await byMail.post("/me", { phone: "9830033333" })).code,
    "taken",
    "a proven number stays put"
  );
});
test("one email, one partner account of each kind", async () => {
  const { w } = await market(),
    form = {
      name: "Second Kitchen",
      owner: "Bela Jana",
      phone: "9700000009",
      email: "kitchen@example.com",
      password: "long enough",
      fssai: "12345678901234",
      lat: 22.4,
      lng: 87.745
    };
  assert.equal((await w.client().post("/shop/apply", form)).status, 200);
  assert.equal((await w.client().post("/shop/apply", { ...form, phone: "9700000008" })).code, "taken");
  assert.equal(
    (await w.client().post("/shop/apply", { ...form, phone: "9700000007", email: "", fssai: "123" })).code,
    "bad_fssai"
  );
});

test("each side sees only what it needs, and only while it needs it", async () => {
  const s = await market(),
    { w, admin, shop, ravi, dish } = s,
    rider = await w.rider(admin),
    { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }]);
  const phone = (await w.db.get("users", ravi.id)).phone,
    riderPhone = (await w.db.get("riders", rider.id)).phone;
  await shop.ok("post", `/shop/orders/${id}/accept`, { prep: 10 });
  const offer = (await rider.ok("get", "/ride/live")).asks[0];
  assert.ok(
    !JSON.stringify(offer).includes(phone) && !JSON.stringify(offer).includes("Lake Lane"),
    "not before accepting"
  );
  await rider.ok("post", `/ride/asks/${offer.id}/take`);
  const kitchen = JSON.stringify(await shop.ok("get", "/shop/live"));
  assert.ok(!kitchen.includes(phone) && !kitchen.includes("Lake Lane") && !kitchen.includes("Ravi Das"));
  const trip = (await rider.ok("get", "/ride/live")).trips[0];
  assert.equal(trip.to.phone, phone);
  assert.equal((await ravi.see(id)).rider.phone, riderPhone);
  assert.ok(!("pin" in trip) && !("pickup" in trip), "a rider is never sent the codes");

  await shop.ok("post", `/shop/orders/${id}/ready`);
  await rider.ok("post", `/ride/orders/${id}/at-shop`, { sure: true });
  const row = await w.db.get("orders", id);
  await rider.ok("post", `/ride/orders/${id}/pick`, { code: row.data.pickup });
  const link = await w.client().ok("get", `/track/${id}/${row.data.share}`),
    seen = JSON.stringify(link);
  assert.ok(
    !seen.includes(phone) &&
      !seen.includes("Lake Lane") &&
      !seen.includes(row.data.pin) &&
      !("bill" in link.order)
  );
  assert.notEqual(link.order.to.lat, ravi.spot.lat, "only roughly where");
  assert.equal((await w.client().get(`/track/${id}/wrong`)).status, 404);

  await rider.ok("post", `/ride/orders/${id}/at-door`, { sure: true });
  const done = (await rider.ok("post", `/ride/orders/${id}/deliver`, { pin: row.data.pin, cash: true })).trip;
  assert.deepEqual([done.to.phone, done.to.line, done.to.lat], ["", "", 0]);
  const after = await ravi.see(id);
  assert.deepEqual([after.rider.phone, after.pin, after.spot], ["", "", null]);
  w.go(7 * HOUR);
  assert.equal((await w.client().get(`/track/${id}/${row.data.share}`)).status, 410);
});
test("messages pass between customer and rider, and close with the order", async () => {
  const s = await market(),
    rider = await s.w.rider(s.admin),
    { id } = await s.ravi.order(s.shop.id, [{ id: s.dish, qty: 1 }]),
    row = await carry({ ...s, rider, id });
  await s.ravi.ok("post", `/orders/${id}/message`, { text: "Blue gate" });
  assert.equal((await rider.ok("get", "/ride/live")).trips[0].messages[0].text, "Blue gate");
  assert.ok(!JSON.stringify(await s.shop.ok("get", "/shop/live")).includes("Blue gate"));
  await rider.ok("post", `/ride/orders/${id}/deliver`, { pin: row.data.pin, cash: true });
  assert.equal((await s.ravi.post(`/orders/${id}/message`, { text: "Hello?" })).status, 409);
});

test("photos: real pictures only, and only from people who may send them", async () => {
  const { w, shop, ravi } = await market(),
    send = (who, kind, data = PIXEL) => who.post("/photo", { kind, data });
  assert.equal((await send(w.client(), "help")).status, 401);
  assert.equal((await send(ravi, "photo")).status, 401, "customers only send photos of a problem");
  assert.equal(
    (await send(shop, "photo", "data:image/png;base64,PHNjcmlwdD4=")).code,
    "bad_photo",
    "not a picture inside"
  );
  const { url } = await send(ravi, "help");
  assert.match(url, /^\/api\/photo\/[a-z0-9]{20}$/);
  assert.equal((await w.client().get(url.slice(4))).file.type, "image/png");
  const note = await ravi.ok("post", "/tickets", {
    topic: "Food quality",
    text: "It arrived cold",
    photo: url
  });
  assert.equal(note.ticket.talk[0].photo, url);
  const sly = await ravi.ok("post", "/tickets", {
    topic: "Food quality",
    text: "Look at this",
    photo: "https://evil.example/x.png"
  });
  assert.equal(sly.ticket.talk[0].photo, undefined, "outside pictures are dropped");
  w.go(91 * DAY);
  await w.client().ok("get", "/tick");
  assert.equal(await w.db.count("photos", { kind: "help" }), 0, "cleared after 90 days");
});
test("deleting an account takes the messages, photos and proof with it", async () => {
  const { w, ravi } = await market(),
    { url } = await ravi.ok("post", "/photo", { kind: "help", data: PIXEL });
  await ravi.ok("post", "/tickets", { topic: "Late", text: "Where is it?", photo: url });
  await ravi.ok("del", "/me");
  assert.equal(await w.db.count("tickets", { who: ravi.id }), 0);
  assert.equal(await w.db.count("photos", {}), 0);
  assert.equal(await w.db.count("addresses", { uid: ravi.id }), 0);
  assert.equal((await ravi.get("/orders")).status, 401);
});

test("membership: bought once, free delivery, and refundable by the owner", async () => {
  const { w, admin, shop, ravi, dish } = await market(),
    buy = async () => {
      const { pay } = await ravi.ok("post", "/plus");
      return ravi.ok("post", "/pay/verify", w.rzp.pay(pay.order));
    };
  await buy();
  await buy();
  const until = (await ravi.ok("get", "/boot")).user.plusUntil;
  assert.equal(until, w.now + 180 * DAY, "a second payment adds its days");
  assert.equal(
    (await ravi.ok("post", "/quote", ravi.cart(shop.id, [{ id: dish, qty: 1 }]))).bill.delivery,
    0
  );
  await admin.ok("post", `/admin/customers/${ravi.id}`, { endPlus: true });
  assert.equal((await ravi.ok("get", "/boot")).user.plusUntil, w.now + 90 * DAY);
  await admin.ok("post", `/admin/customers/${ravi.id}`, { endPlus: true });
  assert.equal((await ravi.ok("get", "/boot")).user.plusUntil, 0);
  assert.deepEqual(
    w.rzp.refunds.map(r => r.amount),
    [9900, 9900]
  );
  assert.equal((await admin.post(`/admin/customers/${ravi.id}`, { endPlus: true })).status, 409);
});
test("paying twice for one order sends the second payment back", async () => {
  const { w, shop, ravi, dish } = await market(),
    first = await ravi.order(shop.id, [{ id: dish, qty: 1 }], { pay: "online" }),
    again = await ravi.ok("post", `/orders/${first.id}/pay`);
  await ravi.ok("post", "/pay/verify", w.rzp.pay(first.pay.order));
  const late = await ravi.ok("post", "/pay/verify", w.rzp.pay(again.pay.order));
  assert.equal(late.ok, false);
  assert.equal(w.rzp.refunds.length, 1);
  assert.equal(w.rzp.refunds[0].reason, "Paid twice");
  assert.equal((await ravi.see(first.id)).status, "placed");
});
test("Google sign-in ties the answer to the browser that asked, and only ever lands on our own screens", async () => {
  const { w } = await market(),
    asked = [];
  let who = { email: "mina@example.com", name: "Mina" };
  const me = w.client();
  assert.equal((await me.get("/auth/google?to=/cart")).go, "/cart?signin=off", "no keys, no trip to Google");
  assert.equal((await me.ok("get", "/boot")).signIn.google, false);
  w.io.google = {
    ready: true,
    page: q => (asked.push(q), `https://accounts.google.com/?state=${q.state}`),
    who: async q => {
      if (q.code !== "good" || q.nonce !== asked.at(-1).nonce) throw new Error("no");
      return who;
    }
  };
  assert.equal((await me.ok("get", "/boot")).signIn.google, true);
  const start = async (to = "/cart") => {
    await me.get(`/auth/google?to=${encodeURIComponent(to)}`);
    return asked.at(-1).state;
  };
  const back = (state, code = "good") => me.get(`/auth/google/back?state=${state}&code=${code}`);

  // Someone else's answer, a code Google doesn't know, and pressing Cancel: nobody gets in.
  await start();
  assert.equal((await back("somebody-elses-state")).go, "/cart?signin=failed");
  assert.equal((await back(await start(), "bad")).go, "/cart?signin=failed");
  await start();
  assert.equal((await me.get("/auth/google/back?error=access_denied")).go, "/cart?signin=stopped");
  who = { email: "", name: "Mina" }; // Google hasn't confirmed the address
  assert.equal((await back(await start())).go, "/cart?signin=failed");
  assert.equal((await me.ok("get", "/boot")).user, null);

  who = { email: "Mina@example.com", name: "Mina" };
  const state = await start();
  assert.equal((await back(state)).go, "/cart");
  const { user } = await me.ok("get", "/boot");
  assert.deepEqual(
    [user.email, user.name, user.hint],
    ["mina@example.com", "", "Mina"],
    "the name is only suggested"
  );
  await me.ok("post", "/me", { name: "Mina Roy", phone: "9830044444" });
  assert.equal((await back(state)).go, "/?signin=failed", "an answer works once");

  // The same person by email is the same account, and an address outside the site is never followed.
  const other = w.client();
  await other.ok("post", "/auth/email", { kind: "user", to: "mina@example.com" });
  assert.equal((await other.ok("get", "/boot")).user.name, "Mina Roy");
  for (const to of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)"])
    assert.equal((await back(await start(to))).go, "/", to);
});

test("Google's answer has to be for this site, for this visit, and still fresh", async () => {
  const http = await import("node:http"),
    { google } = await import("../../lib/node/google.js");
  let claims = {},
    status = 200,
    sent = "";
  const server = http.createServer(async (req, res) => {
    sent = "";
    for await (const part of req) sent += part;
    const token = ["x", Buffer.from(JSON.stringify(claims)).toString("base64url"), "x"].join(".");
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify({ id_token: token }));
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const g = google({
    GOOGLE_CLIENT_ID: "us",
    GOOGLE_CLIENT_SECRET: "s3cret",
    GOOGLE_TOKEN_URL: `http://127.0.0.1:${server.address().port}`
  });
  const good = {
      iss: "https://accounts.google.com",
      aud: "us",
      nonce: "n1",
      exp: Date.now() / 1000 + 600,
      email: "a@b.co",
      email_verified: true,
      given_name: "Asha"
    },
    ask = () => g.who({ code: "c", back: "https://x/api/auth/google/back", nonce: "n1" });
  try {
    claims = good;
    assert.deepEqual(await ask(), { email: "a@b.co", name: "Asha" });
    assert.equal(new URLSearchParams(sent).get("client_secret"), "s3cret");
    assert.ok(
      !g.page({ back: "https://x", state: "s", nonce: "n" }).includes("s3cret"),
      "the secret stays here"
    );
    claims = { ...good, email_verified: false };
    assert.equal((await ask()).email, "", "an address Google hasn't confirmed doesn't count");
    for (const bad of [{ aud: "them" }, { iss: "https://evil.example" }, { nonce: "n2" }, { exp: 1 }]) {
      claims = { ...good, ...bad };
      await assert.rejects(ask(), /wasn't meant/, JSON.stringify(bad));
    }
    status = 400;
    await assert.rejects(ask(), /answered 400/);
    assert.equal(google({ GOOGLE_CLIENT_ID: "us" }).ready, false, "both keys, or nothing");
  } finally {
    server.close();
  }
});

test("while sign-in codes are off, an email alone signs a customer in", async () => {
  const { w, admin } = await market(),
    me = w.client();
  assert.equal((await me.ok("get", "/boot")).signIn.direct, true);
  assert.equal((await me.ok("post", "/auth/email", { kind: "user", to: "Mina@Example.com" })).isNew, true);
  await me.ok("post", "/me", { name: "Mina Roy", phone: "9830044444" });
  const again = w.client();
  assert.equal(
    (await again.ok("post", "/auth/email", { kind: "user", to: "mina@example.com" })).isNew,
    false
  );
  assert.equal(
    (await again.ok("get", "/boot")).user.name,
    "Mina Roy",
    "the same account, whatever the letter case"
  );
  assert.equal((await me.post("/auth/email", { kind: "rider", to: "mina@example.com" })).status, 400);
  assert.equal((await me.post("/auth/email", { kind: "user", to: "not an email" })).code, "bad_email");

  // Codes can't be switched on while there is no way to send them, or every customer would be locked out.
  const settings = (await admin.ok("get", "/admin/boot")).settings;
  w.io.mail.ready = w.io.sms.ready = false;
  const refused = await admin.post("/admin/settings", { ...settings, signin: { code: true } });
  assert.equal(refused.code, "no_email");
  assert.equal(
    (await admin.ok("get", "/admin/boot")).setup.find(x => x.id === "mail").must,
    false,
    "going live doesn't wait for codes while they are off"
  );
  w.io.mail.ready = w.io.sms.ready = true;
  await admin.ok("post", "/admin/settings", { ...settings, signin: { code: true } });
  w.go(5000);
  const later = w.client();
  assert.equal((await later.ok("get", "/boot")).signIn.direct, false);
  assert.equal((await later.post("/auth/email", { kind: "user", to: "mina@example.com" })).code, "use_code");
  const step = (await admin.ok("get", "/admin/boot")).setup.find(x => x.id === "mail");
  assert.deepEqual([step.must, step.done], [true, true]);
});
