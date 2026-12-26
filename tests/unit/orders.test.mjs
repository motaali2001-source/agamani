import test from "node:test";
import assert from "node:assert/strict";
import { carry, closeWorld, market, sign, MIN, HOUR, DAY, HOME } from "../world.mjs";

test.after(closeWorld);

test("a cash order from the first tap to the last rupee", async () => {
  const s = await market(),
    { w, admin, shop, ravi, dish, rice } = s,
    rider = await w.rider(admin);
  const placed = await ravi.order(
    shop.id,
    [
      { id: dish, qty: 1 },
      { id: rice, qty: 2 }
    ],
    { tip: 2000 }
  );
  assert.equal(placed.status, 200);
  const id = placed.id,
    o = await ravi.see(id);
  assert.equal(o.bill.items, 36900);
  assert.equal(o.total, 36900 + o.bill.delivery + 500 + 2000);
  assert.ok(w.told.some(t => t.kind === "resto" && t.ring && t.title.includes(o.code)));

  const row = await carry({ ...s, rider, id }),
    trip = (await rider.ok("get", "/ride/live")).trips[0];
  assert.equal(trip.cash, o.total);
  assert.equal((await ravi.see(id)).petals, 5);
  assert.equal(
    (
      await rider.post(`/ride/orders/${id}/deliver`, {
        pin: row.data.pin === "0000" ? "0001" : "0000",
        cash: true
      })
    ).code,
    "bad_pin"
  );
  assert.equal((await rider.post(`/ride/orders/${id}/deliver`, { pin: row.data.pin })).code, "need_cash");
  await rider.ok("post", `/ride/orders/${id}/deliver`, { pin: row.data.pin, cash: true });
  assert.equal(
    (await rider.post(`/ride/orders/${id}/deliver`, { pin: row.data.pin, cash: true })).status,
    409
  );

  const earn = await rider.ok("get", "/ride/earn"),
    money = await shop.ok("get", "/shop/money");
  assert.equal(earn.cash, o.total);
  assert.equal(earn.tip, 2000);
  assert.equal(earn.trip, 2500);
  assert.equal(money.due, 36900 - Math.round(36900 * 0.15));
  assert.equal((await ravi.ok("get", "/boot")).user.orders, 1);
});

test("secret codes stay with the person who should have them", async () => {
  const s = await market(),
    { w, admin, shop, ravi, dish } = s,
    rider = await w.rider(admin),
    id = (await ravi.order(shop.id, [{ id: dish, qty: 1 }])).id;
  await shop.ok("post", `/shop/orders/${id}/accept`, { prep: 5 });
  const row = await w.db.get("orders", id),
    { pin, pickup } = row.data;
  const holds = (view, secret) => JSON.stringify(view).includes(`"${secret}"`);
  const offer = await rider.ok("get", "/ride/live");
  assert.equal(offer.asks.length, 1);
  assert.ok(
    !JSON.stringify(offer).includes("Lake Lane") && !JSON.stringify(offer).includes(row.data.addr.phone),
    "no address or phone before accepting"
  );
  await rider.ok("post", `/ride/asks/${offer.asks[0].id}/take`);
  const ride = await rider.ok("get", "/ride/live"),
    kitchen = await shop.ok("get", "/shop/live"),
    mine = await ravi.see(id);
  assert.ok(!holds(ride, pin) && !holds(ride, pickup), "rider sees neither code");
  assert.ok(!holds(kitchen, pin) && holds(kitchen, pickup), "kitchen sees only the pickup code");
  assert.ok(holds(mine, pin) && !holds(mine, pickup), "customer sees only the PIN");
  assert.ok(
    !JSON.stringify(kitchen).includes(row.data.addr.phone),
    "kitchen never sees the customer's phone"
  );
  const shared = await w.client().ok("get", `/track/${id}/${mine.share}`);
  assert.ok(
    !holds(shared, pin) &&
      !JSON.stringify(shared).includes("Lake Lane") &&
      !JSON.stringify(shared).includes("98300"),
    "a shared link shows progress only"
  );
  assert.equal((await w.client().get(`/track/${id}/wrong`)).status, 404);
});

test("the server sets the price, whatever the browser says", async () => {
  const { shop, ravi, dish } = await market(),
    cart = ravi.cart(shop.id, [{ id: dish, qty: 1, price: 1, unit: 1 }], { key: "tamper-0001" });
  const cheap = await ravi.post("/orders", { ...cart, expect: 100 });
  assert.equal(cheap.status, 409);
  assert.equal(cheap.code, "price_changed");
  assert.equal(cheap.quote.bill.items, 28900);
});

test("tapping Place order twice makes one order", async () => {
  const { w, shop, ravi, dish } = await market(),
    cart = ravi.cart(shop.id, [{ id: dish, qty: 1 }], { key: "double-tap-1" }),
    q = await ravi.ok("post", "/quote", cart),
    body = { ...cart, expect: q.bill.total };
  const both = await Promise.all([ravi.post("/orders", body), ravi.post("/orders", body)]);
  assert.equal(both[0].id, both[1].id);
  assert.equal(await w.db.count("orders", {}), 1);
});

test("online payment: nothing reaches the kitchen until the money is confirmed", async () => {
  const { w, shop, ravi, dish } = await market(),
    placed = await ravi.order(shop.id, [{ id: dish, qty: 1 }], { pay: "online" }),
    id = placed.id;
  assert.equal((await shop.ok("get", "/shop/live")).orders.length, 0);
  const paid = w.rzp.pay(placed.pay.order);
  assert.equal(
    (await ravi.post("/pay/verify", { ...paid, signature: "0".repeat(64) })).code,
    "bad_signature"
  );
  assert.equal((await ravi.see(id)).status, "pending_payment");
  await ravi.ok("post", "/pay/verify", paid);
  assert.equal((await ravi.see(id)).status, "placed");
  const hook = { event: "payment.captured", payload: { payment: { entity: w.rzp.payments[paid.payment] } } },
    raw = JSON.stringify(hook);
  for (let i = 0; i < 3; i++)
    await w.client().ok("post", "/pay/hook", hook, { raw, headers: { "x-razorpay-signature": sign(raw) } });
  assert.equal(
    (await w.client().post("/pay/hook", hook, { raw, headers: { "x-razorpay-signature": "bad" } })).status,
    400
  );
  assert.equal(w.told.filter(t => t.kind === "resto" && t.title.startsWith("New order")).length, 1);
  assert.equal(w.rzp.refunds.length, 0);
});

test("the payment window closed early: the money is found, or the order is let go", async () => {
  const { w, shop, ravi, dish } = await market(),
    a = await ravi.order(shop.id, [{ id: dish, qty: 1 }], { pay: "online" });
  w.rzp.pay(a.pay.order);
  w.go(4 * MIN);
  await shop.ok("get", "/shop/live");
  assert.equal((await ravi.see(a.id)).status, "placed");
  const b = await ravi.order(shop.id, [{ id: dish, qty: 1 }], { pay: "online" });
  w.go(16 * MIN);
  await ravi.see(b.id);
  assert.equal((await ravi.see(b.id)).status, "cancelled");
  const late = w.rzp.pay(b.pay.order);
  await ravi.post("/pay/verify", late);
  assert.deepEqual(
    w.rzp.refunds.at(-1).amount,
    w.rzp.payments[late.payment].amount,
    "money that lands after the order is gone goes straight back"
  );
});

test("a restaurant that doesn't answer: cancelled, refunded, and paused after three", async () => {
  const { w, shop, ravi, dish } = await market();
  for (let i = 1; i <= 3; i++) {
    const p = await ravi.order(shop.id, [{ id: dish, qty: 1 }], { pay: "online" });
    await ravi.ok("post", "/pay/verify", w.rzp.pay(p.pay.order));
    w.go(8 * MIN);
    await ravi.see(p.id);
    const o = await ravi.see(p.id);
    assert.equal(o.status, "cancelled");
    assert.equal(o.refunds[0].amount, o.total);
    assert.equal(w.rzp.refunds.length, i);
  }
  assert.match((await shop.ok("get", "/shop/live")).state.reason, /Back at/);
  assert.equal(
    (await ravi.ok("post", "/quote", ravi.cart(shop.id, [{ id: dish, qty: 1 }]))).problems[0].code,
    "closed"
  );
});

test("cancelling gives back credit and the coupon, and only while it's allowed", async () => {
  const { w, admin, shop, ravi, dish } = await market();
  await admin.ok("post", `/admin/customers/${ravi.id}`, { credit: 5000, note: "Sorry" });
  await admin.ok("post", "/admin/offers", {
    code: "ONCE50",
    title: "Fifty off",
    kind: "flat",
    value: 5000,
    min: 10000,
    perUser: 1
  });
  const a = await ravi.order(shop.id, [{ id: dish, qty: 1 }], { credit: true, coupon: "once50" });
  const o = await ravi.see(a.id);
  assert.equal(o.bill.off, 5000);
  assert.equal(o.bill.credit, 5000);
  assert.equal(
    (await ravi.ok("post", "/quote", ravi.cart(shop.id, [{ id: dish, qty: 1 }], { coupon: "ONCE50" }))).bill
      .couponWhy,
    "You've already used this offer."
  );
  await ravi.ok("post", `/orders/${a.id}/cancel`, { reason: "Changed my mind" });
  assert.equal((await ravi.ok("get", "/boot")).user.credit, 5000);
  const b = await ravi.order(shop.id, [{ id: dish, qty: 1 }], { coupon: "ONCE50" });
  assert.equal(b.status, 200);
  await shop.ok("post", `/shop/orders/${b.id}/accept`, { prep: 20 });
  w.go(2 * MIN);
  const late = await ravi.post(`/orders/${b.id}/cancel`, {});
  assert.equal(late.code, "too_late");
  assert.equal((await ravi.see(b.id)).status, "preparing");
});

test("a coupon for one person is used once even when many try together", async () => {
  const { w, admin, shop, dish } = await market();
  await admin.ok("post", "/admin/offers", {
    code: "FIRSTONE",
    title: "One only",
    kind: "flat",
    value: 5000,
    min: 10000,
    limit: 1
  });
  const people = await Promise.all(["A Sen", "B Sen", "C Sen", "D Sen"].map(n => w.customer(n)));
  const got = await Promise.all(
    people.map(p => p.order(shop.id, [{ id: dish, qty: 1 }], { coupon: "FIRSTONE" }))
  );
  assert.equal(got.filter(r => r.status === 200).length, 1);
  assert.equal((await w.db.get("coupons", "FIRSTONE")).used, 1);
});

test("sold out, closed, too far and too small are all caught before ordering", async () => {
  const { w, shop, ravi, dish, rice } = await market(),
    codes = async (p, lines, extra) =>
      (await p.ok("post", "/quote", p.cart(shop.id, lines, extra))).problems.map(x => x.code);
  assert.deepEqual(await codes(ravi, [{ id: dish, qty: 1 }]), []);
  await shop.ok("post", `/shop/items/${dish}/stock`, { on: false, back: "tomorrow" });
  assert.deepEqual(
    await codes(ravi, [
      { id: dish, qty: 1 },
      { id: rice, qty: 1 }
    ]),
    ["sold_out"]
  );
  await shop.ok("post", "/shop/profile", { minOrder: 10000 });
  assert.deepEqual(await codes(ravi, [{ id: rice, qty: 1 }]), ["min"]);
  const far = await w.customer("Far Away", undefined, { lat: 22.48, lng: 87.83 });
  assert.ok((await codes(far, [{ id: rice, qty: 3 }])).includes("far"));
  w.go(12 * HOUR); // half past midnight
  assert.ok((await codes(ravi, [{ id: rice, qty: 3 }])).includes("closed"));
  w.go(12 * HOUR);
  await shop.ok("get", "/shop/live"); // the timer puts the dish back
  assert.deepEqual(await codes(ravi, [{ id: dish, qty: 1 }]), []);
});

test("a scheduled order waits, then rings the kitchen in time", async () => {
  const { w, shop, ravi, dish } = await market(),
    q = await ravi.ok("post", "/quote", ravi.cart(shop.id, [{ id: dish, qty: 1 }])),
    slot = q.slots.find(t => t > w.now + 3 * HOUR);
  const { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }], { schedAt: slot });
  assert.equal((await ravi.see(id)).status, "scheduled");
  w.go(slot - w.now - 90 * MIN);
  assert.equal((await ravi.see(id)).status, "scheduled");
  w.go(60 * MIN);
  await ravi.see(id);
  const o = await ravi.see(id);
  assert.equal(o.status, "placed");
  assert.ok(o.eta >= slot, "never promised before the chosen time");
});

test("two riders after one order: exactly one gets it", async () => {
  const { w, admin, shop, ravi, dish } = await market(),
    { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }]),
    a = await w.rider(admin, "Rider One"),
    b = await w.rider(admin, "Rider Two", { lat: 22.403, lng: 87.747 });
  await shop.ok("post", `/shop/orders/${id}/accept`, { prep: 5 });
  w.go(4000);
  const first = (await a.ok("get", "/ride/live")).asks,
    second = (await b.ok("get", "/ride/live")).asks;
  assert.equal(first.length + second.length, 1, "offered to the nearest rider first");
  w.go(3 * MIN);
  for (const r of [a, b]) await r.ok("post", "/ride/spot", { lat: 22.401, lng: 87.746, acc: 5 });
  await a.ok("get", "/ride/live");
  w.go(3500);
  assert.equal(
    (await b.ok("get", "/ride/live")).open.length + (await b.ok("get", "/ride/live")).asks.length > 0,
    true
  );
  const race = await Promise.all([a.post(`/ride/orders/${id}/take`), b.post(`/ride/orders/${id}/take`)]);
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
});

test("a rider who skips or stays silent is passed over, and one who gives up frees the order", async () => {
  const { w, admin, shop, ravi, dish } = await market(),
    { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }]),
    near = await w.rider(admin, "Near Rider"),
    next = await w.rider(admin, "Next Rider", { lat: 22.41, lng: 87.75 });
  await shop.ok("post", `/shop/orders/${id}/accept`, { prep: 5 });
  w.go(4000);
  const ask = (await near.ok("get", "/ride/live")).asks[0];
  w.go(4000);
  await near.ok("post", `/ride/asks/${ask.id}/skip`);
  w.go(4000);
  const second =
    (await next.ok("get", "/ride/live")).asks[0] ||
    (w.go(4000), (await next.ok("get", "/ride/live")).asks[0]);
  await next.ok("post", `/ride/asks/${second.id}/take`);
  assert.equal((await ravi.see(id)).rider.name, "Next");
  await next.ok("post", `/ride/orders/${id}/drop`, { reason: "Flat tyre" });
  assert.equal((await ravi.see(id)).rider, null);
  assert.equal((await near.post(`/ride/orders/${id}/pick`, { code: "0000" })).status, 403);
});

test("riders carrying too much cash get only prepaid orders", async () => {
  const { w, admin, shop, ravi, dish } = await market(),
    rider = await w.rider(admin);
  await w.db.set("riders", rider.id, { cash: 190000 });
  const { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }]);
  await shop.ok("post", `/shop/orders/${id}/accept`, { prep: 5 });
  w.go(4000);
  assert.equal((await rider.ok("get", "/ride/live")).asks.length, 0);
  await admin.ok("post", `/admin/riders/${rider.id}/cash`, { amount: 190000 });
  w.go(4000);
  assert.equal((await rider.ok("get", "/ride/live")).asks.length, 1);
});

test("nobody can reach into someone else's order, menu or address", async () => {
  const { w, admin, shop, ravi, dish } = await market(),
    other = await w.shop(admin, "Other Kitchen"),
    eve = await w.customer("Eve Pal"),
    rider = await w.rider(admin),
    { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }]);
  assert.equal((await other.post(`/shop/orders/${id}/accept`, {})).status, 404);
  assert.equal(
    (await other.post("/shop/items", { id: dish, name: "Hacked", price: 100, diet: "veg" })).status,
    404
  );
  assert.equal((await other.post(`/shop/items/${dish}/stock`, { on: false })).status, 404);
  assert.equal((await eve.get(`/orders/${id}`)).status, 404);
  assert.equal((await eve.post(`/orders/${id}/cancel`, {})).status, 404);
  assert.equal((await rider.post(`/ride/orders/${id}/deliver`, { pin: "0000" })).status, 403);
  const cart = eve.cart(shop.id, [{ id: dish, qty: 1 }], { key: "eve-key-0001", address: ravi.address }),
    q = await eve.ok("post", "/quote", cart);
  assert.equal((await eve.post("/orders", { ...cart, expect: q.bill.total })).status, 404);
  for (const path of ["/admin/live", "/admin/orders", "/shop/live", "/ride/live"])
    assert.equal((await eve.get(path)).status, 401, path);
  assert.equal((await shop.get("/admin/shops")).status, 401);
});

test("inviting a friend: both get credit, once, after the first delivery", async () => {
  const s = await market(),
    { w, admin, shop, ravi, dish } = s,
    code = (await ravi.ok("get", "/boot")).user.refCode,
    rider = await w.rider(admin),
    friend = await w.customer("Mita Roy", undefined, HOME, code);
  assert.equal((await friend.ok("get", "/boot")).user.credit, 5000);
  for (let i = 0; i < 2; i++) {
    const { id } = await friend.order(shop.id, [{ id: dish, qty: 1 }]),
      row = await carry({ ...s, rider, id });
    await rider.ok("post", `/ride/orders/${id}/deliver`, { pin: row.data.pin, cash: true });
    w.go(5 * MIN);
  }
  assert.equal((await ravi.ok("get", "/wallet")).credit, 5000);
});

test("support can refund part of an order and charge it to the restaurant", async () => {
  const s = await market(),
    { w, admin, shop, ravi, dish } = s,
    rider = await w.rider(admin),
    p = await ravi.order(shop.id, [{ id: dish, qty: 1 }], { pay: "online" });
  await ravi.ok("post", "/pay/verify", w.rzp.pay(p.pay.order));
  const row = await carry({ ...s, rider, id: p.id });
  await rider.ok("post", `/ride/orders/${p.id}/deliver`, { pin: row.data.pin });
  assert.equal((await rider.ok("get", "/ride/earn")).cash, 0);
  const due = (await shop.ok("get", "/shop/money")).due;
  await admin.ok("post", `/admin/orders/${p.id}/refund`, {
    amount: 5000,
    reason: "Missing raita",
    to: "source",
    from: "resto"
  });
  assert.equal(w.rzp.refunds.at(-1).amount, 5000);
  assert.equal((await shop.ok("get", "/shop/money")).due, due - 5000);
  assert.equal(
    (
      await admin.post(`/admin/orders/${p.id}/refund`, {
        amount: row.total,
        reason: "All of it",
        to: "source"
      })
    ).status,
    400,
    "never more than was paid"
  );
  w.rzp.failRefunds = true;
  await admin.ok("post", `/admin/orders/${p.id}/refund`, { amount: 1000, reason: "Cold food", to: "source" });
  assert.ok(
    (await admin.ok("get", "/admin/live")).alerts.some(a => /Refund of ₹10 failed/.test(a.text)),
    "a failed refund is never silent"
  );
});

test("payouts: closed once, cash in hand taken off, and reversible until paid", async () => {
  const s = await market(),
    { w, admin, shop, ravi, dish } = s,
    rider = await w.rider(admin),
    { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }]),
    row = await carry({ ...s, rider, id });
  await rider.ok("post", `/ride/orders/${id}/deliver`, { pin: row.data.pin, cash: true });
  const due = (await admin.ok("get", "/admin/money?party=rider")).due[0];
  assert.equal(due.amount, 2500);
  const after = await admin.ok("post", "/admin/payouts", { party: "rider", who: rider.id, keepCash: true });
  assert.equal(after.payouts[0].amount, 0);
  assert.equal(after.payouts[0].held, 2500);
  assert.equal((await rider.ok("get", "/ride/earn")).cash, row.total - 2500);
  await admin.ok("post", "/admin/payouts", { party: "resto", who: shop.id });
  const p = (await admin.ok("get", "/admin/money?party=resto")).payouts[0];
  assert.equal((await admin.post("/admin/payouts", { party: "resto", who: shop.id })).status, 409);
  await admin.ok("post", `/admin/payouts/${p.id}`, { undo: true });
  assert.equal((await admin.ok("get", "/admin/money?party=resto")).due[0].amount, p.amount);
  void w;
});

test("going live removes the samples and the test money, and keeps real records", async () => {
  const s = await market(),
    { w, admin, shop, ravi, dish } = s,
    rider = await w.rider(admin),
    real = (await ravi.order(shop.id, [{ id: dish, qty: 1 }])).id;
  const realRow = await carry({ ...s, rider, id: real });
  await rider.ok("post", `/ride/orders/${real}/deliver`, { pin: realRow.data.pin, cash: true });
  const items = await w.db.all("items", { rid: "r_railgate" }),
    t = await ravi.order("r_railgate", [{ id: items[0].id, qty: 2 }]);
  await admin.ok("post", `/admin/orders/${t.id}/accept`, { prep: 5 });
  await admin.ok("post", `/admin/orders/${t.id}/assign`, { rider: rider.id });
  await admin.ok("post", `/admin/orders/${t.id}/pick`, {});
  await admin.ok("post", `/admin/orders/${t.id}/deliver`, { reason: "Test" });
  assert.equal((await admin.post("/admin/live", { on: true, sure: "GO LIVE" })).code, "not_ready");
  await admin.ok("post", "/admin/settings", {
    brand: {
      fssai: "10000000000001",
      supportPhone: "9800000000",
      legalName: "Agamani Foods",
      address: "Panskura"
    }
  });
  assert.equal((await admin.post("/admin/live", { on: true })).status, 400, "needs the typed confirmation");
  await admin.ok("post", "/admin/live", { on: true, sure: "GO LIVE" });
  w.go(5000);
  const home = await ravi.ok("get", `/home?lat=${HOME.lat}&lng=${HOME.lng}`);
  assert.deepEqual(
    home.cards.map(c => c.name),
    ["Real Kitchen"]
  );
  assert.equal(await w.db.count("orders", {}), 1);
  assert.equal((await rider.ok("get", "/ride/earn")).cash, realRow.total, "only the real cash is left");
});

test("deleting an account removes the person and keeps the bill", async () => {
  const s = await market(),
    { w, admin, shop, ravi, dish } = s,
    rider = await w.rider(admin),
    { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }]);
  assert.equal((await ravi.del("/me")).status, 409, "not while food is on the way");
  const row = await carry({ ...s, rider, id });
  await rider.ok("post", `/ride/orders/${id}/deliver`, { pin: row.data.pin, cash: true });
  await ravi.ok("del", "/me");
  assert.equal((await ravi.get("/orders")).status, 401);
  const all = JSON.stringify([
    await w.db.all("orders", {}),
    await w.db.all("users", {}),
    await w.db.all("addresses", {})
  ]);
  assert.ok(!all.includes("Lake Lane") && !all.includes("Ravi") && !all.includes(row.data.addr.phone));
  assert.equal((await w.db.get("orders", id)).total, row.total);
});

test("ratings count once and show on the restaurant", async () => {
  const s = await market(),
    { w, admin, shop, ravi, dish } = s,
    rider = await w.rider(admin),
    { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }]);
  assert.equal((await ravi.post(`/orders/${id}/rate`, { food: 5 })).status, 409);
  const row = await carry({ ...s, rider, id });
  await rider.ok("post", `/ride/orders/${id}/deliver`, { pin: row.data.pin, cash: true });
  await ravi.ok("post", `/orders/${id}/rate`, {
    food: 4,
    ride: 5,
    body: "Lovely <b>gravy</b>",
    tags: ["Tasty"]
  });
  assert.equal((await ravi.post(`/orders/${id}/rate`, { food: 1 })).status, 409);
  w.go(20e3);
  const page = await ravi.ok("get", "/place/real-kitchen");
  assert.equal(page.card.rating, 4);
  assert.equal(page.reviews[0].name, "Ravi");
  void DAY;
});
