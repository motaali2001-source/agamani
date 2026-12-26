import { useState } from "react";
import { BadgePercent, Download, Heart, Share2, Star } from "lucide-react";
import { clockMin, count, day, fromIstDate, inr } from "../../../lib/core/util.js";
import { api, saveFile } from "../shared/api.js";
import { share } from "../shared/device.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { Bars, Change, shortRupees } from "../shared/charts.jsx";
import {
  Bones,
  Button,
  Chip,
  Empty,
  Failed,
  Figures,
  Lanes,
  Photo,
  Rating,
  Segmented,
  Strip,
  cx,
  useSay
} from "../shared/ui.jsx";
import { useShop } from "./store.jsx";
import { OffersSheet } from "./offers.jsx";
// What sells, who comes back, what people say, and the ways to bring in more.

export function GrowPage() {
  const [tab, setTab] = useState("sales"),
    { can } = useShop();
  return (
    <main className="pad">
      <Lanes
        label="Show"
        value={tab}
        onChange={setTab}
        options={[
          ["sales", "Sales"],
          ["reviews", "Reviews"],
          ["regulars", "Regulars"],
          can("offers") && ["more", "Get more orders"]
        ].filter(Boolean)}
      />
      {{ sales: <Sales />, reviews: <Reviews />, regulars: <Regulars />, more: <More /> }[tab]}
    </main>
  );
}
const SPAN = { 1: "day", 7: "7 days", 30: "30 days", 90: "90 days" };
function Sales() {
  const [days, setDays] = useState(7),
    [by, setBy] = useState("sales"),
    { data: d, error, refresh } = useLoad(`shop-sales${days}`, () => api.get(`/shop/sales?days=${days}`)),
    say = useSay(),
    { setItems } = useShop();
  const file = useAction(() => saveFile(`/shop/file/orders?days=${Math.max(days, 31)}`).catch(say.fail));
  if (!d) return error ? <Failed error={error} retry={refresh} /> : <Bones kind="line" count={5} />;
  const busiest = d.hours.indexOf(Math.max(...d.hours));
  const best = async i => {
    try {
      setItems((await api.post("/shop/menu/bulk", { ids: [i.id], act: "best" })).items);
      say.toast(`${i.name} is now at the top of your menu`);
    } catch (e) {
      say.fail(e);
    }
  };
  return (
    <>
      <div className="wrap">
        {[
          [1, "Today"],
          [7, "7 days"],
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
        <span>from {count(d.orders, "order")}</span>
        <Change now={d.sales} before={d.before.sales} span={SPAN[days]} />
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
      <Figures
        list={[
          ["Average order", inr(d.average)],
          ["Customers", d.people, d.back ? `${d.back} came back` : ""],
          ["Time to pack", d.cook ? `${d.cook} min` : "None yet", d.late ? `${d.late} packed late` : ""],
          ["Paid online", `${d.online}%`]
        ]}
      />
      <section className="block">
        <h2>When people order</h2>
        {d.orders ? (
          <Bars
            key={days}
            title="Orders by hour"
            start={Math.max(0, busiest - 6)}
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
        ) : (
          <p className="muted">Shows up after your first orders.</p>
        )}
      </section>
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
      {d.unsold.length > 0 && days >= 7 && (
        <section className="block">
          <h2>Nobody ordered these</h2>
          <p className="muted">A better photo or a place at the top often helps.</p>
          {d.unsold.map(i => (
            <div key={i.id} className="top-dish">
              <Photo src={i.photo} />
              <b>{i.name}</b>
              <Button kind="line" size="small" onClick={() => best(i)}>
                Move to top
              </Button>
            </div>
          ))}
        </section>
      )}
      {d.cancelled > 0 && (
        <section className="block">
          <h2>{count(d.cancelled, "order")} lost</h2>
          <p className="muted">Worth {inr(d.lost)}</p>
          {d.why.map(w => (
            <div key={w.text} className="money-row">
              <b>{w.text}</b>
              <strong>{w.n}</strong>
            </div>
          ))}
        </section>
      )}
      <Button kind="line" wide icon={Download} busy={file.busy} onClick={file.run}>
        Download every order as a sheet
      </Button>
    </>
  );
}

function Reviews() {
  const { data: d, error, refresh } = useLoad("shop-reviews", () => api.get("/shop/reviews")),
    { shop } = useShop(),
    [show, setShow] = useState("all"),
    top = d ? Math.max(1, ...d.spread) : 1;
  if (!d) return error ? <Failed error={error} retry={refresh} /> : <Bones kind="line" count={5} />;
  if (!d.rows.length)
    return (
      <Empty
        icon={Star}
        title="No reviews yet"
        text={`They appear once customers rate a delivered order from ${shop.name}.`}
      />
    );
  const rows = d.rows.filter(
    { all: () => true, low: r => r.food < 4, wait: r => !r.reply && (r.body || r.food < 4) }[show]
  );
  return (
    <>
      <section className="block spread">
        <div>
          <strong>{d.rating.toFixed(1)}</strong>
          <small>{count(d.votes, "rating")}</small>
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
        <div className="wrap" aria-label="What people mention">
          {d.tags.map(([t, n]) => (
            <span key={t} className="chip">
              {t} {n}
            </span>
          ))}
        </div>
      )}
      <div className="wrap">
        <Chip on={show === "wait"} onClick={() => setShow(show === "wait" ? "all" : "wait")}>
          Waiting for a reply{d.unanswered > 0 && ` ${d.unanswered}`}
        </Chip>
        <Chip on={show === "low"} onClick={() => setShow(show === "low" ? "all" : "low")}>
          3 stars or less
        </Chip>
      </div>
      {rows.map(r => (
        <Review key={r.id} r={r} onSaved={refresh} />
      ))}
      {!rows.length && (
        <Empty icon={Star} title="Nothing here" text="Every one of these has been answered." />
      )}
    </>
  );
}
const REPLIES = {
  good: ["Thank you! See you again soon.", "So glad you liked it."],
  poor: [
    "Sorry about this. We've told the kitchen, and we'd like to make it right next time.",
    "Thank you for telling us. We'll do better."
  ]
};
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
          <div className="wrap">
            {REPLIES[r.food > 3 ? "good" : "poor"].map(t => (
              <Chip key={t} onClick={() => setText(t)}>
                {t.length > 34 ? `${t.slice(0, 32)}…` : t}
              </Chip>
            ))}
          </div>
          <div className="pair">
            <Button kind="line" size="small" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="small" busy={save.busy} onClick={save.run}>
              Post reply
            </Button>
          </div>
        </div>
      ) : (
        <button type="button" className="link" onClick={() => setOpen(true)}>
          {r.reply ? "Edit reply" : "Reply"}
        </button>
      )}
    </article>
  );
}

function Regulars() {
  const { data: d, error, refresh } = useLoad("shop-regulars", () => api.get("/shop/regulars"));
  if (!d) return error ? <Failed error={error} retry={refresh} /> : <Bones kind="line" count={5} />;
  if (!d.rows.length)
    return (
      <Empty
        icon={Heart}
        title="No regulars yet"
        text="Anyone who orders twice shows up here, with what they usually have."
      />
    );
  return (
    <>
      <Figures
        list={[
          ["Customers", d.all, "in the last 6 months"],
          ["Came back", d.regulars],
          ["Not seen for a month", d.away, d.away ? "An offer could bring them back" : ""]
        ]}
      />
      <section className="block">
        <h2>People who come back</h2>
        {d.rows.map((p, i) => (
          <div key={i} className="money-row">
            <span>
              <b>{p.name}</b>
              <small>
                Usually {p.usual}, last on {day(p.last)}
              </small>
            </span>
            <strong>{count(p.orders, "order")}</strong>
          </div>
        ))}
      </section>
      <p className="muted">First names only. Agamani keeps customers' numbers and addresses private.</p>
    </>
  );
}

function More() {
  const { shop } = useShop(),
    say = useSay(),
    [offers, setOffers] = useState(false),
    url = `${location.origin}/r/${shop.slug}`,
    ready = [
      [shop.photo, "A cover photo that shows your food"],
      [shop.about, "One line about your kitchen"],
      [shop.prep <= 25, "Ready within 25 minutes"],
      [
        shop.holidays.length > 0 || Object.keys(shop.special).length > 0,
        "Holidays marked, so nobody finds you closed"
      ]
    ];
  const send = async () => {
    try {
      if ((await share({ title: shop.name, text: `Order from ${shop.name} on Agamani`, url })) === "copied")
        say.toast("Link copied");
    } catch (e) {
      say.fail(e);
    }
  };
  return (
    <>
      <section className="block grow-card">
        <BadgePercent size={30} aria-hidden />
        <h2>Run an offer</h2>
        <p>
          Lunch deals and first-order offers bring in new people. Start one in a minute and stop it any time.
        </p>
        <Button onClick={() => setOffers(true)}>Offers</Button>
      </section>
      <section className="block grow-card">
        <Share2 size={30} aria-hidden />
        <h2>Share your page</h2>
        <p>Send it on WhatsApp or put it in your Instagram bio. It opens straight on your menu.</p>
        <p className="page-link">{url.replace(/^https?:\/\//, "")}</p>
        <Button onClick={send} disabled={shop.status !== "live"}>
          Share the link
        </Button>
      </section>
      <section className="block">
        <h2>What customers look for</h2>
        <ul className="ticks">
          {ready.map(([ok, t]) => (
            <li key={t} className={ok ? "done" : ""}>
              {t}
            </li>
          ))}
        </ul>
        {!shop.photo && <Strip tone="warn">Restaurants with a photo are opened far more often.</Strip>}
      </section>
      <OffersSheet open={offers} onClose={() => setOffers(false)} />
    </>
  );
}
