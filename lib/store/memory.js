import { TABLES, UNIQUE, fill } from "./schema.js";
// The same store interface as postgres.js, kept in memory. Runs the unit tests, `npm run dev` without a database, and the try-it demo.
const copy = v => structuredClone(v);
function passes(row, where) {
  for (const [k, w] of Object.entries(where || {})) {
    if (k === "or") {
      if (!w.some(x => passes(row, x))) return false;
      continue;
    }
    const v = row[k];
    if (w === null) {
      if (v !== null) return false;
    } else if (Array.isArray(w)) {
      if (!w.includes(v)) return false;
    } else if (typeof w === "object") {
      if (w.gt !== undefined && !(v > w.gt)) return false;
      if (w.gte !== undefined && !(v >= w.gte)) return false;
      if (w.lt !== undefined && !(v < w.lt)) return false;
      if (w.lte !== undefined && !(v <= w.lte)) return false;
      if (w.not !== undefined && (w.not === null ? v === null : v === w.not)) return false;
      if (w.nin && w.nin.includes(v)) return false;
      if (
        w.like !== undefined &&
        !String(v ?? "")
          .toLowerCase()
          .includes(String(w.like).toLowerCase())
      )
        return false;
    } else if (v !== w) return false;
  }
  return true;
}
function sorter(order) {
  const keys = order.split(",").map(s => s.trim().split(" "));
  return (a, b) => {
    for (const [k, d] of keys) if (a[k] !== b[k]) return (a[k] > b[k] ? 1 : -1) * (d === "desc" ? -1 : 1);
    return 0;
  };
}
/** start: rows by table, as dump() gives them. onWrite(table) is told about every change. */
export function memoryStore(start = null, onWrite = null) {
  const tables = Object.fromEntries(
    Object.keys(TABLES).map(t => [t, new Map((start?.[t] || []).map(r => [r.id, fill(t, r)]))])
  );
  let queue = Promise.resolve();
  const clash = (t, row) =>
    (UNIQUE[t] || []).find(
      c =>
        row[c] !== null &&
        row[c] !== "" &&
        [...tables[t].values()].some(r => r.id !== row.id && r[c] === row[c])
    );
  const fail = c => Object.assign(new Error(`duplicate ${c}`), { code: "23505", column: c });

  function make(undo) {
    const put = (t, id, row) => {
      const old = tables[t].get(id);
      undo?.push(() => (old ? tables[t].set(id, old) : tables[t].delete(id)));
      if (row) tables[t].set(id, row);
      else tables[t].delete(id);
      onWrite?.(t);
    };
    const pick = (t, w) =>
      typeof w === "string"
        ? tables[t].has(w)
          ? [tables[t].get(w)]
          : []
        : [...tables[t].values()].filter(r => passes(r, w));
    const self = {
      get: async (t, id) => {
        const r = tables[t].get(id);
        return r ? copy(r) : null;
      },
      one: async (t, where, { order } = {}) => {
        const r = pick(t, where);
        if (order) r.sort(sorter(order));
        return r[0] ? copy(r[0]) : null;
      },
      all: async (t, where = {}, { order, limit = 5000, offset = 0 } = {}) => {
        const r = pick(t, where);
        if (order) r.sort(sorter(order));
        return r.slice(offset, offset + limit).map(copy);
      },
      count: async (t, where = {}) => pick(t, where).length,
      sum: async (t, col, where = {}) => pick(t, where).reduce((a, r) => a + r[col], 0),
      add: async (t, row) => {
        const r = copy(fill(t, row));
        if (tables[t].has(r.id)) throw fail("id");
        const c = clash(t, r);
        if (c) throw fail(c);
        put(t, r.id, r);
        return copy(r);
      },
      addOnce: async (t, row) => {
        const r = copy(fill(t, row));
        if (tables[t].has(r.id) || clash(t, r)) return null;
        put(t, r.id, r);
        return copy(r);
      },
      addAll: async (t, rows) => {
        for (const row of rows) await self.addOnce(t, row);
      },
      set: async (t, where, patch) => {
        const out = [];
        for (const k of Object.keys(patch)) if (!TABLES[t][k]) throw new Error(`${t} has no column ${k}`);
        for (const old of pick(t, where)) {
          const r = { ...old, ...copy(patch) };
          const c = clash(t, r);
          if (c) throw fail(c);
          put(t, r.id, r);
          out.push(copy(r));
        }
        return typeof where === "string" ? out[0] || null : out;
      },
      inc: async (t, id, add, where = {}) => {
        const old = tables[t].get(id);
        if (!old || !passes(old, where)) return null;
        const r = { ...old };
        for (const [k, n] of Object.entries(add)) r[k] += n;
        put(t, id, r);
        return copy(r);
      },
      del: async (t, where) => {
        const r = pick(t, where);
        for (const x of r) put(t, x.id, null);
        return r.length;
      }
    };
    self.tx = undo
      ? fn => fn(self)
      : fn => {
          const run = queue.then(async () => {
            const log = [];
            try {
              return await fn(make(log));
            } catch (e) {
              while (log.length) log.pop()();
              throw e;
            }
          });
          queue = run.catch(() => {});
          return run;
        };
    self.dump = () =>
      Object.fromEntries(Object.entries(tables).map(([t, m]) => [t, [...m.values()].map(copy)]));
    return self;
  }
  return make(null);
}
