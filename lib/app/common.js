import { DAY, Refuse } from "../core/util.js";
import { newId } from "../core/crypto.js";
import { audit, limit, need, whoIs } from "./base.js";
import { tick } from "./tick.js";
import { placePageHtml, sitemap } from "./pages.js";
// Routes that belong to no single app: health, timers, photos, share previews.

const KINDS = [
  ["image/jpeg", b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/png", b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  [
    "image/webp",
    b => String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP"
  ]
];
/** Reads a data: URL and checks the bytes really are the picture type they claim to be. */
export function readPhoto(v) {
  const m = /^data:image\/[a-z]+;base64,([A-Za-z0-9+/=]+)$/.exec(String(v || ""));
  if (!m || m[1].length > 2_000_000)
    throw new Refuse(m ? "That photo is too large." : "Choose a photo.", 400, "bad_photo");
  const head = Uint8Array.from(atob(m[1].slice(0, 32)), x => x.charCodeAt(0)),
    type = KINDS.find(([, ok]) => ok(head))?.[0];
  if (!type) throw new Refuse("Use a JPG, PNG or WebP photo.", 400, "bad_photo");
  return { type, base64: m[1] };
}
/** "photo" stays until it is replaced. "proof" (food at the door) and "help" (a problem) are cleared after 90 days. */
async function savePhoto(c) {
  const kind = ["proof", "help"].includes(c.body.kind) ? c.body.kind : "photo",
    staff = (await whoIs(c, "resto")) || (await whoIs(c, "rider")) || (await whoIs(c, "admin")),
    who = staff || (kind === "help" && c.user);
  if (!who) throw new Refuse("Please sign in first.", 401, "sign_in");
  await limit(c, `photo:${who.id}`, staff ? 200 : 12, DAY);
  const photo = readPhoto(c.body.data),
    url = await c.io.photos.save({ ...photo, kind });
  if (url) return { url };
  const id = newId(20);
  await c.db.add("photos", { id, kind, who: who.id, type: photo.type, body: photo.base64, created: c.now });
  return { url: `/api/photo/${id}` };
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
