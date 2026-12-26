import { useEffect, useMemo, useRef, useState } from "react";
import {
  Banknote,
  Camera,
  CheckCheck,
  DoorOpen,
  MapPin,
  MessageCircle,
  Navigation,
  Package,
  Phone,
  QrCode,
  Send,
  ShieldAlert,
  Store,
  TriangleAlert,
  Route
} from "lucide-react";
import { clock, inr, kmText, count } from "../../../lib/core/util.js";
import { api, demoHelper, isDemo } from "../shared/api.js";
import { useAction, useHeight, useNow } from "../shared/hooks.js";
import { locate, mapsLink, wakeSound } from "../shared/device.js";
import { LiveMap, useRoad } from "../shared/map.jsx";
import { usePhoto } from "../shared/photo.jsx";
import {
  Button,
  Chip,
  CodeInput,
  Flower,
  IconButton,
  Photo,
  Progress,
  Sheet,
  Slide,
  cx,
  useSay
} from "../shared/ui.jsx";
import { ahead } from "../shared/road.js";
import { targetOf, useRide } from "./store.jsx";

export function RidePage() {
  const { boot, rider, live, spot, gps, away } = useRide(),
    [pick, setPick] = useState(""),
    [done, setDone] = useState(null),
    sheet = useRef(null),
    covered = useHeight(sheet);
  const trips = live?.trips || [],
    trip = trips.find(t => t.id === pick) || trips[0],
    target = targetOf(trip),
    me = spot || (rider.online ? null : boot.city),
    ask = live?.asks[0];
  const road = useRoad(useStart(me, target), target),
    path = trip ? ahead(road, me) : null;
  const pins = useMemo(
    () => [
      ...(me && live?.online ? [{ id: "me", kind: "rider", lat: me.lat, lng: me.lng, label: "You" }] : []),
      ...(ask
        ? [
            { id: "shop", kind: "shop", ...at(ask.rest), label: ask.rest.name },
            { id: "to", kind: "home", ...at(ask.to), label: ask.to.area.split(",")[0] }
          ]
        : trip
          ? [
              {
                id: target === trip.rest ? "shop" : "to",
                kind: target === trip.rest ? "shop" : "home",
                ...at(target),
                label: target.name
              }
            ]
          : [])
    ],
    [me?.lat, me?.lng, live?.online, ask?.id, trip?.id, trip?.stage]
  );
  return (
    <main className="ride">
      <LiveMap
        center={me || boot.city}
        markers={pins}
        route={path}
        zoom={14}
        pad={{ top: 110, bottom: covered + 28, left: 60, right: 60 }}
        label="Map"
        className="ride-map"
        zoomTop={140}
      />
      <Top />
      {gps && live?.online ? (
        <p className="ride-warn" role="alert">
          <TriangleAlert size={19} aria-hidden />
          {gps}
        </p>
      ) : (
        away > 0 &&
        live?.online && (
          <p className="ride-warn test" role="status">
            <Route size={19} aria-hidden />
            <span>
              Test ride: you&apos;re {kmText(away)} from {boot.city.name}, so your real movement is shown on
              the road there.
            </span>
          </p>
        )
      )}
      <section className="ride-sheet" ref={sheet}>
        {!live ? null : done ? (
          <Done d={done} onNext={() => setDone(null)} />
        ) : ask ? (
          <Ask key={ask.id} a={ask} skew={live.skew} />
        ) : trip ? (
          <>
            {trips.length > 1 && (
              <div className="trip-tabs">
                {trips.map((t, i) => (
                  <Chip key={t.id} on={t.id === trip.id} onClick={() => setPick(t.id)}>
                    {i + 1}. {t.status === "picked_up" ? t.to.name : t.rest.name}
                  </Chip>
                ))}
              </div>
            )}
            <Trip key={trip.id + trip.stage} t={trip} onDone={setDone} />
          </>
        ) : (
          <Idle />
        )}
      </section>
    </main>
  );
}
const at = p => ({ lat: p.lat, lng: p.lng });
/** The route is asked for once per leg, from where the rider was when the leg began. */
function useStart(me, target) {
  const key = target ? `${target.lat},${target.lng}` : "",
    kept = useRef({ key: "", from: null });
  if (me && kept.current.key !== key) kept.current = { key, from: { lat: me.lat, lng: me.lng } };
  return key ? kept.current.from : null;
}

function Top() {
  const { live, rider } = useRide(),
    [sos, setSos] = useState(false),
    t = live?.today,
    cash = live?.cash ?? rider.cash;
  return (
    <header className="ride-top">
      <div className="ride-today">
        <b>{inr(t?.earned || 0)}</b>
        <small>today, {count(t?.trips || 0, "trip")}</small>
      </div>
      {cash > 0 && (
        <div className="ride-cash" title="Cash you're holding">
          <Banknote size={18} aria-hidden />
          <b>{inr(cash)}</b>
        </div>
      )}
      <IconButton icon={ShieldAlert} label="Emergency help" className="sos" onClick={() => setSos(true)} />
      <SosSheet open={sos} onClose={() => setSos(false)} />
    </header>
  );
}
function SosSheet({ open, onClose }) {
  const { boot } = useRide(),
    say = useSay(),
    tell = useAction(async () => {
      try {
        await api.post("/ride/sos");
        say.toast("Support has your location and will call you");
      } catch (e) {
        say.fail(e);
      }
    });
  return (
    <Sheet open={open} onClose={onClose} title="Are you safe?">
      <p className="muted">In danger or hurt, call 112 first. It reaches police, ambulance and fire.</p>
      <div className="form pad-top">
        <a className="btn btn-danger btn-wide" href="tel:112">
          <Phone size={20} aria-hidden />
          Call 112
        </a>
        <Button kind="night" wide busy={tell.busy} onClick={tell.run}>
          Send my location to support
        </Button>
        {boot.brand.supportPhone && (
          <a className="btn btn-quiet btn-wide" href={`tel:${boot.brand.supportPhone}`}>
            Call Agamani support
          </a>
        )}
      </div>
    </Sheet>
  );
}

/* ---------- between orders ---------- */
function Idle() {
  const { rider, live, setOnlineNow, look, boot, take, inTown } = useRide(),
    say = useSay(),
    { target1, bonus1, target2, bonus2 } = boot.pay,
    n = live.today.trips,
    next = n < target1 ? [target1, bonus1] : n < target2 ? [target2, bonus2] : null;
  const flip = useAction(async on => {
    try {
      wakeSound();
      const spot = on ? inTown(await whereAmI()) : {};
      const r = await api.post("/ride/online", { on, ...spot });
      setOnlineNow(r.rider);
      await look();
    } catch (e) {
      say.fail(e);
      return false;
    }
  });
  const grab = useAction(async oid => {
    try {
      await take(`/ride/orders/${oid}/take`);
    } catch (e) {
      say.fail(e);
      look();
    }
  });
  if (rider.status === "applied")
    return (
      <div className="idle">
        <Flower size={54} lit={2} now={1} />
        <h1>Your application is with us</h1>
        <p>We check every rider's papers. You'll be able to start as soon as it's approved.</p>
        {rider.note && <p className="note-box">{rider.note}</p>}
      </div>
    );
  return (
    <div className="idle">
      {live.online ? (
        <>
          <div className="looking">
            <Flower size={42} lit={0} spin />
            <div>
              <h1>Looking for orders</h1>
              <p>Wait near the restaurants. Keep this screen open.</p>
            </div>
          </div>
          {live.open.length > 0 && (
            <div className="open-list">
              <h2>Free to take</h2>
              {live.open.map(o => (
                <div key={o.oid} className="open-row">
                  <span>
                    <b>{o.rest.name}</b>
                    <small>
                      {kmText(o.away)} away, then {kmText(o.km)} to {o.to.area.split(",")[0]}
                    </small>
                  </span>
                  <Button size="small" busy={grab.busy} onClick={() => grab.run(o.oid)}>
                    {inr(o.pay)}
                  </Button>
                </div>
              ))}
            </div>
          )}
          {next && <Target n={n} goal={next[0]} pay={next[1]} />}
          <Button kind="quiet" wide busy={flip.busy} onClick={() => flip.run(false)}>
            Go off duty
          </Button>
        </>
      ) : (
        <>
          <h1>Ready to ride?</h1>
          <p>{n ? `You've done ${count(n, "trip")} today.` : "Orders come to you once you're on duty."}</p>
          {next && <Target n={n} goal={next[0]} pay={next[1]} />}
          <Slide onDone={() => flip.run(true)} busy={flip.busy} tone="leaf">
            Slide to go on duty
          </Slide>
        </>
      )}
    </div>
  );
}
/** In the demo the rider stands near the station; a real rider's phone says where they are. */
const whereAmI = () => (isDemo() ? demoHelper().crew.mySpot() : locate({ timeout: 15000 }));
const Target = ({ n, goal, pay }) => (
  <div className="target">
    <div className="between">
      <span>{count(goal - n, "more trip")} today</span>
      <b>{inr(pay)} bonus</b>
    </div>
    <i role="img" aria-label={`${n} of ${goal} trips done`}>
      <b style={{ width: `${(n / goal) * 100}%` }} />
    </i>
  </div>
);

/* ---------- an offer ---------- */
function Ask({ a, skew }) {
  const { take, look } = useRide(),
    say = useSay(),
    now = useNow(250) + skew,
    left = Math.max(0, a.expires - now),
    first = useRef(left || 1);
  const yes = useAction(async () => {
      try {
        await take(`/ride/asks/${a.id}/take`);
        say.toast(`Go to ${a.rest.name}`);
      } catch (e) {
        say.fail(e);
        look();
      }
    }),
    no = useAction(async () => {
      await api.post(`/ride/asks/${a.id}/skip`).catch(() => {});
      look();
    });
  useEffect(() => {
    if (!left) look().catch(() => {});
  }, [!left]);
  return (
    <div className="ask">
      <div className="ask-top">
        <div>
          <small>You earn</small>
          <h1>{inr(a.pay)}</h1>
          {a.tip > 0 && <span>with {inr(a.tip)} tip</span>}
        </div>
        <Ring part={left / first.current}>{Math.ceil(left / 1000)}</Ring>
      </div>
      <ol className="legs">
        <li>
          <Store size={20} aria-hidden />
          <span>
            <b>{a.rest.name}</b>
            <small>{a.rest.address}</small>
          </span>
          <em>{kmText(a.away)}</em>
        </li>
        <li>
          <MapPin size={20} aria-hidden />
          <span>
            <b>{a.to.area.split(",")[0]}</b>
            <small>
              {count(a.count, "item")}, ready around {clock(a.readyBy)}
            </small>
          </span>
          <em>{kmText(a.km)}</em>
        </li>
      </ol>
      {a.cash > 0 && (
        <p className="ask-cash">
          <Banknote size={19} aria-hidden />
          Collect {inr(a.cash)} from the customer
        </p>
      )}
      {a.sample && <p className="ask-cash">Practice order</p>}
      <div className="ask-acts">
        <Button kind="quiet" busy={no.busy} onClick={no.run}>
          Skip
        </Button>
        <Button busy={yes.busy} onClick={yes.run}>
          Accept
        </Button>
      </div>
    </div>
  );
}
const Ring = ({ part, children }) => (
  <span className="ring" role="timer">
    <svg viewBox="0 0 64 64" aria-hidden>
      <circle r="28" cx="32" cy="32" />
      <circle
        r="28"
        cx="32"
        cy="32"
        className="on"
        style={{ strokeDashoffset: 176 * (1 - Math.min(1, part)) }}
      />
    </svg>
    <b>{children}</b>
  </span>
);

/* ---------- a delivery, one step at a time ---------- */
function Trip({ t, onDone }) {
  const { step } = useRide(),
    say = useSay(),
    [code, setCode] = useState(""),
    [sheet, setSheet] = useState(""),
    [cash, setCash] = useState(false),
    [photo, setPhoto] = useState(""),
    [wrong, setWrong] = useState(""),
    snap = usePhoto(setPhoto, { capture: "environment", width: 1000, kind: "proof" }),
    now = useNow(5000);
  /** Being marked as arrived from far away asks once more before it goes through. */
  const arrive = useAction(async what => {
    try {
      await step(t.id, what);
    } catch (e) {
      if (e.code !== "far") {
        say.fail(e);
        return false;
      }
      if (
        !(await say.confirm({
          title: "Are you there?",
          text: e.message,
          yes: "Yes, I'm here",
          no: "Not yet"
        }))
      )
        return false;
      try {
        await step(t.id, what, { sure: true });
      } catch (x) {
        say.fail(x);
        return false;
      }
    }
  });
  const collect = useAction(async v => {
    setWrong("");
    try {
      await step(t.id, "pick", { code: v });
      say.toast(`Now take it to ${t.to.name}`);
    } catch (e) {
      setCode("");
      setWrong(e.message);
    }
  });
  const finish = useAction(async () => {
    setWrong("");
    try {
      await step(t.id, "deliver", { pin: code, cash: cash || !t.cash, photo });
      onDone({ pay: t.pay_est, cash: t.cash, name: t.to.name });
    } catch (e) {
      setCode("");
      setWrong(e.message);
      return false;
    }
  });
  const shop = ["to_shop", "at_shop"].includes(t.stage),
    place = shop ? t.rest : t.to,
    unread = t.messages.filter(m => m.from !== "rider").length,
    wait = Math.ceil((t.readyBy - now) / 60e3);
  return (
    <div className="trip">
      <div className="trip-steps">
        <Progress petals={{ to_shop: 2, at_shop: 3, to_door: 4, at_door: 5 }[t.stage]} />
        <span>
          <small>
            {
              {
                to_shop: "Go to the restaurant",
                at_shop: "Collect the order",
                to_door: "Take it to the customer",
                at_door: "Hand it over"
              }[t.stage]
            }
          </small>
          <h1>{place.name}</h1>
        </span>
      </div>
      {t.stage !== "at_shop" && t.stage !== "at_door" && (
        <>
          <p className="trip-where">
            {shop ? t.rest.address : [t.to.line, t.to.landmark, t.to.area].filter(Boolean).join(", ")}
          </p>
          {!shop && t.to.note && <p className="note-box">{t.to.note}</p>}
        </>
      )}
      <div className="trip-acts">
        <a className="btn btn-night" href={mapsLink(place)} target="_blank" rel="noopener noreferrer">
          <Navigation size={19} aria-hidden />
          Navigate
        </a>
        {place.phone && (
          <a className="btn btn-quiet" href={`tel:${place.phone}`} aria-label={`Call ${place.name}`}>
            <Phone size={20} aria-hidden />
          </a>
        )}
        <Button kind="quiet" onClick={() => setSheet("chat")} aria-label="Messages">
          <MessageCircle size={20} aria-hidden />
          {unread > 0 ? unread : ""}
        </Button>
      </div>
      {t.stage === "to_shop" && (
        <>
          <p className="trip-info">
            <Package size={18} aria-hidden />
            {t.isReady
              ? "The food is packed"
              : wait > 0
                ? `Ready in about ${wait} min`
                : "Should be ready now"}
          </p>
          <Slide onDone={() => arrive.run("at-shop")} busy={arrive.busy}>
            I'm at the restaurant
          </Slide>
        </>
      )}
      {t.stage === "at_shop" && (
        <>
          <p className={cx("trip-info", t.isReady && "go")}>
            <Package size={18} aria-hidden />
            {t.isReady
              ? "Packed. Check it and take it."
              : wait > 0
                ? `Ready in about ${wait} min`
                : "Any moment now"}
          </p>
          <ul className="check">
            {t.lines.map((l, i) => (
              <li key={i}>
                <b>{l.qty}</b>
                {l.name}
                {l.size && `, ${l.size}`}
              </li>
            ))}
          </ul>
          <div className="trip-code">
            <p>
              <b>Order {t.code}</b>Ask for the 4-digit code on the ticket
            </p>
            <CodeInput
              length={4}
              label="Pickup code"
              value={code}
              onChange={v => {
                setCode(v);
                setWrong("");
              }}
              onDone={collect.run}
              error={!!wrong}
            />
          </div>
          {wrong && (
            <p className="error" role="alert">
              {wrong}
            </p>
          )}
        </>
      )}
      {t.stage === "to_door" && (
        <>
          {t.cash > 0 && (
            <p className="trip-cash">
              <Banknote size={22} aria-hidden />
              <span>
                Collect<b>{inr(t.cash)}</b>
              </span>
            </p>
          )}
          {t.leave && (
            <p className="trip-info">
              <DoorOpen size={18} aria-hidden />
              Already paid. Leave it at the door.
            </p>
          )}
          <Slide onDone={() => arrive.run("at-door")} busy={arrive.busy}>
            I'm at the door
          </Slide>
        </>
      )}
      {t.stage === "at_door" && (
        <>
          <p className="trip-where">{[t.to.line, t.to.landmark].filter(Boolean).join(", ")}</p>
          {t.cash > 0 && (
            <div className={cx("cash-box", cash && "ok")}>
              <button type="button" onClick={() => setCash(!cash)} aria-pressed={cash}>
                <Banknote size={24} aria-hidden />
                <span>
                  {cash ? "Cash collected" : "Collect cash"}
                  <b>{inr(t.cash)}</b>
                </span>
                {cash && <CheckCheck size={24} aria-hidden />}
              </button>
              {t.qr && (
                <Button kind="text" size="small" icon={QrCode} onClick={() => setSheet("qr")}>
                  They'd rather pay by UPI
                </Button>
              )}
            </div>
          )}
          {t.qrPaid && <p className="trip-info go">Paid by UPI</p>}
          {t.needProof ? (
            <div className="proof-box">
              {photo && <Photo src={photo} />}
              <Button
                kind={photo ? "quiet" : "night"}
                wide
                icon={Camera}
                busy={snap.busy}
                onClick={snap.choose}
              >
                {photo ? "Take it again" : "Photo of the food at the door"}
              </Button>
              {snap.input}
            </div>
          ) : (
            <div className="trip-code">
              <p>
                <b>Delivery PIN</b>Ask {t.to.name.split(" ")[0]} for the PIN in their app
              </p>
              <CodeInput
                length={4}
                label="Delivery PIN"
                value={code}
                onChange={v => {
                  setCode(v);
                  setWrong("");
                }}
                error={!!wrong}
              />
            </div>
          )}
          {wrong && (
            <p className="error" role="alert">
              {wrong}
            </p>
          )}
          <Slide
            tone="leaf"
            onDone={finish.run}
            busy={finish.busy}
            disabled={(t.needProof ? !photo : code.length < 4) || (t.cash > 0 && !cash)}
          >
            Delivered
          </Slide>
        </>
      )}
      <Button kind="text" size="small" className="trip-help" onClick={() => setSheet("problem")}>
        Something's wrong
      </Button>
      <ChatSheet open={sheet === "chat"} onClose={() => setSheet("")} t={t} />
      <QrSheet open={sheet === "qr"} onClose={() => setSheet("")} t={t} />
      <ProblemSheet open={sheet === "problem"} onClose={() => setSheet("")} t={t} />
    </div>
  );
}
function Done({ d, onNext }) {
  useEffect(() => {
    const t = setTimeout(onNext, 9000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="idle finished">
      <Flower size={76} />
      <h1>{inr(d.pay)} earned</h1>
      <p>{d.cash ? `You're holding ${inr(d.cash)} from ${d.name}.` : `Delivered to ${d.name}.`}</p>
      <Button wide onClick={onNext}>
        Next order
      </Button>
    </div>
  );
}
function ChatSheet({ open, onClose, t }) {
  const [text, setText] = useState(""),
    say = useSay(),
    { look } = useRide(),
    send = useAction(async m => {
      try {
        await api.post(`/ride/orders/${t.id}/message`, { text: m });
        setText("");
        look();
      } catch (e) {
        say.fail(e);
      }
    });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Messages"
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
            placeholder="Message the customer"
            aria-label="Message"
            maxLength={300}
          />
          <IconButton icon={Send} label="Send" type="submit" disabled={!text.trim() || send.busy} />
        </form>
      }
    >
      <div className="chat">
        {t.messages.map(m => (
          <p key={m.id} className={m.from === "rider" ? "me" : ""}>
            {m.text}
            <small>
              {m.from === "resto" ? "Restaurant, " : ""}
              {clock(m.at)}
            </small>
          </p>
        ))}
      </div>
      <div className="wrap">
        {["I'm on the way", "I'm outside", "Please share your exact location", "Please come to the gate"].map(
          m => (
            <Chip key={m} onClick={() => send.run(m)}>
              {m}
            </Chip>
          )
        )}
      </div>
    </Sheet>
  );
}
/** A one-time UPI code for the exact amount. It confirms by itself, so nobody has to trust a screenshot. */
function QrSheet({ open, onClose, t }) {
  const { look } = useRide(),
    [qr, setQr] = useState(null),
    [err, setErr] = useState(""),
    say = useSay();
  useEffect(() => {
    if (!open) return undefined;
    let on = true,
      timer;
    const check = async () => {
      if (!on) return;
      const r = await api.get(`/ride/orders/${t.id}/qr`).catch(() => null);
      if (r?.paid && on) {
        say.toast(`${inr(t.cash)} received`);
        look();
        onClose();
        return;
      }
      timer = setTimeout(check, 3000);
    };
    setErr("");
    setQr(null);
    api
      .post(`/ride/orders/${t.id}/qr`)
      .then(r => {
        if (on) {
          setQr(r.qr);
          timer = setTimeout(check, 4000);
        }
      })
      .catch(e => on && setErr(e.message));
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title={`UPI for ${inr(t.cash)}`}>
      <div className="qr">
        {err ? (
          <p className="error">{err}</p>
        ) : qr ? (
          <>
            <img src={qr.image} alt={`UPI QR for ${inr(qr.amount)}`} />
            <p>Ask them to scan it with any UPI app. This closes by itself when the money arrives.</p>
          </>
        ) : (
          <Flower size={48} lit={0} spin />
        )}
      </div>
    </Sheet>
  );
}
const BEFORE = [
    "Vehicle broke down",
    "Too far for me",
    "Restaurant is closed",
    "Restaurant is taking too long",
    "I'm not well"
  ],
  AFTER = ["Customer isn't answering", "Wrong address", "Food spilled", "Customer refused the order"];
function ProblemSheet({ open, onClose, t }) {
  const { boot, look } = useRide(),
    say = useSay(),
    early = t.status !== "picked_up";
  const act = useAction(async why => {
    try {
      if (early) {
        await api.post(`/ride/orders/${t.id}/drop`, { reason: why });
        say.toast("Another rider will be found");
      } else {
        await api.post("/ride/tickets", { topic: why, text: `${why}. Order ${t.code}.`, oid: t.id });
        say.toast("Support has been told and will call you");
      }
      onClose();
      look();
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <Sheet open={open} onClose={onClose} title="What's wrong?">
      <p className="muted">
        {early
          ? "This gives the order to another rider."
          : "You have the food, so support will help you finish. Stay near the customer."}
      </p>
      {(early ? BEFORE : AFTER).map(w => (
        <button key={w} type="button" className="jump-row" disabled={act.busy} onClick={() => act.run(w)}>
          {w}
        </button>
      ))}
      {boot.brand.supportPhone && (
        <a className="btn btn-night btn-wide" href={`tel:${boot.brand.supportPhone}`}>
          <Phone size={19} aria-hidden />
          Call support
        </a>
      )}
    </Sheet>
  );
}
