import { useEffect, useRef, useState } from "react";
import { calm } from "../shared/hooks.js";
import { Promo } from "../shared/promo.jsx";
import { Link } from "../shared/router.jsx";
import { offerParts } from "./cards.jsx";
// The banners on the home screen: the ones the owner puts up, then every running offer.

const PHOTOS = [
    "burger",
    "cheese-pizza",
    "chicken-biryani",
    "masala-dosa",
    "chilli-chicken",
    "mutton-biryani"
  ].map(name => `/food/tall/${name}.webp`),
  TURN = 6000;

export function promosFrom(banners = [], offers = []) {
  const free = PHOTOS.filter(p => !banners.some(b => b.photo === p)); // no picture twice in a row
  return [
    ...banners.map(({ link, ...b }) => ({ ...b, to: link })),
    ...offers.map((o, i) => {
      const [big, terms] = offerParts(o.text);
      return {
        id: o.code,
        tone: "sky",
        title: big,
        text: terms.replace(/\babove\b/, "on orders above") || o.title,
        cta: `Use ${o.code}`,
        photo: free[i % free.length],
        to: "/offers"
      };
    })
  ];
}

/** One banner after another. They move on by themselves until someone touches them. */
export function Promos({ list }) {
  const [still, setStill] = useState(calm),
    rail = useRef(null),
    n = list.length;
  useEffect(() => {
    if (still || n < 2) return undefined;
    const t = setInterval(() => {
      const r = rail.current;
      if (document.hidden || !r) return;
      const step = r.children[1].offsetLeft - r.children[0].offsetLeft,
        end = r.scrollLeft + r.clientWidth >= r.scrollWidth - 4;
      r.scrollTo({ left: end ? 0 : (Math.round(r.scrollLeft / step) + 1) * step, behavior: "smooth" });
    }, TURN);
    return () => clearInterval(t);
  }, [still, n]);
  if (!n) return null;
  return (
    <section
      className="promos rail"
      ref={rail}
      aria-label="Offers and news"
      onPointerDown={() => setStill(true)}
      onFocus={() => setStill(true)}
    >
      {list.map(({ id, to, ...p }, i) => (
        <Link key={id} to={to || "/search"} draggable={false}>
          <Promo {...p} eager={i === 0} />
        </Link>
      ))}
    </section>
  );
}
