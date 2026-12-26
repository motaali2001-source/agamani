import { Refuse } from "../../core/util.js";
import { hashPass, newPassword } from "../../core/crypto.js";
import { audit, need, wantPhone } from "../base.js";
// What restaurants and riders have in common in the panel.

/** A new password, shown once. Whoever was signed in with the old one is signed out. */
export const newPass = (table, kind) => async c => {
  const row = need(await c.db.get(table, c.params.id), "That account"),
    pass = newPassword();
  if (!row.phone && c.body.phone) await c.db.set(table, row.id, { phone: wantPhone(c.body.phone) });
  else if (!row.phone)
    throw new Refuse("Add a mobile number first. It is what they sign in with.", 400, "bad_phone");
  await c.db.set(table, row.id, { pass: await hashPass(pass) });
  await c.db.del("sessions", { kind, who: row.id });
  await audit(c, "new password made", row.id, { kind });
  return { password: pass, phone: row.phone || c.body.phone };
};
