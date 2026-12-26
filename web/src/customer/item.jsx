import { useEffect, useMemo, useState } from "react";
import { inr } from "../../../lib/core/util.js";
import { Button, Diet, Photo, Sheet, Stepper, cx } from "../shared/ui.jsx";
import { useStore } from "./store.jsx";

export const needsChoice = item => item.sizes.length > 0 || item.groups.length > 0;
const words = g =>
  g.min === g.max
    ? `Choose ${g.min === 1 ? "one" : g.min}`
    : g.min
      ? `Choose ${g.min} to ${g.max}`
      : g.max >= g.options.length
        ? "Choose any"
        : `Choose up to ${g.max}`;

/** One dish: its photo, sizes, extras and a note for the kitchen. */
export function ItemSheet({ item, place, open, onClose }) {
  const { addLine } = useStore(),
    [size, setSize] = useState(""),
    [picked, setPicked] = useState(new Set()),
    [qty, setQty] = useState(1),
    [note, setNote] = useState(""),
    [tried, setTried] = useState(false);
  useEffect(() => {
    if (!open) return;
    setSize(item.sizes[0]?.id || "");
    // Required single choices start on their first option, as long as it costs nothing extra.
    setPicked(
      new Set(
        item.groups
          .filter(g => g.min === 1 && g.max === 1 && !g.options[0].price && !g.options[0].off)
          .map(g => g.options[0].id)
      )
    );
    setQty(1);
    setNote("");
    setTried(false);
  }, [open, item.id]);
  const all = useMemo(() => item.groups.flatMap(g => g.options), [item]),
    chosenSize = item.sizes.find(s => s.id === size),
    extras = all.filter(o => picked.has(o.id));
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
    const line = {
      id: item.id,
      name: item.name,
      diet: item.diet,
      photo: item.photo,
      unit,
      qty,
      size,
      extras: [...picked],
      note: note.trim().slice(0, 120),
      about: [chosenSize?.name, ...extras.map(e => e.name)].filter(Boolean).join(", ")
    };
    if (await addLine(place, line)) onClose();
  };
  const ready = item.on && place.open;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      className="item-sheet"
      foot={
        <div className="item-foot">
          {ready ? (
            <>
              <Stepper value={qty} onChange={setQty} min={1} label={item.name} />
              <Button onClick={add} wide>
                Add {inr(unit * qty)}
              </Button>
            </>
          ) : (
            <Button wide disabled>
              {item.on ? place.reason || "Closed now" : "Sold out"}
            </Button>
          )}
        </div>
      }
    >
      {item.photo && <Photo src={item.photo} alt={item.name} className="item-photo" eager />}
      <div className="item-head">
        <Diet kind={item.diet} />
        <h2>{item.name}</h2>
        <b>{inr(chosenSize ? chosenSize.price : item.price)}</b>
      </div>
      {item.descr && <p className="muted">{item.descr}</p>}
      {item.serves > 0 && <p className="muted">Serves {item.serves}</p>}
      {item.sizes.length > 0 && (
        <fieldset className="options">
          <legend>
            Size<small>Choose one</small>
          </legend>
          {item.sizes.map(s => (
            <label key={s.id}>
              <span>{s.name}</span>
              <b>{inr(s.price)}</b>
              <input
                type="radio"
                name={`size-${item.id}`}
                checked={size === s.id}
                onChange={() => setSize(s.id)}
              />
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
            <small>{words(g)}</small>
          </legend>
          {g.options.map(o => (
            <label key={o.id} className={o.off ? "off" : ""}>
              <Diet kind={o.diet || "veg"} />
              <span>{o.name}</span>
              {o.off ? <small>Sold out</small> : o.price ? <b>+{inr(o.price)}</b> : null}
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
        <span>Anything the kitchen should know?</span>
        <textarea
          rows={2}
          maxLength={120}
          value={note}
          onChange={e => setNote(e.target.value)}
          placeholder="Less oil, no green chilli"
        />
      </label>
    </Sheet>
  );
}
