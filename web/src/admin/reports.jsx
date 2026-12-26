import { useState } from "react";
import { Download } from "lucide-react";
import { clockMin, count, day, fromIstDate, inr } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useLoad } from "../shared/hooks.js";
import { Bars, shortRupees } from "../shared/charts.jsx";
import { useRouter } from "../shared/router.jsx";
import { Bones, Button, Chip, Failed, Figures, Segmented } from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import { useDownload } from "./parts.jsx";
// How the business is doing, and files for the accountant.

const FILES = [
  ["orders", "Every order", "reports"],
  ["payouts", "Payouts", "money"],
  ["restaurants", "Restaurants", "shops"],
  ["riders", "Riders", "riders"],
  ["customers", "Customers", "customers"]
];
export function ReportsPage() {
  const [days, setDays] = useState(14),
    [by, setBy] = useState("sales"),
    ask = `/admin/stats?days=${days}`,
    { data: d, error, refresh } = useLoad(ask, () => api.get(ask)),
    { may } = useAdmin(),
    { go } = useRouter(),
    file = useDownload();
  return (
    <>
      <div className="wrap">
        {[
          [1, "Today"],
          [7, "7 days"],
          [14, "14 days"],
          [30, "30 days"],
          [90, "90 days"]
        ].map(([n, t]) => (
          <Chip key={n} on={days === n} onClick={() => setDays(n)}>
            {t}
          </Chip>
        ))}
      </div>
      {!d ? (
        error ? (
          <Failed error={error} retry={refresh} />
        ) : (
          <Bones kind="line" count={6} />
        )
      ) : (
        <>
          <section className="headline">
            <strong>{inr(d.sales)}</strong>
            <span>from {count(d.orders, "delivered order")}</span>
          </section>
          {days > 1 && (
            <section className="block">
              <header>
                <h2>Day by day</h2>
                <Segmented
                  label="Measure"
                  value={by}
                  onChange={setBy}
                  options={[
                    ["sales", "Sales"],
                    ["orders", "Orders"]
                  ]}
                />
              </header>
              <Bars
                key={by + days}
                title="By day"
                height={200}
                rows={d.daily.map(x => ({
                  key: x.day,
                  label: String(Number(x.day.slice(8))),
                  note: day(fromIstDate(x.day)),
                  value: x[by]
                }))}
                format={by === "sales" ? inr : n => count(n, "order")}
                axis={by === "sales" ? shortRupees : String}
              />
            </section>
          )}
          <Figures
            list={[
              ["You earned", inr(d.income), "commission and fees"],
              ["Rider pay", inr(d.riderPay)],
              ["Left for you", inr(d.left), "", d.left < 0 ? "bad" : "good"],
              ["Average order", inr(d.average)],
              ["On time", d.onTime ? `${d.onTime}%` : "None yet"],
              ["Order to door", d.minutes ? `${d.minutes} min` : "None yet"],
              ["Paid online", `${d.online}%`],
              ["Cancelled", d.cancelled, "", d.cancelled > d.orders * 0.1 ? "bad" : ""],
              ["Customers", d.people.all, d.people.back ? `${d.people.back} ordered again` : ""],
              ["New customers", d.newCustomers],
              d.gst.food + d.gst.fees > 0 && ["GST collected", inr(d.gst.food + d.gst.fees)]
            ]}
          />
          <div className="cols">
            <section className="block">
              <h2>Restaurants</h2>
              {d.shops.map(s => (
                <button
                  key={s.id}
                  type="button"
                  className="kv"
                  disabled={!may("shops")}
                  onClick={() => go(`/restaurants/${s.id}`)}
                >
                  <span>
                    {s.name}
                    <small>
                      {" "}
                      {count(s.orders, "order")}, you earned {inr(s.income)}
                    </small>
                  </span>
                  <b>{inr(s.sales)}</b>
                </button>
              ))}
              {!d.shops.length && <p className="muted">No delivered orders in these days.</p>}
            </section>
            <div>
              {d.riders.length > 0 && (
                <section className="block">
                  <h2>Riders</h2>
                  {d.riders.slice(0, 10).map(r => (
                    <button
                      key={r.id}
                      type="button"
                      className="kv"
                      disabled={!may("riders")}
                      onClick={() => go(`/riders/${r.id}`)}
                    >
                      <span>{r.name}</span>
                      <b>
                        {count(r.trips, "trip")}, {Math.round(r.km)} km
                      </b>
                    </button>
                  ))}
                </section>
              )}
              {d.areas.length > 0 && (
                <section className="block">
                  <h2>Where orders go</h2>
                  {d.areas.map(a => (
                    <Share key={a.name} name={a.name} n={a.n} top={d.areas[0].n} />
                  ))}
                </section>
              )}
              {d.why.length > 0 && (
                <section className="block">
                  <h2>Why orders were cancelled</h2>
                  {d.why.map(w => (
                    <Share key={w.name} name={w.name} n={w.n} top={d.why[0].n} />
                  ))}
                </section>
              )}
            </div>
          </div>
          {d.orders > 0 && (
            <section className="block">
              <h2>When people order</h2>
              <Bars
                key={days}
                title="Orders by hour"
                height={150}
                start={d.hours.indexOf(Math.max(...d.hours))}
                rows={d.hours.map((n, h) => ({
                  key: h,
                  label: clockMin(h * 60).replace(" ", ""),
                  note: `${clockMin(h * 60)} to ${clockMin((h + 1) * 60)}`,
                  value: n
                }))}
                format={n => count(n, "order")}
                axis={String}
              />
            </section>
          )}
        </>
      )}
      <section className="block">
        <h2>Download as sheets</h2>
        <p className="muted">They open in Excel and Google Sheets.</p>
        <div className="wrap pad-top">
          {FILES.filter(f => may(f[2])).map(([k, t]) => (
            <Button
              key={k}
              size="small"
              kind="line"
              icon={Download}
              disabled={file.busy}
              onClick={() => file.get(k, Math.max(days, 31))}
            >
              {t}
            </Button>
          ))}
        </div>
      </section>
    </>
  );
}
const Share = ({ name, n, top }) => (
  <div className="share">
    <span>{name}</span>
    <i>
      <b style={{ width: `${(n / top) * 100}%` }} />
    </i>
    <em>{n}</em>
  </div>
);
