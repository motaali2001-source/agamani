import { useEffect, useMemo, useRef, useState } from "react";
import { Share2 } from "lucide-react";
import { tallPhoto } from "../../../lib/core/photos.js";
import { inr } from "../../../lib/core/util.js";
import { share } from "../shared/device.js";
import { Button, Diet, IconButton, Photo, Sheet, Stepper, cx, useSay } from "../shared/ui.jsx";
import { flyToCart } from "./fly.js";
import { Marks, Price, Served } from "./dish-bits.jsx";
import { useStore } from "./store.jsx";
import "./item.css";

export const needsChoice = item => item.sizes.length > 0 || item.groups.length > 0;
/** How many of a dish one order can hold: twenty, unless the restaurant says fewer. */
export const mostOf = item => Math.min(20, item.most || 20);
const ruleOf = g => {
  if (g.min === g.max) return `Choose ${g.min === 1 ? "one" : g.min}`;
  if (g.min) return `Choose ${g.min} to ${g.max}`;
  return g.max >= g.options.length ? "Add any you like" : `Choose up to ${g.max}`;
};
/** Required single choices start on their first option, as long as it costs nothing extra. */
const firstPicks = item =>
  new Set(
    item.groups
      .filter(g => g.min === 1 && g.max === 1 && !g.options[0].price && !g.options[0].off)
      .map(g => g.options[0].id)
  );

/** One dish: its photo, sizes, extras and a note for the kitchen. */
export function ItemSheet({ item, place, open, onClose }) {
  const { addLine, cart, host } = useStore(),
    say = useSay(),
    [size, setSize] = useState(""),
    [picked, setPicked] = useState(new Set()),
    [qty, setQty] = useState(1),
    [note, setNote] = useState(""),
    [tried, setTried] = useState(false),
    foot = useRef(null);
  useEffect(() => {
    if (!open) return;
    setSize(item.sizes[0]?.id || "");
    setPicked(firstPicks(item));
    setQty(1);
    setNote("");
    setTried(false);
  }, [open, item.id]);
  const all = useMemo(() => item.groups.flatMap(g => g.options), [item]),
    chosenSize = item.sizes.find(s => s.id === size),
    extras = all.filter(o => picked.has(o.id)),
    have = cart.place?.id === place.id ? cart.lines.filter(l => l.id === item.id) : [],
    room = mostOf(item) - have.reduce((n, l) => n + l.qty, 0);
  const unit = (chosenSize ? chosenSize.price : item.price) + extras.reduce((a, o) => a + o.price, 0),
    missing = item.groups.find(g => g.options.filter(o => picked.has(o.id)).length < g.min);
  const flip = (g, o) =>
    setPicked(old => {
      const next = new Set(old),
        mine = g.options.filter(x => next.has(x.id));
      if (next.has(o.id)) {
        if (!(g.max === 1 && g.min === 1)) next.delete(o.id);
        return next;
      }
      if (g.max === 1) mine.forEach(x => next.delete(x.id));
      else if (mine.length >= g.max) return old;
      return next.add(o.id);
    });
  const add = async () => {
    if (missing) {
      setTried(true);
      document.getElementById(`g-${missing.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    const added = await addLine(place, {
      id: item.id,
      name: item.name,
      diet: item.diet,
      photo: item.photo,
      unit,
      qty,
      size,
      extras: [...picked],
      note: note.trim().slice(0, 120),
      about: [chosenSize?.name, ...extras.map(e => e.name)].filter(Boolean).join(", "),
      most: item.most
    });
    if (!added) return;
    flyToCart(foot.current);
    onClose();
  };
  const pass = async () => {
    const r = await share({
      title: item.name,
      text: `${item.name} from ${place.name} on Agamani`,
      url: `${location.origin}/r/${place.slug}?d=${item.id}`
    }).catch(() => "");
    if (r === "copied") say.toast("Link copied");
  };
  const ready = item.on && place.open && room > 0;
  let why = place.reason || "Closed now";
  if (item.later) why = `Served ${item.times}`;
  else if (!item.on) why = "Sold out";
  else if (place.open) why = `Up to ${mostOf(item)} in one order`;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      className="item-sheet"
      foot={
        <div className="item-foot" ref={foot}>
          {ready ? (
            <>
              <Stepper value={qty} onChange={setQty} min={1} max={room} label={item.name} />
              <Button onClick={add} wide>
                Add{host ? " to cart" : ` ${inr(unit * qty)}`}
              </Button>
            </>
          ) : (
            <Button wide disabled>
              {why}
            </Button>
          )}
        </div>
      }
    >
      <div className={cx("item-top", !item.photo && "bare")}>
        {item.photo && <Photo src={tallPhoto(item.photo)} alt={item.name} className="item-photo" eager />}
        <IconButton icon={Share2} size={20} label={`Share ${item.name}`} onClick={pass} />
      </div>
      <div className="item-head">
        <Marks item={item} />
        <h2>{item.name}</h2>
        <b>
          <Price value={chosenSize ? chosenSize.price : item.price} was={item.was} />
        </b>
        {item.descr && <p>{item.descr}</p>}
        {item.serves > 0 && <p>Serves {item.serves}</p>}
        <Served item={item} />
      </div>
      {item.sizes.length > 0 && (
        <fieldset className="options sizes">
          <legend>Size</legend>
          {item.sizes.map(s => (
            <label key={s.id}>
              <input
                type="radio"
                name={`size-${item.id}`}
                checked={size === s.id}
                onChange={() => setSize(s.id)}
              />
              <span>{s.name}</span>
              <b>
                <Price value={s.price} />
              </b>
            </label>
          ))}
        </fieldset>
      )}
      {item.groups.map(g => (
        <fieldset
          key={g.id}
          id={`g-${g.id}`}
          className={cx("options", tried && missing?.id === g.id && "need")}
        >
          <legend>
            {g.name}
            <small>{ruleOf(g)}</small>
          </legend>
          {g.options.map(o => (
            <label key={o.id} className={o.off ? "off" : ""}>
              <Diet kind={o.diet || "veg"} />
              <span>{o.name}</span>
              {o.off ? <small>Sold out</small> : o.price > 0 && !host && <b>+{inr(o.price)}</b>}
              <input
                type={g.max === 1 ? "radio" : "checkbox"}
                name={`g-${item.id}-${g.id}`}
                checked={picked.has(o.id)}
                disabled={o.off}
                onChange={() => flip(g, o)}
                onClick={() => g.max === 1 && !g.min && picked.has(o.id) && flip(g, o)}
              />
            </label>
          ))}
        </fieldset>
      ))}
      <label className="item-note">
        <span>Add a cooking request</span>
        <textarea
          rows={2}
          maxLength={120}
          value={note}
          onChange={e => setNote(e.target.value)}
          placeholder="Less spicy, no onion"
        />
      </label>
    </Sheet>
  );
}
