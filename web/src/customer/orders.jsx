import { useState } from "react";
import { ChevronRight, Package, RotateCcw, Search, Star, X } from "lucide-react";
import { inr, when, whenIn } from "../../../lib/core/util.js";
import { LIVE } from "../../../lib/core/flow.js";
import { api } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { Link, useRouter } from "../shared/router.jsx";
import {
  Bones,
  Button,
  Diet,
  Empty,
  Failed,
  IconButton,
  Photo,
  Progress,
  cx,
  useSay
} from "../shared/ui.jsx";
import { Members } from "./members.jsx";
import { RateSheet } from "./order-sheets.jsx";
import { useStore } from "./store.jsx";
import { minutes } from "./track.jsx";
import "./orders.css";

const mentions = (o, words) =>
  !words || [o.rest.name, ...o.lines.map(l => l.name)].some(text => text.toLowerCase().includes(words));

export function OrdersPage() {
  const { user } = useStore(),
    say = useSay(),
    { data, error, refresh, put } = useLoad(user ? "orders" : null, () => api.get("/orders")),
    [q, setQ] = useState(""),
    [rating, setRating] = useState(null);
  const more = useAction(async () => {
    try {
      const r = await api.get(`/orders?before=${data.more}`);
      put(d => ({ orders: [...d.orders, ...r.orders], more: r.more }));
    } catch (e) {
      say.fail(e);
    }
  });
  const words = q.trim().toLowerCase(),
    found = (data?.orders || []).filter(o => mentions(o, words));
  return (
    <Members title="Your orders" text="Your past orders are kept with your account." root>
      <div className="pad orders">
        {data?.orders.length > 2 && (
          <label className="seek plain">
            <Search size={20} strokeWidth={2.3} aria-hidden />
            <input
              type="search"
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Search by restaurant or dish"
              aria-label="Search your orders"
            />
            {q && <IconButton icon={X} size={18} label="Clear" onClick={() => setQ("")} />}
          </label>
        )}
        {error && !data ? (
          <Failed error={error} retry={refresh} />
        ) : !data ? (
          <Bones count={3} />
        ) : !data.orders.length ? (
          <Empty icon={Package} title="No orders yet" text="Your first one will show up here.">
            <Link to="/" className="btn btn-main">
              Order now
            </Link>
          </Empty>
        ) : (
          found.map(o => <OrderCard key={o.id} o={o} onRate={start => setRating({ o, start })} />)
        )}
        {data?.orders.length > 0 && !found.length && (
          <Empty title="No order matches" text="Try the restaurant's name, or a dish you had." />
        )}
        {data?.more > 0 && !words && (
          <Button kind="quiet" wide busy={more.busy} onClick={more.run}>
            Load older orders
          </Button>
        )}
      </div>
      {rating && (
        <RateSheet
          open
          o={rating.o}
          start={rating.start}
          onClose={() => setRating(null)}
          onDone={() => {
            setRating(null);
            refresh();
          }}
        />
      )}
    </Members>
  );
}

/** One past or running order: who cooked it, what it was, how it went, and what to do next. */
function OrderCard({ o, onRate }) {
  const { orderAgain } = useStore(),
    { go } = useRouter(),
    live = LIVE.includes(o.status),
    done = o.status === "delivered";
  const again = async () => (await orderAgain(o.rest, o.lines)) && go("/cart");
  return (
    <article className={cx("past", live && "live", o.status === "cancelled" && "off")}>
      <Link to={`/r/${o.rest.slug}`} className="past-shop">
        <Photo src={o.rest.photo} />
        <span>
          <b>{o.rest.name}</b>
          <small>{o.rest.area}</small>
          <em>
            View menu
            <ChevronRight size={14} aria-hidden />
          </em>
        </span>
      </Link>
      <Link to={`/order/${o.id}`} className="past-what">
        <ul>
          {o.lines.slice(0, 4).map((l, i) => (
            <li key={i}>
              <Diet kind={l.diet} />
              {l.qty} x {l.name}
            </li>
          ))}
          {o.lines.length > 4 && <li>and {o.lines.length - 4} more</li>}
        </ul>
        <div>
          <span>
            <small>{when(o.created, Date.now())}</small>
            <b className={cx(done && "is-done", o.status === "cancelled" && "is-off")}>
              {done ? "Delivered" : o.text}
            </b>
          </span>
          <strong>
            {inr(o.total)}
            <ChevronRight size={18} aria-hidden />
          </strong>
        </div>
      </Link>
      <footer>
        {live ? (
          <>
            <span className="past-live">
              <Progress step={Math.max(1, o.petals)} />
              {o.status === "scheduled"
                ? `Coming ${whenIn(o.sched, Date.now())}`
                : o.eta > 0 && `Arriving in ${minutes(o.eta - Date.now())} mins`}
            </span>
            <Button size="small" onClick={() => go(`/order/${o.id}`)}>
              Track order
            </Button>
          </>
        ) : (
          <>
            {done && o.review ? (
              <span className="past-rated">
                You rated
                <b>
                  {o.review.food}
                  <Star size={13} fill="currentColor" aria-hidden />
                </b>
              </span>
            ) : done ? (
              <span className="past-stars">
                <small>Rate</small>
                {[1, 2, 3, 4, 5].map(n => (
                  <button
                    type="button"
                    key={n}
                    aria-label={`Rate ${o.rest.name} ${n} out of 5`}
                    onClick={() => onRate(n)}
                  >
                    <Star size={22} aria-hidden />
                  </button>
                ))}
              </span>
            ) : (
              <span />
            )}
            <Button kind="text" size="small" icon={RotateCcw} onClick={again}>
              Reorder
            </Button>
          </>
        )}
      </footer>
    </article>
  );
}
