import { useEffect, useState } from "react";
import {
  Bike,
  CircleX,
  Clock3,
  CookingPot,
  MessageCircle,
  NotebookPen,
  PackageCheck,
  PackageOpen,
  RotateCcw,
  SearchX,
  Undo2
} from "lucide-react";
import { clock, inr, sum, when } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import {
  Bones,
  Button,
  Chip,
  Choices,
  Diet,
  Field,
  Progress,
  RupeeField,
  Segmented,
  Sheet,
  Strip,
  Switch,
  Tag,
  Tile,
  useSay
} from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import { CallLink, Go, OrderLog, WHO } from "./parts.jsx";
// Everything about one order, with every way the team can help. It opens over any page.

const LIVE = ["placed", "preparing", "ready", "picked_up", "scheduled", "pending_payment"];
export function OrderSheet() {
  const { order: id, openOrder, look, me, may } = useAdmin(),
    {
      data: d,
      error,
      refresh,
      put
    } = useLoad(id ? `/admin/orders/${id}` : null, () => api.get(`/admin/orders/${id}`)),
    say = useSay(),
    [form, setForm] = useState("");
  useEffect(() => setForm(""), [id]);
  useEffect(() => {
    if (!id) return undefined;
    const t = setInterval(() => !form && refresh(), 6000);
    return () => clearInterval(t);
  }, [id, form]);
  const act = useAction(async (what, body, done = "Done") => {
    try {
      put(await api.post(`/admin/orders/${d.order.id}/${what}`, body || {}));
      look().catch(() => {});
      setForm("");
      say.toast(done);
    } catch (e) {
      say.fail(e);
    }
  });
  const o = d?.order,
    live = o && LIVE.includes(o.status),
    close = () => (form ? setForm("") : openOrder(""));
  return (
    <Sheet
      open={!!id}
      onClose={close}
      title={form ? FORM[form][0] : o ? `${o.code}, ${o.text.toLowerCase()}` : "Order"}
      tall
      wide
    >
      {error && !o ? (
        <Strip tone="bad">{error.message}</Strip>
      ) : !o ? (
        <Bones kind="line" count={6} />
      ) : form ? (
        <Form kind={form} d={d} act={act} me={me} onBack={() => setForm("")} />
      ) : (
        <div className="detail">
          <div className="detail-top">
            <Progress step={o.petals} big />
            <div>
              <b className="total">{inr(o.total)}</b>
              <p>
                {o.pay === "online" ? (o.paid ? "Paid online" : "Not paid yet") : "Cash on delivery"}
                {o.sample && ", test order"}
              </p>
              <p className="muted">
                {when(o.created, Date.now())}
                {o.eta > 0 && live && `, due ${clock(o.eta)}`}
              </p>
            </div>
          </div>
          {o.cancel && <Strip tone="bad">{o.cancel.why}</Strip>}
          <Tools o={o} act={act} open={setForm} />
          {o.notes.length > 0 && (
            <section className="notes">
              {o.notes.map((n, i) => (
                <p key={i}>
                  {n.text}
                  <small>
                    {n.by}, {when(n.at, Date.now())}
                  </small>
                </p>
              ))}
            </section>
          )}
          <div className="trio">
            <Side
              title="Customer"
              name={o.addr.name}
              phone={o.addr.phone}
              text={[o.addr.line, o.addr.landmark, o.addr.area].filter(Boolean).join(", ")}
              note={o.addr.note}
              link={may("customers") && o.user && <Go to={`/customers/${o.user.id}`}>Their page</Go>}
            />
            <Side
              title="Restaurant"
              name={o.rest.name}
              phone={o.rest.phone}
              text={o.rest.address}
              note={o.pickup && live ? `Pickup code ${o.pickup}` : ""}
              link={may("shops") && <Go to={`/restaurants/${o.rest.id}`}>Their page</Go>}
            />
            <Side
              title="Rider"
              name={o.rider?.name || "None yet"}
              phone={o.rider?.phone}
              note={live && o.pin ? `Delivery PIN ${o.pin}` : ""}
              link={may("riders") && o.rider && <Go to={`/riders/${o.rider.id}`}>Their page</Go>}
            />
          </div>
          <section className="grey">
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
            {o.gone.map((g, i) => (
              <div key={`g${i}`} className="kv gone">
                <span>
                  {g.qty} x {g.name}
                </span>
                <Tag tone="bad">Ran out</Tag>
              </div>
            ))}
            {o.kitchen && <p className="muted">Note: {o.kitchen}</p>}
            {[
              ["Packing", o.bill.packing],
              ["Delivery", o.bill.delivery + o.bill.surge],
              ["Fees", o.bill.platform + o.bill.small],
              ["GST", o.bill.gstFood + o.bill.gstFees],
              [`Offer ${o.bill.coupon || ""}`, -o.bill.off],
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
          {(d.payments.length > 0 || d.refunds.length > 0 || o.refunds.length > 0) && (
            <section className="grey">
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
              {o.refunds
                .filter(r => r.credit)
                .map(r => (
                  <div key={r.id} className="kv">
                    <span>
                      Credit given<small> {r.reason}</small>
                    </span>
                    <b>{inr(r.amount)}</b>
                  </div>
                ))}
            </section>
          )}
          {o.messages.length > 0 && (
            <section className="grey">
              <h3>Messages</h3>
              {o.messages.map(m => (
                <p key={m.id} className="line">
                  <b>
                    {WHO[m.from]} to {WHO[m.to] || "rider"}
                  </b>{" "}
                  {m.text} <small>{clock(m.at)}</small>
                </p>
              ))}
            </section>
          )}
          <section className="grey">
            <h3>What happened</h3>
            <OrderLog list={o.log} />
          </section>
        </div>
      )}
    </Sheet>
  );
}
const Side = ({ title, name, phone, text, note, link }) => (
  <div className="side-card">
    <small>{title}</small>
    <b>{name}</b>
    {text && <p>{text}</p>}
    {note && <p className="strong">{note}</p>}
    <span className="wrap">
      <CallLink phone={phone} />
      {link}
    </span>
  </div>
);
/** Only what makes sense for where the order is. */
function Tools({ o, act, open }) {
  const is = (...s) => s.includes(o.status),
    done = is("delivered", "cancelled"),
    tools = [
      is("placed") && [
        CookingPot,
        "Accept",
        () => act.run("accept", { prep: 20 }, "Accepted for the restaurant")
      ],
      is("preparing") && [PackageCheck, "Packed", () => act.run("ready", {}, "Marked packed")],
      is("preparing", "ready") && [Bike, o.rider ? "Rider" : "Find rider", () => open("rider")],
      is("preparing") && [Clock3, "More time", () => open("delay")],
      is("placed", "preparing") && [SearchX, "Ran out", () => open("short")],
      is("preparing", "ready") && [PackageOpen, "Collected", () => open("pick")],
      is("picked_up") && [PackageCheck, "Delivered", () => open("deliver")],
      is("placed", "preparing", "ready", "picked_up") && [MessageCircle, "Message", () => open("message")],
      done && o.left > 0 && [Undo2, "Refund", () => open("refund")],
      !done && is("preparing", "ready", "picked_up") && [Undo2, "Refund", () => open("refund")],
      [NotebookPen, "Note", () => open("note")],
      !done && [CircleX, "Cancel", () => open("cancel")]
    ].filter(Boolean);
  return (
    <div className="tiles">
      {tools.map(([Icon, name, run]) => (
        <Tile key={name} icon={Icon} disabled={act.busy} onClick={run}>
          {name}
        </Tile>
      ))}
    </div>
  );
}
/** title, the button, what is asked, and how it is asked */
const FORM = {
  rider: ["Choose a rider"],
  delay: ["Give the kitchen more time"],
  short: ["What is missing?"],
  message: ["Write to someone on this order"],
  refund: ["Give money back"],
  note: ["Note for the team", "Save note", "Only people in this panel can see it"],
  pick: ["Mark as collected", "Mark collected", "Why are you marking it by hand?"],
  deliver: ["Mark as delivered", "Mark delivered", "How do you know it was delivered?"],
  cancel: ["Cancel this order", "Cancel order", "Reason, shown to the customer"]
};
function Form({ kind, d, act, me, onBack }) {
  const o = d.order,
    [v, setV] = useState(() =>
      kind === "refund"
        ? { amount: 0, reason: "", to: o.pay === "online" && o.paid ? "source" : "credit", from: "" }
        : kind === "message"
          ? { to: "user", text: "" }
          : kind === "short"
            ? { out: [] }
            : { reason: "", text: "" }
    ),
    set = p => setV({ ...v, ...p }),
    [, button, ask] = FORM[kind];
  const foot = (text, run, ok, kindOf = "main") => (
    <div className="pair">
      <Button kind="line" onClick={onBack}>
        Back
      </Button>
      <Button kind={kindOf} busy={act.busy} disabled={!ok} onClick={run}>
        {text}
      </Button>
    </div>
  );
  if (kind === "rider")
    return (
      <div className="form">
        <Choices
          list={d.riders.map(r => [
            r.id,
            r.name,
            r.away === null ? "No location yet" : `${r.away} km from the restaurant`
          ])}
          value={o.rider?.id}
          onPick={rider => act.run("assign", { rider }, "Given to them")}
        />
        {!d.riders.length && <p className="muted">Nobody is on duty right now.</p>}
        {o.rider && (
          <Button
            kind="line"
            icon={RotateCcw}
            busy={act.busy}
            onClick={() => act.run("unassign", {}, "Looking for another rider")}
          >
            Take it from {o.rider.name}
          </Button>
        )}
        <Button kind="line" onClick={onBack}>
          Back
        </Button>
      </div>
    );
  if (kind === "delay")
    return (
      <Choices
        list={[5, 10, 15, 20].map(m => [m, `${m} more minutes`])}
        onPick={min => act.run("delay", { min }, `${min} more minutes`)}
      />
    );
  if (kind === "short") {
    const back = sum(v.out, i => o.lines[i].total);
    return (
      <div className="form">
        {o.lines.map((l, i) => (
          <Switch
            key={i}
            on={v.out.includes(i)}
            onChange={x => set({ out: x ? [...v.out, i] : v.out.filter(y => y !== i) })}
            label={`${l.qty} x ${l.name}`}
            note={inr(l.total)}
          />
        ))}
        {foot(
          back ? `Take out and return ${inr(back)}` : "Take out",
          () =>
            act.run("short", { picks: v.out.map(at => ({ at })) }, "Taken out. The customer has been told."),
          v.out.length > 0 && v.out.length < o.lines.length
        )}
      </div>
    );
  }
  if (kind === "message")
    return (
      <div className="form">
        <Segmented
          label="To"
          value={v.to}
          onChange={to => set({ to })}
          options={[["user", "Customer"], ["resto", "Restaurant"], ...(o.rider ? [["rider", "Rider"]] : [])]}
        />
        <Field
          as="textarea"
          label="Message"
          rows={3}
          maxLength={300}
          value={v.text}
          onChange={e => set({ text: e.target.value })}
        />
        <div className="wrap">
          {QUICK[v.to].map(t => (
            <Chip key={t} onClick={() => set({ text: t })}>
              {t}
            </Chip>
          ))}
        </div>
        {foot("Send", () => act.run("message", v, "Sent"), v.text.trim().length > 1)}
      </div>
    );
  if (kind === "refund")
    return (
      <div className="form">
        <RupeeField
          label="Amount"
          value={v.amount}
          onChange={amount => set({ amount })}
          note={`Up to ${inr(me.refundMax ? Math.min(me.refundMax, o.left) : o.left)}`}
        />
        <div className="wrap">
          {[0.25, 0.5, 1].map(p => (
            <Chip key={p} onClick={() => set({ amount: Math.round((o.left * p) / 100) * 100 })}>
              {p === 1 ? "All of it" : `${p * 100}%`}
            </Chip>
          ))}
        </div>
        <Field
          label="What for? The customer sees this"
          value={v.reason}
          onChange={e => set({ reason: e.target.value })}
          maxLength={160}
        />
        {o.pay === "online" && o.paid && (
          <Segmented
            label="Where"
            value={v.to}
            onChange={to => set({ to })}
            options={[
              ["source", "Back to their bank"],
              ["credit", "As credit"]
            ]}
          />
        )}
        <Switch
          on={v.from === "resto"}
          onChange={x => set({ from: x ? "resto" : "" })}
          label="The restaurant pays"
          note="Taken off their next payout"
        />
        {foot(
          `Give ${inr(v.amount || 0)}`,
          () => act.run("refund", v, "Money sent back"),
          v.amount >= 100 && v.reason.trim().length > 3
        )}
      </div>
    );
  const key = kind === "note" ? "text" : "reason";
  return (
    <div className="form">
      <Field
        as={kind === "note" ? "textarea" : "input"}
        label={ask}
        value={v[key]}
        onChange={e => set({ [key]: e.target.value })}
        maxLength={kind === "note" ? 400 : 160}
      />
      {kind === "cancel" && o.paid && o.pay === "online" && (
        <Switch
          on={!v.keepMoney}
          onChange={x => set({ keepMoney: !x })}
          label={`Give back ${inr(o.total)}`}
          note="Switch off only when the food was already made and it's the customer's doing"
        />
      )}
      {foot(button, () => act.run(kind, v), v[key].trim().length > 3, kind === "cancel" ? "danger" : "main")}
    </div>
  );
}
const QUICK = {
  user: ["Your rider is nearby. Please keep your phone close.", "Sorry for the wait. We're on it."],
  resto: ["Is this order nearly ready?", "The rider is outside.", "Please call us about this order."],
  rider: ["Please call us.", "The customer isn't picking up. Wait at the door for 5 minutes."]
};
