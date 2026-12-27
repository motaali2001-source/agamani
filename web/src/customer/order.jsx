import { useEffect, useRef, useState } from "react";
import {
  Bell,
  ChevronRight,
  CircleHelp,
  CreditCard,
  Gift,
  MapPin,
  NotebookPen,
  Phone,
  PhoneCall,
  Printer,
  RotateCcw,
  Send,
  ShieldCheck
} from "lucide-react";
import { clock, inr, when, whenIn } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useLoad, usePoll } from "../shared/hooks.js";
import { payWith, pushState, share, turnOnPush } from "../shared/device.js";
import { Link, useRouter } from "../shared/router.jsx";
import {
  Brand,
  Button,
  Diet,
  Failed,
  IconButton,
  Loader,
  Photo,
  Progress,
  Rating,
  StarPicker,
  Strip,
  TopBar,
  cx,
  useSay
} from "../shared/ui.jsx";
import { Bill } from "./bill.jsx";
import { CancelSheet, ChatSheet, RateSheet } from "./order-sheets.jsx";
import { Placed } from "./placed.jsx";
import { useStore } from "./store.jsx";
import { ChatButton, LiveHead, LiveView, ON_THE_WAY, RiderCard, minutes, talkWith } from "./track.jsx";
import "./order.css";
// One order, from waiting for a payment to asking how it was.

export function OrderPage({ id }) {
  const { query: at, go, back } = useRouter(),
    { boot, refresh: reload, orderAgain } = useStore(),
    say = useSay(),
    { data, error, refresh, put } = useLoad(`order${id}`, () => api.get(`/orders/${id}`)),
    [sheet, setSheet] = useState(""),
    [stars, setStars] = useState(0),
    [read, setRead] = useState({ rider: 0, resto: 0 }), // how many of each one's messages have been seen
    last = useRef("");
  const o = data?.order,
    live = o && ON_THE_WAY.includes(o.status),
    said = who => (o ? talkWith(o, who).filter(m => m.from !== "user").length : 0),
    shut = () => {
      setRead({ rider: said("rider"), resto: said("resto") });
      setSheet("");
    },
    unread = who => (sheet === who ? 0 : said(who) - read[who]);
  usePoll(refresh, live || o?.status === "pending_payment" ? 4000 : o?.status === "scheduled" ? 30000 : 0, {
    on: !!o
  });
  useEffect(() => {
    if (o && last.current && last.current !== o.status) {
      reload();
      if (o.status === "delivered") setSheet("rate");
    }
    if (o) last.current = o.status;
  }, [o?.status]);
  const cancel = useAction(async reason => {
    const r = await api.post(`/orders/${id}/cancel`, { reason }).catch(e => {
      say.fail(e);
      throw e;
    });
    put(d => ({ ...d, order: { ...d.order, ...r.order } }));
    shut();
    reload();
    say.toast("Order cancelled");
  });
  const payNow = useAction(async () => {
    try {
      const { pay } = await api.post(`/orders/${id}/pay`),
        paid = await payWith(pay);
      if (paid) await api.post("/pay/verify", paid);
      refresh();
    } catch (e) {
      say.fail(e);
    }
  });
  if (!o)
    return (
      <main className="page">
        <TopBar title="Your order" onBack={() => back("/orders")} />
        {error ? <Failed error={error} retry={refresh} /> : <Loader />}
      </main>
    );
  const again = async () => (await orderAgain(o.rest, o.lines)) && go("/cart");
  const pass = async () => {
    const r = await share({
      title: `Order from ${o.rest.name}`,
      text: `Follow this order from ${o.rest.name}`,
      url: `${location.origin}/t/${o.id}/${o.share}`
    }).catch(() => "");
    if (r === "copied") say.toast("Tracking link copied");
  };
  /** For food sent to someone else: they need the PIN, so it goes to them with the tracking link. */
  const sendPin = async () => {
    const r = await share({
      title: `Food from ${o.rest.name}`,
      text: `Food from ${o.rest.name} is on its way to you. Give the delivery partner this PIN: ${o.pin}. Follow it here:`,
      url: `${location.origin}/t/${o.id}/${o.share}`
    }).catch(() => "");
    if (r === "copied") say.toast("Copied. Send it to them.");
  };
  const done = o.status === "delivered",
    [sum, paid] = payment(o);
  return (
    <main className={cx("page order", live && "live")}>
      {at.new && o.status !== "cancelled" && <Placed o={o} />}
      <div className="bill-head">
        <Brand height={44} />
        <h1>
          Order {o.code} from {o.rest.name}
        </h1>
      </div>
      {live ? (
        <>
          <LiveHead o={o} now={data.now} onBack={() => back("/orders")} onShare={pass} />
          <LiveView o={o} />
        </>
      ) : (
        <TopBar title={`Order ${o.code}`} onBack={() => back("/orders")}>
          <IconButton
            icon={CircleHelp}
            label="Help with this order"
            onClick={() => go(`/help?order=${o.id}`)}
          />
        </TopBar>
      )}
      <div className="order-body">
        <Outcome
          o={o}
          now={data.now}
          pay={payNow}
          onCancel={() => setSheet("cancel")}
          onBack={() => go(`/r/${o.rest.slug}`)}
        />
        {done && !o.review && (
          <section className="block ask-rating">
            <h2>How was the food?</h2>
            <StarPicker
              label="Food"
              value={stars}
              onChange={n => {
                setStars(n);
                setSheet("rate");
              }}
            />
          </section>
        )}
        {done && o.review && (
          <section className="block rated">
            <h2>You rated this</h2>
            <Rating value={o.review.food} />
            {o.review.body && <p>{o.review.body}</p>}
          </section>
        )}
        {live && o.rider && (
          <RiderCard
            o={o}
            age={o.spot && data.now ? Math.max(0, Math.round((data.now - o.spot.seen) / 1000)) : null}
            unread={unread("rider")}
            onChat={() => setSheet("rider")}
          />
        )}
        {live && o.pin && <Pin o={o} onSend={sendPin} />}
        {live && pushState() === "off" && boot.push && <PushAsk pushKey={boot.push} />}
        <Address o={o} live={live} />
        <section className="block">
          <div className="order-shop">
            <Link to={`/r/${o.rest.slug}`}>
              <Photo src={o.rest.photo} />
              <span>
                <b>{o.rest.name}</b>
                <small>{o.rest.area || o.rest.address}</small>
              </span>
              {!live && <ChevronRight size={19} aria-hidden />}
            </Link>
            {live && (
              <ChatButton name={o.rest.name} unread={unread("resto")} onClick={() => setSheet("resto")} />
            )}
            {live && o.rest.phone && (
              <a className="round" href={`tel:${o.rest.phone}`} aria-label={`Call ${o.rest.name}`}>
                <Phone size={21} />
              </a>
            )}
          </div>
          {o.gone.length > 0 && (
            <Strip tone="warn">
              {o.gone.map(g => `${g.qty} x ${g.name}`).join(", ")} ran out, so{" "}
              {o.gone.length > 1 ? "they were" : "it was"} taken off your bill.
            </Strip>
          )}
          {o.lines.map((l, i) => (
            <div key={i} className="line plain">
              <Diet kind={l.diet} />
              <span>
                <b>
                  {l.qty} x {l.name}
                </b>
                {(l.size || l.extras.length > 0) && (
                  <small>{[l.size, ...l.extras.map(e => e.name)].filter(Boolean).join(", ")}</small>
                )}
                {l.note && <small>Note: {l.note}</small>}
              </span>
              <strong>{inr(l.total)}</strong>
            </div>
          ))}
          {o.kitchen && (
            <p className="order-note">
              <NotebookPen size={17} aria-hidden />
              {o.kitchen}
            </p>
          )}
        </section>
        <section className="block bill">
          <h2>Bill summary</h2>
          <Bill bill={o.bill} km={o.km} sum={sum} />
          {paid && <p className="order-paid">{paid}</p>}
          {o.refunds.length > 0 && o.status !== "cancelled" && (
            <ul className="refunds">
              {o.refunds.map(r => (
                <li key={r.id}>
                  {inr(r.amount)} {r.credit ? "credit added" : r.ok ? "refunded" : "refund pending"}:{" "}
                  {r.reason}
                </li>
              ))}
            </ul>
          )}
        </section>
        {o.proof && (
          <section className="block">
            <h2>Left at your door</h2>
            <Photo src={o.proof} alt="Your order at the door" className="proof" />
          </section>
        )}
        <Details o={o} now={data.now} />
        <div className="order-end">
          <Button kind="quiet" icon={CircleHelp} onClick={() => go(`/help?order=${o.id}`)}>
            Get help
          </Button>
          {o.canCancel && (live || o.status === "scheduled") && (
            <Button kind="text" onClick={() => setSheet("cancel")}>
              Cancel order
            </Button>
          )}
          {done && (
            <Button kind="quiet" icon={Printer} onClick={() => window.print()}>
              Print bill
            </Button>
          )}
        </div>
        <Legal o={o} brand={boot.settings.brand} />
      </div>
      {["delivered", "cancelled"].includes(o.status) && (
        <footer className="order-again">
          <Button wide icon={RotateCcw} onClick={again}>
            Reorder
          </Button>
        </footer>
      )}
      <CancelSheet
        open={sheet === "cancel"}
        onClose={shut}
        onCancel={cancel.run}
        busy={cancel.busy}
        paid={o.paid && o.pay === "online"}
      />
      <ChatSheet
        open={["rider", "resto"].includes(sheet)}
        who={sheet}
        onClose={shut}
        o={o}
        onSent={m => put(d => ({ ...d, order: { ...d.order, messages: [...d.order.messages, m] } }))}
      />
      <RateSheet
        open={sheet === "rate" && !o.review}
        onClose={shut}
        o={o}
        start={stars}
        onDone={() => {
          shut();
          refresh();
        }}
      />
    </main>
  );
}

/** What the bill's last line is called, and how it was or will be paid. */
const payment = o => {
  if (o.status === "cancelled") return ["Order total", ""];
  if (o.pay === "online") return o.paid ? ["Paid", "Paid online"] : ["To pay", "Not paid yet"];
  return o.status === "delivered"
    ? ["Paid", "In cash, on delivery"]
    : ["To pay", "Pay the delivery partner in cash"];
};
/** How an order that isn't on the road stands: waiting for money, for its time, finished, or called off. */
function Outcome({ o, now, pay, onCancel, onBack }) {
  if (o.status === "pending_payment")
    return (
      <section className="block told">
        <span className="told-icon">
          <CreditCard size={30} aria-hidden />
        </span>
        <h1>Waiting for your payment</h1>
        <p>
          The restaurant starts once {inr(o.total)} is confirmed. If money has left your account, this updates
          by itself.
        </p>
        <Button wide busy={pay.busy} onClick={pay.run}>
          Pay {inr(o.total)}
        </Button>
        <Button kind="text" onClick={onCancel}>
          Cancel this order
        </Button>
      </section>
    );
  if (o.status === "scheduled")
    return (
      <section className="block told">
        <Progress step={1} big />
        <h1>Coming {whenIn(o.sched, now)}</h1>
        <p>{o.rest.name} will start cooking in time for this.</p>
      </section>
    );
  if (o.status === "delivered")
    return (
      <section className="block told">
        <Progress step={6} big />
        <h1>Delivered</h1>
        <p>
          {when(o.done, now)}
          {o.placed > 0 && !o.sched && `, in ${minutes(o.done - o.placed)}`}
        </p>
      </section>
    );
  if (o.status !== "cancelled") return null;
  return (
    <section className="block told off">
      <h1>This order was cancelled</h1>
      <p>{o.cancel?.why}</p>
      {o.refunds.map(r => (
        <p key={r.id} className={r.ok ? "good" : "error"}>
          {inr(r.amount)}{" "}
          {r.credit
            ? "was added to your credit"
            : r.ok
              ? "is on its way back to you. Banks take up to 7 working days."
              : "refund is being sorted out by our team."}
        </p>
      ))}
      {o.pay === "cod" && <p>Nothing was charged.</p>}
      <Button kind="line" onClick={onBack}>
        Back to {o.rest.name}
      </Button>
    </section>
  );
}
const Pin = ({ o, onSend }) => (
  <section className="pin-card">
    <ShieldCheck size={24} aria-hidden />
    <span>
      <b>Delivery PIN</b>
      <small>{o.gift ? `${o.addr.name} gives it at the door` : "Share it only when you have the food"}</small>
    </span>
    <strong aria-label={`PIN ${o.pin.split("").join(" ")}`}>
      {o.pin.split("").map((d, i) => (
        <i key={i}>{d}</i>
      ))}
    </strong>
    {o.gift && (
      <Button kind="line" size="small" icon={Send} onClick={onSend}>
        Send it to {o.addr.name.split(" ")[0]}
      </Button>
    )}
  </section>
);
const Address = ({ o, live }) => (
  <section className="block order-to">
    <div>
      <MapPin size={20} aria-hidden />
      <span>
        <b>{live ? `Delivery at ${o.addr.label || "your address"}` : o.addr.label || "Address"}</b>
        <small>{[o.addr.line, o.addr.landmark, o.addr.area].filter(Boolean).join(", ")}</small>
      </span>
    </div>
    {live && (
      <div>
        <PhoneCall size={19} aria-hidden />
        <span>
          <b>{o.addr.name}</b>
          <small>{o.addr.phone && `+91 ${o.addr.phone}`}</small>
        </span>
      </div>
    )}
    {live && (o.leave || o.addr.note) && (
      <div>
        <Gift size={19} aria-hidden />
        <span>
          <b>{o.leave ? "Leave it at the door" : "Delivery instructions"}</b>
          <small>{o.leave ? "With a photo once it's there" : o.addr.note}</small>
        </span>
      </div>
    )}
  </section>
);
const HAPPENED = {
  placed: "Order placed",
  paid: "Payment received",
  accept: "Restaurant accepted",
  ready: "Food packed",
  pick: "Picked up",
  at_door: "At your door",
  deliver: "Delivered",
  cancel: "Cancelled",
  reject: "Restaurant couldn't take it"
};
/** The order's number and what happened when. */
function Details({ o, now }) {
  const steps = o.log.filter(l => HAPPENED[l.act]);
  return (
    <details className="block order-details">
      <summary>
        Order details
        <ChevronRight size={19} aria-hidden />
      </summary>
      <dl>
        <div>
          <dt>Order ID</dt>
          <dd>{o.code}</dd>
        </div>
        <div>
          <dt>Date</dt>
          <dd>{when(o.created, now)}</dd>
        </div>
        {steps.map((l, i) => (
          <div key={i}>
            <dt>{HAPPENED[l.act]}</dt>
            <dd>{clock(l.at)}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
const Legal = ({ o, brand }) => (
  <p className="receipt-foot">
    Sold by {o.rest.name}
    {o.rest.fssai && `, FSSAI ${o.rest.fssai}`}
    {o.rest.gstin && `, GSTIN ${o.rest.gstin}`}. Delivery by {brand.legalName || "Agamani"}
    {brand.fssai && `, FSSAI ${brand.fssai}`}
    {brand.gstin && `, GSTIN ${brand.gstin}`}.
  </p>
);
function PushAsk({ pushKey }) {
  const say = useSay(),
    [gone, setGone] = useState(false),
    on = useAction(async () => {
      try {
        await turnOnPush("", pushKey);
        say.toast("We'll tell you when it's close");
      } catch (e) {
        say.fail(e);
      }
      setGone(true);
    });
  return gone ? null : (
    <button type="button" className="push-ask" onClick={on.run}>
      <Bell size={20} aria-hidden />
      <span>
        <b>Get live updates</b>
        <small>Turn on notifications for this order</small>
      </span>
      <ChevronRight size={19} aria-hidden />
    </button>
  );
}

/** Sits above the cart bar on every screen while an order is on its way. */
export function LiveBar() {
  const { boot, setBoot, cart } = useStore(),
    { path } = useRouter(),
    [o, ...others] = boot?.live || [],
    here = path.startsWith("/order/");
  usePoll(
    async () => {
      const r = await api.get(`/orders/${o.id}`);
      setBoot(b => ({
        ...b,
        live: ["delivered", "cancelled"].includes(r.order.status)
          ? b.live.filter(x => x.id !== o.id)
          : b.live.map(x => (x.id === o.id ? r.order : x))
      }));
    },
    12000,
    { on: !!o && !here }
  );
  if (!o || here || ["/orders", "/cart", "/search", "/plus"].includes(path)) return null;
  return (
    <Link
      to={others.length ? "/orders" : `/order/${o.id}`}
      className={cx("live-bar", cart.lines.length > 0 && "up")}
    >
      <Progress step={Math.max(1, o.petals)} />
      <span>
        <b>{o.rest.name}</b>
        <small>{others.length ? `${o.text}, and ${others.length} more` : o.text}</small>
      </span>
      {o.eta > 0 && o.status !== "scheduled" && (
        <strong>
          <small>arriving in</small>
          <span>{minutes(o.eta - Date.now())}</span>
        </strong>
      )}
    </Link>
  );
}
