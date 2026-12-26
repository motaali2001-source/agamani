import { DAY } from "../core/util.js";

/** What the Agamani team wrote to everyone of one kind ("user", "resto" or "rider") in the last two weeks, newest first. */
export const newsFor = async (c, party) =>
  (
    await c.db.all(
      "blasts",
      { party, created: { gt: c.now - 14 * DAY } },
      { order: "created desc", limit: 10 }
    )
  ).map(n => ({ id: n.id, title: n.data.title, body: n.data.body, url: n.data.url, at: n.created }));
