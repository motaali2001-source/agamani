import { Refuse } from "../../core/util.js";
import { JOBS } from "../../core/access.js";
import { hashPass, newId, newPassword } from "../../core/crypto.js";
import { audit, limit, need, wantName, wantPhone } from "../base.js";
import { shop } from "./access.js";
// People who work here. Each signs in with their own number, sees only their part, and can be stopped at any time.

const view = p => ({
  id: p.id,
  name: p.name,
  phone: p.phone,
  job: p.role,
  title: JOBS[p.role].name,
  on: p.active,
  seen: p.seen
});
const wantJob = v => {
  if (!["manager", "kitchen"].includes(v)) throw new Refuse("Choose what they do.");
  return v;
};
const mine = async c => {
  const p = need(await c.db.get("staff", c.params.id), "That person");
  if (p.rid !== c.shop.id) throw new Refuse("That person wasn't found.", 404, "not_found");
  return p;
};
const signOut = (c, id) => c.db.del("sessions", { kind: "resto", sub: id });
const list = async c => ({
  staff: (await c.db.all("staff", { rid: c.shop.id }, { order: "created" })).map(view)
});
async function add(c) {
  await limit(c, `staff:${c.shop.id}`, 30, 864e5);
  const name = wantName(c.body.name, "their name"),
    phone = wantPhone(c.body.phone),
    role = wantJob(c.body.job),
    pass = newPassword();
  if ((await c.db.count("staff", { rid: c.shop.id })) >= 20)
    throw new Refuse("You can add up to 20 people.", 409);
  if ((await c.db.one("staff", { phone })) || (await c.db.one("restaurants", { phone })))
    throw new Refuse("That number already has a restaurant sign-in.", 409, "taken");
  const p = await c.db.add("staff", {
    id: newId(),
    rid: c.shop.id,
    name,
    phone,
    pass: await hashPass(pass),
    role,
    active: true,
    created: c.now
  });
  await audit(c, "restaurant staff added", c.shop.id, { name, role });
  return { person: view(p), password: pass };
}
async function save(c) {
  const p = await mine(c),
    patch = {};
  if (c.body.name !== undefined) patch.name = wantName(c.body.name, "their name");
  if (c.body.job !== undefined) patch.role = wantJob(c.body.job);
  if (c.body.on !== undefined) patch.active = !!c.body.on;
  const next = await c.db.set("staff", p.id, patch);
  if (patch.active === false) await signOut(c, p.id);
  await audit(c, "restaurant staff changed", c.shop.id, { name: p.name, ...patch });
  return { person: view(next) };
}
async function newPass(c) {
  const p = await mine(c),
    pass = newPassword();
  await c.db.set("staff", p.id, { pass: await hashPass(pass) });
  await signOut(c, p.id);
  return { person: view(p), password: pass };
}
async function drop(c) {
  const p = await mine(c);
  await signOut(c, p.id);
  await c.db.del("staff", p.id);
  await audit(c, "restaurant staff removed", c.shop.id, { name: p.name });
  return { ok: true };
}
export const staffRoutes = {
  "GET /shop/staff": shop(list, "staff"),
  "POST /shop/staff": shop(add, "staff"),
  "POST /shop/staff/:id": shop(save, "staff"),
  "POST /shop/staff/:id/password": shop(newPass, "staff"),
  "DELETE /shop/staff/:id": shop(drop, "staff")
};
