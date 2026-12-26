import { useState } from "react";
import { Download } from "lucide-react";
import { count, day, inr, when } from "../../../lib/core/util.js";
import { api, query } from "../shared/api.js";
import { useDebounced, useLoad } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import { Bones, Button, Chip, Empty, Lanes, Seek, Tag } from "../shared/ui.jsx";
import { PersonRow, useDownload } from "./parts.jsx";

export function CustomersPage() {
  const [q, setQ] = useState(""),
    [only, setOnly] = useState(""),
    [sort, setSort] = useState("new"),
    term = useDebounced(q.trim(), 300),
    ask = `/admin/customers${query({ q: term, only, sort })}`,
    { data } = useLoad(ask, () => api.get(ask)),
    { go } = useRouter(),
    file = useDownload();
  return (
    <>
      <div className="tools">
        <Seek value={q} onChange={setQ} placeholder="Name, mobile or email" />
        <Button kind="line" icon={Download} busy={file.busy} onClick={() => file.get("customers")}>
          Sheet
        </Button>
      </div>
      <Lanes
        label="Which customers"
        value={only}
        onChange={setOnly}
        options={[
          ["", "Everyone", data?.total],
          ["new", "New this week"],
          ["away", "Not seen for a month"],
          ["plus", "Plus members"],
          ["blocked", "On hold"]
        ]}
      />
      <div className="wrap">
        {[
          ["new", "Newest"],
          ["orders", "Most orders"],
          ["seen", "Last seen"],
          ["credit", "Most credit"]
        ].map(([k, t]) => (
          <Chip key={k} on={sort === k} onClick={() => setSort(k)}>
            {t}
          </Chip>
        ))}
      </div>
      <section className="block">
        {!data ? (
          <Bones kind="line" count={6} />
        ) : data.users.length ? (
          <>
            {data.users.map(u => (
              <PersonRow
                key={u.id}
                name={u.name || "No name yet"}
                text={[u.phone, u.email].filter(Boolean).join(", ")}
                end={
                  <span className="wrap">
                    {u.blocked && <Tag tone="bad">On hold</Tag>}
                    {u.plus && <Tag tone="wait">Plus</Tag>}
                    <b>{count(u.orders, "order")}</b>
                  </span>
                }
                sub={
                  sort === "credit" || u.credit
                    ? `${inr(u.credit)} credit`
                    : u.seen
                      ? when(u.seen, Date.now())
                      : day(u.created)
                }
                onClick={() => go(`/customers/${u.id}`)}
              />
            ))}
            {data.found > data.users.length && (
              <p className="muted pad-top">
                Showing {data.users.length} of {data.found}. Search to find the others.
              </p>
            )}
          </>
        ) : (
          <Empty title="No customers match" text="Try part of a name or the mobile number." />
        )}
      </section>
    </>
  );
}
