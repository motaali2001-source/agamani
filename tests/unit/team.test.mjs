import test from "node:test";
import assert from "node:assert/strict";
import { DAY, carry, closeWorld, market } from "../world.mjs";
// Who may do what: the owner's team in the panel, and a restaurant's own staff.

test.after(closeWorld);
/** Adds somebody to the owner's team and signs them in. */
async function mate(w, admin, role, more = {}) {
  const email = `${role}@example.com`,
    r = await admin.ok("post", "/admin/team", { name: `Test ${role}`, email, role, ...more }),
    me = w.client();
  await me.ok("post", "/auth/admin", { email, password: r.password });
  return Object.assign(me, { id: r.member.id });
}

test("each role opens its own part of the panel, and nothing else", async () => {
  const { w, admin } = await market(),
    parts = {
      orders: "/admin/orders",
      customers: "/admin/customers",
      shops: "/admin/shops",
      riders: "/admin/riders",
      money: "/admin/money",
      growth: "/admin/banners",
      reports: "/admin/stats?days=7",
      support: "/admin/tickets",
      settings: "/admin/audit",
      team: "/admin/team"
    },
    allowed = {
      support: ["orders", "customers", "support"],
      verifier: ["shops", "riders"],
      finance: ["money", "reports"],
      marketing: ["growth", "reports"]
    };
  for (const [role, may] of Object.entries(allowed)) {
    const me = await mate(w, admin, role);
    for (const [part, path] of Object.entries(parts))
      assert.equal((await me.get(path)).status, may.includes(part) ? 200 : 403, `${role} and ${part}`);
    assert.equal((await me.post("/admin/settings", { open: { ordering: false } })).status, 403);
  }
  const manager = await mate(w, admin, "manager");
  assert.equal((await manager.get("/admin/money")).status, 200);
  assert.equal((await manager.post("/admin/settings", {})).status, 403);
  assert.equal((await manager.get("/admin/team")).status, 403, "only the owner decides who is on the team");
});
test("downloads follow the same rules", async () => {
  const { w, admin } = await market(),
    finance = await mate(w, admin, "finance"),
    support = await mate(w, admin, "support");
  assert.equal((await finance.get("/admin/export/payouts")).status, 200);
  assert.equal((await finance.get("/admin/export/customers")).status, 403);
  assert.equal((await support.get("/admin/export/payouts")).status, 403);
  assert.equal((await w.client().get("/admin/export/orders")).status, 401);
});
test("support can give money back only up to their limit", async () => {
  const { w, admin, shop, ravi, dish } = await market(),
    support = await mate(w, admin, "support", { refundMax: 10000 }),
    { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }]),
    rider = await w.rider(admin),
    row = await carry({ w, shop, rider, id });
  await rider.ok("post", `/ride/orders/${id}/deliver`, { pin: row.data.pin, cash: true });
  const give = amount =>
    support.post(`/admin/orders/${id}/refund`, { amount, reason: "Cold food", credit: true });
  assert.equal((await give(20000)).status, 403);
  assert.equal((await give(9000)).status, 200);
  assert.equal((await give(9000)).status, 403, "several small ones count together");
  assert.equal((await support.ok("get", `/admin/orders/${id}`)).order.left, 1000);
  assert.ok(!JSON.stringify(await ravi.see(id)).includes("Test support"), "the customer isn't told who");
  const gift = credit => support.post(`/admin/customers/${ravi.id}`, { credit, note: "Sorry" });
  assert.equal((await gift(9000)).status, 200);
  assert.equal((await gift(9000)).status, 403, "and the same goes for credit");
  const { rows } = await admin.ok("get", "/admin/audit?q=refund");
  assert.ok(
    rows.some(r => r.who === "Test support"),
    "and it is written down who did it"
  );
});
test("someone who leaves the team is out at once", async () => {
  const { w, admin } = await market(),
    me = await mate(w, admin, "support");
  await admin.ok("post", `/admin/team/${me.id}`, { on: false });
  assert.equal((await me.get("/admin/orders")).status, 401);
  assert.notEqual(
    (await w.client().post("/auth/admin", { email: "support@example.com", password: "anything at all" }))
      .status,
    200
  );
  await admin.ok("post", `/admin/team/${me.id}`, { on: true });
  const { password } = await admin.ok("post", `/admin/team/${me.id}/password`);
  await me.ok("post", "/auth/admin", { email: "support@example.com", password });
  await me.ok("post", "/admin/my-password", { old: password, password: "my own words 9" });
  await admin.ok("del", `/admin/team/${me.id}`);
  assert.equal((await me.get("/admin/orders")).status, 401);
});

test("kitchen staff cook, managers run the menu, and only the owner touches money", async () => {
  const { w, admin, shop, ravi, dish } = await market(),
    hire = async (job, phone) => {
      const { password } = await shop.ok("post", "/shop/staff", { name: `Test ${job}`, phone, job }),
        me = w.client();
      await me.ok("post", "/auth/password", { kind: "resto", phone, password });
      return me;
    },
    cook = await hire("kitchen", "9811100011"),
    boss = await hire("manager", "9811100012"),
    { id } = await ravi.order(shop.id, [{ id: dish, qty: 1 }]);
  await cook.ok("post", `/shop/orders/${id}/accept`, { prep: 15 });
  await cook.ok("post", `/shop/items/${dish}/stock`, { on: false, back: "tomorrow" });
  for (const [path, body] of [
    ["/shop/items", { name: "Soup", cat: "Mains", price: 9000, diet: "veg" }],
    ["/shop/menu/bulk", { ids: [dish], act: "price", pct: -50 }],
    ["/shop/profile", { packing: 0 }]
  ])
    assert.equal((await cook.post(path, body)).status, 403, `kitchen: ${path}`);
  assert.equal((await cook.get("/shop/money")).status, 403);
  await boss.ok("post", "/shop/menu/bulk", { ids: [dish], act: "price", pct: 10 });
  assert.equal((await boss.post("/shop/bank", { upi: "mine@upi" })).status, 403);
  assert.equal((await boss.get("/shop/staff")).status, 403);
  const seen = (await boss.ok("get", "/shop/boot")).shop;
  assert.ok(!seen.upi && !seen.bank, "nor are the bank details shown to them");
  const { staff } = await shop.ok("get", "/shop/staff");
  await shop.ok("del", `/shop/staff/${staff[0].id}`);
  assert.equal((await cook.get("/shop/live")).status, 401, "gone as soon as they are removed");
  // Someone from support can look inside the app, and it says so.
  await admin.ok("post", `/admin/shops/${shop.id}/enter`);
  assert.equal((await admin.ok("get", "/shop/boot")).me.support, true);
  assert.ok((await admin.ok("get", "/admin/audit")).rows.some(r => /opened/i.test(r.what)));
});
test("the owner's password can't be guessed, and a sign-in to the panel ends within a day", async () => {
  const { w, admin } = await market(),
    guess = w.client("9.9.9.9");
  let last;
  for (let i = 0; i < 12; i++) last = await guess.post("/auth/admin", { password: `guess ${i}` });
  assert.equal(last.status, 429);
  assert.equal((await admin.get("/admin/boot")).status, 200);
  w.go(DAY);
  assert.equal((await admin.get("/admin/boot")).status, 401);
});
