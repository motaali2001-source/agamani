import { useEffect, useMemo, useRef, useState } from "react";
import {
  BadgePercent,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  EyeOff,
  MapPin,
  Megaphone,
  MoreVertical,
  Search,
  Share2,
  ShieldCheck,
  Star,
  UtensilsCrossed,
  X
} from "lucide-react";
import { tallPhoto } from "../../../lib/core/photos.js";
import { DAYS, clockMin, count, day, inr, ist, kmText, roundCount } from "../../../lib/core/util.js";
import { api, query } from "../shared/api.js";
import { useLoad } from "../shared/hooks.js";
import { safeTop, share } from "../shared/device.js";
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
  Row,
  Sheet,
  Strip,
  cx,
  useSay
} from "../shared/ui.jsx";
import { kinds, offerParts, soon } from "./cards.jsx";
import { DishRow } from "./dishes.jsx";
import { useStore } from "./store.jsx";
import "./place.css";

const DIETS = [
  ["veg", "Veg"],
  ["egg", "Egg"],
  ["nonveg", "Non-veg"]
];
const CHEAP = 15000;

export function PlacePage({ slug }) {
  const { spot, veg, favs, toggleFav } = useStore(),
    { back, go, query: at } = useRouter(),
    say = useSay();
  const ask = `/place/${slug}${query({ lat: spot.lat.toFixed(4), lng: spot.lng.toFixed(4) })}`,
    { data, error, refresh } = useLoad(`place${ask}`, () => api.get(ask));
  const [show, setShow] = useState({ diet: veg ? "veg" : "", only: "" }),
    [q, setQ] = useState(""),
    [closed, setClosed] = useState(() => new Set()),
    [sheet, setSheet] = useState("");
  const menu = useMemo(() => menuFor(data, show, q), [data, show, q]);
  useArrival(data, at.d);
  if (error && !data)
    return (
      <main className="page">
        <IconButton icon={ChevronLeft} label="Back" size={26} onClick={() => back()} />
        {error.status === 404 ? (
          <Empty title="This restaurant has left Agamani" text="There are more nearby.">
            <Button onClick={() => go("/")}>See other restaurants</Button>
          </Empty>
        ) : (
          <Failed error={error} retry={refresh} />
        )}
      </main>
    );
  if (!data)
    return (
      <main className="page place">
        <div className="place-cover" style={{ viewTransitionName: "place-photo" }}>
          <IconButton icon={ChevronLeft} label="Back" className="glass" size={26} onClick={() => back()} />
        </div>
        <div className="place-sheet">
          <Bones kind="line" count={7} />
        </div>
      </main>
    );
  const { card, info, offers, reviews, taste } = data,
    place = {
      id: card.id,
      slug: card.slug,
      name: card.name,
      photo: card.photo,
      open: !card.far && (card.open || data.slots.length > 0), // a closed kitchen can still take an order for later
      reason: card.far ? "Too far to deliver" : card.reason
    },
    liked = favs.includes(card.id),
    shut = () => setSheet("");
  const pass = async () => {
    const r = await share({
      title: card.name,
      text: `Order from ${card.name} on Agamani`,
      url: `${location.origin}/r/${card.slug}`
    }).catch(() => "");
    if (r === "copied") say.toast("Link copied");
  };
  const fold = cat =>
    setClosed(old => {
      const next = new Set(old);
      if (!next.delete(cat)) next.add(cat);
      return next;
    });
  const jump = i => {
    setClosed(old => new Set([...old].filter(cat => cat !== menu[i].cat)));
    toSection(i);
  };
  return (
    <main className="page place">
      <header className="place-cover">
        <Photo
          src={tallPhoto(card.photo)}
          alt=""
          eager
          className="place-cover-photo"
          style={{ viewTransitionName: "place-photo" }}
        />
        <div className="place-bar">
          <IconButton icon={ChevronLeft} label="Back" className="glass" size={26} onClick={() => back()} />
          <span />
          <IconButton
            icon={p => <Bookmark {...p} fill={liked ? "currentColor" : "none"} />}
            className={cx("glass", liked && "liked")}
            label={liked ? "Remove from saved restaurants" : "Save this restaurant"}
            aria-pressed={liked}
            onClick={() => toggleFav(card.id)}
          />
          <IconButton icon={MoreVertical} label="More" className="glass" onClick={() => setSheet("more")} />
        </div>
      </header>
      <div className="place-sheet">
        <div className="place-title">
          <div>
            <h1>{card.name}</h1>
            <p>
              {card.veg && (
                <span className="pure">
                  <Diet kind="veg" />
                  Pure veg
                </span>
              )}
              {kinds(card).join(", ")}
            </p>
          </div>
          <button type="button" className="place-stars" onClick={() => setSheet("reviews")}>
            <Rating value={card.rating} big />
            <small>{card.votes ? `By ${roundCount(card.votes)}` : "No ratings yet"}</small>
          </button>
        </div>
        <ul className="place-facts">
          <li>
            <Clock3 size={18} strokeWidth={2.3} aria-hidden />
            <span>
              <b>{soon(card.eta)}</b> to {spot.label}
            </span>
          </li>
          <li>
            <MapPin size={18} strokeWidth={2.3} aria-hidden />
            {[kmText(card.km), card.area].filter(Boolean).join(", ")}
          </li>
        </ul>
        {(!card.open || card.far) && (
          <Strip tone="warn" icon={Clock3}>
            {card.far ? `${card.name} doesn't deliver to this address.` : `${card.reason}.`}
            {!card.far && data.slots.length > 0 && " Add dishes now and choose a delivery time in your cart."}
          </Strip>
        )}
        {info.notice && (
          <Strip tone="sky" icon={Megaphone}>
            {info.notice}
          </Strip>
        )}
        {offers.length > 0 && <OfferTicker offers={offers} onOpen={() => setSheet("offers")} />}
        {taste.said.length > 0 && (
          <button type="button" className="place-said" onClick={() => setSheet("reviews")}>
            <span>People like it for</span>
            {taste.said.slice(0, 2).map(t => (
              <b key={t.text}>{t.text.toLowerCase()}</b>
            ))}
            <ChevronRight size={16} aria-hidden />
          </button>
        )}
      </div>
      <MenuBar
        name={card.name}
        veg={card.veg}
        has={new Set(data.menu.flatMap(g => g.items.map(i => i.diet)))}
        q={q}
        onSearch={setQ}
        show={show}
        onShow={setShow}
        onBack={() => back()}
      />
      <div className="menu-list">
        {menu.map((g, i) => {
          const open = !closed.has(g.cat);
          return (
            <section key={g.cat} id={`m${i}`}>
              <h2>
                <button type="button" aria-expanded={open} onClick={() => fold(g.cat)}>
                  {g.cat} ({g.items.length})
                  <ChevronDown size={22} aria-hidden />
                </button>
              </h2>
              {open && g.items.map(it => <DishRow key={it.id} item={it} place={place} twice={g.twice} />)}
            </section>
          );
        })}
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
                setShow({ diet: "", only: "" });
              }}
            >
              Clear
            </Button>
          </Empty>
        )}
        <footer className="place-legal">
          {info.about && <p>{info.about}</p>}
          <p>
            <ShieldCheck size={18} aria-hidden />
            <span>
              {[info.legal || card.name, info.address].filter(Boolean).join(", ")}
              {info.fssai && `. FSSAI ${info.fssai}`}
              {!info.fssai && card.sample && ". Sample restaurant"}
            </span>
          </p>
          <button type="button" className="link" onClick={() => setSheet("info")}>
            Hours and details
          </button>
        </footer>
      </div>
      {menu.length > 1 && (
        <button type="button" className="menu-fab" onClick={() => setSheet("menu")}>
          <UtensilsCrossed size={19} aria-hidden />
          Menu
        </button>
      )}
      <Sheet open={sheet === "menu"} onClose={shut} title="Menu">
        {menu.map((g, i) => (
          <button
            type="button"
            key={g.cat}
            className="jump-row"
            onClick={() => {
              shut();
              setTimeout(() => jump(i), 280);
            }}
          >
            <span>{g.cat}</span>
            <b>{g.items.length}</b>
          </button>
        ))}
      </Sheet>
      <OffersSheet open={sheet === "offers"} onClose={shut} offers={offers} place={place} />
      <Sheet open={sheet === "info"} onClose={shut} title={card.name}>
        <InfoList info={info} card={card} />
      </Sheet>
      <Sheet open={sheet === "reviews"} onClose={shut} title="What people say" tall>
        <Reviews card={card} rows={reviews} taste={taste} />
      </Sheet>
      <MoreSheet open={sheet === "more"} onClose={shut} onShare={pass} onInfo={() => setSheet("info")} />
    </main>
  );
}

/** The menu as it is shown: past orders and recommended dishes first, then every section that still has a dish. */
function menuFor(data, show, q) {
  if (!data) return [];
  const words = q.toLowerCase().trim(),
    all = data.menu.flatMap(g => g.items);
  const keep = i =>
    (!show.diet || i.diet === show.diet) &&
    (show.only !== "best" || i.best) &&
    (show.only !== "cheap" || i.price <= CHEAP) &&
    (!words || `${i.name} ${i.descr} ${i.cat}`.toLowerCase().includes(words));
  const again = data.again.map(id => all.find(i => i.id === id)).filter(Boolean),
    best = all.filter(i => i.best && i.on && i.photo),
    top =
      words || show.only
        ? []
        : [
            ["Order again", again],
            ["Recommended for you", best]
          ];
  return [
    ...top
      .filter(([, items]) => items.length)
      .map(([cat, items]) => ({ cat, items: items.filter(keep), twice: true })),
    ...data.menu.map(g => ({ ...g, items: g.items.filter(keep) }))
  ].filter(g => g.items.length);
}
/** A link to one dish scrolls to it and lights it up once. */
function useArrival(data, dish) {
  const done = useRef(false);
  useEffect(() => {
    if (!data || !dish || done.current) return;
    done.current = true;
    const row = document.getElementById(`d-${dish}`);
    row?.scrollIntoView({ block: "center" });
    row?.classList.add("flash");
  }, [data, dish]);
}
const BAR = 112; // the height of the bar that stays at the top
const toSection = i => {
  const el = document.getElementById(`m${i}`);
  if (el)
    window.scrollTo({
      top: el.getBoundingClientRect().top + window.scrollY - BAR - safeTop(),
      behavior: "smooth"
    });
};

/** Search and quick filters. Once the photo has scrolled away it sticks to the top with its own back button. */
function MenuBar({ name, veg, has, q, onSearch, show, onShow, onBack }) {
  const [stuck, setStuck] = useState(false),
    edge = useRef(null);
  useEffect(() => {
    const top = safeTop(),
      o = new IntersectionObserver(
        ([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < top + 1),
        { rootMargin: `${-Math.ceil(top)}px 0px 0px` }
      );
    o.observe(edge.current);
    return () => o.disconnect();
  }, []);
  const flip = (k, v) => onShow({ ...show, [k]: show[k] === v ? "" : v });
  return (
    <>
      <i ref={edge} className="menu-edge" />
      <div className={cx("menu-bar", stuck && "stuck")}>
        <div className="menu-tools">
          <IconButton
            icon={ChevronLeft}
            label="Back to the last screen"
            size={26}
            tabIndex={stuck ? 0 : -1}
            aria-hidden={!stuck}
            className="menu-back"
            onClick={onBack}
          />
          <label className="seek plain">
            <Search size={19} strokeWidth={2.3} aria-hidden />
            <input
              type="search"
              value={q}
              onChange={e => onSearch(e.target.value)}
              placeholder={`Search in ${name}`}
              aria-label="Search this menu"
              enterKeyHint="search"
            />
            {q && <IconButton icon={X} size={18} label="Clear" onClick={() => onSearch("")} />}
          </label>
        </div>
        <div className="menu-chips rail" role="toolbar" aria-label="Show">
          {veg ? (
            <span className="pure">
              <Diet kind="veg" />
              Pure veg
            </span>
          ) : (
            DIETS.filter(([k]) => has.has(k)).map(([k, t]) => (
              <Chip key={k} on={show.diet === k} onClick={() => flip("diet", k)}>
                <Diet kind={k} />
                {t}
              </Chip>
            ))
          )}
          <Chip on={show.only === "best"} onClick={() => flip("only", "best")}>
            Bestseller
          </Chip>
          <Chip on={show.only === "cheap"} onClick={() => flip("only", "cheap")}>
            Under {inr(CHEAP)}
          </Chip>
        </div>
      </div>
    </>
  );
}

/** One line that turns through the running offers. */
function OfferTicker({ offers, onOpen }) {
  const [at, setAt] = useState(0),
    o = offers[at % offers.length],
    [what, from] = offerParts(o.text).join(" ").split(" above "); // two short lines, so nothing below moves
  useEffect(() => {
    if (offers.length < 2) return undefined;
    const t = setInterval(() => setAt(a => a + 1), 4200);
    return () => clearInterval(t);
  }, [offers.length]);
  return (
    <button type="button" className="offer-line" onClick={onOpen}>
      <BadgePercent size={24} aria-hidden />
      <span key={o.code}>
        <b>{what}</b>
        <small>{from ? `Above ${from} with ${o.code}` : `Use ${o.code} in your cart`}</small>
      </span>
      <em>
        {offers.length > 1 ? `${offers.length} offers` : "See offer"}
        <ChevronRight size={16} aria-hidden />
      </em>
    </button>
  );
}
function OffersSheet({ open, onClose, offers, place }) {
  const { cart, changeCart } = useStore(),
    say = useSay();
  const use = code => {
    if (cart.lines.length && cart.place.id !== place.id)
      return say.toast(`Add a dish from ${place.name} first, then use ${code} in your cart`);
    changeCart({ coupon: code });
    say.toast(`${code} will be used in your cart`);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={`Offers at ${place.name}`}>
      {offers.map(o => {
        const [off, terms] = offerParts(o.text),
          on = cart.coupon === o.code;
        return (
          <article key={o.code} className="voucher">
            <div>
              <b>{off}</b>
              <span>{terms || o.title}</span>
              <code>{o.code}</code>
            </div>
            <Button kind={on ? "quiet" : "line"} size="small" disabled={on} onClick={() => use(o.code)}>
              {on ? "Picked" : "Use this"}
            </Button>
          </article>
        );
      })}
    </Sheet>
  );
}
function MoreSheet({ open, onClose, onShare, onInfo }) {
  const { host, setHost } = useStore();
  return (
    <Sheet open={open} onClose={onClose}>
      <Row
        icon={Share2}
        title="Share this restaurant"
        onClick={() => {
          onClose();
          onShare();
        }}
      />
      <Row
        icon={host ? Eye : EyeOff}
        title={host ? "Show prices again" : "Hide prices for guests"}
        text={host ? "" : "Hand over your phone to choose. Prices show only in the cart."}
        onClick={() => {
          setHost(!host);
          onClose();
        }}
      />
      <Row icon={Clock3} title="Hours and details" onClick={onInfo} />
    </Sheet>
  );
}

const InfoList = ({ info, card }) => {
  const today = ist(Date.now()).dow;
  return (
    <div className="info">
      {info.about && <p>{info.about}</p>}
      <p>{info.address}</p>
      <h3 className="sub">Hours</h3>
      <dl>
        {DAYS.map((d, i) => (
          <div key={d} className={i === today ? "on" : ""}>
            <dt>{d}</dt>
            <dd>
              {info.hours[i]
                ?.map(([a, b]) => (b - a >= 1440 ? "Open 24 hours" : `${clockMin(a)} to ${clockMin(b)}`))
                .join(", ") || "Closed"}
            </dd>
          </div>
        ))}
      </dl>
      {info.minOrder > 0 && <p>Smallest order {inr(info.minOrder)}</p>}
      <p className="fine">
        {info.fssai ? `FSSAI licence ${info.fssai}` : card.sample ? "This is a sample restaurant." : ""}
        {info.gstin && `, GSTIN ${info.gstin}`}
      </p>
    </div>
  );
};
export function Reviews({ card, rows, taste }) {
  if (!rows.length)
    return card.sample && card.votes ? (
      <Empty
        icon={Star}
        title="A sample rating"
        text="This restaurant is a sample, and so is its rating. Real ones are rated only by people whose order has arrived."
      />
    ) : (
      <Empty icon={Star} title="No reviews yet" text="Order from here and be the first to say how it was." />
    );
  const most = Math.max(...taste.stars, 1);
  return (
    <>
      <div className="review-top">
        <div>
          <strong>{card.rating.toFixed(1)}</strong>
          <span>
            {count(card.votes, "rating")}, {card.sample ? "with sample ones" : "all from delivered orders"}
          </span>
        </div>
        <ol>
          {taste.stars.map((n, i) => (
            <li key={i} aria-label={`${5 - i} stars: ${n}`}>
              {5 - i}
              <i style={{ "--part": n / most }} />
            </li>
          ))}
        </ol>
      </div>
      {rows.map(r => (
        <article key={r.id} className="review">
          <header>
            <b>{r.name}</b>
            <Rating value={r.food} />
            <small>{day(r.at)}</small>
          </header>
          {r.body && <p>{r.body}</p>}
          {r.tags.length > 0 && <p className="muted">{r.tags.join(", ")}</p>}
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
