import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { api, query } from "../shared/api.js";
import { useDebounced, useLoad } from "../shared/hooks.js";
import { Bones, Button, Chip, Empty, Failed, Lanes, Seek } from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import { OrderRow, useDownload } from "./parts.jsx";
// Every order there has ever been.

const STATUS = [
  ["", "All"],
  ["live", "Live"],
  ["delivered", "Delivered"],
  ["cancelled", "Cancelled"],
  ["scheduled", "Later"],
  ["pending_payment", "Unpaid"]
];
export function OrdersPage() {
  const [q, setQ] = useState(""),
    [status, setStatus] = useState(""),
    [day, setDay] = useState(""),
    [pay, setPay] = useState(""),
    [page, setPage] = useState(0),
    term = useDebounced(q.trim(), 300),
    ask = `/admin/orders${query({ q: term, status, day, pay, page })}`,
    { data, error, refresh } = useLoad(ask, () => api.get(ask)),
    { may } = useAdmin(),
    file = useDownload();
  useEffect(() => setPage(0), [term, status, day, pay]);
  return (
    <>
      <div className="tools">
        <Seek value={q} onChange={setQ} placeholder="Order code, name or mobile" />
        {may("reports") && (
          <Button kind="line" icon={Download} busy={file.busy} onClick={() => file.get("orders", 92)}>
            Sheet
          </Button>
        )}
      </div>
      <Lanes label="Which orders" value={status} onChange={setStatus} options={STATUS} />
      <div className="wrap">
        <input
          type="date"
          className="chip date"
          value={day}
          onChange={e => setDay(e.target.value)}
          aria-label="Orders from one day"
        />
        <Chip on={pay === "cod"} onClick={() => setPay(pay === "cod" ? "" : "cod")}>
          Cash
        </Chip>
        <Chip on={pay === "online"} onClick={() => setPay(pay === "online" ? "" : "online")}>
          Online
        </Chip>
      </div>
      <section className="block">
        {!data ? (
          error ? (
            <Failed error={error} retry={refresh} />
          ) : (
            <Bones kind="line" count={6} />
          )
        ) : data.orders.length ? (
          data.orders.map(o => <OrderRow key={o.id} o={o} />)
        ) : (
          <Empty title="No orders match" text="Try fewer filters." />
        )}
      </section>
      {(page > 0 || data?.more) && (
        <div className="pair">
          <Button kind="line" disabled={!page} onClick={() => setPage(page - 1)}>
            Newer
          </Button>
          <Button kind="line" disabled={!data?.more} onClick={() => setPage(page + 1)}>
            Older
          </Button>
        </div>
      )}
    </>
  );
}
