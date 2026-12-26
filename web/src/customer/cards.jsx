import { useEffect, useRef, useState } from "react";
import { Bike, Clock3, Heart, Sparkles } from "lucide-react";
import { inr, kmText } from "../../../lib/core/util.js";
import { Diet, IconButton, Photo, Rating, Stepper, cx } from "../shared/ui.jsx";
import { useRouter } from "../shared/router.jsx";
import { useStore } from "./store.jsx";
import { ItemSheet, needsChoice } from "./item.jsx";
// Restaurant cards and dish rows, used on every browsing screen.

/** The tapped card's photo gets a name so it can grow into the restaurant's page. */
export function openPlace(go, e, slug) {
  const pic = e.currentTarget.querySelector(".place-photo");
  if (pic) pic.style.viewTransitionName = "place-photo";
  go(`/r/${slug}`);
}
export function PlaceCard({ card, eager = false }) {
  const { go } = useRouter(),
    { favs, toggleFav } = useStore(),
    [at, setAt] = useState(0),
    rail = useRef(null);
  const photos = [{ photo: card.photo }, ...card.dishes.filter(d => d.photo !== card.photo)].slice(0, 5),
    liked = favs.includes(card.id);
  return (
    <article className={cx("place-card", !card.open && "shut")}>
      <a
        href={`/r/${card.slug}`}
        aria-label={`${card.name}, ${card.cuisines.join(", ")}`}
        onClick={e => {
          if (e.metaKey || e.ctrlKey) return;
          e.preventDefault();
          openPlace(go, e, card.slug);
        }}
      >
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
                    <b>{inr(p.price)}</b>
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
          {card.offer && at === 0 && (
            <span className="place-offer">
              <Sparkles size={15} aria-hidden />
              {card.offer.text}
            </span>
          )}
          {!card.open && <span className="place-shut">{card.reason}</span>}
        </div>
        <div className="place-text">
          <h3>{card.name}</h3>
          <Rating value={card.rating} votes={card.votes || undefined} />
          <p className="place-kind">
            {card.cuisines.slice(0, 3).join(", ")}
            {card.cost2 ? <span>{inr(card.cost2)} for two</span> : null}
          </p>
          <p className="place-time">
            <span>
              <Clock3 size={15} aria-hidden />
              {card.eta.text}
            </span>
            <span>
              <Bike size={16} aria-hidden />
              {kmText(card.km)}
            </span>
            {card.veg && (
              <span className="pure">
                <Diet kind="veg" />
                Pure veg
              </span>
            )}
          </p>
        </div>
      </a>
      <IconButton
        icon={p => <Heart {...p} fill={liked ? "currentColor" : "rgb(10 17 40 / .35)"} />}
        className={cx("like", liked && "on")}
        label={liked ? `Remove ${card.name} from favourites` : `Save ${card.name}`}
        onClick={() => toggleFav(card.id)}
      />
    </article>
  );
}

/** Add, or change how many. Dishes with sizes or extras open their sheet first. */
export function AddButton({ item, place, big = false }) {
  const { cart, addLine, setQty } = useStore(),
    [open, setOpen] = useState(false);
  const mine = cart.place?.id === place.id ? cart.lines.filter(l => l.id === item.id) : [],
    count = mine.reduce((n, l) => n + l.qty, 0),
    choose = needsChoice(item);
  const add = () =>
    choose
      ? setOpen(true)
      : addLine(place, {
          id: item.id,
          name: item.name,
          diet: item.diet,
          photo: item.photo,
          unit: item.price,
          qty: 1,
          size: "",
          extras: [],
          about: "",
          note: ""
        });
  const change = n => {
    if (n > count) return choose ? setOpen(true) : setQty(mine[0].key, n);
    const last = mine.at(-1);
    setQty(last.key, last.qty - 1);
  };
  if (!item.on) return <span className="sold">{item.back ? "Back soon" : "Sold out"}</span>;
  return (
    <span className={cx("add", big && "big")} onClick={e => e.stopPropagation()}>
      {count ? (
        <Stepper small={!big} value={count} onChange={change} label={item.name} />
      ) : (
        <button
          type="button"
          className="add-btn"
          onClick={add}
          disabled={!place.open}
          aria-label={`Add ${item.name}`}
        >
          Add
        </button>
      )}
      {choose && <small>Choose options</small>}
      {choose && <ItemSheet item={item} place={place} open={open} onClose={() => setOpen(false)} />}
    </span>
  );
}
export function DishRow({ item, place, from }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cx("dish", !item.on && "off")} id={`d-${item.id}`}>
      <div className="dish-text">
        <button type="button" onClick={() => setOpen(true)}>
          <span className="dish-marks">
            <Diet kind={item.diet} />
            {item.best && <em>Bestseller</em>}
          </span>
          <b>{item.name}</b>
          <span className="dish-price">
            {inr(item.price)}
            {item.sizes.length > 0 && <small>onwards</small>}
          </span>
          {item.descr && <small className="dish-about">{item.descr}</small>}
        </button>
        {from}
      </div>
      <div className={cx("dish-side", !item.photo && "bare")}>
        {item.photo && (
          <button
            type="button"
            className="dish-photo"
            onClick={() => setOpen(true)}
            aria-label={`About ${item.name}`}
          >
            <Photo src={item.photo} alt="" />
          </button>
        )}
        <AddButton item={item} place={place} />
      </div>
      <ItemSheet item={item} place={place} open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
/** Runs once when the element first comes near the screen. */
export function useSeen(fn, margin = "400px") {
  const ref = useRef(null),
    job = useRef(fn);
  job.current = fn;
  useEffect(() => {
    if (!ref.current) return undefined;
    const o = new IntersectionObserver(e => e.some(x => x.isIntersecting) && job.current(), {
      rootMargin: margin
    });
    o.observe(ref.current);
    return () => o.disconnect();
  });
  return ref;
}
