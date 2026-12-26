import { DAY, Refuse } from "../core/util.js";
import { audit, limit, need, whoIs } from "./base.js";
import { paperRoutes } from "./papers.js";
import { keepPublic, readPhoto } from "./pictures.js";
import { tick } from "./tick.js";
import { placePageHtml, sitemap } from "./pages.js";
// Routes that belong to no single app: health, timers, photos, share previews.

/** "photo" stays until it is replaced. "proof" (food at the door) and "help" (a problem) are cleared after 90 days. */
async function savePhoto(c) {
  const kind = ["proof", "help"].includes(c.body.kind) ? c.body.kind : "photo",
    staff = (await whoIs(c, "resto")) || (await whoIs(c, "rider")) || (await whoIs(c, "admin")),
    who = staff || (kind === "help" && c.user);
  if (!who) throw new Refuse("Please sign in first.", 401, "sign_in");
  await limit(c, `photo:${who.id}`, staff ? 200 : 12, DAY);
  return { url: await keepPublic(c, readPhoto(c.body.data), kind, who.id) };
}
async function showPhoto(c) {
  const p = need(await c.db.get("photos", c.params.id), "That photo");
  c.out.file = { type: p.type, base64: p.body, cache: "public, max-age=31536000, immutable" };
}
async function health(c) {
  const start = Date.now();
  await c.db.get("settings", "main");
  return { ok: true, db: Date.now() - start, preview: c.s.preview, time: new Date(c.now).toISOString() };
}

export const commonRoutes = {
  "GET /health": health,
  "GET /tick": async c => {
    await tick(c);
    return { ok: true };
  },
  "POST /photo": savePhoto,
  "GET /photo/:id": showPhoto,
  ...paperRoutes,
  "GET /page/r/:slug": placePageHtml,
  "GET /page/sitemap": sitemap,
  "POST /oops": async c => {
    // errors from the apps, so problems on real phones aren't invisible
    await limit(c, `oops:${c.ip}`, 20, DAY);
    await audit({ ...c, actor: "app" }, "app error", String(c.body.app || "").slice(0, 20), {
      message: String(c.body.message || "").slice(0, 400),
      where: String(c.body.where || "").slice(0, 200),
      ua: c.ua.slice(0, 160)
    });
    return { ok: true };
  }
};
