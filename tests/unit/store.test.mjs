// The two stores must behave the same. Postgres is tested when TEST_DATABASE_URL points at a throwaway database.
import test from "node:test";
import assert from "node:assert/strict";
import { memoryStore } from "../../lib/store/memory.js";

const kinds = [["memory", async () => memoryStore()]];
if (process.env.TEST_DATABASE_URL) {
  const { postgresStore } = await import("../../lib/store/postgres.js");
  kinds.push(["postgres", () => postgresStore(process.env.TEST_DATABASE_URL)]);
}
const id = () => Math.random().toString(36).slice(2, 12);

for (const [kind, open] of kinds)
  test(`store: ${kind}`, async t => {
    const db = await open(),
      tag = id(),
      a = id(),
      b = id(),
      phone = "9" + String(Date.now()).slice(-9);
    t.after(() => db.end?.());
    await t.test("adds, fills defaults and reads back", async () => {
      const u = await db.add("users", {
        id: a,
        name: tag,
        phone,
        created: 1767000000123,
        data: { x: [1, { y: 'it\'s "quoted"' }] }
      });
      assert.deepEqual(
        [u.credit, u.veg, u.email, u.created, u.data.x[1].y],
        [0, false, null, 1767000000123, 'it\'s "quoted"']
      );
      assert.deepEqual(await db.get("users", a), u);
    });
    await t.test("refuses a duplicate phone but allows many empty ones", async () => {
      await assert.rejects(db.add("users", { id: b, name: tag, phone }), e => e.code === "23505");
      assert.equal(await db.addOnce("users", { id: b, name: tag, phone }), null);
      await db.add("users", { id: b, name: tag, credit: 500, created: 5 });
      await db.add("users", { id: id(), name: tag, created: 6 });
    });
    await t.test("filters, sorts, limits", async () => {
      assert.equal(await db.count("users", { name: tag }), 3);
      assert.equal((await db.all("users", { name: tag }, { order: "created desc", limit: 1 }))[0].id, a);
      assert.equal((await db.all("users", { name: tag, id: [a, b], created: { lt: 10 } })).length, 1);
      assert.equal(
        (await db.all("users", { name: tag, or: [{ id: a }, { credit: { gte: 500 } }] })).length,
        2
      );
      assert.equal((await db.all("users", { name: tag, phone: null })).length, 2);
      assert.equal(
        (await db.all("users", { name: { like: tag.slice(1, 6).toUpperCase() }, phone: { not: null } }))
          .length,
        1
      );
      assert.equal((await db.all("users", { id: [] })).length, 0);
      assert.equal(await db.sum("users", "credit", { name: tag }), 500);
    });
    await t.test("changes a number only when the guard holds", async () => {
      assert.equal((await db.inc("users", b, { credit: -400 }, { credit: { gte: 400 } })).credit, 100);
      assert.equal(await db.inc("users", b, { credit: -400 }, { credit: { gte: 400 } }), null);
    });
    await t.test("a failed transaction leaves nothing behind", async () => {
      await assert.rejects(
        db.tx(async s => {
          await s.set("users", b, { name: tag + "!" });
          await s.add("audit", { id: tag, what: "x" });
          throw new Error("stop");
        })
      );
      assert.equal((await db.get("users", b)).name, tag);
      assert.equal(await db.get("audit", tag), null);
    });
    await t.test("two people taking the last one: only one wins", async () => {
      await db.set("users", b, { credit: 1 });
      const take = () =>
        db.tx(async s => {
          const u = await s.get("users", b, { lock: true });
          if (u.credit < 1) return false;
          await new Promise(r => setTimeout(r, 15));
          await s.set("users", b, { credit: u.credit - 1 });
          return true;
        });
      assert.deepEqual((await Promise.all([take(), take(), take()])).filter(Boolean).length, 1);
    });
    await t.test("updates many and deletes", async () => {
      assert.equal((await db.set("users", { name: tag }, { veg: true })).length, 3);
      assert.equal(await db.del("users", { name: tag }), 3);
    });
  });
