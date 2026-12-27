import { useEffect, useState } from "react";
import { Bike, LifeBuoy, Star, Store, UserRound } from "lucide-react";
import { day, when } from "../../../lib/core/util.js";
import { api, query } from "../shared/api.js";
import { useAction, useLoad, usePoll } from "../shared/hooks.js";
import { Talk } from "../shared/partner.jsx";
import { Bones, Button, Chip, Empty, Lanes, Rating, Sheet, Tag, useSay } from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import { Go, PersonRow } from "./parts.jsx";
// People who wrote to Agamani, and what customers said about their food.

const ICON = { user: UserRound, resto: Store, rider: Bike };
const FROM = { user: "Customer", resto: "Restaurant", rider: "Rider" },
  PAGE = {
    user: ["customers", "/customers/"],
    resto: ["shops", "/restaurants/"],
    rider: ["riders", "/riders/"]
  },
  STATE = { open: ["Waiting", "wait"], answered: ["Answered", "good"], closed: ["Closed", ""] };
const REPLIES = [
  "Thank you for telling us. We're looking into it now.",
  "Sorry about this. We've added credit to your account.",
  "This is fixed now. Please try again and tell us if it still happens."
];
export function HelpPage() {
  const [status, setStatus] = useState("open"),
    [kind, setKind] = useState(""),
    ask = `/admin/tickets${query({ status, kind })}`,
    { data, put, refresh } = useLoad(ask, () => api.get(ask)),
    [open, setOpen] = useState(null),
    [text, setText] = useState(""),
    say = useSay(),
    { openOrder, may, refresh: count } = useAdmin();
  usePoll(refresh, 15000);
  useEffect(() => setText(""), [open?.id]);
  const send = useAction(async close => {
    try {
      await api.post(`/admin/tickets/${open.id}`, { text, close });
      put(await api.get(ask));
      count();
      setOpen(close ? null : { ...open, talk: [...open.talk, { by: "us", text, at: Date.now() }] });
      setText("");
      say.toast(close ? "Closed" : "Reply sent");
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <>
      <Lanes
        label="Which messages"
        value={status}
        onChange={setStatus}
        options={[
          ["open", "Waiting", data?.open],
          ["answered", "Answered"],
          ["closed", "Closed"],
          ["", "All"]
        ]}
      />
      <div className="wrap">
        {Object.entries(FROM).map(([k, t]) => (
          <Chip key={k} on={kind === k} onClick={() => setKind(kind === k ? "" : k)}>
            {t}s
          </Chip>
        ))}
      </div>
      <section className="block list">
        {!data ? (
          <Bones kind="line" count={4} />
        ) : data.tickets.length ? (
          data.tickets.map(t => (
            <PersonRow
              key={t.id}
              icon={ICON[t.kind]}
              name={`${t.topic}${t.name ? `, ${t.name}` : ""}`}
              text={t.talk.at(-1)?.text}
              end={<Tag tone={t.topic === "SOS" ? "bad" : STATE[t.status][1]}>{STATE[t.status][0]}</Tag>}
              sub={when(t.updated, Date.now())}
              onClick={() => setOpen(t)}
            />
          ))
        ) : (
          <Empty
            icon={LifeBuoy}
            title={status === "open" ? "Nobody is waiting" : "Nothing here"}
            text="Messages from customers, restaurants and riders land here."
          />
        )}
      </section>
      <Sheet
        open={!!open}
        onClose={() => setOpen(null)}
        title={open ? `${open.topic}, ${open.name || FROM[open.kind].toLowerCase()}` : ""}
        tall
        foot={
          <div className="stack">
            <textarea
              className="plain-input"
              rows={2}
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder="Write a reply"
              aria-label="Reply"
              maxLength={1000}
            />
            <div className="pair">
              <Button kind="line" disabled={send.busy} onClick={() => send.run(true)}>
                {text.trim() ? "Send and close" : "Close"}
              </Button>
              <Button busy={send.busy} disabled={!text.trim()} onClick={() => send.run(false)}>
                Send
              </Button>
            </div>
          </div>
        }
      >
        {open && (
          <>
            <div className="wrap">
              {open.oid && may("orders") && (
                <Button
                  kind="line"
                  size="small"
                  onClick={() => {
                    setOpen(null);
                    openOrder(open.oid);
                  }}
                >
                  Order {open.code}
                </Button>
              )}
              {may(PAGE[open.kind][0]) && (
                <Go to={PAGE[open.kind][1] + open.who}>Open the {FROM[open.kind].toLowerCase()}'s page</Go>
              )}
            </div>
            <div className="pad-top">
              <Talk list={open.talk} mine="us" />
            </div>
            <div className="wrap">
              {REPLIES.map(t => (
                <Chip key={t} onClick={() => setText(t)}>
                  {t.slice(0, 34)}…
                </Chip>
              ))}
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}
export function ReviewsPage() {
  const [only, setOnly] = useState(""),
    ask = `/admin/reviews${query({ only })}`,
    { data, put } = useLoad(ask, () => api.get(ask)),
    say = useSay(),
    { openOrder, may } = useAdmin();
  const hide = async r => {
    try {
      await api.post(`/admin/reviews/${r.id}`, { hidden: !r.hidden });
      put(d => ({ reviews: d.reviews.map(x => (x.id === r.id ? { ...x, hidden: !r.hidden } : x)) }));
      say.toast(r.hidden ? "Everyone can see it again" : "Hidden from customers");
    } catch (e) {
      say.fail(e);
    }
  };
  return (
    <>
      <Lanes
        label="Which reviews"
        value={only}
        onChange={setOnly}
        options={[
          ["", "All"],
          ["low", "1 and 2 stars"],
          ["words", "With words"],
          ["hidden", "Hidden"]
        ]}
      />
      <section className="block list reviews">
        {!data ? (
          <Bones kind="line" count={4} />
        ) : data.reviews.length ? (
          data.reviews.map(r => (
            <article key={r.id} className="review">
              <header>
                <Rating value={r.food} />
                <b>{r.rest}</b>
                <small>
                  {r.name}, {day(r.at)}
                </small>
              </header>
              {r.body && <p>{r.body}</p>}
              {r.tags.length > 0 && <p className="muted">{r.tags.join(", ")}</p>}
              {r.reply && <p className="muted">Reply: {r.reply}</p>}
              <div className="wrap">
                {may("orders") && (
                  <button type="button" className="link" onClick={() => openOrder(r.oid)}>
                    Order {r.code}
                  </button>
                )}
                <button type="button" className="link" onClick={() => hide(r)}>
                  {r.hidden ? "Show again" : "Hide"}
                </button>
                {r.hidden && <Tag tone="bad">Hidden</Tag>}
              </div>
            </article>
          ))
        ) : (
          <Empty icon={Star} title="No reviews here" text="Customers can rate each delivered order." />
        )}
      </section>
    </>
  );
}
