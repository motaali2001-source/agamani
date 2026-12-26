import { Refuse, clean, toInt } from "../../core/util.js";
import { ALL_AREAS, TEAM, areasOf } from "../../core/access.js";
import { checkPass, hashPass, newId, newPassword } from "../../core/crypto.js";
import { audit, limit, need, wantEmail, wantName, wantPassword } from "../base.js";
import { admin } from "./access.js";
// The people who run Agamani with the owner. Only the owner can add, change or stop them.

const view = m => ({
  id: m.id,
  name: m.name,
  email: m.email,
  role: m.role,
  title: TEAM[m.role]?.name || "Their own mix",
  areas: areasOf(m),
  refundMax: m.data.refundMax || 0,
  on: m.active,
  seen: m.seen,
  created: m.created
});
const list = async c => ({ team: (await c.db.all("team", {}, { order: "created" })).map(view) });
const signOut = (c, id) => c.db.del("sessions", { kind: "admin", who: id });
/** The part of the form that decides what someone may do. */
function readAccess(b) {
  const role = TEAM[b.role] ? b.role : "own",
    areas = (Array.isArray(b.areas) ? b.areas : []).filter(a => ALL_AREAS.includes(a));
  if (role === "own" && !areas.length) throw new Refuse("Choose at least one part of the panel.");
  return { role, data: { areas: role === "own" ? areas : [], refundMax: toInt(b.refundMax, 0, 0, 5000000) } };
}
async function add(c) {
  const email = wantEmail(c.body.email),
    pass = newPassword();
  if (await c.db.one("team", { email })) throw new Refuse("That email already has a sign-in.", 409, "taken");
  if ((await c.db.count("team", {})) >= 30) throw new Refuse("Thirty people is the most.", 409);
  const m = await c.db.add("team", {
    id: newId(),
    name: wantName(c.body.name, "their name"),
    email,
    pass: await hashPass(pass),
    active: true,
    created: c.now,
    ...readAccess(c.body)
  });
  await audit(c, "team member added", m.id, { name: m.name, role: m.role });
  return { member: view(m), password: pass };
}
async function save(c) {
  const m = need(await c.db.get("team", c.params.id), "That person"),
    b = c.body,
    patch = {};
  if (b.name !== undefined) patch.name = wantName(b.name, "their name");
  if (b.role !== undefined || b.areas !== undefined || b.refundMax !== undefined)
    Object.assign(
      patch,
      readAccess({ role: m.role, areas: m.data.areas, refundMax: m.data.refundMax, ...b })
    );
  if (b.on !== undefined) patch.active = !!b.on;
  const next = await c.db.set("team", m.id, patch);
  if (b.on === false) await signOut(c, m.id);
  await audit(c, "team member changed", m.id, { name: m.name, role: next.role, on: next.active });
  return { member: view(next) };
}
async function newPass(c) {
  const m = need(await c.db.get("team", c.params.id), "That person"),
    pass = newPassword();
  await c.db.set("team", m.id, { pass: await hashPass(pass) });
  await signOut(c, m.id);
  await audit(c, "team member's password changed", m.id, { name: m.name });
  return { member: view(m), password: pass };
}
async function drop(c) {
  const m = need(await c.db.get("team", c.params.id), "That person");
  await signOut(c, m.id);
  await c.db.del("team", m.id);
  await audit(c, "team member removed", m.id, { name: m.name });
  return list(c);
}
/** A team member changes their own password. The owner's is set in Vercel. */
async function myPassword(c) {
  if (c.admin.owner) throw new Refuse("Your password is ADMIN_PASSWORD in Vercel. Change it there.", 409);
  await limit(c, `newpass:${c.admin.id}`, 8, 36e5);
  const m = await c.db.get("team", c.admin.id);
  if (!(await checkPass(String(c.body.old || ""), m.pass)))
    throw new Refuse("The current password isn't right.", 400, "bad_login");
  await c.db.set("team", m.id, { pass: await hashPass(wantPassword(clean(c.body.password, 200))) });
  return { ok: true };
}
export const teamRoutes = {
  "GET /admin/team": admin("team", list),
  "POST /admin/team": admin("team", add),
  "POST /admin/team/:id": admin("team", save),
  "POST /admin/team/:id/password": admin("team", newPass),
  "DELETE /admin/team/:id": admin("team", drop),
  "POST /admin/my-password": admin("", myPassword)
};
