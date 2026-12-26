import { useState } from "react";
import { when } from "../../../lib/core/util.js";
import { api, query } from "../shared/api.js";
import { useAction, useDebounced, useLoad } from "../shared/hooks.js";
import { Bones, Button, Empty, Lanes, Seek, Tag } from "../shared/ui.jsx";
// Who changed what, and what went wrong inside the apps on people's phones.

export function ActivityPage() {
  const [tab, setTab] = useState("log");
  return (
    <>
      <Lanes
        label="What"
        value={tab}
        onChange={setTab}
        options={[
          ["log", "Who changed what"],
          ["problems", "App problems"]
        ]}
      />
      {tab === "log" ? <Log /> : <Problems />}
    </>
  );
}
function Log() {
  const [q, setQ] = useState(""),
    term = useDebounced(q.trim(), 300),
    ask = `/admin/audit${query({ q: term })}`,
    { data, put } = useLoad(ask, () => api.get(ask));
  const more = useAction(async () => {
    const r = await api.get(`/admin/audit${query({ q: term, before: data.more })}`);
    put(d => ({ rows: [...d.rows, ...r.rows], more: r.more }));
  });
  return (
    <>
      <Seek value={q} onChange={setQ} placeholder="A name, or what was done" />
      <section className="block">
        {!data ? (
          <Bones kind="line" count={6} />
        ) : data.rows.length ? (
          <ol className="log wide">
            {data.rows.map(r => (
              <li key={r.id}>
                <time>{when(r.created, Date.now())}</time>
                <span>
                  {r.what.replace(/^./, c => c.toUpperCase())}
                  <small>{[r.who, r.data?.name || r.ref].filter(Boolean).join(", ")}</small>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <Empty
            title="Nothing here"
            text="Every important change is listed with its time and who made it."
          />
        )}
      </section>
      {data?.more > 0 && (
        <Button kind="line" busy={more.busy} onClick={more.run}>
          Show older
        </Button>
      )}
    </>
  );
}
const APP = {
  customer: "Customer app",
  restaurant: "Restaurant app",
  rider: "Rider app",
  admin: "This panel"
};
function Problems() {
  const { data } = useLoad("/admin/problems", () => api.get("/admin/problems"));
  return (
    <section className="block">
      <h2>In the last 14 days</h2>
      {!data ? (
        <Bones kind="line" count={3} />
      ) : data.rows.length ? (
        data.rows.map((p, i) => (
          <div key={i} className="kv problem">
            <span>
              {APP[p.app] || p.app}
              <small>{p.message}</small>
              <small>
                {p.where} {when(p.last, Date.now())}
              </small>
            </span>
            <Tag tone={p.n > 5 ? "bad" : "wait"}>{p.n} times</Tag>
          </div>
        ))
      ) : (
        <Empty
          title="No problems reported"
          text="If a screen breaks on somebody's phone, it shows up here."
        />
      )}
    </section>
  );
}
