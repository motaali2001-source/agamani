import { useEffect, useState } from "react";
import {
  BadgeCheck,
  BellRing,
  Bike,
  CircleAlert,
  MessageCircle,
  Minus,
  PackageCheck,
  Phone,
  Plus,
  Printer,
  SearchX,
  Timer
} from "lucide-react";
import { clock, inr, kmText, when } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { Button, Chip, Diet, Field, Lanes, Sheet, Stepper, Switch, Tag, cx, useSay } from "../shared/ui.jsx";
import { useShop } from "./store.jsx";
// One order as the kitchen sees it: what to cook, how long is left, who is collecting it, and a button for whatever goes wrong.

const left = (to, now) => {
  const s = Math.max(0, Math.round((to - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const nth = n => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;

const Head = ({ o, children }) => (
  <header className="ticket-head">
    <h3>
      {o.code}, {o.customer}
    </h3>
    {children}
    <p>
      {o.orders > 1 && <Tag tone="sky">{nth(o.orders)} order here</Tag>}
      {o.auto && <Tag>Auto-accepted</Tag>}
      {o.sample && <Tag>Test order</Tag>}
    </p>
  </header>
);
export const Lines = ({ o }) => (
  <>
    <ul className="ticket-lines">
      {o.lines.map((l, i) => (
        <li key={i}>
          <b>{l.qty}</b>
          <span>
            <strong>
              <Diet kind={l.diet} />
              {l.name}
              {l.size && `, ${l.size}`}
            </strong>
            {l.extras.map(e => (
              <small key={e.id}>+ {e.name}</small>
            ))}
            {l.note && <mark>{l.note}</mark>}
          </span>
        </li>
      ))}
      {o.gone.map((g, i) => (
        <li key={`gone${i}`} className="gone">
          <b>{g.qty}</b>
          <span>
            <strong>{g.name}</strong>
            <small>Taken out, money returned</small>
          </span>
        </li>
      ))}
    </ul>
    {o.kitchen && (
      <p className="ticket-note">
        <mark>{o.kitchen}</mark>
      </p>
    )}
    <p className="ticket-cut">{o.cutlery ? "Send cutlery" : "No cutlery"}</p>
  </>
);

/** A new order takes over the screen until it gets an answer. */
export function Incoming({ o, more, now, prep }) {
  const { act, live } = useShop(),
    say = useSay(),
    [mins, setMins] = useState(prep),
    [no, setNo] = useState(false),
    rest = o.by - now;
  useEffect(() => {
    setMins(prep + (live.busyUntil ? live.busyExtra : 0));
    setNo(false);
  }, [o.id]);
  const yes = useAction(async () => {
    try {
      await act(o.id, "accept", { prep: mins });
      say.toast(`Accepted. Ready by ${clock(Date.now() + mins * 60e3)}`);
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <div className="incoming" role="alertdialog" aria-label={`New order ${o.code}`}>
      <div className="incoming-top">
        <BellRing size={40} aria-hidden />
        <div>
          <h1>New order</h1>
          <p>
            {more ? `${more} more waiting behind this one` : `${kmText(o.km)} away, ${o.area.split(",")[0]}`}
          </p>
        </div>
        <strong className={rest < 120e3 ? "late" : ""} aria-label="Time left to answer">
          {left(o.by, now)}
        </strong>
      </div>
      <article className="ticket">
        <Head o={o} />
        <Lines o={o} />
        <div className="ticket-sum">
          <span>{o.paid}</span>
          <b>{inr(o.items + o.packing)}</b>
        </div>
      </article>
      <div className="incoming-foot">
        <div className="prep">
          <span>Ready in</span>
          <button
            type="button"
            aria-label="Five minutes less"
            disabled={mins <= 5}
            onClick={() => setMins(Math.max(5, mins - 5))}
          >
            <Minus size={22} />
          </button>
          <output>
            <b>{mins}</b> min
          </output>
          <button
            type="button"
            aria-label="Five minutes more"
            disabled={mins >= 90}
            onClick={() => setMins(Math.min(90, mins + 5))}
          >
            <Plus size={22} />
          </button>
        </div>
        <Button wide kind="leaf" busy={yes.busy} onClick={yes.run} className="accept">
          Accept order
        </Button>
        <Button kind="line" wide onClick={() => setNo(true)}>
          Something is wrong
        </Button>
      </div>
      <RejectSheet open={no} onClose={() => setNo(false)} o={o} prep={mins} />
    </div>
  );
}
const WHY = ["Too busy right now", "Closing soon", "No staff to cook this"];
/** Some of it can still be made, or none of it. */
function RejectSheet({ open, onClose, o, prep }) {
  const { act, refresh } = useShop(),
    say = useSay(),
    [out, setOut] = useState([]), // places of the dishes that have run out
    [why, setWhy] = useState("");
  useEffect(() => {
    if (open) {
      setOut([]);
      setWhy("");
    }
  }, [open]);
  const some = out.length > 0 && out.length < o.lines.length;
  const decline = useAction(async () => {
    try {
      await act(o.id, "reject", { items: out.map(i => o.lines[i].id), reason: why });
      if (out.length) refresh();
      onClose();
      say.toast(out.length ? "Declined. Those dishes are off the menu until tomorrow." : "Order declined");
    } catch (e) {
      say.fail(e);
    }
  });
  const part = useAction(async () => {
    try {
      await act(o.id, "short", { picks: out.map(at => ({ at })), hide: true });
      await act(o.id, "accept", { prep });
      refresh();
      onClose();
      say.toast("Accepted without what has run out. The customer has been told.");
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="What is wrong?"
      foot={
        <div className="stack">
          {some && (
            <Button kind="leaf" wide busy={part.busy} onClick={part.run}>
              Make the rest
            </Button>
          )}
          <Button
            kind={some ? "line" : "danger"}
            wide
            busy={decline.busy}
            disabled={(!out.length && !why) || part.busy}
            onClick={decline.run}
          >
            Decline the whole order
          </Button>
        </div>
      }
    >
      <h3 className="lab">Something has run out</h3>
      {o.lines.map((l, i) => (
        <Switch
          key={i}
          on={out.includes(i)}
          onChange={v => {
            setWhy("");
            setOut(x => (v ? [...x, i] : x.filter(y => y !== i)));
          }}
          label={l.name}
          note={out.includes(i) ? "Hidden from your menu until tomorrow" : ""}
        />
      ))}
      <h3 className="lab pad-top">We can't take it at all</h3>
      <div className="wrap">
        {WHY.map(w => (
          <Chip
            key={w}
            on={why === w}
            onClick={() => {
              setOut([]);
              setWhy(w);
            }}
          >
            {w}
          </Chip>
        ))}
      </div>
      <p className="muted pad-top">
        The customer is told, and gets back the money for what you can't make. Three missed or declined orders
        in a row can pause your shop.
      </p>
    </Sheet>
  );
}

/** A kitchen ticket with its next step in green and everything else one tap away. */
export function Ticket({ o, now }) {
  const { act, print } = useShop(),
    say = useSay(),
    [sheet, setSheet] = useState(""),
    late = o.status === "preparing" && now > o.readyBy,
    live = o.status !== "scheduled",
    r = o.rider,
    said = o.messages.filter(m => m.from !== "resto").at(-1);
  const go = useAction(async (what, body, done) => {
    try {
      await act(o.id, what, body);
      if (done) say.toast(done);
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <article className={cx("ticket", late && "late")}>
      <Head o={o}>
        {o.status === "preparing" ? (
          <time className={late ? "late" : ""}>
            <Timer size={18} aria-hidden />
            {late ? `${left(now, o.readyBy)} over` : `${left(o.readyBy, now)} left`}
          </time>
        ) : (
          <time>
            {o.status === "scheduled"
              ? when(o.sched, now)
              : o.status === "picked_up"
                ? `Left ${clock(o.picked)}`
                : `Packed ${clock(o.ready)}`}
          </time>
        )}
      </Head>
      <Lines o={o} />
      {said && (
        <button type="button" className="ticket-said" onClick={() => setSheet("message")}>
          <MessageCircle size={18} aria-hidden />
          <span>
            <b>{said.from === "user" ? o.customer : said.from === "rider" ? "Rider" : "Agamani"}</b>{" "}
            {said.text}
          </span>
        </button>
      )}
      {live && (
        <div className={cx("ticket-rider", r?.stage === "at_shop" && "here")}>
          <Bike size={24} aria-hidden />
          <span>
            <b>
              {!r
                ? "Finding a rider"
                : r.stage === "at_shop"
                  ? `${r.name} is here`
                  : r.stage === "to_shop"
                    ? `${r.name} is coming`
                    : `${r.name} has it`}
              {r?.checked && <BadgeCheck size={16} aria-label="Papers checked" />}
            </b>
            <small>
              {r ? [r.vehicle, r.plate].filter(Boolean).join(", ") : "They'll arrive as the food is ready"}
            </small>
          </span>
          {o.pickup && r && (
            <span className="ticket-code">
              <small>Pickup code</small>
              <strong>{o.pickup}</strong>
            </span>
          )}
        </div>
      )}
      {o.status === "preparing" && (
        <Button
          wide
          kind="leaf"
          className="next"
          busy={go.busy}
          icon={PackageCheck}
          onClick={() => go.run("ready")}
        >
          Food is packed
        </Button>
      )}
      <div className="acts">
        {o.status === "preparing" && (
          <Act icon={Timer} disabled={o.delays >= 3 || go.busy} onClick={() => setSheet("late")}>
            More time
          </Act>
        )}
        {o.status === "preparing" && (
          <Act icon={SearchX} onClick={() => setSheet("short")}>
            Item missing
          </Act>
        )}
        {live && (
          <Act icon={MessageCircle} onClick={() => setSheet("message")}>
            Message
          </Act>
        )}
        {r?.phone && o.status !== "scheduled" && (
          <a className="act" href={`tel:${r.phone}`}>
            <Phone size={17} aria-hidden />
            Call rider
          </a>
        )}
        {o.phone && (
          <a className="act" href={`tel:${o.phone}`}>
            <Phone size={17} aria-hidden />
            Call {o.customer}
          </a>
        )}
        <Act icon={Printer} onClick={() => print(o)}>
          Print
        </Act>
        {live && (
          <Act icon={CircleAlert} onClick={() => setSheet("problem")}>
            Problem
          </Act>
        )}
      </div>
      <Sheet open={sheet === "late"} onClose={() => setSheet("")} title="How much longer?">
        <p className="muted">
          The customer and the rider see the new time. You can do this {3 - o.delays} more{" "}
          {o.delays === 2 ? "time" : "times"}.
        </p>
        <div className="wrap pad-top">
          {[5, 10, 15, 20].map(m => (
            <Chip
              key={m}
              onClick={() => {
                setSheet("");
                go.run("delay", { min: m }, `${m} more minutes`);
              }}
            >
              {m} minutes
            </Chip>
          ))}
        </div>
      </Sheet>
      <ShortSheet open={sheet === "short"} onClose={() => setSheet("")} o={o} />
      <MessageSheet open={sheet === "message"} onClose={() => setSheet("")} o={o} />
      <ProblemSheet open={sheet === "problem"} onClose={() => setSheet("")} o={o} go={go} />
    </article>
  );
}
const Act = ({ icon: Icon, children, ...rest }) => (
  <button type="button" className="act" {...rest}>
    <Icon size={17} aria-hidden />
    {children}
  </button>
);
/** Takes a dish out of an order that is already accepted. The customer gets that money back at once. */
function ShortSheet({ open, onClose, o }) {
  const { act, refresh } = useShop(),
    say = useSay(),
    [out, setOut] = useState({}),
    [hide, setHide] = useState(true);
  useEffect(() => {
    if (open) setOut({});
  }, [open]);
  const picks = Object.entries(out).filter(([, n]) => n > 0),
    back = picks.reduce((sum, [i, n]) => sum + o.lines[i].unit * n, 0),
    all = o.lines.every((l, i) => (out[i] || 0) >= l.qty);
  const send = useAction(async () => {
    try {
      await act(o.id, "short", { picks: picks.map(([at, qty]) => ({ at: Number(at), qty })), hide });
      if (hide) refresh();
      onClose();
      say.toast(`${o.customer} has been told`);
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="What is missing?"
      foot={
        <Button wide busy={send.busy} disabled={!picks.length || all} onClick={send.run}>
          {picks.length && !all ? `Take out and return ${inr(back)}` : "Take out"}
        </Button>
      }
    >
      {o.lines.map((l, i) => (
        <div key={i} className="between short-line">
          <span>
            <b>{l.name}</b>
            <small>{l.qty} ordered</small>
          </span>
          {out[i] ? (
            <Stepper
              label={`${l.name} missing`}
              value={out[i]}
              min={0}
              max={l.qty}
              onChange={n => setOut({ ...out, [i]: n })}
            />
          ) : (
            <Button kind="line" size="small" onClick={() => setOut({ ...out, [i]: l.qty })}>
              Missing
            </Button>
          )}
        </div>
      ))}
      <Switch on={hide} onChange={setHide} label="Also hide it from the menu until tomorrow" />
      {all && (
        <p className="error pad-top">
          Nothing would be left. If you can't make any of it, use Problem, then Cancel this order.
        </p>
      )}
    </Sheet>
  );
}
const SAY = {
  rider: ["Food will be ready in 5 minutes", "Come to the back door", "Please bring a bag for drinks"],
  user: [
    "We've started cooking",
    "We're adding a few minutes to do it properly",
    "Is a little extra spice fine?"
  ]
};
function MessageSheet({ open, onClose, o }) {
  const { look } = useShop(),
    say = useSay(),
    [to, setTo] = useState("user"),
    [text, setText] = useState("");
  useEffect(() => {
    if (open) {
      setTo(o.messages.filter(m => m.from !== "resto").at(-1)?.from === "rider" ? "rider" : "user");
      setText("");
    }
  }, [open]);
  const send = useAction(async body => {
    try {
      await api.post(`/shop/orders/${o.id}/message`, { to, text: body });
      setText("");
      await look();
    } catch (e) {
      say.fail(e);
    }
  });
  const talk = o.messages.filter(m => m.from === to || m.to === to || m.from === "admin");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Message about ${o.code}`}
      foot={
        <form
          className="chat-form"
          onSubmit={e => {
            e.preventDefault();
            if (text.trim()) send.run(text);
          }}
        >
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={to === "user" ? `Write to ${o.customer}` : "Write to the rider"}
            aria-label="Message"
            maxLength={300}
          />
          <Button type="submit" size="small" busy={send.busy} disabled={!text.trim()}>
            Send
          </Button>
        </form>
      }
    >
      <div className="on-grey">
        <Lanes
          label="Who to write to"
          value={to}
          onChange={setTo}
          options={[["user", o.customer], ...(o.rider ? [["rider", `Rider, ${o.rider.name}`]] : [])]}
        />
      </div>
      <div className="chat pad-top">
        {talk.map(m => (
          <p key={m.id} className={m.from === "resto" ? "me" : ""}>
            {m.text}
            <small>{clock(m.at)}</small>
          </p>
        ))}
      </div>
      <div className="wrap">
        {SAY[to].map(t => (
          <Chip key={t} disabled={send.busy} onClick={() => send.run(t)}>
            {t}
          </Chip>
        ))}
      </div>
    </Sheet>
  );
}
const WRONG = {
  preparing: [
    "The rider is late",
    "The address looks wrong",
    "The customer changed something",
    "Something else"
  ],
  ready: ["No rider has come", "The rider was rude", "The bag was damaged", "Something else"],
  picked_up: ["We sent the wrong food", "Something was left out", "The rider was rude", "Something else"]
};
/** Tells support, with the order attached. Cancelling is here too, a step away from the everyday buttons. */
function ProblemSheet({ open, onClose, o, go }) {
  const say = useSay(),
    [topic, setTopic] = useState(""),
    [text, setText] = useState("");
  useEffect(() => {
    if (open) {
      setTopic("");
      setText("");
    }
  }, [open]);
  const send = useAction(async () => {
    try {
      await api.post(`/shop/orders/${o.id}/problem`, { topic, text });
      onClose();
      say.toast("Sent. Support will look at this order now.");
    } catch (e) {
      say.fail(e);
    }
  });
  const cancel = async () => {
    if (
      !(await say.confirm({
        title: `Cancel ${o.code}?`,
        text: "Only if you really can't make it. The customer is refunded in full and support is told.",
        yes: "Cancel order",
        danger: true
      }))
    )
      return;
    onClose();
    go.run("cancel", { reason: "The kitchen couldn't finish this order." }, "Order cancelled");
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="What went wrong?"
      foot={
        <Button wide busy={send.busy} disabled={!topic} onClick={send.run}>
          Tell support
        </Button>
      }
    >
      <div className="wrap">
        {(WRONG[o.status] || WRONG.preparing).map(t => (
          <Chip key={t} on={topic === t} onClick={() => setTopic(t)}>
            {t}
          </Chip>
        ))}
      </div>
      <Field
        as="textarea"
        className="pad-top"
        label="Anything they should know"
        value={text}
        onChange={e => setText(e.target.value)}
        maxLength={500}
        rows={3}
      />
      {["preparing", "ready"].includes(o.status) && (
        <button type="button" className="jump-row danger" onClick={cancel}>
          Cancel this order
        </button>
      )}
    </Sheet>
  );
}
