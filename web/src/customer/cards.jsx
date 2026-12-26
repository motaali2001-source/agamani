import { useEffect, useRef, useState } from "react";
import { BadgePercent, Bookmark, Clock3, Zap } from "lucide-react";
import { kmText } from "../../../lib/core/util.js";
import { Diet, IconButton, Photo, Rating, cx } from "../shared/ui.jsx";
import { Link, useRouter } from "../shared/router.jsx";
import { DishCard } from "./dishes.jsx";
import { Price } from "./dish-bits.jsx";
import { useStore } from "./store.jsx";
import "./cards.css";
// Restaurants: as cards in a list, as small tiles in a row, and as a heading over a few of their dishes.

const STEP = 12,
  seen = new Map(); // how far each list had grown, for coming back to it
/** Restaurants as cards: the open ones, then those that open later. A long list grows as it is scrolled. */
export function Places({ cards, eager = 0 }) {
  const { path } = useRouter(),
    [most, setMost] = useState(() => seen.get(path) || STEP),
    end = useRef(null),
    more = most < cards.length,
    open = cards.filter(c => c.open),
    later = cards
      .filter(c => !c.open)
      .sort((a, b) => (a.opensAt || Infinity) - (b.opensAt || Infinity))
      .slice(0, Math.max(0, most - open.length));
  useEffect(() => {
    seen.set(path, most);
    if (!more) return undefined;
    const watch = new IntersectionObserver(([e]) => e.isIntersecting && setMost(n => n + STEP), {
      rootMargin: "1200px"
    });
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [path, most, more]);
  return (
    <>
      {open.length > 0 && (
        <div className="places">
          {open.slice(0, most).map((c, i) => (
            <PlaceCard key={c.id} card={c} eager={i < eager} />
          ))}
        </div>
      )}
      {later.length > 0 && (
        <>
          {open.length > 0 && <h2 className="caps places-later">Opening later</h2>}
          <div className={cx("places", !open.length && "asleep")}>
            {later.map(c => (
              <PlaceCard key={c.id} card={c} />
            ))}
          </div>
        </>
      )}
      <i ref={end} />
    </>
  );
}

/** The tapped card's photo gets a name so it can grow into the restaurant's page. */
function useOpenPlace(card) {
  const { go } = useRouter();
  return e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    const pic = e.currentTarget.querySelector(".place-photo");
    if (pic) pic.style.viewTransitionName = "place-photo";
    go(`/r/${card.slug}`);
  };
}
/** "20% off up to ₹100 above ₹349" in two parts, the first in the capitals offers are written in: "20% OFF". */
export const offerParts = text => {
  const [, what, rest] = /^(\S+ off|Free delivery)\s*(.*)$/.exec(text) || [];
  return what ? [what.replace(/ off$/, " OFF"), rest] : [text, ""];
};

const Save = ({ card }) => {
  const { favs, toggleFav } = useStore(),
    on = favs.includes(card.id);
  return (
    <IconButton
      icon={p => <Bookmark {...p} fill={on ? "currentColor" : "rgb(20 22 32 / .35)"} />}
      className={cx("save", on && "on")}
      label={on ? `Remove ${card.name} from your saved restaurants` : `Save ${card.name}`}
      aria-pressed={on}
      onClick={() => toggleFav(card.id)}
    />
  );
};

function PlaceCard({ card, eager = false }) {
  const open = useOpenPlace(card),
    [at, setAt] = useState(0),
    rail = useRef(null);
  // Looking for one kind of food, the card shows this restaurant's own dishes of that kind.
  const dishes = card.dishes.filter(d => d.photo),
    photos = (
      card.matches && dishes.length
        ? dishes
        : [{ photo: card.photo }, ...dishes.filter(d => d.photo !== card.photo)]
    ).slice(0, 5),
    [off, terms] = card.offer ? offerParts(card.offer.text) : [];
  return (
    <article className={cx("place-card", !card.open && "shut")}>
      <a href={`/r/${card.slug}`} aria-label={`${card.name}, ${card.cuisines.join(", ")}`} onClick={open}>
        <div className="place-photo">
          <div
            className="place-rail"
            ref={rail}
            onScroll={e => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.offsetWidth))}
          >
            {photos.map((p, i) => (
              <figure key={i}>
                <Photo src={p.photo} alt="" eager={eager && i === 0} />
                {p.name && (
                  <figcaption>
                    <span>{p.name}</span>
                    <b>
                      <Price value={p.price} />
                    </b>
                  </figcaption>
                )}
              </figure>
            ))}
          </div>
          {photos.length > 1 && (
            <span className="dots" aria-hidden>
              {photos.map((_, i) => (
                <i key={i} className={i === at ? "on" : ""} />
              ))}
            </span>
          )}
          {!card.open && <span className="place-shut">{card.reason}</span>}
        </div>
        <div className="place-text">
          <h3>{card.name}</h3>
          <Rating value={card.rating} />
          <p>
            <Clock3 size={15} strokeWidth={2.4} aria-hidden />
            <span>{card.open ? card.eta.text.replace("min", "mins") : "Closed now"}</span>
            <span>{kmText(card.km)}</span>
            {card.cost2 > 0 && (
              <span>
                <Price value={card.cost2}> for two</Price>
              </span>
            )}
          </p>
          <p className="place-kind">
            {card.veg && (
              <span className="pure">
                <Diet kind="veg" />
                Pure Veg
              </span>
            )}
            <span>{card.cuisines.slice(0, 3).join(", ")}</span>
          </p>
          {off && (
            <p className="place-offer">
              <BadgePercent size={19} aria-hidden />
              <b>{off}</b>
              <span>{terms}</span>
            </p>
          )}
        </div>
      </a>
      <Save card={card} />
    </article>
  );
}

/** A small tile, three across on a phone. */
export function PlaceTile({ card }) {
  const open = useOpenPlace(card),
    [off, terms] = card.offer ? offerParts(card.offer.text) : [];
  return (
    <a className={cx("place-tile", !card.open && "shut")} href={`/r/${card.slug}`} onClick={open}>
      <span className="place-photo">
        <Photo src={card.photo} />
        {off && card.open && (
          <em>
            {off}
            <small>{terms.replace(/^up to \S+ /, "")}</small>
          </em>
        )}
      </span>
      <Rating value={card.rating} />
      <b>{card.name}</b>
      <small className={card.open ? "soon" : ""}>
        {card.open && card.eta.hi <= 25 && <Zap size={12} fill="currentColor" aria-hidden />}
        {card.open ? card.eta.text.replace("min", "mins") : card.reason}
      </small>
    </a>
  );
}

/** A restaurant's name over a sideways row of its dishes, for screens that list food rather than restaurants. */
export function PlaceDishes({ card, items }) {
  const place = {
    id: card.id,
    slug: card.slug,
    name: card.name,
    photo: card.photo,
    open: card.open,
    reason: card.reason
  };
  return (
    <section className="place-dishes">
      <Link to={`/r/${card.slug}`} className="place-dishes-top">
        <span>
          <b>{card.name}</b>
          <small>
            <Clock3 size={14} strokeWidth={2.4} aria-hidden />
            {card.open ? card.eta.text.replace("min", "mins") : card.reason}, {kmText(card.km)}
          </small>
        </span>
        <Rating value={card.rating} />
      </Link>
      <div className="rail">
        {items.map(it => (
          <DishCard key={it.id} item={it} place={place} />
        ))}
      </div>
    </section>
  );
}
