import { DAY, Refuse, clean, cleanLines } from "../core/util.js";
import { newId, sha256 } from "../core/crypto.js";
import { limit, need, photoUrl, tell } from "./base.js";
// Talking to support, and notifications: the same for customers, restaurants and riders.

const ticketView = t => ({
  id: t.id,
  topic: t.topic,
  oid: t.oid || "",
  code: t.data.code || "",
  status: t.status,
  at: t.created,
  updated: t.updated,
  talk: t.data.talk || []
});
export function helpRoutes(kind, prefix, me) {
  return {
    [`GET ${prefix}/tickets`]: {
      who: kind,
      run: async c => ({
        tickets: (
          await c.db.all("tickets", { kind, who: me(c).id }, { order: "updated desc", limit: 30 })
        ).map(ticketView)
      })
    },
    [`POST ${prefix}/tickets`]: {
      who: kind,
      run: async c => {
        await limit(c, `ticket:${me(c).id}`, 10, DAY);
        const text = cleanLines(c.body.text, 1000),
          topic = clean(c.body.topic, 60) || "Help",
          photo = photoUrl(c, c.body.photo);
        if (text.length < 5) throw new Refuse("Tell us a little about the problem.");
        const o = c.body.oid ? await c.db.get("orders", String(c.body.oid)) : null,
          mine = o && [o.uid, o.rid, o.did].includes(me(c).id) ? o : null;
        const t = await c.db.add("tickets", {
          id: newId(),
          kind,
          who: me(c).id,
          oid: mine?.id || null,
          topic,
          status: "open",
          created: c.now,
          updated: c.now,
          data: {
            code: mine?.code || "",
            name: me(c).name,
            talk: [{ by: "them", text, at: c.now, ...(photo ? { photo } : {}) }]
          }
        });
        await tell(c, "admin", "admin", { title: `Help: ${topic}`, body: text, ring: true });
        return { ticket: ticketView(t) };
      }
    },
    [`POST ${prefix}/tickets/:id`]: {
      who: kind,
      run: async c => {
        const text = cleanLines(c.body.text, 1000);
        if (!text) throw new Refuse("Type a message first.");
        const t = await c.db.tx(async s => {
          const row = need(await s.get("tickets", c.params.id, { lock: true }), "That message");
          if (row.kind !== kind || row.who !== me(c).id) throw new Refuse("That message wasn't found.", 404);
          return s.set("tickets", row.id, {
            status: "open",
            updated: c.now,
            data: { ...row.data, talk: [...row.data.talk, { by: "them", text, at: c.now }].slice(-100) }
          });
        });
        await tell(c, "admin", "admin", { title: `Reply: ${t.topic}`, body: text });
        return { ticket: ticketView(t) };
      }
    }
  };
}
/** Remembers this browser for notifications. */
export const pushRoute = (kind, me) => ({
  who: kind,
  run: async c => {
    const sub = c.body.sub,
      url = String(sub?.endpoint || "");
    if (!/^https:\/\//.test(url) || url.length > 600 || !sub.keys?.p256dh || !sub.keys?.auth)
      throw new Refuse("This browser can't receive notifications.");
    const id = await sha256(url),
      row = {
        kind,
        who: me(c).id,
        created: c.now,
        data: {
          endpoint: url,
          keys: { p256dh: clean(sub.keys.p256dh, 200), auth: clean(sub.keys.auth, 100) }
        }
      };
    if (!(await c.db.set("pushes", id, row))) await c.db.addOnce("pushes", { id, ...row });
    return { ok: true };
  }
});
