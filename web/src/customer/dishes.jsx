import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { clock, inr, ist } from "../../../lib/core/util.js";
import { useRouter } from "../shared/router.jsx";
import { Button, Diet, Photo, Sheet, Stepper, cx } from "../shared/ui.jsx";
import { Marks, Price, Served } from "./dish-bits.jsx";
import { flyToCart } from "./fly.js";
import { ItemSheet, mostOf, needsChoice } from "./item.jsx";
import { useStore } from "./store.jsx";
import "./dishes.css";
// Dishes and the Add button, the same everywhere a dish can be seen.

/** Why a dish can't be added right now, in a word or two. */
const offText = item => {
  if (item.later) return "Not now";
  if (!item.back) return "Sold out";
  return ist(item.back).date === ist(Date.now()).date ? `Back ${clock(item.back)}` : "Back soon";
};

/** Add, or change how many. Dishes with sizes or extras open their panel first. */
export function AddButton({ item, place, big = false }) {
  const { cart, addLine, setQty, host } = useStore(),
    [open, setOpen] = useState(false),
    [again, setAgain] = useState(false),
    box = useRef(null);
  const mine = cart.place?.id === place.id ? cart.lines.filter(l => l.id === item.id) : [],
    count = mine.reduce((n, l) => n + l.qty, 0),
    last = mine.at(-1),
    choose = needsChoice(item);
  const add = async () => {
    if (choose) return setOpen(true);
    const added = await addLine(place, {
      id: item.id,
      name: item.name,
      diet: item.diet,
      photo: item.photo,
      unit: item.price,
      qty: 1,
      size: "",
      extras: [],
      about: "",
      note: "",
      most: item.most
    });
    if (added) flyToCart(box.current);
  };
  const change = n => {
    if (n < count) return setQty(last.key, last.qty - 1);
    return choose ? setAgain(true) : setQty(last.key, n);
  };
  if (!item.on) return <span className="sold">{offText(item)}</span>;
  return (
    <span
      className={cx("add", big && "big", choose && "choose")}
      ref={box}
      onClick={e => e.stopPropagation()}
    >
      {count ? (
        <Stepper small={!big} value={count} max={mostOf(item)} onChange={change} label={item.name} />
      ) : (
        <button
          type="button"
          className="add-btn"
          onClick={add}
          disabled={!place.open}
          aria-label={choose ? `Choose options for ${item.name}` : `Add ${item.name}`}
        >
          Add
          {choose && <Plus size={13} strokeWidth={3} aria-hidden />}
        </button>
      )}
      {choose && <small>customisable</small>}
      {choose && <ItemSheet item={item} place={place} open={open} onClose={() => setOpen(false)} />}
      {choose && (
        <Sheet
          open={again}
          onClose={() => setAgain(false)}
          title="Same as last time?"
          plain
          foot={
            <div className="pair">
              <Button
                kind="line"
                onClick={() => {
                  setAgain(false);
                  setOpen(true);
                }}
              >
                Choose again
              </Button>
              <Button
                onClick={() => {
                  setQty(last.key, last.qty + 1);
                  setAgain(false);
                }}
              >
                Repeat last
              </Button>
            </div>
          }
        >
          {last && (
            <div className="line plain">
              <Diet kind={item.diet} />
              <span>
                <b>{item.name}</b>
                <small>{[last.about || "As it comes", last.note].filter(Boolean).join(". ")}</small>
              </span>
              {!host && <strong>{inr(last.unit)}</strong>}
            </div>
          )}
        </Sheet>
      )}
    </span>
  );
}

/** One dish on a menu: words on the left, its photo and Add on the right. "twice" marks a dish that is also listed further down. */
export function DishRow({ item, place, twice = false }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className={cx("dish", !item.on && "off", !item.photo && "bare")}
      id={twice ? undefined : `d-${item.id}`}
      data-dish
    >
      <div className="dish-text">
        <button type="button" onClick={() => setOpen(true)}>
          <Marks item={item} />
          <b>{item.name}</b>
          <span className="dish-price">
            <Price value={item.price} was={item.was}>
              {item.sizes.length > 0 && <small>onwards</small>}
            </Price>
          </span>
          <Served item={item} />
          {item.descr && <span className="dish-about">{item.descr}</span>}
        </button>
      </div>
      <div className="dish-side">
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

/** One dish in a sideways row. With "from" it also says which kitchen makes it, and opens that kitchen. */
export function DishCard({ item, place, from }) {
  const { go } = useRouter(),
    [open, setOpen] = useState(false);
  const look = () => (from ? go(`/r/${place.slug}?d=${item.id}`) : setOpen(true));
  return (
    <article className={cx("dish-card", !item.on && "off")} data-dish>
      <button type="button" className="dish-card-look" onClick={look} aria-label={`About ${item.name}`}>
        <Photo src={item.photo} alt="" />
      </button>
      <div className="dish-card-text">
        <b>
          <Diet kind={item.diet} />
          <span>{item.name}</span>
        </b>
        {from && <small>{from}</small>}
      </div>
      <div className="dish-card-foot">
        <span>
          <Price value={item.price} was={item.was} />
        </span>
        <AddButton item={item} place={place} />
      </div>
      {!from && <ItemSheet item={item} place={place} open={open} onClose={() => setOpen(false)} />}
    </article>
  );
}
