import { Fragment, useEffect, useState } from "react";
import { dayStart, when } from "../../../lib/core/util.js";
import { api, query } from "../shared/api.js";
import { useDebounced, useLoad } from "../shared/hooks.js";
import { Bones, Button, Chip, Empty, Failed, Lanes, Seek } from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import { DayChip, OrderRow, SheetButton, useDownload } from "./parts.jsx";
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
        {may("reports") && <SheetButton file={file} what="orders" days={92} />}
      </div>
      <Lanes label="Which orders" value={status} onChange={setStatus} options={STATUS} />
      <div className="wrap">
        <DayChip value={day} onChange={setDay} label="Orders from one day" />
        <Chip on={pay === "cod"} onClick={() => setPay(pay === "cod" ? "" : "cod")}>
          Cash
        </Chip>
        <Chip on={pay === "online"} onClick={() => setPay(pay === "online" ? "" : "online")}>
          Online
        </Chip>
      </div>
      <section className="block list">
        {!data ? (
          error ? (
            <Failed error={error} retry={refresh} />
          ) : (
            <Bones kind="line" count={6} />
          )
        ) : data.orders.length ? (
          <ByDay list={data.orders} />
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
/** Orders under the day they were placed on, newest first. One that was booked ahead keeps its own date. */
function ByDay({ list }) {
  let last = Infinity;
  return list.map(o => {
    const at = dayStart(o.placed),
      head = at < last;
    if (head) last = at;
    return (
      <Fragment key={o.id}>
        {head && <h2 className="day-head">{when(o.placed, Date.now()).replace(/, [\d:]+ [ap]m$/, "")}</h2>}
        <OrderRow o={o} dated={at !== last} />
      </Fragment>
    );
  });
}
