import { useState } from "react";
import { Download } from "lucide-react";
import { DAY, day, fromIstDate, inr, count } from "../../../lib/core/util.js";
import { api, isDemo } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { Bars, shortRupees } from "../shared/charts.jsx";
import { Bones, Button, Chip, Empty, Field, Segmented, Sheet, Switch, useSay } from "../shared/ui.jsx";

/** Downloads need the server; the demo has no files to give. */
function useExport() {
  const say = useSay();
  return (what, days = 31) => {
    if (isDemo()) return say.toast("Downloads work once the database is connected", { bad: true });
    location.href = `/api/admin/export/${what}?from=${Date.now() - days * DAY}`;
  };
}
export function MoneyPage() {
  const [party, setParty] = useState("resto"),
    { data, put } = useLoad(`admin-money${party}`, () => api.get(`/admin/money?party=${party}`)),
    [make, setMake] = useState(null),
    [keep, setKeep] = useState(true),
    [pay, setPay] = useState(null),
    [ref, setRef] = useState(""),
    say = useSay(),
    save = useExport();
  const act = useAction(async (path, body, done) => {
    try {
      put(await api.post(path, body));
      setMake(null);
      setPay(null);
      setRef("");
      say.toast(done);
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <div className="page-in">
      <Segmented
        label="Who"
        value={party}
        onChange={setParty}
        options={[
          ["resto", "Restaurants"],
          ["rider", "Riders"]
        ]}
      />
      <section className="card">
        <h2>Due now</h2>
        {!data ? (
          <Bones kind="line" />
        ) : data.due.length ? (
          data.due.map(d => (
            <div key={d.who} className="pay-row">
              <span>
                <b>{d.name}</b>
                <small>
                  {party === "resto" ? count(d.count, "order") : count(d.count, "entry", "entries")} since{" "}
                  {day(d.since)}
                  {d.cash > 0 && `, holding ${inr(d.cash)}`}
                </small>
              </span>
              <strong>{inr(d.amount)}</strong>
              <Button size="small" kind="quiet" disabled={d.amount <= 0} onClick={() => setMake(d)}>
                Make payout
              </Button>
            </div>
          ))
        ) : (
          <Empty title="Nothing is due" text="Delivered orders add up here until you pay them out." />
        )}
      </section>
      <section className="card">
        <div className="between">
          <h2>Payouts</h2>
          <Button size="small" kind="text" icon={Download} onClick={() => save("payouts", 92)}>
            Download
          </Button>
        </div>
        {data?.payouts.map(p => (
          <div key={p.id} className="pay-row">
            <span>
              <b>{p.name}</b>
              <small>
                {day(p.at)}, {p.count} entries{p.held > 0 && `, ${inr(p.held)} cash kept by them`}
                {p.ref && `, ref ${p.ref}`}
              </small>
            </span>
            <strong>{inr(p.amount)}</strong>
            {p.status === "ready" ? (
              <Button size="small" onClick={() => setPay(p)}>
                Pay
              </Button>
            ) : (
              <em className="tag live">Paid</em>
            )}
          </div>
        ))}
        {data && !data.payouts.length && <p className="muted">None yet.</p>}
      </section>
      <Sheet
        open={!!make}
        onClose={() => setMake(null)}
        title={`Payout for ${make?.name}`}
        foot={
          <Button
            wide
            busy={act.busy}
            onClick={() =>
              act.run("/admin/payouts", { party, who: make.who, keepCash: keep }, "Payout ready")
            }
          >
            Make payout
          </Button>
        }
      >
        {make && (
          <>
            <dl className="kvs">
              <div>
                <dt>Earned</dt>
                <dd>{inr(make.amount)}</dd>
              </div>
              {make.cash > 0 && keep && (
                <div>
                  <dt>Cash they keep</dt>
                  <dd>-{inr(Math.min(make.cash, make.amount))}</dd>
                </div>
              )}
              <div>
                <dt>
                  <b>To send</b>
                </dt>
                <dd>
                  <b>{inr(make.amount - (keep ? Math.min(make.cash, make.amount) : 0))}</b>
                </dd>
              </div>
            </dl>
            {make.cash > 0 && (
              <Switch
                on={keep}
                onChange={setKeep}
                label="Take off the cash they're holding"
                note={`They're holding ${inr(make.cash)} from customers`}
              />
            )}
          </>
        )}
      </Sheet>
      <Sheet
        open={!!pay}
        onClose={() => setPay(null)}
        title={`Pay ${pay?.name}`}
        foot={
          <div className="pair">
            <Button
              kind="quiet"
              onClick={() => act.run(`/admin/payouts/${pay.id}`, { undo: true }, "Payout undone")}
            >
              Undo payout
            </Button>
            <Button
              busy={act.busy}
              disabled={ref.trim().length < 4}
              onClick={() => act.run(`/admin/payouts/${pay.id}`, { ref }, "Marked as paid")}
            >
              Mark as paid
            </Button>
          </div>
        }
      >
        {pay && (
          <div className="form">
            <dl className="kvs">
              <div>
                <dt>Amount</dt>
                <dd>
                  <b>{inr(pay.amount)}</b>
                </dd>
              </div>
              <div>
                <dt>UPI ID</dt>
                <dd>{pay.upi || "Not added. Call them."}</dd>
              </div>
              <div>
                <dt>Mobile</dt>
                <dd>{pay.phone}</dd>
              </div>
            </dl>
            <p className="muted">
              Send it from your own bank or UPI app, then type the reference number here.
            </p>
            <Field label="Reference number" value={ref} onChange={e => setRef(e.target.value)} />
          </div>
        )}
      </Sheet>
    </div>
  );
}
export function ReportsPage() {
  const [days, setDays] = useState(14),
    [by, setBy] = useState("sales"),
    { data: d } = useLoad(`admin-stats${days}`, () => api.get(`/admin/stats?days=${days}`)),
    save = useExport();
  if (!d)
    return (
      <div className="page-in">
        <Bones kind="line" count={6} />
      </div>
    );
  const every = d.daily.map(x => ({
    key: x.day,
    label: String(Number(x.day.slice(8))),
    note: day(fromIstDate(x.day)),
    value: x[by]
  }));
  return (
    <div className="page-in">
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
      <section className="headline">
        <strong>{inr(d.sales)}</strong>
        <span>from {count(d.orders, "delivered order")}</span>
      </section>
      {days > 1 && (
        <section className="card">
          <div className="between">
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
          </div>
          <Bars
            key={by + days}
            title="By day"
            rows={every}
            height={210}
            format={by === "sales" ? inr : n => count(n, "order")}
            axis={by === "sales" ? shortRupees : String}
          />
        </section>
      )}
      <section className="card">
        <h2>What Agamani keeps</h2>
        <dl className="kvs">
          <div>
            <dt>Commission and fees, after your offers</dt>
            <dd>{inr(d.income)}</dd>
          </div>
          <div>
            <dt>Paid to riders, without tips</dt>
            <dd>{inr(-d.riderPay)}</dd>
          </div>
          <div>
            <dt>
              <b>Left before other costs</b>
            </dt>
            <dd>
              <b>{inr(d.left)}</b>
            </dd>
          </div>
        </dl>
        <p className="muted">
          Payment gateway charges, tax on your fees, refunds you paid for, salaries and rent aren't in this
          figure.
        </p>
      </section>
      <dl className="tiles">
        <div>
          <dt>On time</dt>
          <dd>{d.onTime}%</dd>
        </div>
        <div>
          <dt>Average time</dt>
          <dd>{d.minutes} min</dd>
        </div>
        <div>
          <dt>Average order</dt>
          <dd>{inr(d.average)}</dd>
        </div>
        <div>
          <dt>Cancelled</dt>
          <dd>{d.cancelled}</dd>
        </div>
        <div>
          <dt>Paid online</dt>
          <dd>{d.online}%</dd>
        </div>
        <div>
          <dt>New customers</dt>
          <dd>{d.newCustomers}</dd>
        </div>
      </dl>
      <section className="card">
        <h2>GST collected</h2>
        <dl className="kvs">
          <div>
            <dt>On food, paid by Agamani for restaurants</dt>
            <dd>{inr(d.gst.food)}</dd>
          </div>
          <div>
            <dt>On delivery and platform fees</dt>
            <dd>{inr(d.gst.fees)}</dd>
          </div>
        </dl>
        <p className="muted">Give this and the order file to your accountant.</p>
        <Button size="small" kind="quiet" icon={Download} onClick={() => save("orders", days)}>
          Download every order
        </Button>
      </section>
      <section className="card">
        <h2>Busiest restaurants</h2>
        {d.shops.map(s => (
          <div key={s.name} className="kv">
            <span>
              {s.name}
              <small> {count(s.orders, "order")}</small>
            </span>
            <b>{inr(s.sales)}</b>
          </div>
        ))}
      </section>
    </div>
  );
}
