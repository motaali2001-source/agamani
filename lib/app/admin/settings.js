import { DAY, Refuse, clean } from "../../core/util.js";
import { audit, saveSettings } from "../base.js";
import { dropCatalog } from "../catalog.js";
import { putSamples, removeSamples } from "../samples.js";
import { admin, readable } from "./access.js";
import { boot, setup } from "./overview.js";
// How the platform works, going live, and the record of who changed what.

async function putSettings(c) {
  const before = c.s;
  // Switching codes on with no way to send them would lock every customer out.
  if (c.body.signin?.code && !before.signin.code && !c.io.mail.ready && !c.io.sms.ready && !c.env.showCodes)
    throw new Refuse(
      "Add SMTP_USER and SMTP_PASS in Vercel first, so the codes can be sent.",
      409,
      "no_email"
    );
  const next = await saveSettings(c, c.body),
    changed = {};
  for (const k of Object.keys(next))
    if (JSON.stringify(next[k]) !== JSON.stringify(before[k])) changed[k] = next[k];
  dropCatalog(c.db);
  if (Object.keys(changed).length) await audit(c, "settings changed", "", changed);
  return { settings: next, setup: await setup(c) };
}
async function goLive(c) {
  if (c.body.on === false) {
    await saveSettings(c, { ...c.s, preview: true });
    await putSamples(c.db, c.now);
  } else {
    const missing = (await setup(c)).filter(x => x.must && !x.done);
    if (missing.length) throw new Refuse(`Finish this first: ${missing[0].text}.`, 409, "not_ready");
    if (c.body.sure !== "GO LIVE") throw new Refuse("Type GO LIVE to confirm.");
    await removeSamples(c);
    await saveSettings(c, { ...c.s, preview: false });
  }
  dropCatalog(c.db);
  await audit(c, c.body.on === false ? "preview mode on" : "went live");
  return boot(c);
}
/** One thing the panel's top bar can switch without opening settings: taking orders, or the rain fee. */
async function quick(c) {
  const { what, on, note } = c.body,
    patch = {
      ordering: { open: { ordering: !!on, ...(note !== undefined ? { note } : {}) } },
      rain: { surge: { on: !!on } }
    }[what];
  if (!patch) throw new Refuse("Unknown switch.");
  await saveSettings(c, patch);
  await audit(c, `${what === "ordering" ? "taking orders" : "rain fee"} turned ${on ? "on" : "off"}`);
  return { settings: c.s };
}
async function auditList(c) {
  const q = clean(c.query.q, 60),
    where = { what: { not: "app error" } };
  if (q) where.or = [{ what: { like: q } }, { who: { like: q } }];
  if (Number(c.query.before)) where.created = { lt: Number(c.query.before) };
  const rows = await c.db.all("audit", where, { order: "created desc", limit: 60 });
  return { rows: await readable(c, rows), more: rows.length === 60 ? rows[59].created : 0 };
}
/** What went wrong inside the apps on people's phones, the same problem counted once. */
async function problems(c) {
  const rows = await c.db.all(
      "audit",
      { what: "app error", created: { gte: c.now - 14 * DAY } },
      { order: "created desc", limit: 500 }
    ),
    same = new Map();
  for (const r of rows) {
    const k = `${r.ref}|${r.data.message}`,
      p = same.get(k) || {
        app: r.ref,
        message: r.data.message,
        where: r.data.where,
        ua: r.data.ua,
        n: 0,
        last: r.created
      };
    p.n++;
    same.set(k, p);
  }
  return { rows: [...same.values()].slice(0, 40) };
}
export const settingRoutes = {
  "POST /admin/settings": admin("settings", putSettings),
  "POST /admin/quick": admin("settings", quick),
  "POST /admin/live": admin("team", goLive),
  "GET /admin/audit": admin("settings", auditList),
  "GET /admin/problems": admin("settings", problems)
};
