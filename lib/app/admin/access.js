// A route of the owner's panel. `area` is the part of the panel it belongs to: see AREAS in core/access.js.
// Without one, anybody who is signed in may use it, and the route decides for itself what to show them.
export const admin = (area, run) => ({ who: "admin", need: area, run });
export const may = (c, area) => c.admin.areas.includes(area);
const PEOPLE = { user: "users", resto: "restaurants", rider: "riders" },
  SOMEONE = /^(user|resto|rider):(\S+)(?: \((.+)\))?$/;
/**
 * What was written down, in names the team knows: "team:Mou Pal" becomes "Mou Pal", and "resto:x1 (Rakhi)" becomes
 * "Rakhi, Handi Mahal". about: the restaurant, rider, customer or order it was done to.
 */
export async function readable(c, rows) {
  const ids = [...new Set(rows.flatMap(r => [SOMEONE.exec(r.who)?.[2], r.ref]).filter(Boolean))],
    names = new Map();
  if (ids.length)
    for (const table of Object.values(PEOPLE))
      for (const x of await c.db.all(table, { id: ids })) names.set(x.id, x.name);
  const who = text => {
    if (text === "admin") return "Owner";
    if (text === "system") return "Agamani";
    if (text.startsWith("team:")) return text.slice(5);
    const [, , id, staff] = SOMEONE.exec(text) || [];
    return id ? [staff, names.get(id) || "A closed account"].filter(Boolean).join(", ") : text;
  };
  return rows.map(r => ({
    id: r.id,
    who: who(r.who),
    what: r.what,
    about: names.get(r.ref) || r.data?.name || (r.ref.length < 9 ? r.ref : ""),
    at: r.created,
    data: r.data
  }));
}
/** The last things written down about one restaurant, rider, customer or order. */
export const historyOf = async (c, ref, limit = 30) =>
  readable(c, await c.db.all("audit", { ref }, { order: "created desc", limit }));
