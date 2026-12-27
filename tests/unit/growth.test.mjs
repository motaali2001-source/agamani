import test from "node:test";
import assert from "node:assert/strict";
import { DAY, closeWorld, market, carry } from "../world.mjs";
// What the owner puts in front of people, and paying everyone at once.

test.after(closeWorld);
const ymd = t => new Date(t + 330 * 60e3).toISOString().slice(0, 10);

test("a banner shows on its days only, in the owner's order", async () => {
  const { w, admin, ravi } = await market(),
    put = more =>
      admin.ok("post", "/admin/banners", {
        title: "Weekend biryani",
        photo: "/food/tall/burger.webp",
        link: "/offers",
        ...more
      }),
    shown = async () => (await ravi.ok("get", "/home")).banners.map(b => b.title);
  await put({ title: "Always" });
  await put({ title: "Tomorrow", startsOn: ymd(w.now + DAY), endsOn: ymd(w.now + DAY) });
  const { banners } = await put({ title: "Off", on: false });
  for (const link of ["https://elsewhere.test", "javascript:alert(1)", "//elsewhere.test"])
    assert.equal(
      (await admin.post("/admin/banners", { title: "Bad", photo: "/food/tall/burger.webp", link })).status,
      400,
      link
    );
  assert.deepEqual(await shown(), ["Always"]);
  w.go(DAY);
  assert.deepEqual(await shown(), ["Always", "Tomorrow"]);
  const boss = await w.admin();
  await boss.ok("post", "/admin/banners/order", { ids: [banners[1].id, banners[0].id, banners[2].id] });
  assert.deepEqual(await shown(), ["Tomorrow", "Always"]);
  w.go(DAY);
  assert.deepEqual(await shown(), ["Always"]);
});
test("one line and one message reach everyone they are for", async () => {
  const { w, admin, shop, ravi } = await market(),
    rider = await w.rider(admin),
    send = (party, title) =>
      admin.post("/admin/blasts", { party, title, body: "Please read this.", url: "" });
  await admin.ok("post", "/admin/notice", { notice: "Heavy rain today" });
  assert.equal((await w.client().ok("get", "/boot")).settings.notice, "Heavy rain today");
  await send("resto", "Payouts on Monday");
  await send("user", "Free delivery");
  assert.equal((await shop.ok("get", "/shop/boot")).news[0].title, "Payouts on Monday");
  assert.equal((await rider.ok("get", "/ride/boot")).news.length, 0);
  assert.deepEqual(
    (await ravi.ok("get", "/boot")).news.map(n => n.title),
    ["Free delivery"]
  );
  for (let i = 0; i < 3; i++) assert.equal((await send("user", `More ${i}`)).status, 200);
  assert.equal((await send("user", "One too many")).status, 429);
  w.go(15 * DAY);
  assert.equal((await w.client().ok("get", "/boot")).news.length, 0, "and it goes away after two weeks");
});
test("a featured restaurant says so", async () => {
  const { admin, shop, ravi } = await market(),
    mine = async () => (await ravi.ok("get", "/home")).cards.find(c => c.id === shop.id).featured;
  assert.equal(await mine(), false);
  await admin.ok("post", "/admin/shops/bulk", { ids: [shop.id], act: "feature" });
  assert.equal(await mine(), true);
});
test("one tap makes a payout for everyone who is owed enough", async () => {
  const { w, admin, shop, ravi, dish } = await market({ preview: false }),
    rider = await w.rider(admin),
    small = await w.shop(admin, "Tea Stall", { lat: 22.4005, lng: 87.7455 }),
    tea = await small.dish("Tea", 2000),
    deliver = async (from, id) => {
      const order = await ravi.order(from.id, [{ id, qty: 1 }]);
      assert.equal(order.status, 200, order.error);
      const row = await carry({ w, shop: from, rider, id: order.id });
      await rider.ok("post", `/ride/orders/${order.id}/deliver`, { pin: row.data.pin, cash: true });
    };
  await deliver(shop, dish);
  await deliver(small, tea);
  assert.equal((await admin.ok("get", "/admin/money?party=resto")).due.length, 2);
  const { due, payouts } = await admin.ok("post", "/admin/payouts-all", { party: "resto", least: 10000 });
  assert.deepEqual(
    due.map(d => d.name),
    ["Tea Stall"],
    "a small amount waits for next time"
  );
  assert.equal(payouts.length, 1);
  assert.equal((await admin.post("/admin/payouts-all", { party: "resto", least: 10000 })).status, 409);
});
