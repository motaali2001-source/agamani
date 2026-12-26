import { Fragment, useEffect, useRef, useState } from "react";
import { Bookmark, Clock3 } from "lucide-react";
import { kmText } from "../../../lib/core/util.js";
import { Diet, IconButton, Photo, Rating, cx } from "../shared/ui.jsx";
import { Link, useRouter } from "../shared/router.jsx";
import { DishCard } from "./dishes.jsx";
import { Price } from "./dish-bits.jsx";
import { useStore } from "./store.jsx";
import "./cards.css";
// Restaurants: as cards in a list, as small tiles in a row, and as a heading over a few of their dishes.

/** "25 to 30 mins" */
export const soon = eta => eta.text.replace("min", "mins");

const STEP = 12,
  seen = new Map(); // how far each list had grown, for coming back to it
/**
 * Restaurants as cards: the open ones, then those that open later. A long list grows as it is scrolled.
 * between: { 2: something } puts something after the second open one.
 */
export function Places({ cards, eager = 0, between }) {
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
  const inside = n => between?.[n] && <div className="places-row">{between[n]}</div>;
  // With few restaurants open, whatever was meant for further down comes after the last one.
  const rest = Object.keys(between || {}).filter(n => between[n] && n > open.length);
  return (
    <>
      {open.length > 0 && (
        <div className="places">
          {open.slice(0, most).map((c, i) => (
            <Fragment key={c.id}>
              <PlaceCard card={c} eager={i < eager} />
              {inside(i + 1)}
            </Fragment>
          ))}
        </div>
      )}
      {rest.length > 0 && (
        <div className="places places-after">
          {rest.map(n => (
            <Fragment key={n}>{inside(n)}</Fragment>
          ))}
        </div>
      )}
      {later.length > 0 && (
        <>
          {open.length > 0 && <h2 className="heading places-later">Opening later</h2>}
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
/** The kinds of food, without repeating what the green mark already says. */
export const kinds = card => card.cuisines.filter(c => !(card.veg && /^pure veg/i.test(c)));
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
      icon={p => <Bookmark {...p} fill={on ? "currentColor" : "none"} />}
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
    [off, terms] = card.offer ? offerParts(card.offer.text) : [],
    [upTo, above] = (terms || "").split(/\s*(?=above )/);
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
          <div className="place-foot">
            {card.open && off && (
              <span className="place-off">
                <b>{[off, above ? upTo : terms].filter(Boolean).join(" ")}</b>
                {above}
              </span>
            )}
            {!card.open && <span className="place-shut">{card.reason}</span>}
            {photos.length > 1 && (
              <span className="dots" aria-hidden>
                {photos.map((_, i) => (
                  <i key={i} className={i === at ? "on" : ""} />
                ))}
              </span>
            )}
          </div>
        </div>
        <div className="place-text">
          <h3>{card.name}</h3>
          <Rating value={card.rating} big />
          <p>
            {card.veg && (
              <span className="pure">
                <Diet kind="veg" />
                Pure veg
              </span>
            )}
            <span>{kinds(card).slice(0, 3).join(", ")}</span>
          </p>
          <p className="place-when">
            <b>
              {[card.open && soon(card.eta), kmText(card.km)].filter(Boolean).join(", ")}
              {card.cost2 > 0 && (
                <Price value={card.cost2} before=", ">
                  {" "}
                  for two
                </Price>
              )}
            </b>
            {card.featured && <small>Featured</small>}
          </p>
        </div>
      </a>
      <Save card={card} />
    </article>
  );
}

/** A small tile, three across on a phone. */
export function PlaceTile({ card }) {
  const open = useOpenPlace(card),
    [off] = card.offer ? offerParts(card.offer.text) : [];
  return (
    <a className={cx("place-tile", !card.open && "shut")} href={`/r/${card.slug}`} onClick={open}>
      <span className="place-photo">
        <Photo src={card.photo} />
        {off && card.open && <em>{off}</em>}
      </span>
      <Rating value={card.rating} />
      <b>{card.name}</b>
      <small>{card.open ? soon(card.eta) : card.reason}</small>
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
            <Clock3 size={15} strokeWidth={2.4} aria-hidden />
            {card.open ? soon(card.eta) : card.reason}, {kmText(card.km)}
          </small>
        </span>
        <Rating value={card.rating} big />
      </Link>
      <div className="rail">
        {items.map(it => (
          <DishCard key={it.id} item={it} place={place} />
        ))}
      </div>
    </section>
  );
}
