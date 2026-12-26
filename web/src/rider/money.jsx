import { useState } from "react";
import { Banknote, Wallet } from "lucide-react";
import { DAYS, day, fromIstDate, inr, ist, when, count } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useLoad } from "../shared/hooks.js";
import { Bars, shortRupees } from "../shared/charts.jsx";
import { Bones, Chip, Empty, Failed } from "../shared/ui.jsx";
import { useRide } from "./store.jsx";

const KIND = { trip: "Trip", tip: "Tip", bonus: "Daily bonus", refund: "Adjustment" };
export function MoneyPage() {
  const [days, setDays] = useState(7),
    { data: d, error, refresh } = useLoad(`ride-earn${days}`, () => api.get(`/ride/earn?days=${days}`)),
    { rider } = useRide();
  if (!d)
    return (
      <main className="plain">
        {error ? <Failed error={error} retry={refresh} /> : <Bones kind="line" count={6} />}
      </main>
    );
  const full = d.cash / d.cashLimit;
  return (
    <main className="plain">
      <div className="wrap">
        {[
          [1, "Today"],
          [7, "7 days"],
          [30, "30 days"]
        ].map(([n, t]) => (
          <Chip key={n} on={days === n} onClick={() => setDays(n)}>
            {t}
          </Chip>
        ))}
      </div>
      <section className="headline">
        <strong>{inr(d.total)}</strong>
        <span>from {count(d.trips, "trip")}</span>
      </section>
      {days > 1 && (
        <section className="block">
          <h2>Day by day</h2>
          <Bars
            title="Earnings by day"
            rows={d.daily.map(x => {
              const t = fromIstDate(x.day);
              return {
                key: x.day,
                label: days > 7 ? String(Number(x.day.slice(8))) : DAYS[ist(t).dow],
                note: `${day(t)}, ${count(x.trips, "trip")}`,
                value: x.amount
              };
            })}
            format={inr}
            axis={shortRupees}
          />
        </section>
      )}
      <dl className="facts">
        <div>
          <dt>Trip pay</dt>
          <dd>{inr(d.trip)}</dd>
        </div>
        <div>
          <dt>Tips</dt>
          <dd>{inr(d.tip)}</dd>
        </div>
        <div>
          <dt>Bonuses</dt>
          <dd>{inr(d.bonus)}</dd>
        </div>
        <div>
          <dt>To be paid to you</dt>
          <dd>{inr(d.due)}</dd>
        </div>
      </dl>
      <section className="block">
        <h2>
          <Banknote size={20} aria-hidden />
          Cash you&apos;re holding
        </h2>
        <div className="between">
          <strong className="big">{inr(d.cash)}</strong>
          <small>limit {inr(d.cashLimit)}</small>
        </div>
        <i className="meter">
          <b className={full > 0.8 ? "high" : ""} style={{ width: `${Math.min(100, full * 100)}%` }} />
        </i>
        <p className="muted">
          {full > 0.8
            ? "Almost full. Deposit it at the office to keep getting cash orders."
            : "Hand it in at the office, or it comes off your next payout."}
        </p>
      </section>
      {!rider.upi && <p className="note-box">Add your UPI ID under Account, so payouts can reach you.</p>}
      {d.payouts.length > 0 && (
        <section className="block">
          <h2>Payouts</h2>
          {d.payouts.map(p => (
            <div key={p.id} className="money-row">
              <span>
                <b>{day(p.at)}</b>
                <small>{p.status === "paid" ? `Paid${p.ref ? `, ref ${p.ref}` : ""}` : "On its way"}</small>
              </span>
              <strong>{inr(p.amount)}</strong>
            </div>
          ))}
        </section>
      )}
      <section className="block">
        <h2>Every trip</h2>
        {d.rows.map(r => (
          <div key={r.id} className="money-row">
            <span>
              <b>
                {KIND[r.kind] || r.kind} {r.code}
              </b>
              <small>
                {when(r.at, Date.now())}
                {r.km > 0 && `, ${r.km} km`}
              </small>
            </span>
            <strong>{inr(r.amount)}</strong>
          </div>
        ))}
        {!d.rows.length && (
          <Empty icon={Wallet} title="Nothing yet" text="Each trip, tip and bonus is listed here." />
        )}
      </section>
    </main>
  );
}
