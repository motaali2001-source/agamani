import { cleanLines } from "../../core/util.js";
import { audit, need, tell } from "../base.js";
import { admin } from "./access.js";
// Messages from customers, restaurants and riders, and what customers wrote about their food.

const tickets = async c => {
  const where = {};
  if (["open", "answered", "closed"].includes(c.query.status)) where.status = c.query.status;
  if (["user", "resto", "rider"].includes(c.query.kind)) where.kind = c.query.kind;
  const list = await c.db.all("tickets", where, { order: "updated desc", limit: 100 });
  return {
    open: await c.db.count("tickets", { status: "open" }),
    tickets: list.map(t => ({
      id: t.id,
      kind: t.kind,
      who: t.who,
      name: t.data.name || "",
      code: t.data.code || "",
      oid: t.oid || "",
      topic: t.topic,
      status: t.status,
      at: t.created,
      updated: t.updated,
      talk: t.data.talk || [],
      by: t.data.by || ""
    }))
  };
};
async function answerTicket(c) {
  const text = cleanLines(c.body.text, 1000),
    t = await c.db.tx(async s => {
      const row = need(await s.get("tickets", c.params.id, { lock: true }), "That message");
      return s.set("tickets", row.id, {
        status: c.body.close ? "closed" : text ? "answered" : row.status,
        updated: c.now,
        data: {
          ...row.data,
          by: c.admin.name,
          talk: text ? [...row.data.talk, { by: "us", who: c.admin.name, text, at: c.now }] : row.data.talk
        }
      });
    });
  if (text)
    await tell(c, t.kind, t.who, {
      title: "Agamani support replied",
      body: text,
      url: t.kind === "user" ? "/help" : ""
    });
  return tickets(c);
}
const reviews = async c => {
  const where = {};
  if (c.query.only === "low") where.food = { lte: 2 };
  if (c.query.only === "hidden") where.hidden = true;
  if (c.query.only === "words") where.body = { not: "" };
  const rows = await c.db.all("reviews", where, { order: "created desc", limit: 100 }),
    names = new Map((await c.db.all("restaurants", {})).map(r => [r.id, r.name]));
  return {
    reviews: rows.map(r => ({
      id: r.id,
      rid: r.rid,
      rest: names.get(r.rid) || "",
      tags: r.data.tags || [],
      food: r.food,
      ride: r.ride,
      body: r.body,
      reply: r.reply,
      hidden: r.hidden,
      name: r.data.name,
      code: r.data.code,
      oid: r.oid,
      at: r.created
    }))
  };
};
async function hideReview(c) {
  need(await c.db.set("reviews", c.params.id, { hidden: !!c.body.hidden }), "That review");
  await audit(c, c.body.hidden ? "review hidden" : "review shown", c.params.id);
  return reviews(c);
}

export const supportRoutes = {
  "GET /admin/tickets": admin("support", tickets),
  "POST /admin/tickets/:id": admin("support", answerTicket),
  "GET /admin/reviews": admin("support", reviews),
  "POST /admin/reviews/:id": admin("support", hideReview)
};
