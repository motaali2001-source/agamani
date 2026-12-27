import test from "node:test";
import assert from "node:assert/strict";
import { DAY, HOME, PIXEL, closeWorld, market, world } from "../world.mjs";
import { SAFETY, poseFor } from "../../lib/core/papers.js";
// Checking who rides: papers one at a time, pictures only the right people can open, and a photo before each day's work.

test.after(closeWorld);
const day = t => new Date(t + 330 * 60e3).toISOString().slice(0, 10);

/** Somebody who has just joined, with helpers for each step. */
async function joiner(w, vehicle = "Motorcycle", phone = "9811100001") {
  const me = w.client();
  await me.ok("post", "/ride/apply", {
    name: "Nitai Das",
    phone,
    password: "long enough 1",
    vehicle,
    plate: "WB 33 C 4321",
    agree: true
  });
  me.id = (await me.ok("get", "/ride/boot")).rider.id;
  me.picture = async () => (await me.ok("post", "/vault", { as: "rider", data: PIXEL })).id;
  me.paper = async (kind, more = {}) => {
    const sides = ["id", "licence"].includes(kind) ? ["front", "back"] : [kind === "face" ? "face" : "front"],
      files = {};
    for (const side of sides) files[side] = await me.picture();
    const row = await me.ok("post", "/ride/papers", { kind, files, ...more });
    return { ...row.paper, files };
  };
  me.about = () =>
    me.ok("post", "/ride/profile", {
      born: "1999-04-12",
      home: "12 Library Road, Panskura",
      contactName: "Gour Das",
      contact: "9830044556"
    });
  me.safety = () => me.ok("post", "/ride/safety", { answers: SAFETY.map(q => q.right) });
  me.all = async () => [
    await me.paper("face"),
    await me.paper("id", { type: "Voter ID", number: "4F2K" }),
    await me.paper("licence", { number: "WB33 2020 0012345", expires: day(w.now + 400 * DAY) }),
    await me.paper("rc", { number: "WB 33 C 4321" }),
    await me.paper("insurance", { expires: day(w.now + 90 * DAY) })
  ];
  return me;
}

test("nobody is approved until every paper has been checked, one by one", async () => {
  const { w, admin } = await market(),
    me = await joiner(w),
    approve = () => admin.post(`/admin/riders/${me.id}`, { status: "live" });
  assert.equal((await approve()).code, "not_ready");
  const papers = await me.all();
  await me.about();
  assert.equal((await me.post("/ride/safety", { answers: SAFETY.map(() => 0) })).code, "not_passed");
  await me.safety();
  const queue = await admin.ok("get", "/admin/riders-waiting");
  assert.equal(queue.rows[0].waiting.length, 5);
  assert.match((await approve()).error, /Not everything is checked yet/);
  for (const p of papers) await admin.ok("post", `/admin/rider-papers/${p.id}`, { state: "ok" });
  assert.equal((await approve()).status, 200);
  assert.ok(w.told.some(t => t.who === me.id && t.title === "You're approved"));
  const { rider } = await me.ok("get", "/ride/boot");
  assert.equal(rider.stop.code, "need_selfie", "and there is a photo before each day's work");
  assert.match(rider.photo, /^\/api\/photo\//, "the checked face is the one customers see");
});
test("a paper that isn't right goes back with a reason, and can be sent again", async () => {
  const { w, admin } = await market(),
    me = await joiner(w, "Bicycle"),
    first = await me.paper("id", { type: "PAN card", number: "4F2K" });
  assert.match(
    (await admin.post(`/admin/rider-papers/${first.id}`, { state: "fix" })).error,
    /what is wrong/
  );
  await admin.ok("post", `/admin/rider-papers/${first.id}`, { state: "fix", note: "The photo is blurry" });
  const step = (await me.ok("get", "/ride/boot")).rider.steps.find(s => s.kind === "id");
  assert.deepEqual([step.state, step.note], ["fix", "The photo is blurry"]);
  const second = await me.paper("id", { type: "PAN card", number: "4F2K" });
  assert.equal((await admin.post(`/admin/rider-papers/${first.id}`, { state: "ok" })).code, "changed");
  await admin.ok("post", `/admin/rider-papers/${second.id}`, { state: "ok" });
  assert.equal(await w.db.get("vault", first.files.front), null, "the replaced picture is gone");
});
test("pictures of papers open only for their owner and the people who check them", async () => {
  const { w, admin, shop, ravi } = await market(),
    me = await joiner(w),
    other = await joiner(w, "Bicycle", "9811100002"),
    { files } = await me.paper("id", { type: "Voter ID", number: "4F2K" }),
    path = `/vault/${files.front}`;
  assert.match((await me.ok("get", path)).data, /^data:image/);
  assert.match((await admin.ok("get", path)).data, /^data:image/);
  for (const [who, client] of Object.entries({ other, shop, ravi, nobody: w.client() }))
    assert.equal((await client.get(path)).status, 404, who);
  const mate = await admin.ok("post", "/admin/team", {
      name: "Mou Pal",
      email: "mou@example.com",
      role: "finance"
    }),
    finance = w.client();
  await finance.ok("post", "/auth/admin", { email: "mou@example.com", password: mate.password });
  assert.equal((await finance.get(path)).status, 404, "nor for a team member with another job");
  assert.equal(
    (await other.post("/ride/papers", { kind: "id", files, type: "Voter ID", number: "4F2K" })).code,
    "need_photo",
    "and nobody can hand in somebody else's picture"
  );
});
test("a full Aadhaar number is never written down", async () => {
  const { w } = await market(),
    me = await joiner(w, "Bicycle"),
    files = { front: await me.picture(), back: await me.picture() },
    r = await me.post("/ride/papers", {
      kind: "id",
      files,
      type: "Masked Aadhaar",
      number: "1234 5678 9012"
    });
  const rows = JSON.stringify(await w.db.all("papers", {}));
  assert.doesNotMatch(rows, /1234 ?5678/);
  if (r.status === 200) assert.ok(r.paper.number.length <= 4);
});
test("each day starts with a new photo, and one of somebody else stops the account", async () => {
  const { w, admin } = await market(),
    rider = await w.rider(admin),
    on = () => rider.post("/ride/online", { on: true, ...HOME });
  assert.equal((await on()).status, 200);
  w.go(DAY); // the phone was put away without going off duty
  assert.equal((await rider.ok("get", "/ride/live")).online, false);
  assert.equal((await on()).code, "need_selfie", "yesterday's photo doesn't count today");
  await rider.ok("post", "/ride/duty-photo", { data: PIXEL });
  assert.equal((await on()).status, 200);
  const boss = await w.admin(), // yesterday's sign-in to the panel has ended
    { duty } = await boss.ok("get", `/admin/riders/${rider.id}`);
  assert.equal(duty.length, 2);
  assert.equal(duty[0].pose, poseFor(rider.id, w.now));
  await boss.ok("post", `/admin/rider-papers/${duty[0].id}`, { state: "fix", note: "This isn't Sona" });
  assert.equal((await rider.get("/ride/live")).status, 401, "signed out at once");
  assert.equal((await w.db.get("riders", rider.id)).status, "blocked");
});
test("a licence that runs out stops the rider, after two warnings", async () => {
  const { w, admin } = await market(),
    me = await joiner(w),
    papers = await me.all(); // the insurance is good for 90 days
  await me.about();
  await me.safety();
  for (const p of papers) await admin.ok("post", `/admin/rider-papers/${p.id}`, { state: "ok" });
  await admin.ok("post", `/admin/riders/${me.id}`, { status: "live" });
  const start = async () => {
      await me.ok("post", "/auth/password", {
        kind: "rider",
        phone: "9811100001",
        password: "long enough 1"
      });
      await me.ok("post", "/ride/duty-photo", { data: PIXEL });
      return me.post("/ride/online", { on: true, ...HOME });
    },
    warned = () => w.told.filter(t => t.who === me.id && /runs out on/.test(t.title)).length,
    tick = () => w.client().ok("get", "/tick");
  assert.equal((await start()).status, 200);
  w.go(80 * DAY);
  await tick();
  assert.equal(warned(), 1, "two weeks before");
  w.go(DAY);
  await tick();
  assert.equal(warned(), 1, "but not every day");
  w.go(7 * DAY);
  await tick();
  assert.equal(warned(), 2, "and again in the last three days");
  w.go(5 * DAY);
  const late = await start();
  assert.equal(late.code, "need_papers");
  assert.match(late.error, /insurance ran out/i);
  const fresh = await me.paper("insurance", { expires: day(w.now + 365 * DAY) });
  assert.equal((await start()).code, "need_papers", "sending it isn't enough");
  await (await w.admin()).ok("post", `/admin/rider-papers/${fresh.id}`, { state: "ok" });
  assert.equal((await start()).status, 200);
});
test("riders approved before papers were asked for get a week, and support can switch the checks off", async () => {
  const w = await world(),
    admin = await w.admin(),
    { rider, password } = await admin.ok("post", "/admin/riders", { name: "Old Hand", phone: "9600000009" }),
    me = w.client();
  await w.db.set("riders", rider.id, { status: "live" }); // how the earlier version left them
  await me.ok("post", "/auth/password", { kind: "rider", phone: "9600000009", password });
  assert.ok((await me.ok("get", "/ride/boot")).rider.graceTill > w.now + 6 * DAY);
  const start = async () => {
    await me.post("/ride/duty-photo", { data: PIXEL });
    return me.post("/ride/online", { on: true, ...HOME });
  };
  assert.equal((await start()).status, 200, "they can work while they send them");
  w.go(8 * DAY);
  assert.equal((await start()).code, "need_papers");
  await (
    await w.admin()
  ).ok("post", "/admin/settings", { verify: { papers: false, safety: false, selfie: false } });
  await me.ok("post", "/ride/profile", {
    born: "1990-01-01",
    home: "5 Bazar Road, Panskura",
    contactName: "Mina Das",
    contact: "9830011111"
  });
  assert.equal((await me.post("/ride/online", { on: true, ...HOME })).status, 200);
});
