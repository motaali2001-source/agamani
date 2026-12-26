// A route of the owner's panel. `area` is the part of the panel it belongs to: see AREAS in core/access.js.
// Without one, anybody who is signed in may use it, and the route decides for itself what to show them.
export const admin = (area, run) => ({ who: "admin", need: area, run });
export const may = (c, area) => c.admin.areas.includes(area);
/** The last things written down about one restaurant, rider, customer or order. */
export const historyOf = async (c, ref, limit = 30) =>
  (await c.db.all("audit", { ref }, { order: "created desc", limit })).map(r => ({
    id: r.id,
    who: r.who,
    what: r.what,
    at: r.created,
    data: r.data
  }));
