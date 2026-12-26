import { DAY, Refuse, clean, fromIstDate } from "../../core/util.js";
import { newId } from "../../core/crypto.js";
import { couponText } from "../../core/pricing.js";
import { audit, limit, need, photoUrl, saveSettings } from "../base.js";
import { dropCatalog } from "../catalog.js";
import { saveOffer } from "../restaurant/offers.js";
import { admin } from "./access.js";
// Bringing people in and back: offers Agamani pays for, the pictures at the top of the app, and messages to everyone.

const offers = async c => ({
  offers: (await c.db.all("coupons", {}, { order: "created desc", limit: 200 })).map(k => ({
    code: k.id,
    rid: k.rid,
    on: k.active,
    used: k.used,
    text: couponText(k),
    ...k.data
  }))
});
async function putOffer(c) {
  const r = await saveOffer(c, null);
  await audit(c, "offer saved", r.offer.code);
  return offers(c);
}
async function dropOffer(c) {
  await c.db.del("coupons", c.params.code);
  dropCatalog(c.db);
  await audit(c, "offer deleted", c.params.code);
  return offers(c);
}

/* ---------- the customer app's first screen ---------- */
const TONES = ["dark", "red", "green", "gold"];
const bannerView = b => ({ id: b.id, on: b.active, pos: b.pos, ...b.data });
const banners = async c => ({
  banners: (await c.db.all("banners", {}, { order: "pos, created" })).map(bannerView),
  notice: c.s.home.notice
});
const dayOf = v => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? fromIstDate(v) : 0);
async function saveBanner(c) {
  const b = c.body,
    title = clean(b.title, 40),
    link = clean(b.link, 80);
  if (title.length < 2) throw new Refuse("Write the big words first.");
  if (link && !/^\/[a-z0-9/-]*$/i.test(link)) throw new Refuse("Choose where a tap leads.");
  const last = dayOf(b.endsOn),
    data = {
      title,
      text: clean(b.text, 80),
      cta: clean(b.cta, 20),
      link,
      photo: photoUrl(c, b.photo),
      tone: TONES.includes(b.tone) ? b.tone : "dark",
      starts: dayOf(b.startsOn),
      startsOn: dayOf(b.startsOn) ? b.startsOn : "",
      ends: last ? last + DAY - 1 : 0,
      endsOn: last ? b.endsOn : ""
    };
  if (!data.photo) throw new Refuse("Add a photo. The banner is made of it.");
  const old = b.id ? need(await c.db.get("banners", String(b.id)), "That banner") : null;
  if (old) await c.db.set("banners", old.id, { active: b.on !== false, data });
  else {
    const n = await c.db.count("banners", {});
    if (n >= 12) throw new Refuse("Twelve banners is the most. Delete one first.", 409);
    await c.db.add("banners", { id: newId(), active: b.on !== false, pos: n, created: c.now, data });
  }
  await audit(c, old ? "banner changed" : "banner added", "", { title });
  return banners(c);
}
async function dropBanner(c) {
  await c.db.del("banners", c.params.id);
  await audit(c, "banner deleted", "");
  return banners(c);
}
async function orderBanners(c) {
  for (const [i, id] of (Array.isArray(c.body.ids) ? c.body.ids : []).slice(0, 20).entries())
    await c.db.set("banners", String(id), { pos: i });
  return banners(c);
}
async function saveNotice(c) {
  await saveSettings(c, { home: { notice: c.body.notice } });
  await audit(c, "notice changed", "", { notice: c.s.home.notice });
  return banners(c);
}

/* ---------- a message to everyone ---------- */
const PARTY = { user: "customers", resto: "restaurants", rider: "riders" };
const blasts = async c => ({
  blasts: (await c.db.all("blasts", {}, { order: "created desc", limit: 40 })).map(b => ({
    id: b.id,
    party: b.party,
    by: b.who,
    at: b.created,
    ...b.data
  })),
  reach: Object.fromEntries(
    await Promise.all(Object.keys(PARTY).map(async k => [k, await c.db.count("pushes", { kind: k })]))
  )
});
async function sendBlast(c) {
  const b = c.body,
    party = PARTY[b.party] ? b.party : null,
    title = clean(b.title, 60),
    body = clean(b.body, 180),
    url = clean(b.url, 80);
  if (!party) throw new Refuse("Choose who to write to.");
  if (title.length < 3 || body.length < 3) throw new Refuse("Write a title and a message.");
  if (url && !/^\/[a-z0-9/-]*$/i.test(url)) throw new Refuse("Choose where a tap leads.");
  await limit(
    c,
    `blast:${party}`,
    4,
    DAY,
    "Four messages a day is the most. People turn off apps that write too often."
  );
  const subs = await c.db.all("pushes", { kind: party }, { order: "created desc", limit: 3000 }),
    home = { user: "/", resto: "/restaurant", rider: "/rider" }[party],
    row = await c.db.add("blasts", {
      id: newId(),
      party,
      who: c.admin.name,
      created: c.now,
      data: { title, body, url, phones: subs.length }
    });
  c.after(async () => {
    const gone = [];
    for (let i = 0; i < subs.length; i += 40)
      await Promise.all(
        subs.slice(i, i + 40).map(async s => {
          const r = await c.io.push(s.data, { title, body, url: url || home, tag: `news-${row.id}` });
          if (r === "gone") gone.push(s.id);
        })
      );
    if (gone.length) await c.db.del("pushes", { id: gone });
  });
  await audit(c, `message sent to ${PARTY[party]}`, "", { title, phones: subs.length });
  return blasts(c);
}
async function dropBlast(c) {
  await c.db.del("blasts", c.params.id);
  return blasts(c);
}
export const growthRoutes = {
  "GET /admin/offers": admin("growth", offers),
  "POST /admin/offers": admin("growth", putOffer),
  "DELETE /admin/offers/:code": admin("growth", dropOffer),
  "GET /admin/banners": admin("growth", banners),
  "POST /admin/banners": admin("growth", saveBanner),
  "POST /admin/banners/order": admin("growth", orderBanners),
  "DELETE /admin/banners/:id": admin("growth", dropBanner),
  "POST /admin/notice": admin("growth", saveNotice),
  "GET /admin/blasts": admin("growth", blasts),
  "POST /admin/blasts": admin("growth", sendBlast),
  "DELETE /admin/blasts/:id": admin("growth", dropBlast)
};
