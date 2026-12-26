import { useEffect, useMemo, useRef, useState } from "react";
import {
  BadgePercent,
  Bike,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Heart,
  Search,
  Share2,
  ShieldCheck,
  Star,
  UtensilsCrossed,
  X
} from "lucide-react";
import { DAYS, clockMin, day, inr, kmText, count } from "../../../lib/core/util.js";
import { api, query } from "../shared/api.js";
import { useLoad } from "../shared/hooks.js";
import { share } from "../shared/device.js";
import { useRouter } from "../shared/router.jsx";
import {
  Bones,
  Button,
  Chip,
  Diet,
  Empty,
  Failed,
  IconButton,
  Photo,
  Rating,
  Sheet,
  cx,
  useSay
} from "../shared/ui.jsx";
import { AddButton, DishRow } from "./cards.jsx";
import { useStore } from "./store.jsx";

const DIETS = [
  ["veg", "Veg"],
  ["egg", "Egg"],
  ["nonveg", "Non-veg"]
];

export function PlacePage({ slug }) {
  const { spot, veg, favs, toggleFav } = useStore(),
    { back, go, query: at } = useRouter(),
    say = useSay();
  const ask = `/place/${slug}${query({ lat: spot.lat.toFixed(4), lng: spot.lng.toFixed(4) })}`,
    { data, error, refresh } = useLoad(`place${ask}`, () => api.get(ask));
  const [diet, setDiet] = useState(veg ? "veg" : ""),
    [q, setQ] = useState(""),
    [seek, setSeek] = useState(false),
    [sheet, setSheet] = useState("");
  const jumped = useRef(false);
  useEffect(() => {
    if (data && at.d && !jumped.current) {
      jumped.current = true;
      const el = document.getElementById(`d-${at.d}`);
      el?.scrollIntoView({ block: "center" });
      el?.classList.add("flash");
    }
  }, [data, at.d]);
  const menu = useMemo(() => {
    if (!data) return [];
    const words = q.toLowerCase().trim(),
      keep = i =>
        (!diet || i.diet === diet) &&
        (!words || `${i.name} ${i.descr} ${i.cat}`.toLowerCase().includes(words)),
      all = data.menu.flatMap(g => g.items);
    const best = all.filter(i => i.best && i.on),
      again = data.again.map(id => all.find(i => i.id === id)).filter(Boolean);
    const extra =
      words || diet
        ? []
        : [
            ...(again.length ? [{ cat: "Order again", items: again }] : []),
            ...(best.length > 2 ? [{ cat: "Bestsellers", items: best }] : [])
          ];
    return [
      ...extra,
      ...data.menu.map(g => ({ ...g, items: g.items.filter(keep) })).filter(g => g.items.length)
    ];
  }, [data, diet, q]);
  const spy = useSpy(menu);
  if (error && !data)
    return (
      <main className="page">
        <IconButton icon={ChevronLeft} label="Back" onClick={() => back()} />
        {error.status === 404 ? (
          <Empty title="This kitchen has left Agamani" text="There are more nearby.">
            <Button onClick={() => go("/")}>See other kitchens</Button>
          </Empty>
        ) : (
          <Failed error={error} retry={refresh} />
        )}
      </main>
    );
  if (!data)
    return (
      <main className="page">
        <div className="place-top" style={{ viewTransitionName: "place-photo" }}>
          <IconButton icon={ChevronLeft} label="Back" className="glass" onClick={() => back()} />
        </div>
        <div className="pad">
          <Bones kind="line" count={6} />
        </div>
      </main>
    );
  const { card, info, offers, reviews } = data,
    place = {
      id: card.id,
      slug: card.slug,
      name: card.name,
      photo: card.photo,
      open: card.open && !card.far,
      reason: card.far ? "Too far to deliver" : card.reason
    },
    liked = favs.includes(card.id);
  const pass = async () => {
    const r = await share({
      title: card.name,
      text: `Order from ${card.name} on Agamani`,
      url: `${location.origin}/r/${card.slug}`
    }).catch(() => "");
    if (r === "copied") say.toast("Link copied");
  };
  return (
    <main className="page place">
      <header className="place-top">
        <Photo
          src={card.photo}
          alt=""
          eager
          className="place-cover"
          style={{ viewTransitionName: "place-photo" }}
        />
        <div className="place-bar">
          <IconButton icon={ChevronLeft} label="Back" className="glass" size={26} onClick={() => back()} />
          <span />
          <IconButton icon={Share2} label="Share" className="glass" onClick={pass} />
          <IconButton
            icon={p => <Heart {...p} fill={liked ? "currentColor" : "none"} />}
            className={cx("glass", liked && "liked")}
            label={liked ? "Remove from favourites" : "Save to favourites"}
            onClick={() => toggleFav(card.id)}
          />
        </div>
        <div className="place-name">
          <h1>{card.name}</h1>
          <p>{card.cuisines.join(", ")}</p>
        </div>
      </header>
      <div className="place-body">
        <div className="place-facts">
          <button type="button" onClick={() => setSheet("reviews")}>
            <Rating value={card.rating} big />
            <small>{card.votes ? count(card.votes, "rating") : "Be the first to rate"}</small>
          </button>
          <div>
            <b>
              <Clock3 size={17} aria-hidden />
              {card.eta.text}
            </b>
            <small>to {spot.label}</small>
          </div>
          <div>
            <b>
              <Bike size={18} aria-hidden />
              {kmText(card.km)}
            </b>
            <small>{inr(card.fee)} delivery</small>
          </div>
        </div>
        {!place.open && (
          <p className="strip warn">
            {card.far ? `${card.name} doesn't deliver to this address.` : `${card.reason}.`}
            {!card.far && data.slots.length > 0 && " You can add dishes now and schedule the order."}
          </p>
        )}
        <button type="button" className="place-info" onClick={() => setSheet("info")}>
          <span>{info.about || info.address}</span>
          <ChevronRight size={18} aria-hidden />
        </button>
        {offers.length > 0 && (
          <div className="rail offers">
            {offers.map(o => (
              <button
                type="button"
                key={o.code}
                className="ticket"
                onClick={() => {
                  navigator.clipboard?.writeText(o.code).catch(() => {});
                  say.toast(`${o.code} is ready to use in your cart`);
                }}
              >
                <b>{o.text.split(" above ")[0]}</b>
                <span>
                  {o.text.includes(" above ") ? `On orders above ${o.text.split(" above ")[1]}` : o.title}
                </span>
                <code>{o.code}</code>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="menu-bar">
        <div className="menu-tools">
          {seek ? (
            <label className="seek plain small">
              <Search size={18} aria-hidden />
              <input
                autoFocus
                type="search"
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder={`Search ${card.name}`}
                aria-label="Search this menu"
              />
              <IconButton
                icon={X}
                size={18}
                label="Close search"
                onClick={() => {
                  setSeek(false);
                  setQ("");
                }}
              />
            </label>
          ) : (
            <>
              <IconButton icon={Search} label="Search this menu" onClick={() => setSeek(true)} />
              {card.veg ? (
                <span className="pure">
                  <Diet kind="veg" />
                  Pure veg kitchen
                </span>
              ) : (
                DIETS.map(([k, t]) => (
                  <Chip key={k} on={diet === k} onClick={() => setDiet(d => (d === k ? "" : k))}>
                    <Diet kind={k} />
                    {t}
                  </Chip>
                ))
              )}
            </>
          )}
        </div>
      </div>
      <div className="menu">
        <nav className="menu-side" aria-label="Menu sections">
          {menu.map((g, i) => (
            <a
              key={g.cat}
              href={`#m${i}`}
              className={spy === i ? "on" : ""}
              onClick={e => {
                e.preventDefault();
                jump(i);
              }}
            >
              {g.cat}
              <small>{g.items.length}</small>
            </a>
          ))}
        </nav>
        <div className="menu-list">
          {menu.map((g, i) => (
            <section key={g.cat} id={`m${i}`} data-spy={i}>
              <h2>{g.cat}</h2>
              {g.cat === "Bestsellers" ? (
                <div className="rail best">
                  {g.items.map(it => (
                    <article key={it.id}>
                      <Photo src={it.photo} alt="" />
                      <span className="dish-marks">
                        <Diet kind={it.diet} />
                      </span>
                      <b>{it.name}</b>
                      <span>{inr(it.price)}</span>
                      <AddButton item={it} place={place} />
                    </article>
                  ))}
                </div>
              ) : (
                g.items.map(it => <DishRow key={it.id} item={it} place={place} />)
              )}
            </section>
          ))}
          {!menu.length && (
            <Empty
              icon={UtensilsCrossed}
              title="No dish matches"
              text="Try another word, or clear the filters."
            >
              <Button
                kind="quiet"
                onClick={() => {
                  setQ("");
                  setDiet("");
                  setSeek(false);
                }}
              >
                Clear
              </Button>
            </Empty>
          )}
          <div className="place-legal">
            <ShieldCheck size={20} aria-hidden />
            <p>
              {info.legal || card.name}, {info.address}
              <br />
              {info.fssai ? `FSSAI ${info.fssai}` : card.sample ? "Sample restaurant" : ""}
            </p>
          </div>
        </div>
      </div>
      {menu.length > 2 && (
        <Button
          kind="night"
          size="small"
          icon={UtensilsCrossed}
          className="menu-jump"
          onClick={() => setSheet("menu")}
        >
          Menu
        </Button>
      )}
      <Sheet open={sheet === "menu"} onClose={() => setSheet("")} title="Menu">
        {menu.map((g, i) => (
          <button
            type="button"
            key={g.cat}
            className="jump-row"
            onClick={() => {
              setSheet("");
              setTimeout(() => jump(i), 280);
            }}
          >
            <span>{g.cat}</span>
            <b>{g.items.length}</b>
          </button>
        ))}
      </Sheet>
      <Sheet open={sheet === "info"} onClose={() => setSheet("")} title={card.name}>
        <InfoList info={info} card={card} />
      </Sheet>
      <Sheet open={sheet === "reviews"} onClose={() => setSheet("")} title="What people say" tall>
        <Reviews card={card} rows={reviews} />
      </Sheet>
      {offers.length > 0 && (
        <span className="hush">
          <BadgePercent />
          {offers.length} offers
        </span>
      )}
    </main>
  );
}
const jump = i => {
  const el = document.getElementById(`m${i}`);
  if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 118, behavior: "smooth" });
};
/** Which menu section is under the bar right now. */
function useSpy(menu) {
  const [at, set] = useState(0);
  useEffect(() => {
    const els = [...document.querySelectorAll("[data-spy]")];
    if (!els.length) return undefined;
    const o = new IntersectionObserver(
      list => {
        for (const e of list) if (e.isIntersecting) set(Number(e.target.dataset.spy));
      },
      { rootMargin: "-130px 0px -70% 0px" }
    );
    els.forEach(e => o.observe(e));
    return () => o.disconnect();
  }, [menu]);
  return at;
}
const InfoList = ({ info, card }) => (
  <div className="info">
    <p>{info.about}</p>
    <p className="muted">{info.address}</p>
    <h3 className="sub">Hours</h3>
    <dl>
      {DAYS.map((d, i) => (
        <div key={d}>
          <dt>{d}</dt>
          <dd>
            {info.hours[i]?.length
              ? info.hours[i].map(([a, b]) => `${clockMin(a)} to ${clockMin(b)}`).join(", ")
              : "Closed"}
          </dd>
        </div>
      ))}
    </dl>
    {info.minOrder > 0 && <p>Smallest order {inr(info.minOrder)}</p>}
    <p className="muted">
      {info.fssai ? `FSSAI licence ${info.fssai}` : card.sample ? "This is a sample restaurant." : ""}
      {info.gstin && `, GSTIN ${info.gstin}`}
    </p>
  </div>
);
export function Reviews({ card, rows }) {
  if (!rows.length)
    return (
      <Empty icon={Star} title="No reviews yet" text="Order from here and be the first to say how it was." />
    );
  return (
    <>
      <div className="review-top">
        <Rating value={card.rating} big />
        <span>{count(card.votes, "rating")}, all from delivered orders</span>
      </div>
      {rows.map(r => (
        <article key={r.id} className="review">
          <header>
            <b>{r.name}</b>
            <Rating value={r.food} />
            <small>{day(r.at)}</small>
          </header>
          {r.tags.length > 0 && <p className="muted">{r.tags.join(", ")}</p>}
          {r.body && <p>{r.body}</p>}
          {r.reply && (
            <blockquote>
              <b>{card.name}</b>
              <p>{r.reply}</p>
            </blockquote>
          )}
        </article>
      ))}
    </>
  );
}
