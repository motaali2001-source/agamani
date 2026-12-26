import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Check,
  CircleHelp,
  CreditCard,
  MessageCircle,
  Phone,
  ReceiptText,
  RotateCcw,
  Send,
  Share2,
  ShieldCheck,
  Star,
  Store
} from "lucide-react";
import { clock, inr, when } from "../../../lib/core/util.js";
import { STEPS } from "../../../lib/core/flow.js";
import { api } from "../shared/api.js";
import { useAction, useLoad, useNow, usePoll } from "../shared/hooks.js";
import { payWith, pushState, share, turnOnPush } from "../shared/device.js";
import { Link, useRouter } from "../shared/router.jsx";
import {
  Button,
  Chip,
  Diet,
  Failed,
  Flower,
  IconButton,
  Loader,
  Photo,
  Progress,
  Rating,
  Sheet,
  StarPicker,
  TopBar,
  cx,
  useSay
} from "../shared/ui.jsx";
import { useRoad } from "../shared/map.jsx";
import { ahead } from "../shared/road.js";
import { Bill } from "./cart.jsx";
import { useStore } from "./store.jsx";
import "./tracking.css";

const LiveMap = lazy(() => import("../shared/map.jsx").then(m => ({ default: m.LiveMap })));
const LIVE = ["placed", "preparing", "ready", "picked_up"];
const tookText = n => (n === 1 ? "It took a minute." : `It took ${n} minutes.`);
const minutes = ms => Math.max(1, Math.round(ms / 60e3));

export function OrderPage({ id }) {
  const { query: at, go, back } = useRouter(),
    { boot, refresh: reload, addLine } = useStore(),
    say = useSay(),
    { data, error, refresh, put } = useLoad(`order${id}`, () => api.get(`/orders/${id}`)),
    [sheet, setSheet] = useState("");
  const o = data?.order,
    live = o && LIVE.includes(o.status),
    done = useRef("");
  usePoll(
    refresh,
    o?.status === "pending_payment" ? 4000 : live ? 4000 : o?.status === "scheduled" ? 30000 : 0,
    { on: !!o }
  );
  useEffect(() => {
    if (o && done.current && done.current !== o.status) {
      reload();
      if (o.status === "delivered") setSheet("rate");
    }
    if (o) done.current = o.status;
  }, [o?.status]);
  const cancel = useAction(async reason => {
    const r = await api.post(`/orders/${id}/cancel`, { reason }).catch(e => {
      say.fail(e);
      throw e;
    });
    put(d => ({ ...d, order: { ...d.order, ...r.order } }));
    setSheet("");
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
  const again = async () => {
    for (const l of o.lines)
      if (
        !(await addLine(
          { id: o.rest.id, slug: o.rest.slug, name: o.rest.name, photo: o.rest.photo },
          {
            id: l.id,
            name: l.name,
            diet: l.diet,
            photo: l.photo,
            unit: l.unit,
            qty: l.qty,
            size: l.sizeId,
            extras: l.extras.map(e => e.id),
            about: [l.size, ...l.extras.map(e => e.name)].filter(Boolean).join(", "),
            note: l.note
          }
        ))
      )
        return;
    go("/cart");
  };
  if (!o)
    return (
      <main className="page">
        <TopBar title="Your order" onBack={() => back("/orders")} />
        {error ? <Failed error={error} retry={refresh} /> : <Loader />}
      </main>
    );
  const pass = async () => {
    const r = await share({
      title: `Order from ${o.rest.name}`,
      text: `Follow this order from ${o.rest.name}`,
      url: `${location.origin}/t/${o.id}/${o.share}`
    }).catch(() => "");
    if (r === "copied") say.toast("Tracking link copied");
  };
  return (
    <main className={cx("page order", live && "live")}>
      {at.new && o.status !== "cancelled" && <PetalFall />}
      {live ? (
        <LiveTop o={o} onBack={() => back("/orders")} onShare={pass} />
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
        {live && <LiveStatus o={o} now={data.now} />}
        {o.status === "pending_payment" && (
          <section className="block wait">
            <CreditCard size={30} aria-hidden />
            <h2>Waiting for your payment</h2>
            <p className="muted">
              The kitchen starts once {inr(o.total)} is confirmed. If money has left your account, this
              updates by itself.
            </p>
            <Button wide busy={payNow.busy} onClick={payNow.run}>
              Pay {inr(o.total)}
            </Button>
            <Button kind="text" onClick={() => setSheet("cancel")}>
              Cancel this order
            </Button>
          </section>
        )}
        {o.status === "scheduled" && (
          <section className="block wait">
            <Flower size={44} lit={1} now={0} />
            <h2>Coming {when(o.sched, data.now)}</h2>
            <p className="muted">{o.rest.name} will start cooking in time for this.</p>
          </section>
        )}
        {o.status === "delivered" && (
          <section className="block done">
            <Progress petals={6} big />
            <h2>Delivered {when(o.done, data.now).replace(/^[TY]/, x => x.toLowerCase())}</h2>
            <p className="muted">{o.done && o.placed ? tookText(minutes(o.done - o.placed)) : ""}</p>
            {o.review ? (
              <p className="rated">
                <Rating value={o.review.food} />
                {o.review.body}
              </p>
            ) : (
              <Button onClick={() => setSheet("rate")} icon={Star}>
                Rate this order
              </Button>
            )}
            <Button kind="line" icon={RotateCcw} onClick={again}>
              Order again
            </Button>
          </section>
        )}
        {o.status === "cancelled" && (
          <section className="block wait">
            <Flower size={44} lit={0} />
            <h2>This order was cancelled</h2>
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
            {o.pay === "cod" && <p className="muted">Nothing was charged.</p>}
            <Button kind="line" onClick={() => go(`/r/${o.rest.slug}`)}>
              Back to {o.rest.name}
            </Button>
          </section>
        )}
        {live && o.pin && (
          <section className="pin-card">
            <ShieldCheck size={26} aria-hidden />
            <span>
              <b>Delivery PIN</b>
              <small>Tell the rider only when you have the food</small>
            </span>
            <strong aria-label={`PIN ${o.pin.split("").join(" ")}`}>
              {o.pin.split("").map((d, i) => (
                <i key={i}>{d}</i>
              ))}
            </strong>
          </section>
        )}
        {live && o.rider && (
          <RiderCard
            o={o}
            age={o.spot && data.now ? Math.max(0, Math.round((data.now - o.spot.seen) / 1000)) : null}
            onChat={() => setSheet("chat")}
          />
        )}
        {live && pushState() === "off" && boot.push && <PushAsk pushKey={boot.push} />}
        {live && (
          <section className="block to">
            <h2>Delivering to</h2>
            <p>
              <b>{o.addr.name}</b>
              <br />
              {[o.addr.line, o.addr.landmark, o.addr.area].filter(Boolean).join(", ")}
            </p>
            {o.leave && <p className="muted">It will be left at the door, with a photo.</p>}
          </section>
        )}
        <section className="block">
          <h2>
            <Store size={19} aria-hidden />
            <Link to={`/r/${o.rest.slug}`}>{o.rest.name}</Link>
          </h2>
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
              </span>
              <strong>{inr(l.total)}</strong>
            </div>
          ))}
          {o.kitchen && <p className="muted">Note: {o.kitchen}</p>}
        </section>
        <section className="block bill">
          <h2>
            <ReceiptText size={19} aria-hidden />
            Bill
          </h2>
          <Bill bill={o.bill} km={o.km} />
          <p className="muted">
            {o.pay === "online"
              ? o.paid
                ? "Paid online"
                : "Not paid yet"
              : o.status === "delivered"
                ? "Paid on delivery"
                : "Pay the rider in cash"}
          </p>
          {o.status === "delivered" && (
            <Button kind="line" size="small" onClick={() => window.print()}>
              Print or save bill
            </Button>
          )}
        </section>
        {o.refunds.length > 0 && o.status !== "cancelled" && (
          <section className="block">
            {o.refunds.map(r => (
              <p key={r.id}>
                {inr(r.amount)} {r.credit ? "credit added" : r.ok ? "refunded" : "refund pending"}: {r.reason}
              </p>
            ))}
          </section>
        )}
        {o.proof && (
          <section className="block">
            <h2>Left at your door</h2>
            <Photo src={o.proof} alt="Your order at the door" className="proof" />
          </section>
        )}
        <div className="order-end">
          <Button kind="quiet" icon={CircleHelp} onClick={() => go(`/help?order=${o.id}`)}>
            Get help
          </Button>
          {o.canCancel && live && (
            <Button kind="text" onClick={() => setSheet("cancel")}>
              Cancel order
            </Button>
          )}
          {o.status === "scheduled" && (
            <Button kind="text" onClick={() => setSheet("cancel")}>
              Cancel order
            </Button>
          )}
        </div>
        <p className="receipt-foot">
          {o.rest.name}
          {o.rest.fssai && `, FSSAI ${o.rest.fssai}`}
          {o.rest.gstin && `, GSTIN ${o.rest.gstin}`}. Order {o.code}, {when(o.created, data.now)}.{" "}
          {boot.settings.brand.legalName || "Agamani"}
          {boot.settings.brand.fssai && `, FSSAI ${boot.settings.brand.fssai}`}
          {boot.settings.brand.gstin && `, GSTIN ${boot.settings.brand.gstin}`}.
        </p>
      </div>
      <CancelSheet
        open={sheet === "cancel"}
        onClose={() => setSheet("")}
        onCancel={cancel.run}
        busy={cancel.busy}
        paid={o.paid && o.pay === "online"}
      />
      <ChatSheet
        open={sheet === "chat"}
        onClose={() => setSheet("")}
        o={o}
        onSent={m => put(d => ({ ...d, order: { ...d.order, messages: [...d.order.messages, m] } }))}
      />
      <RateSheet
        open={sheet === "rate" && !o.review}
        onClose={() => setSheet("")}
        o={o}
        onDone={() => {
          setSheet("");
          refresh();
        }}
      />
    </main>
  );
}

/** The map while food is cooking or on the road. */
function LiveTop({ o, onBack, onShare }) {
  const shop = o.rest.lat ? { lat: o.rest.lat, lng: o.rest.lng } : null,
    door = { lat: o.addr.lat, lng: o.addr.lng },
    moving = o.status === "picked_up";
  const from = moving && o.spot ? o.spot : shop,
    road = useRoad(shop, door),
    rest = moving ? ahead(road, from) : road;
  const pins = useMemo(
    () => [
      ...(shop && !moving ? [{ id: "shop", kind: "shop", ...shop, label: o.rest.name }] : []),
      { id: "home", kind: "home", ...door, label: o.addr.label || "You" },
      ...(o.spot
        ? [{ id: "rider", kind: "rider", lat: o.spot.lat, lng: o.spot.lng, label: o.rider?.name }]
        : [])
    ],
    [moving, o.spot?.lat, o.spot?.lng, o.rider?.name]
  );
  return (
    <div className="live-top">
      <Suspense fallback={<div className="map wait" />}>
        <LiveMap
          center={door}
          markers={pins}
          route={rest}
          pad={{ top: 80, bottom: 70, left: 50, right: 50 }}
          label="Where your order is"
          zoomTop={64}
        />
      </Suspense>
      <div className="place-bar">
        <IconButton icon={p => <Chevron {...p} />} label="Back" className="glass" onClick={onBack} />
        <span />
        <IconButton icon={Share2} label="Share live tracking" className="glass" onClick={onShare} />
      </div>
    </div>
  );
}
const Chevron = p => (
  <svg
    width={p.size}
    height={p.size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="m15 5-7 7 7 7" />
  </svg>
);
const LINES = {
  placed: o => ["Waiting for the kitchen", `${o.rest.name} usually answers within two minutes.`],
  preparing: o => [
    "Your food is being cooked",
    o.rider
      ? o.stage === "at_shop"
        ? `${o.rider.name} is waiting at the kitchen.`
        : `${o.rider.name} is riding to the kitchen.`
      : "A rider will be picked so they arrive as it's packed."
  ],
  ready: o => [
    "Packed and ready",
    o.rider
      ? o.stage === "at_shop"
        ? `${o.rider.name} is collecting it now.`
        : `${o.rider.name} is almost at the kitchen.`
      : "Finding the nearest rider."
  ],
  picked_up: o =>
    o.stage === "at_door"
      ? [
          "At your door",
          o.leave
            ? "The food is being left where you asked."
            : `${o.rider?.name || "Your rider"} has arrived.`
        ]
      : ["On the way to you", `${o.rider?.name || "Your rider"} has your food.`]
};
export function LiveStatus({ o, now }) {
  const tick = useNow(15000),
    left = Math.max(0, o.eta - Math.max(tick, now)),
    [title, text] = LINES[o.status](o),
    door = o.stage === "at_door";
  return (
    <section className="status" aria-live="polite">
      <div>
        <h1>
          {door ? (
            "Here now"
          ) : (
            <>
              {minutes(left)}
              <span> min</span>
            </>
          )}
        </h1>
        <p>{door ? "Open the door" : `Arriving around ${clock(o.eta)}`}</p>
      </div>
      <Progress petals={o.petals} big />
      <ol className="steps">
        {STEPS.slice(0, 5).map((s, i) => (
          <li key={s} className={cx(i < o.petals && "on", i === o.petals - 1 && "now")}>
            {s}
          </li>
        ))}
      </ol>
      <div className="status-line">
        <b>{title}</b>
        <span>{text}</span>
      </div>
    </section>
  );
}
/** age: seconds since the rider's phone last sent where it is, or null before it has. */
function RiderCard({ o, age, onChat }) {
  const r = o.rider,
    unread = o.messages.filter(m => m.from !== "user").length;
  return (
    <section className="rider-card">
      {r.photo ? <Photo src={r.photo} className="face" /> : <span className="face">{r.name[0]}</span>}
      <span>
        <b>{r.name}</b>
        <small>{[r.vehicle, r.plate].filter(Boolean).join(", ")}</small>
        {r.stars > 0 && <Rating value={r.stars} />}
        <small className={age == null ? "live off" : "live"}>
          {age == null
            ? "Location shows once the rider shares it"
            : `Live location, updated ${age < 5 ? "just now" : age < 90 ? `${age} s ago` : `${Math.round(age / 60)} min ago`}`}
        </small>
      </span>
      <button type="button" className="round" onClick={onChat} aria-label={`Message ${r.name}`}>
        <MessageCircle size={21} />
        {unread > 0 && <i>{unread}</i>}
      </button>
      <a className="round main" href={`tel:${r.phone}`} aria-label={`Call ${r.name}`}>
        <Phone size={21} />
      </a>
    </section>
  );
}
function PushAsk({ pushKey }) {
  const say = useSay(),
    [gone, setGone] = useState(false),
    on = useAction(async () => {
      try {
        await turnOnPush("", pushKey);
        say.toast("We'll tell you when it's close");
        setGone(true);
      } catch (e) {
        say.fail(e);
        setGone(true);
      }
    });
  return gone ? null : (
    <button type="button" className="push-ask" onClick={on.run}>
      <Bell size={20} aria-hidden />
      <span>
        <b>Get told when it's at the door</b>
        <small>Turn on notifications</small>
      </span>
    </button>
  );
}
function CancelSheet({ open, onClose, onCancel, busy, paid }) {
  const why = [
      "Ordered by mistake",
      "Changed my mind",
      "It's taking too long",
      "Wrong address",
      "Forgot to use an offer"
    ],
    [r, setR] = useState("");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Cancel this order?"
      foot={
        <div className="pair">
          <Button kind="quiet" onClick={onClose}>
            Keep it
          </Button>
          <Button kind="danger" busy={busy} disabled={!r} onClick={() => onCancel(r)}>
            Cancel order
          </Button>
        </div>
      }
    >
      <div className="wrap">
        {why.map(w => (
          <Chip key={w} on={r === w} onClick={() => setR(w)}>
            {w}
          </Chip>
        ))}
      </div>
      <p className="muted">
        {paid ? "The full amount goes back to the way you paid." : "Nothing will be charged."}
      </p>
    </Sheet>
  );
}
const QUICK = [
  "I'm at the gate",
  "Please come to the back entrance",
  "Call when you arrive",
  "Leave it with the guard"
];
function ChatSheet({ open, onClose, o, onSent }) {
  const [t, setT] = useState(""),
    say = useSay(),
    end = useRef(null),
    send = useAction(async text => {
      try {
        onSent((await api.post(`/orders/${o.id}/message`, { text })).message);
        setT("");
      } catch (e) {
        say.fail(e);
      }
    });
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [open, o.messages.length]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={o.rider?.name || "Messages"}
      foot={
        <form
          className="chat-form"
          onSubmit={e => {
            e.preventDefault();
            if (t.trim()) send.run(t);
          }}
        >
          <input
            data-autofocus
            value={t}
            onChange={e => setT(e.target.value)}
            placeholder="Type a message"
            aria-label="Message"
            maxLength={300}
          />
          <IconButton icon={Send} label="Send" type="submit" disabled={send.busy || !t.trim()} />
        </form>
      }
    >
      <div className="chat">
        {o.messages.map(m => (
          <p key={m.id} className={m.from === "user" ? "me" : ""}>
            {m.text}
            <small>{clock(m.at)}</small>
          </p>
        ))}
        <i ref={end} />
      </div>
      <div className="wrap">
        {QUICK.map(q => (
          <Chip key={q} onClick={() => send.run(q)}>
            {q}
          </Chip>
        ))}
      </div>
    </Sheet>
  );
}
const GOOD = ["Tasty", "Hot and fresh", "Good portion", "Well packed", "Great value"],
  POOR = ["Cold", "Too oily", "Small portion", "Spilled", "Not as described"];
export function RateSheet({ open, onClose, o, onDone }) {
  const [food, setFood] = useState(0),
    [ride, setRide] = useState(0),
    [tags, setTags] = useState([]),
    [body, setBody] = useState(""),
    say = useSay(),
    list = food >= 4 ? GOOD : POOR;
  const save = useAction(async () => {
    try {
      await api.post(`/orders/${o.id}/rate`, { food, ride, tags, body });
      say.toast("Thank you. Your rating helps the kitchen and the rider.");
      onDone();
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`How was ${o.rest.name}?`}
      foot={
        <Button wide busy={save.busy} disabled={!food} onClick={save.run}>
          Send rating
        </Button>
      }
    >
      <div className="form rate">
        <Photo src={o.lines.find(l => l.photo)?.photo || o.rest.photo} className="rate-photo" />
        <StarPicker
          label="Food"
          value={food}
          onChange={v => {
            setFood(v);
            setTags([]);
          }}
        />
        {food > 0 && (
          <div className="wrap">
            {list.map(t => (
              <Chip
                key={t}
                on={tags.includes(t)}
                onClick={() => setTags(x => (x.includes(t) ? x.filter(y => y !== t) : [...x, t]))}
              >
                {t}
              </Chip>
            ))}
          </div>
        )}
        {o.rider && (
          <>
            <h3>And {o.rider.name}, who brought it?</h3>
            <StarPicker label="Rider" value={ride} onChange={setRide} />
          </>
        )}
        {food > 0 && (
          <textarea
            rows={3}
            maxLength={500}
            value={body}
            onChange={e => setBody(e.target.value)}
            placeholder="Anything to add? The kitchen reads every word."
            aria-label="Your review"
          />
        )}
      </div>
    </Sheet>
  );
}
/** One moment of celebration: shiuli petals fall once when an order is placed. */
function PetalFall() {
  const [on, set] = useState(true),
    bits = useMemo(
      () =>
        Array.from({ length: 26 }, (_, i) => ({
          left: (i * 37) % 100,
          delay: ((i * 53) % 90) / 100,
          size: 16 + ((i * 29) % 20),
          turn: ((i * 97) % 360) + 180,
          time: 2.6 + ((i * 41) % 16) / 10
        })),
      []
    );
  useEffect(() => {
    const t = setTimeout(() => set(false), 5200);
    history.replaceState(history.state, "", location.pathname);
    return () => clearTimeout(t);
  }, []);
  return on ? (
    <div className="petal-fall" aria-hidden>
      {bits
        .map((b, i) => <Flower key={i} size={b.size} lit={i % 4 ? 0 : 6} />)
        .map((f, i) => (
          <span
            key={i}
            style={{
              left: `${bits[i].left}%`,
              animationDelay: `${bits[i].delay}s`,
              animationDuration: `${bits[i].time}s`,
              "--turn": `${bits[i].turn}deg`
            }}
          >
            {f}
          </span>
        ))}
    </div>
  ) : null;
}

/** Sits above the cart bar on every screen while an order is on its way. */
export function LiveBar() {
  const { boot, setBoot, cart } = useStore(),
    { path } = useRouter(),
    list = boot?.live || [],
    o = list[0];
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
    { on: !!o && !path.startsWith("/order/") }
  );
  if (!o || path.startsWith("/order/") || path === "/cart" || path === "/search") return null;
  return (
    <Link to={`/order/${o.id}`} className={cx("live-bar", cart.lines.length > 0 && "up")}>
      <Progress petals={o.petals} />
      <span>
        <b>{o.text}</b>
        <small>{o.rest.name}</small>
      </span>
      {o.eta > 0 && o.status !== "scheduled" && (
        <strong>
          {minutes(o.eta - Date.now())}
          <small>min</small>
        </strong>
      )}
    </Link>
  );
}

/** What a friend sees from a shared link: progress, never the PIN, bill or phone numbers. */
export function TrackPage({ id, token }) {
  const { data, error, refresh } = useLoad(`track${id}`, () => api.get(`/track/${id}/${token}`)),
    o = data?.order,
    live = o && LIVE.includes(o.status);
  usePoll(refresh, live ? 5000 : 0, { on: !!live });
  if (!o) return <main className="page">{error ? <Failed error={error} /> : <Loader />}</main>;
  const v = { ...o, addr: { ...o.to, label: o.to.name }, leave: false };
  return (
    <main className={cx("page order", live && "live")}>
      {live ? (
        <LiveTop
          o={v}
          onBack={() => (location.href = "/")}
          onShare={() => share({ title: "Order", url: location.href })}
        />
      ) : null}
      <div className="order-body">
        {live ? (
          <LiveStatus o={v} now={data.now} />
        ) : (
          <section className="block wait">
            {o.status === "delivered" ? <Check size={34} aria-hidden /> : <Flower size={44} lit={o.petals} />}
            <h2>{o.status === "delivered" ? "Delivered" : o.text}</h2>
            {o.sched > 0 && o.status === "scheduled" && <p>Coming {when(o.sched, data.now)}</p>}
          </section>
        )}
        <section className="block">
          <h2>{o.rest.name}</h2>
          <p className="muted">
            For {o.to.name}, {o.to.area}
          </p>
          <Button kind="line" onClick={() => (location.href = "/")}>
            Order something for yourself
          </Button>
        </section>
      </div>
    </main>
  );
}
