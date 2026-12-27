import { lazy, Suspense, useEffect, useMemo } from "react";
import { ChevronLeft, House, MessageCircle, Phone, Share2, ShieldCheck, Store } from "lucide-react";
import { clock, count, when } from "../../../lib/core/util.js";
import { STEPS } from "../../../lib/core/flow.js";
import { needsLicence } from "../../../lib/core/papers.js";
import { api } from "../shared/api.js";
import { share, topColour } from "../shared/device.js";
import { useLoad, useNow, usePoll } from "../shared/hooks.js";
import { useRoad } from "../shared/map.jsx";
import { ahead } from "../shared/road.js";
import { Button, Failed, IconButton, Loader, Photo, Pot, Progress, Rating, Tag, cx } from "../shared/ui.jsx";
import "./order.css";
// Following food to the door: the map, when it will be here, and who is bringing it.

const LiveMap = lazy(() => import("../shared/map.jsx").then(m => ({ default: m.LiveMap })));
export const ON_THE_WAY = ["placed", "preparing", "ready", "picked_up"];
/** "18 mins" */
export const minutes = ms => count(Math.max(1, Math.round(ms / 60e3)), "min");

const LINES = {
  placed: o => ["Order placed", `Waiting for ${o.rest.name} to accept it.`],
  preparing: o => [
    "Your food is being cooked",
    o.rider
      ? o.stage === "at_shop"
        ? `${o.rider.name} is waiting at the restaurant.`
        : `${o.rider.name} is on the way to the restaurant.`
      : "A delivery partner will be there as it's packed."
  ],
  ready: o => [
    "Your order is packed",
    o.rider
      ? o.stage === "at_shop"
        ? `${o.rider.name} is picking it up now.`
        : `${o.rider.name} is almost at the restaurant.`
      : "Finding the nearest delivery partner."
  ],
  picked_up: o =>
    o.stage === "at_door"
      ? [
          "Your order is at the door",
          o.leave
            ? "It is being left where you asked."
            : `${o.rider?.name || "Your delivery partner"} has arrived.`
        ]
      : ["Your order is on the way", `${o.rider?.name || "Your delivery partner"} is bringing it to you.`]
};
/** How the arrival compares with what was promised when the order was placed: 0 when it is on time. */
const minutesLate = o => {
  if (!o.promise?.hi || !o.placed || o.sched) return 0;
  const late = Math.round((o.eta - o.placed) / 60e3) - o.promise.hi;
  return late > 3 ? late : 0;
};
/** The coloured top of a live order: what is happening, and when it will be here. Red until the restaurant says yes, then green. */
export function LiveHead({ o, now, onBack, onShare }) {
  const tick = useNow(15000),
    left = Math.max(0, o.eta - Math.max(tick, now)),
    [title, text] = LINES[o.status](o),
    late = minutesLate(o),
    waiting = o.status === "placed";
  useEffect(() => {
    topColour(waiting ? "#c8102e" : "#14713a");
    return () => topColour("#ffffff");
  }, [waiting]);
  return (
    <section className={cx("status", waiting && "waiting")} aria-live="polite">
      <div className="status-bar">
        <IconButton icon={ChevronLeft} size={26} label="Back" onClick={onBack} />
        <span>{o.rest.name}</span>
        <IconButton icon={Share2} size={20} label="Share live tracking" onClick={onShare} />
      </div>
      <h1>{title}</h1>
      <p className="status-pill">
        <b>{o.stage === "at_door" ? "Here now" : `Arriving in ${minutes(left)}`}</b>
        {o.stage !== "at_door" && (
          <span>{late ? `${late} mins late` : o.promise ? "On time" : `By ${clock(o.eta)}`}</span>
        )}
      </p>
      <div
        className="road"
        role="img"
        aria-label={`${STEPS[o.petals - 1]}, step ${o.petals} of 6`}
        style={{ "--at": (Math.min(5, o.petals) - 1) / 4 }}
      >
        <Store size={19} aria-hidden />
        <span>
          <Pot size={36} go />
        </span>
        <House size={19} aria-hidden />
      </div>
      <p className="status-text">{text}</p>
    </section>
  );
}

export function LiveView({ o }) {
  const shop = o.rest.lat ? { lat: o.rest.lat, lng: o.rest.lng } : null,
    door = { lat: o.addr.lat, lng: o.addr.lng },
    moving = o.status === "picked_up",
    from = moving && o.spot ? o.spot : shop,
    road = useRoad(shop, door),
    rest = moving ? ahead(road, from) : road;
  const pins = useMemo(
    () => [
      ...(shop && !moving ? [{ id: "shop", kind: "shop", ...shop, label: o.rest.name }] : []),
      { id: "home", kind: "home", ...door, label: o.addr.label || "You" },
      ...(o.spot
        ? [{ id: "rider", kind: "pot", lat: o.spot.lat, lng: o.spot.lng, label: o.rider?.name }]
        : [])
    ],
    [moving, o.spot?.lat, o.spot?.lng, o.rider?.name]
  );
  return (
    <div className="live-top">
      <Suspense fallback={<div className="map is-wait" />}>
        <LiveMap
          center={door}
          markers={pins}
          route={rest}
          pad={{ top: 50, bottom: 60, left: 50, right: 50 }}
          label="Where your order is"
          zoomTop={38}
        />
      </Suspense>
    </div>
  );
}

const seenText = s =>
  s < 5 ? "Live location" : s < 90 ? `Live, ${s} s ago` : `Seen ${Math.round(s / 60)} mins ago`;
/** What was said between the customer and one of the others. Notes from Agamani's team show with the rider's. */
export const talkWith = (o, who) =>
  o.messages.filter(m =>
    who === "resto" ? [m.from, m.to].includes("resto") : ![m.from, m.to].includes("resto")
  );
/** A round button to write to someone, with a count of what they have said since it was last opened. */
export const ChatButton = ({ name, unread, onClick }) => (
  <button type="button" className="round" onClick={onClick} aria-label={`Message ${name}`}>
    <MessageCircle size={21} />
    {unread > 0 && <i>{unread}</i>}
  </button>
);
/** age: seconds since the rider's phone last sent where it is, or null before it has. */
export function RiderCard({ o, age, unread, onChat }) {
  const r = o.rider;
  return (
    <section className="rider-card">
      {r.photo ? <Photo src={r.photo} className="face" /> : <span className="face">{r.name[0]}</span>}
      <span>
        <b>
          {r.name}
          {r.stars > 0 && <Rating value={r.stars} />}
        </b>
        <small>{[r.vehicle, r.plate].filter(Boolean).join(", ") || "Your delivery partner"}</small>
        <small className={cx("live", (age == null || age >= 90) && "off")}>
          {age == null ? "Location shows once they share it" : seenText(age)}
        </small>
      </span>
      <ChatButton name={r.name} unread={unread} onClick={onChat} />
      <a className="round main" href={`tel:${r.phone}`} aria-label={`Call ${r.name}`}>
        <Phone size={21} />
      </a>
      {(r.checked || r.trips > 9) && (
        <p className="wrap">
          {r.checked && (
            <Tag tone="good" icon={ShieldCheck}>
              {needsLicence(r.vehicle) ? "Photo, ID and licence checked" : "Photo and ID checked"}
            </Tag>
          )}
          {r.trips > 9 && <Tag>{r.trips} deliveries</Tag>}
        </p>
      )}
    </section>
  );
}

/** What a friend sees from a shared link: progress, never the PIN, bill or phone numbers. */
export function TrackPage({ id, token }) {
  const { data, error, refresh } = useLoad(`track${id}`, () => api.get(`/track/${id}/${token}`)),
    o = data?.order,
    live = o && ON_THE_WAY.includes(o.status),
    home = () => (location.href = "/");
  usePoll(refresh, live ? 5000 : 0, { on: !!live });
  if (!o) return <main className="page">{error ? <Failed error={error} /> : <Loader />}</main>;
  const v = { ...o, addr: { ...o.to, label: o.to.name }, leave: false };
  return (
    <main className={cx("page order", live && "live")}>
      {live && (
        <>
          <LiveHead
            o={v}
            now={data.now}
            onBack={home}
            onShare={() => share({ title: "Order", url: location.href })}
          />
          <LiveView o={v} />
        </>
      )}
      <div className="order-body">
        {!live && (
          <section className="block told">
            <Progress step={Math.max(1, o.petals)} big />
            <h1>{o.status === "delivered" ? "Delivered" : o.text}</h1>
            {o.sched > 0 && o.status === "scheduled" && <p>Coming {when(o.sched, data.now)}</p>}
          </section>
        )}
        <section className="block">
          <h2>{o.rest.name}</h2>
          <p className="muted">
            For {o.to.name}, {o.to.area}
          </p>
          <Button kind="line" wide onClick={home}>
            Order something for yourself
          </Button>
        </section>
      </div>
    </main>
  );
}
