import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, Coffee, MapPin, Phone, Power, Route, Store, TriangleAlert } from "lucide-react";
import { clock, inr, kmText, count } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useHeight, useNow } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import { LiveMap, useRoad } from "../shared/map.jsx";
import { News } from "../shared/news.jsx";
import { Button, Chip, Logo, Progress, Sheet, Slide, Spinner, useSay } from "../shared/ui.jsx";
import { ahead } from "../shared/road.js";
import { targetOf, useRide } from "./store.jsx";
import { BreakSheet, useDuty } from "./duty.jsx";
import { PapersDue } from "./steps.jsx";
import { Trip } from "./trip.jsx";
// The map with one panel over it, which always shows the single next thing to do.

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
          <>
            <News list={boot.news} app="rider" />
            <Idle />
          </>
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
      <Logo size={46} tone="leaf" />
      <div className="ride-today">
        <b>{inr(t?.earned || 0)}</b>
        <small>today, {count(t?.trips || 0, "trip")}</small>
      </div>
      {cash > 0 && (
        <div className="ride-cash" title="Cash you're holding">
          <Banknote size={19} aria-hidden />
          <b>{inr(cash)}</b>
        </div>
      )}
      <button type="button" className="sos" aria-label="Emergency help" onClick={() => setSos(true)}>
        SOS
      </button>
      <SosSheet open={sos} onClose={() => setSos(false)} />
    </header>
  );
}
function SosSheet({ open, onClose }) {
  const { boot, rider } = useRide(),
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
        {rider.contact && (
          <a className="btn btn-line btn-wide" href={`tel:${rider.contact}`}>
            Call {rider.contactName || "my contact"}
          </a>
        )}
        {boot.brand.supportPhone && (
          <a className="btn btn-line btn-wide" href={`tel:${boot.brand.supportPhone}`}>
            Call Agamani support
          </a>
        )}
      </div>
    </Sheet>
  );
}

/* ---------- between orders ---------- */
function Idle() {
  const { rider, live, look, boot, take } = useRide(),
    { go } = useRouter(),
    duty = useDuty(),
    say = useSay(),
    [rest, setRest] = useState(false),
    now = useNow(1000) + live.skew,
    { target1, bonus1, target2, bonus2 } = boot.pay,
    n = live.today.trips,
    next = n < target1 ? [target1, bonus1] : n < target2 ? [target2, bonus2] : null,
    paused = live.break > now;
  const grab = useAction(async oid => {
    try {
      await take(`/ride/orders/${oid}/take`);
    } catch (e) {
      say.fail(e);
      look();
    }
  });
  const back = useAction(async () => {
    try {
      await api.post("/ride/break", { minutes: 0 });
      await look();
    } catch (e) {
      say.fail(e);
    }
  });
  if (rider.status !== "live")
    return (
      <div className="idle">
        <Logo size={54} />
        <h1>Your account is on hold</h1>
        <p>{rider.note || "Write to support under Account, and we'll tell you why."}</p>
        <Button wide onClick={() => go("/account")}>
          Open Account
        </Button>
      </div>
    );
  if (!live.online && rider.stop?.code === "need_papers")
    return (
      <div className="idle">
        <h1>{rider.sent ? "Almost there" : "Your papers come first"}</h1>
        <p>{rider.stop.text}</p>
        <Button wide onClick={() => go("/account")}>
          {rider.sent ? "See what we're checking" : "Send my papers"}
        </Button>
      </div>
    );
  return (
    <div className="idle">
      {!live.online ? (
        <>
          <h1>Ready to ride?</h1>
          <p>
            {rider.stop?.code === "need_selfie"
              ? "We'll take a quick photo first, once a day, so nobody else can use your account."
              : n
                ? `You've done ${count(n, "trip")} today.`
                : "Orders come to you once you're on duty."}
          </p>
          <PapersDue onClick={() => go("/account")} />
          {next && <Target n={n} goal={next[0]} pay={next[1]} />}
          <Slide onDone={duty.start} busy={duty.busy} tone="leaf">
            Slide to go on duty
          </Slide>
        </>
      ) : paused ? (
        <>
          <div className="looking">
            <Coffee size={38} aria-hidden />
            <div>
              <h1>You're on a break</h1>
              <p>Offers start again at {clock(live.break)}</p>
            </div>
          </div>
          <Button wide kind="leaf" busy={back.busy} onClick={back.run}>
            I'm back
          </Button>
          <Button wide kind="line" icon={Power} busy={duty.busy} onClick={duty.stop}>
            Go off duty
          </Button>
        </>
      ) : (
        <>
          <div className="looking">
            <Spinner size={38} />
            <div>
              <h1>Looking for orders</h1>
              <p>{live.onAt > 0 ? `On duty since ${clock(live.onAt)}. ` : ""}Keep this screen open.</p>
            </div>
          </div>
          <PapersDue onClick={() => go("/account")} />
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
          <div className="pair">
            <Button kind="line" icon={Coffee} onClick={() => setRest(true)}>
              Break
            </Button>
            <Button kind="line" icon={Power} busy={duty.busy} onClick={duty.stop}>
              Off duty
            </Button>
          </div>
        </>
      )}
      <BreakSheet open={rest} onClose={() => setRest(false)} />
      {duty.camera}
    </div>
  );
}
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
        <Button kind="line" busy={no.busy} onClick={no.run}>
          Skip
        </Button>
        <Button kind="leaf" busy={yes.busy} onClick={yes.run}>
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
function Done({ d, onNext }) {
  useEffect(() => {
    const t = setTimeout(onNext, 9000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="idle finished">
      <Progress step={6} big />
      <h1>{inr(d.pay)} earned</h1>
      <p>{d.cash ? `You're holding ${inr(d.cash)} from ${d.name}.` : `Delivered to ${d.name}.`}</p>
      <Button wide onClick={onNext}>
        Next order
      </Button>
    </div>
  );
}
