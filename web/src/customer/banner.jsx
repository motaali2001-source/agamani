import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { calm } from "../shared/hooks.js";
import { Link } from "../shared/router.jsx";
import { Photo, cx } from "../shared/ui.jsx";
import { offerParts } from "./cards.jsx";
// The top of the home screen: running offers and quick ways in, one at a time, over a real dish.

const OFFER_PHOTOS = ["mutton-biryani", "burger", "cheese-pizza", "chicken-biryani"],
  PICK_PHOTOS = { quick: "steamed-momo", value: "chowmein" },
  TURN = 5000;
const tall = name => `/food/tall/${name}.webp`;

/** Offers first, then the collections worth a banner of their own. */
export function slidesFrom(offers = [], picks = []) {
  const fromOffers = offers.map((o, i) => {
    const [big, terms] = offerParts(o.text);
    return {
      id: o.code,
      big,
      small: terms ? `${terms.replace(/\babove\b/, "on orders above")}` : o.title,
      photo: tall(OFFER_PHOTOS[i % OFFER_PHOTOS.length]),
      to: "/offers"
    };
  });
  const quick = picks.find(p => p.id === "quick");
  return [
    ...fromOffers,
    {
      id: "under",
      big: "Under ₹250",
      small: "Full plates and quick bites",
      photo: tall(PICK_PHOTOS.value),
      to: "/under"
    },
    ...(quick
      ? [
          {
            id: "quick",
            big: "In 30 mins",
            small: `Hot food from ${quick.count} restaurants near you`,
            photo: tall(PICK_PHOTOS.quick),
            to: "/c/quick"
          }
        ]
      : [])
  ];
}

export function Banner({ slides }) {
  const [at, setAt] = useState(0),
    [still, setStill] = useState(calm),
    grip = useRef(null),
    n = slides.length,
    shown = n ? at % n : 0;
  useEffect(() => {
    if (still || n < 2) return undefined;
    const t = setInterval(() => !document.hidden && setAt(shown + 1), TURN);
    return () => clearInterval(t);
  }, [shown, still, n]);
  const turn = i => {
    setStill(true);
    setAt((i + n) % n);
  };
  const swipe = {
    onPointerDown: e => (grip.current = e.clientX),
    onPointerUp: e => {
      const dx = grip.current === null ? 0 : e.clientX - grip.current;
      if (Math.abs(dx) > 40) turn(shown + (dx < 0 ? 1 : -1));
    },
    onPointerCancel: () => (grip.current = null)
  };
  return (
    <section className={cx("banner", !n && "wait")} aria-label="Offers" {...swipe}>
      {slides.map((s, i) => (
        <Link
          key={s.id}
          to={s.to}
          draggable={false}
          className={cx("banner-slide", i === shown && "on")}
          aria-hidden={i !== shown}
          tabIndex={i === shown ? 0 : -1}
          onClick={e =>
            grip.current !== null && Math.abs(e.clientX - grip.current) > 12 && e.preventDefault()
          }
        >
          {(i <= shown + 1 || i === n - 1) && <Photo src={s.photo} eager={i === 0} />}
          <span className="banner-text">
            <b>{s.big}</b>
            <span>{s.small}</span>
            <em>
              Order now
              <ChevronRight size={17} strokeWidth={2.6} aria-hidden />
            </em>
          </span>
        </Link>
      ))}
      {n > 1 && (
        <div className="banner-dots">
          {slides.map((s, i) => (
            <button
              type="button"
              key={s.id}
              className={i === shown ? "on" : ""}
              aria-label={`${s.big}, ${i + 1} of ${n}`}
              onClick={() => turn(i)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
