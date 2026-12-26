import { useState } from "react";
import { Star, Wallet } from "lucide-react";
import { clockMin, day, fromIstDate, inr, count } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { Bars, Change, shortRupees } from "../shared/charts.jsx";
import { Bones, Button, Chip, Empty, Failed, Photo, Rating, Segmented, cx, useSay } from "../shared/ui.jsx";
import { useShop } from "./store.jsx";
import { HistoryPage } from "./orders.jsx";

export function NumbersPage() {
  const [tab, setTab] = useState("sales");
  return (
    <main>
      <div className="pad-x">
        <Segmented
          label="Show"
          value={tab}
          onChange={setTab}
          options={[
            ["sales", "Sales"],
            ["money", "Payouts"],
            ["reviews", "Reviews"],
            ["history", "Orders"]
          ]}
        />
      </div>
      {{ sales: <Sales />, money: <Money />, reviews: <Reviews />, history: <HistoryPage /> }[tab]}
    </main>
  );
}
const SPAN = { 1: "day", 7: "7 days", 30: "30 days" };
function Sales() {
  const [days, setDays] = useState(7),
    [by, setBy] = useState("sales"),
    { data: d, error, refresh } = useLoad(`shop-sales${days}`, () => api.get(`/shop/sales?days=${days}`));
  if (!d)
    return (
      <div className="pad">
        {error ? <Failed error={error} retry={refresh} /> : <Bones kind="line" count={5} />}
      </div>
    );
  const busiest = d.hours.indexOf(Math.max(...d.hours));
  return (
    <div className="pad">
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
        <strong>{inr(d.sales)}</strong>
        <span>from {count(d.orders, "order")}</span>
        <Change now={d.sales} before={d.before.sales} span={SPAN[days]} />
      </section>
      {days > 1 && (
        <section className="block">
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
            title={by === "sales" ? "Sales by day" : "Orders by day"}
            rows={d.daily.map(x => ({
              key: x.day,
              label: day(fromIstDate(x.day)).replace(/ .*/, ""),
              note: day(fromIstDate(x.day)),
              value: x[by]
            }))}
            format={by === "sales" ? inr : n => count(n, "order")}
            axis={by === "sales" ? shortRupees : String}
          />
        </section>
      )}
      <section className="block">
        <h2>When people order</h2>
        {d.orders ? (
          <>
            <Bars
              title="Orders by hour"
              start={busiest}
              height={150}
              rows={d.hours
                .slice(6)
                .map((n, i) => ({
                  key: i,
                  label: clockMin((i + 6) * 60).replace(":00", ""),
                  note: `${clockMin((i + 6) * 60)} to ${clockMin((i + 7) * 60)}`,
                  value: n
                }))}
              format={n => count(n, "order")}
              axis={String}
            />
          </>
        ) : (
          <p className="muted">Shows up after your first orders.</p>
        )}
      </section>
      <dl className="facts">
        <div>
          <dt>Average order</dt>
          <dd>{inr(d.average)}</dd>
        </div>
        <div>
          <dt>Time to pack</dt>
          <dd>{d.cook ? `${d.cook} min` : "None yet"}</dd>
        </div>
        <div>
          <dt>Packed late</dt>
          <dd>{d.late}</dd>
        </div>
        <div>
          <dt>Not answered</dt>
          <dd>{d.missed}</dd>
        </div>
      </dl>
      <section className="block">
        <h2>Best sellers</h2>
        {d.top.map(t => (
          <div key={t.name} className="top-dish">
            <Photo src={t.photo} />
            <span>
              <b>{t.name}</b>
              <small>{inr(t.sales)}</small>
            </span>
            <strong>{t.qty}</strong>
          </div>
        ))}
        {!d.top.length && <p className="muted">Nothing sold in this period.</p>}
      </section>
    </div>
  );
}
const KIND = { order: "Order", refund: "Refund to customer" };
function Money() {
  const { data: d, error, refresh } = useLoad("shop-money", () => api.get("/shop/money"));
  if (!d)
    return (
      <div className="pad">
        {error ? <Failed error={error} retry={refresh} /> : <Bones kind="line" count={5} />}
      </div>
    );
  return (
    <div className="pad">
      <section className="headline night">
        <small>Coming to you</small>
        <strong>{inr(d.due)}</strong>
        <span>
          from {count(d.orders, "order")}, after {d.commission}% commission
        </span>
      </section>
      {!d.upi && <p className="strip warn">Add your UPI ID under Shop, so payouts can reach you.</p>}
      {d.payouts.length > 0 && (
        <section className="block">
          <h2>Payouts</h2>
          {d.payouts.map(p => (
            <div key={p.id} className="money-row">
              <span>
                <b>{day(p.at)}</b>
                <small>{p.status === "paid" ? `Paid ${day(p.paid)}, ref ${p.ref}` : "On its way"}</small>
              </span>
              <strong>{inr(p.amount)}</strong>
            </div>
          ))}
        </section>
      )}
      <section className="block">
        <h2>Every order</h2>
        {d.rows.map(r => (
          <div key={r.id} className="money-row">
            <span>
              <b>
                {KIND[r.kind] || r.kind} {r.code}
              </b>
              <small>
                {r.kind === "order" ? `${inr(r.gross)}, less ${inr(r.commission)} commission` : r.note}
                {r.test && ", test"}
              </small>
            </span>
            <strong className={r.amount < 0 ? "down" : ""}>{inr(r.amount)}</strong>
          </div>
        ))}
        {!d.rows.length && (
          <Empty icon={Wallet} title="No earnings yet" text="Each delivered order adds a line here." />
        )}
      </section>
    </div>
  );
}
function Reviews() {
  const { data: d, refresh } = useLoad("shop-reviews", () => api.get("/shop/reviews")),
    { shop } = useShop(),
    top = d ? Math.max(1, ...d.spread) : 1;
  if (!d)
    return (
      <div className="pad">
        <Bones kind="line" count={5} />
      </div>
    );
  if (!d.rows.length)
    return (
      <Empty
        icon={Star}
        title="No reviews yet"
        text={`They appear once customers rate a delivered order from ${shop.name}.`}
      />
    );
  return (
    <div className="pad">
      <section className="block spread">
        <div>
          <strong>{d.rating.toFixed(1)}</strong>
          <small>{d.votes} ratings</small>
        </div>
        <ul>
          {d.spread.map((n, i) => (
            <li key={i}>
              <span>{5 - i}</span>
              <i>
                <b style={{ width: `${(n / top) * 100}%` }} />
              </i>
              <em>{n}</em>
            </li>
          ))}
        </ul>
      </section>
      {d.tags.length > 0 && (
        <p className="muted">People mention: {d.tags.map(([t, n]) => `${t} (${n})`).join(", ")}</p>
      )}
      {d.rows.map(r => (
        <Review key={r.id} r={r} onSaved={refresh} />
      ))}
    </div>
  );
}
function Review({ r, onSaved }) {
  const [open, setOpen] = useState(false),
    [text, setText] = useState(r.reply),
    say = useSay(),
    save = useAction(async () => {
      try {
        await api.post(`/shop/reviews/${r.id}`, { reply: text });
        setOpen(false);
        onSaved();
        say.toast("Reply posted");
      } catch (e) {
        say.fail(e);
      }
    });
  return (
    <article className={cx("review", r.food < 3 && "poor")}>
      <header>
        <b>{r.name}</b>
        <Rating value={r.food} />
        <small>{day(r.at)}</small>
      </header>
      {r.tags.length > 0 && <p className="muted">{r.tags.join(", ")}</p>}
      {r.body && <p>{r.body}</p>}
      {r.reply && !open && (
        <blockquote>
          <b>You</b>
          <p>{r.reply}</p>
        </blockquote>
      )}
      {open ? (
        <div className="form">
          <textarea
            className="plain-input"
            rows={3}
            maxLength={400}
            value={text}
            onChange={e => setText(e.target.value)}
            aria-label="Your reply"
          />
          <div className="pair">
            <Button kind="quiet" size="small" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="small" busy={save.busy} onClick={save.run}>
              Post reply
            </Button>
          </div>
        </div>
      ) : (
        <Button kind="text" size="small" onClick={() => setOpen(true)}>
          {r.reply ? "Edit reply" : "Reply"}
        </Button>
      )}
    </article>
  );
}
