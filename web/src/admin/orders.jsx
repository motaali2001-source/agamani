import { useEffect, useState } from "react";
import { Phone, Search } from "lucide-react";
import { clock, inr, when } from "../../../lib/core/util.js";
import { api, query } from "../shared/api.js";
import { useAction, useDebounced, useLoad } from "../shared/hooks.js";
import {
  Bones,
  Button,
  Chip,
  Diet,
  Empty,
  Field,
  Progress,
  RupeeField,
  Segmented,
  Sheet,
  Switch,
  useSay
} from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import { OrderRow } from "./live.jsx";

const STATUS = [
  ["", "All"],
  ["live", "Live"],
  ["delivered", "Delivered"],
  ["cancelled", "Cancelled"],
  ["scheduled", "Scheduled"],
  ["pending_payment", "Unpaid"]
];
export function OrdersPage() {
  const { openOrder } = useAdmin(),
    [q, setQ] = useState(""),
    [status, setStatus] = useState(""),
    [day, setDay] = useState(""),
    [page, setPage] = useState(0),
    term = useDebounced(q.trim(), 300),
    ask = `/admin/orders${query({ q: term, status, day, page })}`,
    { data } = useLoad(ask, () => api.get(ask));
  useEffect(() => setPage(0), [term, status, day]);
  return (
    <div className="page-in">
      <div className="tools">
        <label className="seek">
          <Search size={18} aria-hidden />
          <input
            type="search"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Order number, name or mobile"
            aria-label="Find an order"
          />
        </label>
        <input
          type="date"
          className="date"
          value={day}
          onChange={e => setDay(e.target.value)}
          aria-label="Day"
        />
      </div>
      <div className="wrap">
        {STATUS.map(([k, n]) => (
          <Chip key={k} on={status === k} onClick={() => setStatus(k)}>
            {n}
          </Chip>
        ))}
      </div>
      <section className="card">
        {!data ? (
          <Bones kind="line" count={6} />
        ) : data.orders.length ? (
          data.orders.map(o => <OrderRow key={o.id} o={o} onClick={() => openOrder(o.id)} />)
        ) : (
          <Empty title="No orders match" text="Try fewer filters." />
        )}
      </section>
      <div className="pair pager">
        <Button kind="quiet" size="small" disabled={!page} onClick={() => setPage(page - 1)}>
          Newer
        </Button>
        <Button kind="quiet" size="small" disabled={!data?.more} onClick={() => setPage(page + 1)}>
          Older
        </Button>
      </div>
    </div>
  );
}
const DID = {
  placed: "Ordered",
  paid: "Paid",
  release: "Sent to the kitchen",
  accept: "Accepted",
  reject: "Declined",
  delay: "More time asked",
  ready: "Packed",
  rider: "Rider took it",
  rider_left: "Rider left it",
  at_shop: "Rider at the restaurant",
  pick: "Collected",
  at_door: "Rider at the door",
  deliver: "Delivered",
  cancel: "Cancelled"
};
const WHO = { user: "customer", resto: "restaurant", rider: "rider", admin: "support", system: "automatic" };

/** Everything about one order, with every way support can help. Opens over any page. */
export function OrderSheet() {
  const { order: id, openOrder, look } = useAdmin(),
    {
      data: d,
      refresh,
      put
    } = useLoad(id ? `/admin/orders/${id}` : null, () => api.get(`/admin/orders/${id}`)),
    say = useSay(),
    [form, setForm] = useState(""),
    [v, setV] = useState({});
  useEffect(() => {
    setForm("");
    setV({});
  }, [id]);
  useEffect(() => {
    if (!id) return undefined;
    const t = setInterval(() => !form && refresh(), 6000);
    return () => clearInterval(t);
  }, [id, form]);
  const act = useAction(async (what, body, done = "Done") => {
    try {
      put(await api.post(`/admin/orders/${id}/${what}`, body));
      look();
      setForm("");
      setV({});
      say.toast(done);
    } catch (e) {
      say.fail(e);
    }
  });
  const o = d?.order,
    live =
      o && ["placed", "preparing", "ready", "picked_up", "scheduled", "pending_payment"].includes(o.status),
    back = o ? o.refunds.filter(r => r.ok).reduce((a, r) => a + r.amount, 0) : 0;
  return (
    <Sheet
      open={!!id}
      onClose={() => openOrder("")}
      title={o ? `${o.code}, ${o.text.toLowerCase()}` : "Order"}
      tall
      wide
    >
      {!o ? (
        <Bones kind="line" count={6} />
      ) : (
        <div className="detail">
          <div className="detail-top">
            <Progress petals={o.petals} big />
            <div>
              <b className="total">{inr(o.total)}</b>
              <p>
                {o.pay === "online" ? (o.paid ? "Paid online" : "Not paid") : "Cash"}
                {o.sample && ", test order"}
              </p>
              <p className="muted">
                {when(o.created, Date.now())}
                {o.eta > 0 && live && `, due ${clock(o.eta)}`}
              </p>
            </div>
          </div>
          <div className="trio">
            <Person
              title="Customer"
              name={o.addr.name}
              phone={o.addr.phone}
              text={[o.addr.line, o.addr.landmark, o.addr.area].filter(Boolean).join(", ")}
              note={o.addr.note}
            />
            <Person
              title="Restaurant"
              name={o.rest.name}
              phone={o.rest.phone}
              text={o.rest.address}
              note={o.pickup && live ? `Pickup code ${o.pickup}` : ""}
            />
            <Person
              title="Rider"
              name={o.rider?.name || "None yet"}
              phone={o.rider?.phone}
              note={live ? `Delivery PIN ${o.pin}` : ""}
            />
          </div>
          {live && (
            <div className="acts">
              {o.status === "placed" && (
                <Button
                  size="small"
                  onClick={() => act.run("accept", { prep: 20 }, "Accepted for the restaurant")}
                >
                  Accept for them
                </Button>
              )}
              {o.status === "preparing" && (
                <Button size="small" kind="quiet" onClick={() => act.run("ready", {}, "Marked packed")}>
                  Mark packed
                </Button>
              )}
              {["preparing", "ready"].includes(o.status) && (
                <Button size="small" kind="quiet" onClick={() => setForm("rider")}>
                  {o.rider ? "Change rider" : "Choose a rider"}
                </Button>
              )}
              {["preparing", "ready"].includes(o.status) && (
                <Button size="small" kind="quiet" onClick={() => setForm("pick")}>
                  Mark collected
                </Button>
              )}
              {o.status === "picked_up" && (
                <Button size="small" kind="quiet" onClick={() => setForm("deliver")}>
                  Mark delivered
                </Button>
              )}
              <Button size="small" kind="text" onClick={() => setForm("cancel")}>
                Cancel order
              </Button>
            </div>
          )}
          {["delivered", "cancelled"].includes(o.status) && back < o.total + o.bill.credit && (
            <div className="acts">
              <Button
                size="small"
                kind="quiet"
                onClick={() => {
                  setForm("refund");
                  setV({ amount: 0, to: o.pay === "online" && o.paid ? "source" : "credit" });
                }}
              >
                Give money back
              </Button>
            </div>
          )}
          {form === "rider" && (
            <div className="act-form">
              <h3>Riders on duty</h3>
              {d.riders.map(r => (
                <button
                  key={r.id}
                  type="button"
                  className="jump-row"
                  onClick={() => act.run("assign", { rider: r.id }, `Given to ${r.name}`)}
                >
                  {r.name}
                  <small>{r.away === null ? "" : `${r.away} km from the restaurant`}</small>
                </button>
              ))}
              {!d.riders.length && <p className="muted">Nobody is on duty.</p>}
              {o.rider && (
                <Button
                  size="small"
                  kind="quiet"
                  onClick={() => act.run("unassign", {}, "Looking for another rider")}
                >
                  Take it from {o.rider.name}
                </Button>
              )}
            </div>
          )}
          {["pick", "deliver", "cancel"].includes(form) && (
            <div className="act-form">
              <Field
                label={
                  {
                    pick: "Why are you marking it by hand?",
                    deliver: "How do you know it was delivered?",
                    cancel: "Reason, shown to the customer"
                  }[form]
                }
                value={v.reason || ""}
                onChange={e => setV({ ...v, reason: e.target.value })}
                maxLength={160}
              />
              {form === "cancel" && o.paid && o.pay === "online" && (
                <Switch
                  on={!v.keepMoney}
                  onChange={x => setV({ ...v, keepMoney: !x })}
                  label={`Refund ${inr(o.total)}`}
                />
              )}
              <div className="pair">
                <Button kind="quiet" onClick={() => setForm("")}>
                  Back
                </Button>
                <Button
                  kind={form === "cancel" ? "danger" : "main"}
                  busy={act.busy}
                  disabled={(v.reason || "").trim().length < 4}
                  onClick={() => act.run(form, v)}
                >
                  {{ pick: "Mark collected", deliver: "Mark delivered", cancel: "Cancel order" }[form]}
                </Button>
              </div>
            </div>
          )}
          {form === "refund" && (
            <div className="act-form">
              <RupeeField
                label="Amount"
                value={v.amount}
                onChange={amount => setV({ ...v, amount })}
                note={`Up to ${inr(o.total + o.bill.credit - back)}`}
              />
              <Field
                label="What for? The customer sees this"
                value={v.reason || ""}
                onChange={e => setV({ ...v, reason: e.target.value })}
              />
              {o.pay === "online" && o.paid && (
                <Segmented
                  label="Where"
                  value={v.to}
                  onChange={to => setV({ ...v, to })}
                  options={[
                    ["source", "Back to their bank"],
                    ["credit", "As credit"]
                  ]}
                />
              )}
              <Switch
                on={v.from === "resto"}
                onChange={x => setV({ ...v, from: x ? "resto" : "" })}
                label="The restaurant pays"
                note="Taken off their next payout"
              />
              <div className="pair">
                <Button kind="quiet" onClick={() => setForm("")}>
                  Back
                </Button>
                <Button
                  busy={act.busy}
                  disabled={!v.amount || (v.reason || "").trim().length < 4}
                  onClick={() => act.run("refund", v, "Money sent back")}
                >
                  Give {inr(v.amount || 0)}
                </Button>
              </div>
            </div>
          )}
          <section className="card flat">
            <h3>Items</h3>
            {o.lines.map((l, i) => (
              <div key={i} className="kv">
                <span>
                  <Diet kind={l.diet} /> {l.qty} x {l.name}
                  {l.size && `, ${l.size}`}
                  {l.extras.length > 0 && <small> + {l.extras.map(e => e.name).join(", ")}</small>}
                </span>
                <b>{inr(l.total)}</b>
              </div>
            ))}
            {o.kitchen && <p className="muted">Note: {o.kitchen}</p>}
            {[
              ["Packing", o.bill.packing],
              ["Delivery", o.bill.delivery + o.bill.surge],
              ["Fees", o.bill.platform + o.bill.small],
              ["GST", o.bill.gstFood + o.bill.gstFees],
              [`Offer ${o.bill.coupon}`, -o.bill.off],
              ["Tip", o.bill.tip],
              ["Credit used", -o.bill.credit]
            ]
              .filter(([, n]) => n)
              .map(([k, n]) => (
                <div key={k} className="kv">
                  <span>{k}</span>
                  <span>{inr(n)}</span>
                </div>
              ))}
          </section>
          {(d.payments.length > 0 || d.refunds.length > 0) && (
            <section className="card flat">
              <h3>Payments</h3>
              {d.payments.map(p => (
                <div key={p.id} className="kv">
                  <span>
                    {p.status === "paid" ? "Paid" : "Started"} {p.method}
                    <small> {p.ref}</small>
                  </span>
                  <b>{inr(p.amount)}</b>
                </div>
              ))}
              {d.refunds.map(p => (
                <div key={p.id} className="kv">
                  <span>
                    Refund {p.status === "done" ? "sent" : p.status}
                    <small>
                      {" "}
                      {p.reason}
                      {p.note && `. ${p.note}`}
                    </small>
                  </span>
                  <b>{inr(p.amount)}</b>
                  {p.status === "failed" && (
                    <Button
                      size="small"
                      busy={act.busy}
                      onClick={() => act.run("retry", { payment: p.id }, "Trying again")}
                    >
                      Try again
                    </Button>
                  )}
                </div>
              ))}
            </section>
          )}
          <section className="card flat">
            <h3>What happened</h3>
            <ol className="log">
              {o.log.map((l, i) => (
                <li key={i}>
                  <time>{clock(l.at)}</time>
                  <span>
                    {DID[l.act] || l.act}, {WHO[l.who] || l.who}
                    {l.note && <small>{l.note}</small>}
                  </span>
                </li>
              ))}
            </ol>
          </section>
          {o.messages.length > 0 && (
            <section className="card flat">
              <h3>Messages</h3>
              {o.messages.map(m => (
                <p key={m.id}>
                  <b>{WHO[m.from]}:</b> {m.text}
                </p>
              ))}
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}
const Person = ({ title, name, phone, text, note }) => (
  <div className="person">
    <small>{title}</small>
    <b>{name}</b>
    {text && <p>{text}</p>}
    {note && <p className="note-line">{note}</p>}
    {phone && (
      <a href={`tel:${phone}`}>
        <Phone size={15} aria-hidden />
        {phone}
      </a>
    )}
  </div>
);
