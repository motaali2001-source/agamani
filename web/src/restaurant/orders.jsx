import { useEffect, useState } from "react";
import {
  BellRing,
  Bike,
  Clock3,
  MessageCircle,
  Minus,
  PackageCheck,
  Phone,
  Plus,
  Printer,
  Timer,
  TriangleAlert,
  UtensilsCrossed
} from "lucide-react";
import { clock, inr, kmText, when } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useLoad, useNow } from "../shared/hooks.js";
import { soundReady, wakeSound } from "../shared/device.js";
import {
  Button,
  Chip,
  Diet,
  Empty,
  Field,
  IconButton,
  Logo,
  Segmented,
  Sheet,
  Switch,
  cx,
  useSay
} from "../shared/ui.jsx";
import { useShop } from "./store.jsx";
import { printTicket } from "./print.js";

const left = (to, now) => {
  const s = Math.max(0, Math.round((to - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function OrdersPage() {
  const { live, shop, boot } = useShop(),
    [tab, setTab] = useState("cooking"),
    tick = useNow(1000);
  if (!live) return null;
  const now = tick + live.skew, // the server's clock, so a phone with the wrong time still counts down correctly
    by = f => live.orders.filter(f),
    fresh = by(o => o.status === "placed"),
    cooking = by(o => o.status === "preparing"),
    packed = by(o => o.status === "ready"),
    out = by(o => o.status === "picked_up");
  const list = { cooking, packed, out, later: live.later }[tab];
  return (
    <main className="orders">
      <OpenBar />
      <div className="today">
        <span>
          <b>{live.today.orders}</b>orders today
        </span>
        <span>
          <b>{inr(live.today.sales)}</b>sales today
        </span>
      </div>
      {shop.status === "applied" && <Waiting />}
      {!soundReady() && <SoundAsk />}
      <Segmented
        label="Orders"
        value={tab}
        onChange={setTab}
        options={[
          ["cooking", "Cooking", cooking.length],
          ["packed", "Packed", packed.length],
          ["out", "Out", out.length],
          ["later", "Later", live.later.length]
        ]}
      />
      <div className="rail-list">
        {list.map(o => (
          <Ticket key={o.id} o={o} now={now} />
        ))}
      </div>
      {!list.length && (
        <Empty
          icon={{ cooking: UtensilsCrossed, packed: PackageCheck, out: Bike, later: Clock3 }[tab]}
          title={
            {
              cooking: "Nothing on the stove",
              packed: "Nothing waiting to go",
              out: "No orders on the road",
              later: "Nothing scheduled"
            }[tab]
          }
          text={
            tab === "cooking"
              ? live.state.open
                ? "New orders ring here. Keep this screen open."
                : live.state.reason
              : undefined
          }
        />
      )}
      {fresh.length > 0 && (
        <Incoming o={fresh[0]} more={fresh.length - 1} now={now} prep={shop.prep} accept={boot.acceptMin} />
      )}
    </main>
  );
}

function OpenBar() {
  const { live, shop, setShop, look } = useShop(),
    say = useSay(),
    [ask, setAsk] = useState(false),
    open = live.state.open;
  const flip = useAction(async (on, minutes = 0) => {
    try {
      const r = await api.post("/shop/open", { on, minutes });
      setShop(r.shop);
      await look();
      say.toast(on ? "You're open for orders" : "Orders are paused");
    } catch (e) {
      say.fail(e);
    }
    setAsk(false);
  });
  return (
    <>
      <div className={cx("open-bar", open && "on")}>
        <Logo size={34} tone={open ? "leaf" : "off"} />
        <span>
          <b>{open ? "Open for orders" : "Not taking orders"}</b>
          <small>
            {open
              ? `Until ${clock(live.state.closesAt)}${live.busyUntil ? ", busy mode on" : ""}`
              : live.state.reason}
          </small>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="switch"
          aria-label="Open for orders"
          checked={open}
          disabled={flip.busy || shop.status !== "live"}
          onChange={() => (open ? setAsk(true) : flip.run(true))}
        />
      </div>
      <Sheet open={ask} onClose={() => setAsk(false)} title="Stop new orders?">
        <p className="muted">Orders you've already accepted carry on.</p>
        {[
          [30, "For 30 minutes"],
          [60, "For an hour"],
          [120, "For two hours"]
        ].map(([m, t]) => (
          <button key={m} type="button" className="jump-row" onClick={() => flip.run(false, m)}>
            {t}
          </button>
        ))}
        <button type="button" className="jump-row danger" onClick={() => flip.run(false)}>
          Until I open again
        </button>
      </Sheet>
    </>
  );
}
const SoundAsk = () => {
  const [, again] = useState(0);
  return (
    <button
      type="button"
      className="strip warn sound"
      onClick={() => {
        wakeSound();
        setTimeout(() => again(n => n + 1), 200);
      }}
    >
      <TriangleAlert size={20} aria-hidden />
      <span>
        <b>Tap to let new orders ring.</b> Phones stay silent until you touch the screen once.
      </span>
    </button>
  );
};
function Waiting() {
  const { boot, shop } = useShop();
  return (
    <section className="block pending">
      <h2>We're checking your details</h2>
      <p className="muted">
        Usually within a day. Finish these meanwhile and you can open as soon as you're approved.
      </p>
      {shop.note && <p className="strip warn">{shop.note}</p>}
      <ul>
        {boot.todo.map(t => (
          <li key={t.id} className={t.done ? "done" : ""}>
            {t.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A new order takes over the screen until it gets an answer. */
function Incoming({ o, more, now, prep }) {
  const { act, live } = useShop(),
    say = useSay(),
    [mins, setMins] = useState(prep),
    [no, setNo] = useState(false),
    rest = o.by - now;
  useEffect(() => {
    setMins(prep + (live.busyUntil ? 10 : 0));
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
        <BellRing size={46} aria-hidden />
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
      <article className="ticket-paper">
        <TicketHead o={o} />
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
            onClick={() => setMins(mins - 5)}
          >
            <Minus size={22} />
          </button>
          <output>
            <b>{mins}</b>min
          </output>
          <button
            type="button"
            aria-label="Five minutes more"
            disabled={mins >= 90}
            onClick={() => setMins(mins + 5)}
          >
            <Plus size={22} />
          </button>
        </div>
        <Button wide busy={yes.busy} onClick={yes.run} className="accept">
          Accept order
        </Button>
        <Button kind="text" onClick={() => setNo(true)}>
          Can't take this one
        </Button>
      </div>
      <RejectSheet open={no} onClose={() => setNo(false)} o={o} />
    </div>
  );
}
const WHY = ["Too busy right now", "Closing soon", "No staff to cook this"];
function RejectSheet({ open, onClose, o }) {
  const { act, refresh } = useShop(),
    say = useSay(),
    [out, setOut] = useState([]),
    [why, setWhy] = useState("");
  useEffect(() => {
    if (open) {
      setOut([]);
      setWhy("");
    }
  }, [open]);
  const send = useAction(async () => {
    try {
      await act(o.id, "reject", { items: out, reason: why });
      if (out.length) refresh();
      onClose();
      say.toast(out.length ? "Declined. Those dishes are off the menu until tomorrow." : "Order declined");
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Why can't you take it?"
      foot={
        <Button kind="danger" wide busy={send.busy} disabled={!out.length && !why} onClick={send.run}>
          Decline order
        </Button>
      }
    >
      <h3 className="sub">Something has run out</h3>
      {o.lines.map((l, i) => (
        <Switch
          key={i}
          on={out.includes(l.id)}
          onChange={v => {
            setWhy("");
            setOut(x => (v ? [...x, l.id] : x.filter(y => y !== l.id)));
          }}
          label={l.name}
          note={out.includes(l.id) ? "Will be hidden until tomorrow" : ""}
        />
      ))}
      <h3 className="sub">Something else</h3>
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
        The customer is told and gets their money back. Three missed or declined orders in a row can pause
        your shop.
      </p>
    </Sheet>
  );
}

const TicketHead = ({ o, children }) => (
  <header className="ticket-head">
    <b>{o.code}</b>
    <span>
      {o.customer}
      {o.sample && ", test order"}
    </span>
    {children}
  </header>
);
const Lines = ({ o }) => (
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
    </ul>
    {o.kitchen && (
      <p className="ticket-note">
        <mark>{o.kitchen}</mark>
      </p>
    )}
    <p className="ticket-cut">{o.cutlery ? "Send cutlery" : "No cutlery"}</p>
  </>
);
/** A kitchen ticket: what to cook, how long is left, and who is collecting it. */
function Ticket({ o, now }) {
  const { act } = useShop(),
    say = useSay(),
    [chat, setChat] = useState(false),
    late = o.status === "preparing" && now > o.readyBy,
    r = o.rider;
  const go = useAction(async (what, body) => {
    try {
      await act(o.id, what, body);
    } catch (e) {
      say.fail(e);
    }
  });
  const drop = async () => {
    if (
      await say.confirm({
        title: `Cancel ${o.code}?`,
        text: "Only if you really can't make it. The customer is refunded in full and support is told.",
        yes: "Cancel order",
        danger: true
      })
    )
      go.run("cancel", { reason: "The kitchen couldn't finish this order." });
  };
  return (
    <article className={cx("ticket-paper", late && "late")}>
      <TicketHead o={o}>
        {o.status === "preparing" ? (
          <time className={late ? "late" : ""}>
            <Timer size={17} aria-hidden />
            {late ? `${left(now, o.readyBy)} over` : left(o.readyBy, now)}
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
      </TicketHead>
      <Lines o={o} />
      {o.status !== "scheduled" && (
        <div className={cx("ticket-rider", r && r.stage === "at_shop" && "here")}>
          <Bike size={22} aria-hidden />
          <span>
            {!r ? (
              <>
                <b>Finding a rider</b>
                <small>They'll arrive as the food is ready</small>
              </>
            ) : (
              <>
                <b>
                  {r.stage === "at_shop"
                    ? `${r.name} is here`
                    : r.stage === "to_shop"
                      ? `${r.name} is coming`
                      : `${r.name} has it`}
                </b>
                <small>{[r.vehicle, r.plate].filter(Boolean).join(", ")}</small>
              </>
            )}
          </span>
          {r && o.status !== "picked_up" && (
            <>
              <IconButton icon={MessageCircle} label={`Message ${r.name}`} onClick={() => setChat(true)} />
              <a className="icon-btn" href={`tel:${r.phone}`} aria-label={`Call ${r.name}`}>
                <Phone size={21} />
              </a>
            </>
          )}
        </div>
      )}
      {o.pickup && r && (
        <div className="ticket-code">
          <span>
            Pickup code<small>Read it to the rider once you hand over the bag</small>
          </span>
          <strong>{o.pickup}</strong>
        </div>
      )}
      {["preparing", "ready"].includes(o.status) && (
        <footer>
          {o.status === "preparing" && (
            <Button wide busy={go.busy} onClick={() => go.run("ready")} kind="leaf" icon={PackageCheck}>
              Food is packed
            </Button>
          )}
          <div className="ticket-more">
            {o.status === "preparing" && o.delays < 3 && (
              <Button kind="quiet" size="small" onClick={() => go.run("delay", { min: 5 })}>
                5 more min
              </Button>
            )}
            <Button kind="quiet" size="small" icon={Printer} onClick={() => printTicket(o)}>
              Print
            </Button>
            <Button kind="text" size="small" onClick={drop}>
              Can't finish
            </Button>
          </div>
        </footer>
      )}
      <Sheet open={chat} onClose={() => setChat(false)} title={`Message ${r?.name || "the rider"}`}>
        <div className="wrap">
          {["Food will be ready in 5 minutes", "Come to the back door", "Please bring a bag for drinks"].map(
            t => (
              <Chip
                key={t}
                onClick={() => {
                  go.run("message", { text: t });
                  setChat(false);
                  say.toast("Sent");
                }}
              >
                {t}
              </Chip>
            )
          )}
        </div>
      </Sheet>
    </article>
  );
}

export function HistoryPage() {
  const { data, put } = useLoad("shop-history", () => api.get("/shop/history")),
    [open, setOpen] = useState(null);
  const more = useAction(async () => {
    const r = await api.get(`/shop/history?before=${data.more}`);
    put(d => ({ orders: [...d.orders, ...r.orders], more: r.more }));
  });
  return (
    <div className="pad">
      {data?.orders.map(o => (
        <button key={o.id} type="button" className="money-row" onClick={() => setOpen(o)}>
          <span>
            <b>{o.code}</b>
            <small>
              {when(o.placed || o.done, Date.now())}, {o.lines.reduce((n, l) => n + l.qty, 0)} items
            </small>
          </span>
          <strong className={o.status === "cancelled" ? "down" : ""}>
            {o.status === "cancelled" ? "Cancelled" : inr(o.items)}
          </strong>
        </button>
      ))}
      {data && !data.orders.length && <Empty icon={Clock3} title="No past orders yet" />}
      {data?.more > 0 && (
        <Button kind="quiet" wide busy={more.busy} onClick={more.run}>
          Show older
        </Button>
      )}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.code}>
        {open && (
          <>
            <Lines o={open} />
            <dl className="bill-rows">
              <div>
                <dt>Food</dt>
                <dd>{inr(open.items)}</dd>
              </div>
              {open.packing > 0 && (
                <div>
                  <dt>Packing</dt>
                  <dd>{inr(open.packing)}</dd>
                </div>
              )}
              {open.off > 0 && (
                <div>
                  <dt>Your offer</dt>
                  <dd>-{inr(open.off)}</dd>
                </div>
              )}
              <div className="sum">
                <dt>You earn</dt>
                <dd>{open.status === "cancelled" ? inr(0) : inr(open.net)}</dd>
              </div>
            </dl>
            {open.cancel && <p className="strip warn">{open.cancel.why}</p>}
            <Field label="Order times" as="div">
              {() => (
                <p className="muted">
                  Placed {clock(open.placed)}
                  {open.accepted > 0 && `, accepted ${clock(open.accepted)}`}
                  {open.ready > 0 && `, packed ${clock(open.ready)}`}
                  {open.picked > 0 && `, collected ${clock(open.picked)}`}
                </p>
              )}
            </Field>
          </>
        )}
      </Sheet>
    </div>
  );
}
