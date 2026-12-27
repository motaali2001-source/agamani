import { useEffect, useState } from "react";
import { BadgeMinus, CirclePause, CirclePlay, Gift, Mail, NotebookPen, Phone } from "lucide-react";
import { day, inr, whenIn } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useLoad } from "../shared/hooks.js";
import {
  Bones,
  Button,
  Chip,
  Failed,
  Field,
  Figures,
  Rating,
  RupeeField,
  Sheet,
  Strip,
  Tag,
  Tile,
  useSay
} from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import { CallLink, Facts, History, OrderRow, PageHead, useSaver } from "./parts.jsx";
// One customer: how things have gone for them, and ways to make it right.

const CREDIT = {
  gift: "Given by Agamani",
  refund: "Money back",
  returned: "Returned from an order",
  spent: "Used on an order",
  referral: "For inviting a friend",
  welcome: "For joining with an invite"
};
export function CustomerPage({ id }) {
  const ask = `/admin/customers/${id}`,
    { data: d, error, refresh, put } = useLoad(ask, () => api.get(ask)),
    { me } = useAdmin(),
    [sheet, setSheet] = useState(""),
    [v, setV] = useState({ credit: 5000, note: "" }),
    [note, setNote] = useState(""),
    say = useSay(),
    save = useSaver(r => {
      setSheet("");
      put(r);
    });
  useEffect(() => setNote(d?.user.note || ""), [sheet]);
  if (!d) return error ? <Failed error={error} retry={refresh} /> : <Bones kind="line" count={6} />;
  const u = d.user,
    set = (body, done) => save.run(() => api.post(ask, body), done);
  const endPlus = async () => {
    if (
      await say.confirm({
        title: `End ${u.name}'s membership?`,
        text: "Their latest membership payment goes back to the way they paid, and the days it bought are removed.",
        yes: "End and refund",
        danger: true
      })
    )
      set({ endPlus: true }, "Membership ended");
  };
  const hold = async () => {
    if (
      u.blocked ||
      (await say.confirm({
        title: `Put ${u.name || "this customer"} on hold?`,
        text: "They're signed out and can't order until you let them again.",
        yes: "Put on hold",
        danger: true
      }))
    )
      set({ blocked: !u.blocked }, u.blocked ? "They can order again" : "On hold");
  };
  return (
    <>
      <PageHead
        name={u.name || "No name yet"}
        text={d.areas.join(", ")}
        tags={
          <>
            {u.blocked && <Tag tone="bad">On hold</Tag>}
            {u.plus && <Tag tone="wait">Plus until {day(u.plusUntil)}</Tag>}
            {d.invitedBy && <Tag>Invited by {d.invitedBy}</Tag>}
            {d.invited > 0 && <Tag>Invited {d.invited}</Tag>}
          </>
        }
      />
      {u.note && <Strip tone="warn">{u.note}</Strip>}
      <div className="tiles white">
        <Tile icon={Gift} onClick={() => setSheet("credit")}>
          Give credit
        </Tile>
        {u.phone && (
          <a className="tile" href={`tel:${u.phone}`}>
            <Phone size={23} aria-hidden />
            <span>Call</span>
          </a>
        )}
        {u.email && (
          <a className="tile" href={`mailto:${u.email}`}>
            <Mail size={23} aria-hidden />
            <span>Email</span>
          </a>
        )}
        <Tile icon={NotebookPen} on={!!u.note} onClick={() => setSheet("note")}>
          Team note
        </Tile>
        {u.plus && (
          <Tile icon={BadgeMinus} onClick={endPlus}>
            End Plus
          </Tile>
        )}
        <Tile icon={u.blocked ? CirclePlay : CirclePause} on={u.blocked} disabled={save.busy} onClick={hold}>
          {u.blocked ? "Let order" : "Hold"}
        </Tile>
      </div>
      <Figures
        list={[
          ["Orders", u.orders, u.seen ? `Last seen ${whenIn(u.seen, Date.now())}` : ""],
          ["Spent", inr(d.spent), d.average ? `${inr(d.average)} each time` : ""],
          ["Credit", inr(u.credit)],
          ["Cancelled", d.cancelled, d.byThem ? `${d.byThem} by them` : "", d.byThem > 4 ? "bad" : ""],
          ["Orders with money back", d.refunds, "", d.refunds > 3 ? "bad" : ""]
        ]}
      />
      <div className="cols">
        <section className="block">
          <h2>Latest orders</h2>
          {d.orders.map(o => (
            <OrderRow key={o.id} o={o} about="orders" />
          ))}
          {!d.orders.length && <p className="muted">No orders yet.</p>}
        </section>
        <div>
          <section className="block">
            <h2>Details</h2>
            <Facts
              list={[
                ["Mobile", u.phone && <CallLink key="p" phone={u.phone} />],
                ["Email", u.email],
                ["Joined", day(u.created)],
                ["Orders to", d.areas.join(", ")]
              ]}
            />
          </section>
          {d.credit.length > 0 && (
            <section className="block">
              <h2>Credit</h2>
              {d.credit.map(l => (
                <div key={l.id} className="kv">
                  <span>
                    {CREDIT[l.kind] || l.kind}
                    <small> {[l.note, day(l.at)].filter(Boolean).join(", ")}</small>
                  </span>
                  <b className={l.amount < 0 ? "down" : "good"}>{inr(l.amount)}</b>
                </div>
              ))}
            </section>
          )}
          {d.reviews.length > 0 && (
            <section className="block">
              <h2>What they wrote</h2>
              {d.reviews.map(r => (
                <div key={r.id} className="kv">
                  <span>
                    <Rating value={r.food} /> {r.body || r.code}
                  </span>
                  <small>{day(r.at)}</small>
                </div>
              ))}
            </section>
          )}
          {d.tickets.length > 0 && (
            <section className="block">
              <h2>Asked for help</h2>
              {d.tickets.map(t => (
                <div key={t.id} className="kv">
                  <span>{t.topic}</span>
                  <Tag tone={t.status === "open" ? "wait" : ""}>
                    {t.status === "open" ? "Open" : "Answered"}
                  </Tag>
                </div>
              ))}
            </section>
          )}
          <History list={d.history} />
        </div>
      </div>
      <Sheet
        open={sheet === "credit"}
        onClose={() => setSheet("")}
        title={`Credit for ${u.name || "this customer"}`}
        foot={
          <Button
            wide
            busy={save.busy}
            disabled={!v.credit || v.note.trim().length < 3}
            onClick={() => set(v, `${inr(v.credit)} added`)}
          >
            Give {inr(v.credit)}
          </Button>
        }
      >
        <div className="form">
          <RupeeField
            label="Amount"
            value={v.credit}
            onChange={credit => setV({ ...v, credit })}
            note={me.refundMax ? `Up to ${inr(me.refundMax)} a day` : "Comes off their next order"}
          />
          <Field
            label="Reason, shown to them"
            value={v.note}
            onChange={e => setV({ ...v, note: e.target.value })}
            maxLength={100}
          />
          <div className="wrap">
            {["Sorry for the wait", "Sorry about your order", "Thank you for your patience"].map(t => (
              <Chip key={t} onClick={() => setV({ ...v, note: t })}>
                {t}
              </Chip>
            ))}
          </div>
        </div>
      </Sheet>
      <Sheet
        open={sheet === "note"}
        onClose={() => setSheet("")}
        title="Note for the team"
        foot={
          <Button wide busy={save.busy} onClick={() => set({ teamNote: note }, "Saved")}>
            Save note
          </Button>
        }
      >
        <Field
          as="textarea"
          rows={3}
          label="Only people in this panel can see it"
          value={note}
          onChange={e => setNote(e.target.value)}
          maxLength={300}
        />
      </Sheet>
    </>
  );
}
