import { useMemo, useState } from "react";
import { Bike, CircleAlert, LifeBuoy, Siren, Store } from "lucide-react";
import { clock, inr } from "../../../lib/core/util.js";
import { useNow } from "../shared/hooks.js";
import { LiveMap } from "../shared/map.jsx";
import { useRouter } from "../shared/router.jsx";
import { Chip, Empty, Loader, Progress, cx } from "../shared/ui.jsx";
import { petals } from "../../../lib/core/flow.js";
import { useAdmin } from "./store.jsx";

const ICON = { order: CircleAlert, ticket: LifeBuoy, shops: Store };
export function LivePage() {
  const { live, boot, openOrder } = useAdmin(),
    { go } = useRouter(),
    [only, setOnly] = useState(""),
    city = boot.settings.city;
  const pins = useMemo(
    () =>
      live
        ? [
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
              .map(r => ({
                id: "r" + r.id,
                kind: "rider",
                lat: r.lat,
                lng: r.lng,
                label: r.name.split(" ")[0]
              }))
          ]
        : [],
    [live]
  );
  if (!live) return <Loader />;
  const t = live.today,
    rows = live.orders.filter(
      o => !only || (only === "late" ? o.promise && live.now > o.promise : o.status === only)
    );
  return (
    <div className="live-page">
      <section className="live-map">
        <LiveMap
          center={city}
          markers={pins}
          zoom={13}
          pad={50}
          label="Live map of orders and riders"
          onTap={id => id[0] === "o" && openOrder(id.slice(1))}
        />
      </section>
      <dl className="strip-numbers">
        <div>
          <dt>Orders today</dt>
          <dd>{t.orders}</dd>
        </div>
        <div>
          <dt>Delivered</dt>
          <dd>{t.delivered}</dd>
        </div>
        <div>
          <dt>Sales</dt>
          <dd>{inr(t.sales)}</dd>
        </div>
        <div>
          <dt>Average time</dt>
          <dd>{t.minutes ? `${t.minutes} min` : "None yet"}</dd>
        </div>
        <div>
          <dt>Riders on duty</dt>
          <dd>{live.riders.length}</dd>
        </div>
      </dl>
      {live.alerts.length > 0 && (
        <section className="alerts">
          <h2>Needs you now</h2>
          {live.alerts.map((a, i) => {
            const I = a.level === 4 ? Siren : ICON[a.kind] || CircleAlert;
            return (
              <button
                key={i}
                type="button"
                className={`alert l${a.level}`}
                onClick={() =>
                  a.kind === "order" ? openOrder(a.id) : go(a.kind === "ticket" ? "/help" : "/restaurants")
                }
              >
                <I size={20} aria-hidden />
                <span>{a.text}</span>
              </button>
            );
          })}
        </section>
      )}
      <section className="live-list">
        <div className="between">
          <h2>On right now</h2>
          <div className="wrap">
            {[
              ["", "All"],
              ["placed", "Unanswered"],
              ["late", "Late"]
            ].map(([k, n]) => (
              <Chip key={k} on={only === k} onClick={() => setOnly(k)}>
                {n}
              </Chip>
            ))}
          </div>
        </div>
        {rows.map(o => (
          <OrderRow key={o.id} o={o} now={live.now} onClick={() => openOrder(o.id)} />
        ))}
        {!rows.length && (
          <Empty icon={Bike} title="All quiet" text="Live orders show up here the moment they're placed." />
        )}
      </section>
    </div>
  );
}
export function OrderRow({ o, onClick }) {
  const now = useNow(20000),
    live = ["placed", "preparing", "ready", "picked_up"].includes(o.status),
    age = Math.round((now - o.placed) / 60e3),
    late = live && o.promise && now > o.promise;
  return (
    <button type="button" className="order-row" onClick={onClick}>
      <Progress petals={petals(o)} />
      <span>
        <b>{o.rest.name}</b>
        <small>
          {o.code}
          {o.sample && ", test"}, to {o.to.name}, {o.to.area?.split(",")[0]}
        </small>
      </span>
      <span className="order-row-mid">
        <b>{o.text}</b>
        <small>{o.rider?.name || (live && o.status !== "placed" ? "No rider yet" : "")}</small>
      </span>
      <span className={cx("order-row-end", late && "late")}>
        <b>{inr(o.total)}</b>
        <small>{live ? `${age} min${late ? ", late" : ""}` : clock(o.placed)}</small>
      </span>
    </button>
  );
}
