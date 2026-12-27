import { useMemo, useState } from "react";
import {
  Bike,
  ChevronRight,
  CircleAlert,
  FileCheck2,
  LifeBuoy,
  Megaphone,
  Rocket,
  Siren,
  Store,
  UserPlus
} from "lucide-react";
import { clockMin, count, inr, ist } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useLoad, usePoll } from "../shared/hooks.js";
import { Bars, Key } from "../shared/charts.jsx";
import { LiveMap } from "../shared/map.jsx";
import { useRouter } from "../shared/router.jsx";
import { Chip, Empty, Figures, Loader, Pot, Switch, Tile, cx, useSay } from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import { OrderRow, Trend, useSaver } from "./parts.jsx";
// The first screen: what needs a person now, how today is going, and everything on the road.

const ICON = { order: CircleAlert, ticket: LifeBuoy, shops: Store, papers: FileCheck2 },
  PLACE = { ticket: "/help", shops: "/restaurants", papers: "/checks" };
export function TodayPage() {
  const { live, may } = useAdmin(),
    { data: pulse, refresh } = useLoad(may("reports") ? "admin-pulse" : null, () => api.get("/admin/pulse"));
  usePoll(refresh, 30000, { on: may("reports") });
  if (!live) return <Loader />;
  const urgent = live.alerts.some(a => a.level > 2);
  return (
    <div className="today">
      {urgent && <Alerts />}
      <Now pulse={pulse} />
      {!urgent && live.alerts.length > 0 && <Alerts />}
      {pulse && <Pulse d={pulse} />}
      {may("orders") && <OnNow />}
      {pulse && <Hours d={pulse} />}
      {!may("orders") && !live.alerts.length && (
        <Empty title="Nothing is waiting for you" text="What needs your attention shows up here." />
      )}
    </div>
  );
}
/** Whether people can order at all, the rain fee, and the jobs most often started from here. The pot rolls while orders are on the go. */
function Now({ pulse }) {
  const { settings: s, live, setBoot, may } = useAdmin(),
    { go } = useRouter(),
    say = useSay(),
    save = useSaver(r => setBoot(b => ({ ...b, settings: r.settings }))),
    open = s.open.ordering,
    moving = live.orders.filter(o => ["preparing", "ready", "picked_up"].includes(o.status)).length;
  const flip = (what, on, done) => save.run(() => api.post("/admin/quick", { what, on }), done);
  const ordering = async () => {
    const sure =
      !open ||
      (await say.confirm({
        title: "Stop all orders?",
        text: "Customers can look, but nobody can order from any restaurant until you start again.",
        yes: "Stop orders",
        danger: true
      }));
    if (sure) flip("ordering", !open, open ? "Nobody can order now" : "Taking orders again");
  };
  const jobs = [
    may("shops") && ["Add shop", Store, "/restaurants?add=1"],
    may("riders") && ["Add rider", UserPlus, "/riders?add=1"],
    may("growth") && ["Message all", Megaphone, "/grow?tab=messages"],
    may("team") && s.preview && ["Go live", Rocket, "/settings"]
  ].filter(Boolean);
  return (
    <section className="now">
      {may("settings") && (
        <div className="block">
          <label className={cx("now-open", !open && "shut")}>
            <Pot size={50} go={open && moving > 0} />
            <span>
              <b>{open ? "Open for orders" : "Orders are stopped"}</b>
              <small>
                {!open
                  ? "Nobody can order until you switch this back on"
                  : pulse
                    ? `${moving ? `${count(moving, "order")} on the go` : `${pulse.shops.open} of ${count(pulse.shops.all, "kitchen")} open`}, ${pulse.riders.on ? count(pulse.riders.on, "rider") : "no riders"} on duty`
                    : `${moving ? count(moving, "order") : "No orders"} on the go`}
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              aria-label="Taking orders"
              checked={open}
              disabled={save.busy}
              onChange={ordering}
            />
          </label>
          <Switch
            on={s.surge.on}
            disabled={save.busy}
            onChange={on => flip("rain", on, on ? "The rain fee is on" : "The rain fee is off")}
            label="Rain fee"
            note={`${s.surge.on ? "" : "Adds "}${inr(s.surge.amount)} for riders ${s.surge.on ? "on" : "to"} every order`}
          />
        </div>
      )}
      {jobs.length > 0 && (
        <div className="tiles white">
          {jobs.map(([name, Icon, to]) => (
            <Tile key={name} icon={Icon} onClick={() => go(to)}>
              {name}
            </Tile>
          ))}
        </div>
      )}
    </section>
  );
}
function Alerts() {
  const { live, openOrder } = useAdmin(),
    { go } = useRouter();
  return (
    <section className="alerts">
      <h2>Needs you now</h2>
      <div>
        {live.alerts.map((a, i) => {
          const Icon = a.level === 4 ? Siren : ICON[a.kind] || CircleAlert;
          return (
            <button
              key={i}
              type="button"
              className={`alert l${a.level}`}
              onClick={() => (a.kind === "order" ? openOrder(a.id) : go(PLACE[a.kind] || "/"))}
            >
              <i>
                <Icon size={20} aria-hidden />
              </i>
              <span>{a.text}</span>
              <ChevronRight size={18} aria-hidden />
            </button>
          );
        })}
      </div>
    </section>
  );
}
/** Today beside the same day last week, up to the same minute. */
function Pulse({ d }) {
  const { may } = useAdmin();
  return (
    <Figures
      list={[
        d.waiting > 0 && ["Waiting for a rider", d.waiting, "", "bad"],
        [
          "Orders today",
          d.now.orders,
          <Trend key="o" now={d.now.orders} then={d.then.orders}>
            {d.then.orders} by now last week
          </Trend>
        ],
        [
          "Sales",
          inr(d.now.sales),
          <Trend key="s" now={d.now.sales} then={d.then.sales}>
            {inr(d.then.sales)} by now last week
          </Trend>
        ],
        ["On time", d.onTime ? `${d.onTime}%` : "None yet", "", d.onTime && d.onTime < 80 ? "bad" : ""],
        !may("settings") && ["Kitchens open", `${d.shops.open} of ${d.shops.all}`],
        !may("settings") && [
          "Riders on duty",
          `${d.riders.on} of ${d.riders.all}`,
          d.riders.on ? `${d.riders.free} free` : ""
        ],
        ["New customers", d.newPeople]
      ]}
    />
  );
}
/** Orders through the day, with the same day last week behind them, so the hours still to come show what to expect. */
function Hours({ d }) {
  if (!d.hours.some(h => h.now || h.then)) return null;
  const first = d.hours.findIndex(h => h.now || h.then),
    hours = d.hours.slice(Math.min(first, 9)),
    at = hours.findIndex(h => h.hour === ist(Date.now()).hour);
  return (
    <section className="block">
      <header>
        <h2>Orders by hour</h2>
        <Key now="Today" was="Last week" />
      </header>
      <Bars
        title="Orders by hour today, and the same day last week"
        start={at}
        height={170}
        rows={hours.map(h => ({
          key: h.hour,
          label: clockMin(h.hour * 60).replace(" ", ""),
          note: `${clockMin(h.hour * 60)}, ${h.then} last week`,
          value: h.now,
          was: h.then
        }))}
        format={n => `${n} today`}
        axis={String}
      />
    </section>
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
    <div className="live-now">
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
          {live.orders.length > 0 && (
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
          )}
        </header>
        {rows.map(o => (
          <OrderRow key={o.id} o={o} />
        ))}
        {!rows.length && (
          <Empty
            icon={Bike}
            title={only ? "None right now" : "All quiet"}
            text={
              only
                ? "Every live order is where it should be."
                : "Live orders show up here the moment they're placed."
            }
          />
        )}
      </section>
    </div>
  );
}
