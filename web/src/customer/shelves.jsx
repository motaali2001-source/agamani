import { ChevronRight, RotateCcw } from "lucide-react";
import { smallPhoto } from "../../../lib/core/photos.js";
import { inr } from "../../../lib/core/util.js";
import { Link, useRouter } from "../shared/router.jsx";
import { Button, Photo, cx } from "../shared/ui.jsx";
import { PlaceTile } from "./cards.jsx";
import { DishCard } from "./dishes.jsx";
import { useStore } from "./store.jsx";
// The rows on the home screen between the filters and the list of restaurants.

export function Shelf({ id, title, to, more = "See all", children }) {
  return (
    <section className="shelf" aria-labelledby={`shelf-${id}`}>
      <div className="shelf-top">
        <h2 id={`shelf-${id}`} className="caps">
          {title}
        </h2>
        {to && (
          <Link to={to} className="shelf-more">
            {more}
            <ChevronRight size={16} aria-hidden />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** What are you hungry for: tapping one turns the whole list to it. */
export function FoodStrip({ list, value, onChange }) {
  const pick = (e, name) => {
    onChange(name === value ? "" : name);
    e.currentTarget.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  };
  return (
    <div className="foods" role="tablist" aria-label="What's on your mind?">
      {[{ name: "", photo: "/food/small/steel-thali.webp" }, ...list].map((c, i) => (
        <button
          type="button"
          role="tab"
          key={c.name || "all"}
          aria-selected={value === c.name}
          className={cx("food", value === c.name && "on")}
          onClick={e => pick(e, c.name)}
        >
          <Photo src={c.photo} eager={i < 7} />
          <span>{c.name || "All"}</span>
        </button>
      ))}
    </div>
  );
}

/** Small tiles, three across and two rows deep. */
export const Recommended = ({ cards }) => (
  <Shelf id="for-you" title="Recommended for you">
    <div className={cx("rail tiles", cards.length < 6 && "one-row")}>
      {cards.map(c => (
        <PlaceTile key={c.id} card={c} />
      ))}
    </div>
  </Shelf>
);

/** The last meal from each restaurant, back in the cart with one tap. */
export function Again({ meals }) {
  const { orderAgain, host } = useStore(),
    { go } = useRouter();
  const again = async m => (await orderAgain(m.rest, m.lines)) && go("/cart");
  return (
    <Shelf id="again" title="Order again" to="/orders" more="All orders">
      <div className="rail">
        {meals.map(m => (
          <article key={m.id} className={cx("again", !m.open && "shut")}>
            <Link to={`/r/${m.rest.slug}`} className="again-top">
              <Photo src={m.lines.find(l => l.photo)?.photo || m.rest.photo} />
              <span>
                <b>{m.rest.name}</b>
                <small>{m.lines.map(l => `${l.qty} x ${l.name}`).join(", ")}</small>
              </span>
            </Link>
            <div className="again-foot">
              <span>
                {!host && <b>{inr(m.total)}</b>}
                <small>{m.open ? m.eta.text : m.reason}</small>
              </span>
              <Button size="small" icon={RotateCcw} disabled={!m.open} onClick={() => again(m)}>
                Reorder
              </Button>
            </div>
          </article>
        ))}
      </div>
    </Shelf>
  );
}

/** Short cuts: offers, a planner, and every collection with restaurants in it. */
export const Explore = ({ picks, best }) => (
  <Shelf id="explore" title="Explore">
    <div className="rail">
      {best && <Way to="/offers" title="Offers" text={best} photo="/food/small/burger.webp" />}
      <Way to="/decide" title="Plan a meal" text="Pick for me" photo="/food/small/brass-thali.webp" />
      {picks.map(p => (
        <Way
          key={p.id}
          to={`/c/${p.id}`}
          title={p.title}
          text={`${p.count} places`}
          photo={smallPhoto(p.photo)}
        />
      ))}
    </div>
  </Shelf>
);
const Way = ({ to, title, text, photo }) => (
  <Link to={to} className="way">
    <b>{title}</b>
    <small>{text}</small>
    <Photo src={photo} />
  </Link>
);

export const Popular = ({ dishes }) => (
  <Shelf id="popular" title="Bestsellers near you" to="/under" more="Under ₹250">
    <div className="rail">
      {dishes.map(d => (
        <DishCard
          key={d.item.id}
          item={d.item}
          place={{ ...d.rest, open: d.open, reason: d.reason }}
          from={d.rest.name}
        />
      ))}
    </div>
  </Shelf>
);

/** Empty shapes while the rows load, so nothing jumps when they arrive. */
export const ShelfBones = () => (
  <div className="shelf shelf-bones" aria-hidden>
    <i />
    <div>
      <b />
      <b />
      <b />
      <b />
    </div>
  </div>
);
