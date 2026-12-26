import { useState } from "react";
import { Clock3, Printer } from "lucide-react";
import { clock, inr, sum, when } from "../../../lib/core/util.js";
import { api, query } from "../shared/api.js";
import { useAction, useDebounced, useLoad } from "../shared/hooks.js";
import { Bones, Button, Chip, Empty, Seek, Sheet, Strip, useSay } from "../shared/ui.jsx";
import { useShop } from "./store.jsx";
import { Lines } from "./ticket.jsx";
// Every finished order, to look up when a customer calls or a number doesn't add up.

export function Past() {
  const [q, setQ] = useState(""),
    [status, setStatus] = useState(""),
    [day, setDay] = useState(""),
    word = useDebounced(q, 250),
    ask = query({ q: word, status, day }),
    { data, put } = useLoad(`shop-past${ask}`, () => api.get(`/shop/history${ask}`)),
    [open, setOpen] = useState(null);
  const more = useAction(async () => {
    const r = await api.get(`/shop/history${query({ q: word, status, day, before: data.more })}`);
    put(d => ({ orders: [...d.orders, ...r.orders], more: r.more }));
  });
  return (
    <div className="past">
      <Seek value={q} onChange={setQ} placeholder="Order code, like AG7K2P" />
      <div className="wrap">
        <Chip
          on={status === "delivered"}
          onClick={() => setStatus(status === "delivered" ? "" : "delivered")}
        >
          Delivered
        </Chip>
        <Chip
          on={status === "cancelled"}
          onClick={() => setStatus(status === "cancelled" ? "" : "cancelled")}
        >
          Cancelled
        </Chip>
        <input
          type="date"
          className="chip date"
          value={day}
          onChange={e => setDay(e.target.value)}
          aria-label="Orders from one day"
        />
      </div>
      {!data && <Bones kind="line" count={5} />}
      {data?.orders.length > 0 && (
        <section className="block">
          {data.orders.map(o => (
            <button key={o.id} type="button" className="money-row" onClick={() => setOpen(o)}>
              <span>
                <b>
                  {o.code}, {o.customer}
                </b>
                <small>
                  {when(o.placed || o.done, Date.now())}, {sum(o.lines, l => l.qty)} items
                </small>
              </span>
              <strong className={o.status === "cancelled" ? "down" : ""}>
                {o.status === "cancelled" ? "Cancelled" : inr(o.items)}
              </strong>
            </button>
          ))}
        </section>
      )}
      {data && !data.orders.length && (
        <Empty
          icon={Clock3}
          title={word || status || day ? "No orders match" : "No past orders yet"}
          text={word || status || day ? "Try another code or day." : "Finished orders are kept here."}
        />
      )}
      {data?.more > 0 && (
        <Button kind="line" wide busy={more.busy} onClick={more.run}>
          Show older
        </Button>
      )}
      <PastSheet o={open} onClose={() => setOpen(null)} />
    </div>
  );
}
function PastSheet({ o, onClose }) {
  const { print, can } = useShop(),
    say = useSay();
  const report = async () => {
    try {
      await api.post(`/shop/orders/${o.id}/problem`, { topic: "About a past order", text: "" });
      say.toast("Support has this order now. They'll write to you under Help.");
    } catch (e) {
      say.fail(e);
    }
  };
  return (
    <Sheet
      open={!!o}
      onClose={onClose}
      title={o ? `${o.code}, ${o.customer}` : ""}
      foot={
        <div className="pair">
          <Button kind="line" onClick={report}>
            Ask support
          </Button>
          <Button kind="line" icon={Printer} onClick={() => print(o)}>
            Print
          </Button>
        </div>
      }
    >
      {o && (
        <>
          {o.cancel && <Strip tone="bad">{o.cancel.why}</Strip>}
          <Lines o={o} />
          <dl className="bill-rows">
            <div>
              <dt>Food</dt>
              <dd>{inr(o.items)}</dd>
            </div>
            {o.packing > 0 && (
              <div>
                <dt>Packing</dt>
                <dd>{inr(o.packing)}</dd>
              </div>
            )}
            {o.off > 0 && (
              <div>
                <dt>Your offer</dt>
                <dd>-{inr(o.off)}</dd>
              </div>
            )}
            {can("money") && (
              <div className="sum">
                <dt>You earn</dt>
                <dd>{o.status === "cancelled" ? inr(0) : inr(o.net)}</dd>
              </div>
            )}
          </dl>
          <p className="muted">
            Placed {clock(o.placed)}
            {o.accepted > 0 && `, accepted ${clock(o.accepted)}`}
            {o.ready > 0 && `, packed ${clock(o.ready)}`}
            {o.picked > 0 && `, collected ${clock(o.picked)}`}
            {o.rider && ` by ${o.rider.name}`}
            {o.done > 0 && o.status === "delivered" && `, delivered ${clock(o.done)}`}. {o.paid}.
          </p>
        </>
      )}
    </Sheet>
  );
}
