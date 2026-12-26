import { useMemo, useState } from "react";
import {
  Bike,
  CircleAlert,
  CloudRain,
  FileCheck2,
  LifeBuoy,
  Megaphone,
  Power,
  Rocket,
  Siren,
  Store,
  UserPlus
} from "lucide-react";
import { clockMin, inr } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useLoad, usePoll } from "../shared/hooks.js";
import { Bars } from "../shared/charts.jsx";
import { LiveMap } from "../shared/map.jsx";
import { useRouter } from "../shared/router.jsx";
import { Chip, Empty, Figures, Loader, Tile, cx, useSay } from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import { OrderRow, useSaver } from "./parts.jsx";
// The first screen: what needs a person now, how today is going, and everything on the road.

const ICON = { order: CircleAlert, ticket: LifeBuoy, shops: Store, papers: FileCheck2 },
  PLACE = { ticket: "/help", shops: "/restaurants", papers: "/checks" };
export function TodayPage() {
  const { live, may } = useAdmin();
  if (!live) return <Loader />;
  return (
    <div className="today">
      <Switches />
      {live.alerts.length > 0 && <Alerts />}
      {may("reports") && <Pulse />}
      {may("orders") && <OnNow />}
      {!may("orders") && !live.alerts.length && (
        <Empty title="Nothing is waiting for you" text="What needs your attention shows up here." />
      )}
    </div>
  );
}
/** The things that change during a day, one tap each. */
function Switches() {
  const { settings: s, setBoot, may } = useAdmin(),
    { go } = useRouter(),
    say = useSay(),
    save = useSaver(r => setBoot(b => ({ ...b, settings: r.settings })));
  const flip = async (what, on, ask) => {
    if (ask && !(await say.confirm(ask))) return;
    save.run(
      () => api.post("/admin/quick", { what, on }),
      what === "ordering"
        ? on
          ? "Taking orders again"
          : "Nobody can order now"
        : on
          ? "The rain fee is on"
          : "The rain fee is off"
    );
  };
  const tiles = [
    may("settings") && (
      <Tile
        key="open"
        icon={Power}
        on={!s.open.ordering}
        note={s.open.ordering ? "Taking orders" : "Stopped"}
        onClick={() =>
          flip(
            "ordering",
            !s.open.ordering,
            s.open.ordering && {
              title: "Stop all orders?",
              text: "Customers can look, but nobody can order from any restaurant until you start again.",
              yes: "Stop orders",
              danger: true
            }
          )
        }
      >
        {s.open.ordering ? "Stop orders" : "Start orders"}
      </Tile>
    ),
    may("settings") && (
      <Tile
        key="rain"
        icon={CloudRain}
        on={s.surge.on}
        note={s.surge.on ? `${inr(s.surge.amount)} on` : "Off"}
        onClick={() => flip("rain", !s.surge.on)}
      >
        Rain fee
      </Tile>
    ),
    may("shops") && (
      <Tile key="shop" icon={Store} onClick={() => go("/restaurants?add=1")}>
        Add shop
      </Tile>
    ),
    may("riders") && (
      <Tile key="rider" icon={UserPlus} onClick={() => go("/riders?add=1")}>
        Add rider
      </Tile>
    ),
    may("growth") && (
      <Tile key="say" icon={Megaphone} onClick={() => go("/grow?tab=messages")}>
        Message all
      </Tile>
    ),
    may("team") && s.preview && (
      <Tile key="live" icon={Rocket} onClick={() => go("/settings")}>
        Go live
      </Tile>
    )
  ].filter(Boolean);
  return tiles.length ? <div className="tiles white">{tiles}</div> : null;
}
function Alerts() {
  const { live, openOrder } = useAdmin(),
    { go } = useRouter();
  return (
    <section className="alerts">
      <h2>Needs you now</h2>
      {live.alerts.map((a, i) => {
        const Icon = a.level === 4 ? Siren : ICON[a.kind] || CircleAlert;
        return (
          <button
            key={i}
            type="button"
            className={`alert l${a.level}`}
            onClick={() => (a.kind === "order" ? openOrder(a.id) : go(PLACE[a.kind] || "/"))}
          >
            <Icon size={21} aria-hidden />
            <span>{a.text}</span>
          </button>
        );
      })}
    </section>
  );
}
/** Today beside the same day last week, up to the same minute. */
function Pulse() {
  const { data: d, refresh } = useLoad("admin-pulse", () => api.get("/admin/pulse"));
  usePoll(refresh, 30000);
  if (!d) return null;
  const first = Math.max(
      0,
      d.hours.findIndex(h => h.now || h.then)
    ),
    hours = d.hours.slice(Math.min(first, 9)),
    nowAt = hours.reduce((at, h, i) => (h.now ? i : at), 0);
  return (
    <>
      <Figures
        list={[
          ["Orders today", d.now.orders, `${d.then.orders} by now last week`],
          ["Sales", inr(d.now.sales), `${inr(d.then.sales)} by now last week`],
          ["On time", d.onTime ? `${d.onTime}%` : "None yet", "", d.onTime && d.onTime < 80 ? "bad" : ""],
          ["Kitchens open", `${d.shops.open} of ${d.shops.all}`],
          ["Riders on duty", `${d.riders.on} of ${d.riders.all}`, d.riders.on ? `${d.riders.free} free` : ""],
          d.waiting > 0 && ["Waiting for a rider", d.waiting, "", "bad"],
          ["New customers", d.newPeople]
        ]}
      />
      {(d.now.orders > 0 || d.then.orders > 0) && (
        <section className="block">
          <h2>Orders by hour</h2>
          <Bars
            title="Orders by hour today"
            start={nowAt}
            height={150}
            rows={hours.map(h => ({
              key: h.hour,
              label: clockMin(h.hour * 60).replace(" ", ""),
              note: `${clockMin(h.hour * 60)}, ${h.then} last week`,
              value: h.now
            }))}
            format={n => `${n} today`}
            axis={String}
          />
        </section>
      )}
    </>
  );
}
function OnNow() {
  const { live, settings, openOrder } = useAdmin(),
    { go } = useRouter(),
    [only, setOnly] = useState("");
  const pins = useMemo(
    () => [
      ...new Map(
        live.orders
          .filter(o => o.rest.lat)
          .map(o => [
            o.rest.id,
            { id: "s" + o.rest.id, kind: "shop", lat: o.rest.lat, lng: o.rest.lng, label: o.rest.name }
          ])
      ).values(),
      ...live.orders
        .filter(o => o.status !== "scheduled")
        .map(o => ({ id: "o" + o.id, kind: "home", lat: o.to.lat, lng: o.to.lng, label: o.code })),
      ...live.riders
        .filter(r => r.lat != null)
        .map(r => ({ id: "r" + r.id, kind: "rider", lat: r.lat, lng: r.lng, label: r.name.split(" ")[0] }))
    ],
    [live]
  );
  const rows = live.orders.filter(
    o => !only || (only === "late" ? o.promise && live.now > o.promise : o.status === only)
  );
  return (
    <>
      <section className="live-map">
        <LiveMap
          center={settings.city}
          markers={pins}
          zoom={13}
          pad={50}
          label="Live map of orders and riders"
          onTap={id =>
            id[0] === "o" ? openOrder(id.slice(1)) : id[0] === "r" && go(`/riders/${id.slice(1)}`)
          }
        />
        {live.riders.length > 0 && (
          <div className="on-duty">
            {live.riders.slice(0, 12).map(r => (
              <button
                key={r.id}
                type="button"
                className={cx(r.load > 0 && "busy", r.break && "rest")}
                onClick={() => go(`/riders/${r.id}`)}
              >
                <Bike size={15} aria-hidden />
                {r.name.split(" ")[0]}
                {r.load > 0 ? ` ${r.load}` : r.break ? " break" : ""}
              </button>
            ))}
          </div>
        )}
      </section>
      <section className="block">
        <header>
          <h2>On right now</h2>
          <div className="wrap">
            {[
              ["placed", "Unanswered"],
              ["late", "Late"]
            ].map(([k, n]) => (
              <Chip key={k} on={only === k} onClick={() => setOnly(only === k ? "" : k)}>
                {n}
              </Chip>
            ))}
          </div>
        </header>
        {rows.map(o => (
          <OrderRow key={o.id} o={o} />
        ))}
        {!rows.length && (
          <Empty icon={Bike} title="All quiet" text="Live orders show up here the moment they're placed." />
        )}
      </section>
    </>
  );
}
