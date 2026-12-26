import postgres from "postgres";
import { createHash } from "node:crypto";
import { TABLES, UNIQUE, INDEXES, fill } from "./schema.js";

// The database may be shared with other apps, so every Agamani table lives in its own schema ("ag" unless DB_SCHEMA says otherwise).
const SCHEMA = String(process.env.DB_SCHEMA || "ag").replace(/[^a-z0-9_]/gi, "") || "ag";
const TYPE = {
  text: "text",
  int: "integer",
  big: "bigint",
  num: "double precision",
  bool: "boolean",
  json: "jsonb"
};
const DEF = { text: "''", int: "0", big: "0", num: "0", bool: "false", json: "'{}'" };
const name = t => `"${SCHEMA}"."${t}"`;

/** The pooled address first: it copes with many servers at once, and nothing here needs a connection of its own. */
export const databaseUrl = (env = process.env) =>
  env.DATABASE_URL || env.POSTGRES_URL || env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL_NON_POOLING || "";

function ddl() {
  const out = [`create schema if not exists "${SCHEMA}"`];
  for (const [t, cols] of Object.entries(TABLES)) {
    const col = (c, d) => {
      const n = d.endsWith("?"),
        k = d.replace("?", "");
      return `${c} ${TYPE[k]}${c === "id" ? " primary key" : n ? "" : ` not null default ${DEF[k]}`}`;
    };
    out.push(
      `create table if not exists ${name(t)} (${Object.entries(cols)
        .map(([c, d]) => col(c, d))
        .join(", ")})`
    );
    for (const [c, d] of Object.entries(cols))
      if (c !== "id") out.push(`alter table ${name(t)} add column if not exists ${col(c, d)}`);
    for (const c of UNIQUE[t] || [])
      out.push(`create unique index if not exists ag_${t}_${c}_key on ${name(t)} (${c}) where ${c} <> ''`);
    for (const c of INDEXES[t] || [])
      out.push(`create index if not exists ag_${t}_${c.replace(/[^a-z]+/g, "_")}_idx on ${name(t)} (${c})`);
    out.push(`alter table ${name(t)} enable row level security`); // only the owner role, used by the server, can read the tables
  }
  return out;
}

function whereSql(t, where, params) {
  const cols = TABLES[t],
    parts = [];
  const p = v => {
    params.push(v);
    return `$${params.length}`;
  };
  for (const [k, w] of Object.entries(where || {})) {
    if (k === "or") {
      parts.push(`(${w.map(x => whereSql(t, x, params)).join(" or ") || "false"})`);
      continue;
    }
    if (!cols[k]) throw new Error(`${t} has no column ${k}`);
    if (w === null) parts.push(`${k} is null`);
    else if (Array.isArray(w)) parts.push(w.length ? `${k} in (${w.map(p).join(", ")})` : "false");
    else if (typeof w === "object") {
      for (const [op, sym] of [
        ["gt", ">"],
        ["gte", ">="],
        ["lt", "<"],
        ["lte", "<="]
      ])
        if (w[op] !== undefined) parts.push(`${k} ${sym} ${p(w[op])}`);
      if (w.not !== undefined)
        parts.push(w.not === null ? `${k} is not null` : `${k} is distinct from ${p(w.not)}`);
      if (w.nin?.length) parts.push(`${k} not in (${w.nin.map(p).join(", ")})`);
      if (w.like !== undefined)
        parts.push(`${k} ilike ${p("%" + String(w.like).replace(/[\\%_]/g, "\\$&") + "%")}`);
    } else parts.push(`${k} = ${p(w)}`);
  }
  return parts.join(" and ") || "true";
}
const orderSql = (t, order) =>
  !order
    ? ""
    : " order by " +
      order
        .split(",")
        .map(s => {
          const [c, d] = s.trim().split(" ");
          if (!TABLES[t][c]) throw new Error("bad order");
          return c + (d === "desc" ? " desc" : "");
        })
        .join(", ");
const value = (t, k, v, params) => {
  const kind = TABLES[t][k];
  if (!kind) throw new Error(`${t} has no column ${k}`);
  params.push(kind.startsWith("json") ? JSON.stringify(v) : v);
  return kind.startsWith("json") ? `($${params.length}::text)::jsonb` : `$${params.length}`;
};

function make(sql, inTx) {
  const run = (q, params) => sql.unsafe(q, params);
  const idWhere = (t, w, params) =>
    typeof w === "string" ? (params.push(w), `id = $${params.length}`) : whereSql(t, w, params);
  async function insert(t, row, tail) {
    const r = fill(t, row),
      params = [],
      keys = Object.keys(r);
    const vals = keys.map(k => value(t, k, r[k], params));
    return (
      (
        await run(
          `insert into ${name(t)} (${keys.join(", ")}) values (${vals.join(", ")}) ${tail} returning *`,
          params
        )
      )[0] || null
    );
  }
  /** Many rows in one trip. Rows that are already there are left alone. */
  async function insertAll(t, rows) {
    if (!rows.length) return;
    const params = [],
      keys = Object.keys(TABLES[t]);
    const lines = rows.map(row => {
      const r = fill(t, row);
      return `(${keys.map(k => value(t, k, r[k], params)).join(", ")})`;
    });
    await run(
      `insert into ${name(t)} (${keys.join(", ")}) values ${lines.join(", ")} on conflict do nothing`,
      params
    );
  }
  const self = {
    get: async (t, id, { lock } = {}) =>
      (await run(`select * from ${name(t)} where id = $1${lock ? " for update" : ""}`, [id]))[0] || null,
    one: async (t, where, { order, lock } = {}) => {
      const p = [];
      return (
        (
          await run(
            `select * from ${name(t)} where ${whereSql(t, where, p)}${orderSql(t, order)} limit 1${lock ? " for update" : ""}`,
            p
          )
        )[0] || null
      );
    },
    all: async (t, where = {}, { order, limit = 5000, offset = 0, lock } = {}) => {
      const p = [];
      return [
        ...(await run(
          `select * from ${name(t)} where ${whereSql(t, where, p)}${orderSql(t, order)} limit ${Number(limit)} offset ${Number(offset)}${lock ? " for update" : ""}`,
          p
        ))
      ];
    },
    count: async (t, where = {}) => {
      const p = [];
      return Number(
        (await run(`select count(*)::int as n from ${name(t)} where ${whereSql(t, where, p)}`, p))[0].n
      );
    },
    sum: async (t, col, where = {}) => {
      if (!TABLES[t][col]) throw new Error("bad column");
      const p = [];
      return Number(
        (
          await run(
            `select coalesce(sum(${col}), 0)::float8 as n from ${name(t)} where ${whereSql(t, where, p)}`,
            p
          )
        )[0].n
      );
    },
    add: (t, row) => insert(t, row, ""),
    addOnce: (t, row) => insert(t, row, "on conflict do nothing"),
    addAll: insertAll,
    set: async (t, where, patch) => {
      const p = [],
        sets = Object.entries(patch).map(([k, v]) => `${k} = ${value(t, k, v, p)}`);
      if (!sets.length) return typeof where === "string" ? self.get(t, where) : [];
      const rows = await run(
        `update ${name(t)} set ${sets.join(", ")} where ${idWhere(t, where, p)} returning *`,
        p
      );
      return typeof where === "string" ? rows[0] || null : [...rows];
    },
    inc: async (t, id, add, where = {}) => {
      const p = [],
        sets = Object.entries(add).map(([k, n]) => {
          if (!TABLES[t][k]) throw new Error("bad column");
          p.push(n);
          return `${k} = ${k} + $${p.length}`;
        });
      p.push(id);
      const at = p.length;
      return (
        (
          await run(
            `update ${name(t)} set ${sets.join(", ")} where id = $${at} and ${whereSql(t, where, p)} returning *`,
            p
          )
        )[0] || null
      );
    },
    del: async (t, where) => {
      const p = [];
      return (await run(`delete from ${name(t)} where ${idWhere(t, where, p)}`, p)).count;
    },
    tx: fn => (inTx ? fn(self) : sql.begin(s => fn(make(s, true))))
  };
  return self;
}

let store = null,
  ready = null;
export async function postgresStore(url = databaseUrl()) {
  if (!store) {
    const u = new URL(url),
      local = ["localhost", "127.0.0.1"].includes(u.hostname);
    u.search = ""; // hosts add settings such as sslmode that Postgres itself rejects
    const sql = postgres(u.toString(), {
      ssl: local ? false : "require",
      prepare: false,
      fetch_types: false,
      max: Number(process.env.DB_POOL || 4),
      idle_timeout: 20,
      connect_timeout: 10,
      onnotice: () => {},
      types: { big: { to: 20, from: [20], serialize: String, parse: Number } }
    });
    store = make(sql, false);
    store.end = () => sql.end({ timeout: 2 });
    ready = (async () => {
      const list = ddl(),
        version = createHash("sha256").update(list.join(";")).digest("hex").slice(0, 16);
      const seen = await sql
        .unsafe(`select data->>'v' as v from ${name("settings")} where id = 'schema'`)
        .catch(() => []);
      if (seen[0]?.v === version) return;
      await sql.begin(async s => {
        await s.unsafe("select pg_advisory_xact_lock(730451)"); // one server at a time changes the tables
        await s.unsafe(list.join(";\n"));
        await s.unsafe(
          `insert into ${name("settings")} (id, data) values ('schema', ($1::text)::jsonb) on conflict (id) do update set data = excluded.data`,
          [JSON.stringify({ v: version })]
        );
      });
    })().catch(e => {
      store = null;
      ready = null;
      throw e;
    });
  }
  await ready;
  return store;
}
