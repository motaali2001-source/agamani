import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Plus, Trash2, X } from "lucide-react";
import { api } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { PhotoPick } from "../shared/photo.jsx";
import {
  Button,
  Chip,
  Field,
  IconButton,
  RupeeField,
  Segmented,
  Sheet,
  Switch,
  useSay
} from "../shared/ui.jsx";
import { useShop } from "./store.jsx";
import { SpanEditor } from "./hours.jsx";
// Everything about one dish. The basics come first; the rest opens when it is needed.

export const MARKS = { new: "New", spicy: "Spicy", chef: "Chef's special", jain: "Jain" };
const shortId = () => Math.random().toString(36).slice(2, 8);
const BLANK = {
  name: "",
  cat: "",
  diet: "veg",
  descr: "",
  photo: "",
  price: 0,
  was: 0,
  best: false,
  marks: [],
  hours: [],
  sizes: [],
  groups: [],
  tags: "",
  serves: 0,
  most: 0,
  pack: 0
};
/** Puts one thing of a list a place earlier or later. */
const shift = (list, i, by) => {
  const next = [...list],
    [x] = next.splice(i, 1);
  next.splice(i + by, 0, x);
  return next;
};

export function DishSheet({ value, cats, onClose }) {
  const { shop, setItems, setMenu, refresh } = useShop(),
    say = useSay(),
    [v, setV] = useState(BLANK),
    [newCat, setNewCat] = useState(false),
    [more, setMore] = useState(false),
    open = !!value;
  useEffect(() => {
    if (!value) return;
    const x = { ...BLANK, ...structuredClone(value), price: value.base ?? value.price ?? 0 };
    setV(x);
    setNewCat(!cats.length);
    setMore(!!(x.was || x.marks.length || x.hours.length || x.most || x.pack || x.serves || x.tags));
  }, [value]);
  const set = p => setV(x => ({ ...x, ...p }));
  const save = useAction(async () => {
    const { item } = await api.post("/shop/items", v);
    setItems([item]);
    onClose();
    if (!cats.includes(item.cat)) refresh();
    say.toast(v.id ? "Dish saved" : "Added to your menu");
  });
  const copy = useAction(async () => {
    try {
      const { item } = await api.post(`/shop/items/${v.id}/copy`);
      setItems([item]);
      onClose();
      say.toast("Copied. It stays off until you switch it on.");
    } catch (e) {
      say.fail(e);
    }
  });
  const remove = async () => {
    if (
      !(await say.confirm({
        title: `Delete ${v.name}?`,
        text: "It disappears from your menu. Past orders keep it.",
        yes: "Delete",
        danger: true
      }))
    )
      return;
    try {
      await api.del(`/shop/items/${v.id}`);
      setMenu(m => m.filter(i => i.id !== v.id));
      onClose();
    } catch (e) {
      say.fail(e);
    }
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={v.id ? "Edit dish" : "Add a dish"}
      tall
      wide
      foot={
        <Button wide busy={save.busy} onClick={save.run} disabled={v.name.trim().length < 2}>
          Save dish
        </Button>
      }
    >
      <div className="form editor">
        <PhotoPick
          value={v.photo}
          onChange={photo => set({ photo })}
          add="Add a real photo"
          width={1000}
          ratio={4 / 3}
        />
        {save.error && (
          <p className="error" role="alert">
            {save.error.message}
          </p>
        )}
        <Field
          label="Dish name"
          value={v.name}
          onChange={e => set({ name: e.target.value })}
          maxLength={80}
          placeholder="Paneer butter masala"
        />
        <Segmented
          label="Kind"
          value={v.diet}
          onChange={d => set({ diet: d })}
          options={
            shop.veg
              ? [["veg", "Veg"]]
              : [
                  ["veg", "Veg"],
                  ["egg", "Egg"],
                  ["nonveg", "Non-veg"]
                ]
          }
        />
        <div>
          <span className="lab">Menu heading</span>
          <div className="wrap">
            {cats.map(c => (
              <Chip
                key={c}
                on={!newCat && v.cat === c}
                onClick={() => {
                  setNewCat(false);
                  set({ cat: c });
                }}
              >
                {c}
              </Chip>
            ))}
            <Chip
              icon={Plus}
              on={newCat}
              onClick={() => {
                setNewCat(true);
                set({ cat: "" });
              }}
            >
              New
            </Chip>
          </div>
          {newCat && (
            <input
              className="plain-input"
              aria-label="New heading"
              value={v.cat}
              onChange={e => set({ cat: e.target.value })}
              maxLength={40}
              placeholder="Mains"
            />
          )}
        </div>
        {!v.sizes.length && (
          <div className="two">
            <RupeeField label="Price" value={v.price} onChange={p => set({ price: p })} />
            <RupeeField
              label="Usual price"
              value={v.was}
              onChange={was => set({ was })}
              note="Shown crossed out. Leave empty if there's no saving."
            />
          </div>
        )}
        <Field
          as="textarea"
          label="Describe it in one line"
          value={v.descr}
          onChange={e => set({ descr: e.target.value })}
          maxLength={200}
          rows={2}
          placeholder="Slow-cooked mutton in a dark masala. 4 pieces"
        />
        <Switch
          on={v.best}
          onChange={b => set({ best: b })}
          label="Bestseller"
          note="Shown at the top of your menu"
        />
        <Sizes v={v} set={set} />
        <Groups v={v} set={set} />
        {more ? (
          <>
            <div>
              <span className="lab">Marks on the dish</span>
              <div className="wrap">
                {Object.entries(MARKS).map(([k, t]) => (
                  <Chip
                    key={k}
                    on={v.marks.includes(k)}
                    onClick={() =>
                      set({ marks: v.marks.includes(k) ? v.marks.filter(x => x !== k) : [...v.marks, k] })
                    }
                  >
                    {t}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <span className="lab">Only sold at some hours</span>
              <SpanEditor
                value={v.hours}
                onChange={hours => set({ hours })}
                label={v.name || "Dish"}
                empty="Sold whenever you're open"
                add="Add hours, like breakfast"
                start={[420, 720]}
              />
            </div>
            <div className="two">
              <Field
                label="Most per order"
                type="number"
                inputMode="numeric"
                min={0}
                max={20}
                value={v.most}
                onChange={e => set({ most: Number(e.target.value) })}
                note="0 for no limit"
              />
              <Field
                label="Serves"
                type="number"
                inputMode="numeric"
                min={0}
                max={12}
                value={v.serves}
                onChange={e => set({ serves: Number(e.target.value) })}
                note="People. 0 to leave out"
              />
            </div>
            <RupeeField
              label="Packing for this dish"
              value={v.pack}
              onChange={pack => set({ pack })}
              note="Added for each one ordered, for example a clay pot. Up to ₹100."
            />
            <Field
              label="Other words people search for"
              value={v.tags}
              onChange={e => set({ tags: e.target.value })}
              maxLength={80}
              placeholder="kosha mangsho, mutton curry"
            />
          </>
        ) : (
          <Button kind="line" onClick={() => setMore(true)}>
            Hours, limits, marks and packing
          </Button>
        )}
        {v.id && (
          <div className="pair">
            <Button kind="line" icon={Copy} busy={copy.busy} onClick={copy.run}>
              Copy dish
            </Button>
            <Button kind="line" icon={Trash2} className="down" onClick={remove}>
              Delete
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

const Order = ({ i, n, what, onMove }) => (
  <>
    <IconButton icon={ArrowUp} size={17} label={`Move ${what} up`} disabled={!i} onClick={() => onMove(-1)} />
    <IconButton
      icon={ArrowDown}
      size={17}
      label={`Move ${what} down`}
      disabled={i === n - 1}
      onClick={() => onMove(1)}
    />
  </>
);
function Sizes({ v, set }) {
  const size = (i, p) => set({ sizes: v.sizes.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  return (
    <section className="sub-form">
      <header>
        <h3>Sizes</h3>
        <button
          type="button"
          className="link"
          onClick={() =>
            set({
              sizes: v.sizes.length
                ? [...v.sizes, { id: shortId(), name: "", price: 0 }]
                : [
                    { id: shortId(), name: "Half", price: Math.round((v.price * 0.6) / 100) * 100 },
                    { id: shortId(), name: "Full", price: v.price }
                  ]
            })
          }
        >
          Add size
        </button>
      </header>
      {v.sizes.map((s, i) => (
        <div key={s.id} className="opt">
          <input
            aria-label="Size name"
            value={s.name}
            onChange={e => size(i, { name: e.target.value })}
            maxLength={40}
            placeholder="Full"
          />
          <RupeeField label="Price" value={s.price} onChange={p => size(i, { price: p })} />
          <IconButton
            icon={X}
            size={18}
            label="Remove size"
            onClick={() => set({ sizes: v.sizes.length === 2 ? [] : v.sizes.filter((_, j) => j !== i) })}
          />
        </div>
      ))}
    </section>
  );
}
function Groups({ v, set }) {
  const { menu } = useShop(),
    group = (i, p) => set({ groups: v.groups.map((g, j) => (j === i ? { ...g, ...p } : g)) }),
    option = (i, k, p) =>
      group(i, { options: v.groups[i].options.map((o, j) => (j === k ? { ...o, ...p } : o)) }),
    // Groups already used on other dishes, to add again with one tap.
    known = [
      ...new Map(
        menu
          .filter(d => d.id !== v.id)
          .flatMap(d => d.groups)
          .map(g => [g.name.toLowerCase(), g])
      ).values()
    ].filter(g => !v.groups.some(x => x.name.toLowerCase() === g.name.toLowerCase()));
  return (
    <section className="sub-form">
      <header>
        <h3>Extras and choices</h3>
        <button
          type="button"
          className="link"
          onClick={() =>
            set({
              groups: [
                ...v.groups,
                {
                  id: shortId(),
                  name: "",
                  min: 0,
                  max: 1,
                  options: [{ id: shortId(), name: "", price: 0, diet: "veg" }]
                }
              ]
            })
          }
        >
          Add group
        </button>
      </header>
      {known.length > 0 && (
        <div className="wrap known">
          {known.slice(0, 6).map(g => (
            <Chip
              key={g.name}
              icon={Plus}
              onClick={() =>
                set({
                  groups: [
                    ...v.groups,
                    { ...g, id: shortId(), options: g.options.map(o => ({ ...o, id: shortId() })) }
                  ]
                })
              }
            >
              {g.name}
            </Chip>
          ))}
        </div>
      )}
      {v.groups.map((g, i) => (
        <fieldset key={g.id} className="group">
          <div className="opt head">
            <input
              aria-label="Group heading"
              value={g.name}
              onChange={e => group(i, { name: e.target.value })}
              maxLength={40}
              placeholder="Extra toppings"
            />
            {v.groups.length > 1 && (
              <Order
                i={i}
                n={v.groups.length}
                what={g.name || "group"}
                onMove={by => set({ groups: shift(v.groups, i, by) })}
              />
            )}
            <IconButton
              icon={Trash2}
              size={18}
              label="Remove group"
              onClick={() => set({ groups: v.groups.filter((_, j) => j !== i) })}
            />
          </div>
          <Segmented
            label="How many can they pick"
            value={g.min ? "one" : "any"}
            onChange={k =>
              group(i, k === "one" ? { min: 1, max: 1 } : { min: 0, max: Math.max(1, g.options.length) })
            }
            options={[
              ["one", "Must pick one"],
              ["any", "Optional, any"]
            ]}
          />
          {g.options.map((o, k) => (
            <div key={o.id} className="opt">
              <input
                aria-label="Option name"
                value={o.name}
                onChange={e => option(i, k, { name: e.target.value })}
                maxLength={40}
                placeholder="Extra cheese"
              />
              <RupeeField label="Adds" value={o.price} onChange={p => option(i, k, { price: p })} />
              <IconButton
                icon={X}
                size={18}
                label="Remove option"
                disabled={g.options.length < 2}
                onClick={() =>
                  group(i, {
                    options: g.options.filter((_, j) => j !== k),
                    max: g.min ? 1 : Math.max(1, g.options.length - 1)
                  })
                }
              />
            </div>
          ))}
          <Button
            kind="text"
            size="small"
            icon={Plus}
            onClick={() => {
              const options = [...g.options, { id: shortId(), name: "", price: 0, diet: "veg" }];
              group(i, { options, max: g.min ? 1 : options.length });
            }}
          >
            Add option
          </Button>
        </fieldset>
      ))}
    </section>
  );
}
