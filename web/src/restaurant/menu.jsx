import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, Search, Trash2, UtensilsCrossed, X } from "lucide-react";
import { clock, day, inr } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { PhotoPick } from "../shared/photo.jsx";
import {
  Button,
  Chip,
  Diet,
  Empty,
  Field,
  IconButton,
  Photo,
  RupeeField,
  Segmented,
  Sheet,
  Switch,
  cx,
  useSay
} from "../shared/ui.jsx";
import { useShop } from "./store.jsx";

const BACK = [
  ["hour", "In an hour"],
  ["evening", "This evening"],
  ["tomorrow", "Tomorrow"],
  ["manual", "When I turn it on"]
];
const shortId = () => Math.random().toString(36).slice(2, 8);
const soon = t => (t - Date.now() < 20 * 36e5 ? clock(t) : `${day(t)}, ${clock(t)}`);

export function MenuPage() {
  const { menu, shop, setItem, setBoot, refresh } = useShop(),
    say = useSay(),
    [q, setQ] = useState(""),
    [edit, setEdit] = useState(null),
    [off, setOff] = useState(null),
    [sort, setSort] = useState(false);
  const cats = useMemo(
      () => [...new Set([...shop.cats, ...menu.map(i => i.cat)])].filter(c => menu.some(i => i.cat === c)),
      [shop.cats, menu]
    ),
    words = q.toLowerCase().trim(),
    hidden = menu.filter(i => !i.on).length;
  const stock = async (item, on, back) => {
    setOff(null);
    setItem({ ...item, on });
    try {
      setItem((await api.post(`/shop/items/${item.id}/stock`, { on, back })).item);
    } catch (e) {
      setItem(item);
      say.fail(e);
    }
  };
  const move = async (c, by) => {
    const next = [...cats],
      i = next.indexOf(c);
    next.splice(i, 1);
    next.splice(i + by, 0, c);
    setBoot(b => ({ ...b, shop: { ...b.shop, cats: next } }));
    api.post("/shop/menu", { cats: next }).catch(say.fail);
  };
  return (
    <main className="menu-page">
      <div className="menu-tools-bar">
        <label className="seek plain small">
          <Search size={18} aria-hidden />
          <input
            type="search"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder={`Search ${menu.length} dishes`}
            aria-label="Search your menu"
          />
        </label>
        <Button size="small" icon={Plus} onClick={() => setEdit({})}>
          Add dish
        </Button>
      </div>
      {hidden > 0 && !words && (
        <p className="strip warn">
          {hidden} dish{hidden > 1 ? "es are" : " is"} switched off and hidden from customers.
        </p>
      )}
      {!menu.length && (
        <Empty
          icon={UtensilsCrossed}
          title="Your menu is empty"
          text="Start with your five best sellers. Good photos bring more orders."
        >
          <Button icon={Plus} onClick={() => setEdit({})}>
            Add your first dish
          </Button>
        </Empty>
      )}
      {menu.length > 0 && !words && (
        <Button kind="text" size="small" onClick={() => setSort(!sort)}>
          {sort ? "Done arranging" : "Arrange headings"}
        </Button>
      )}
      {cats.map((c, n) => {
        const items = menu.filter(
          i => i.cat === c && (!words || `${i.name} ${i.cat}`.toLowerCase().includes(words))
        );
        return items.length ? (
          <section key={c}>
            <header className="cat-head">
              <h2>{c}</h2>
              {sort ? (
                <span>
                  <IconButton
                    icon={ArrowUp}
                    size={18}
                    label={`Move ${c} up`}
                    disabled={!n}
                    onClick={() => move(c, -1)}
                  />
                  <IconButton
                    icon={ArrowDown}
                    size={18}
                    label={`Move ${c} down`}
                    disabled={n === cats.length - 1}
                    onClick={() => move(c, 1)}
                  />
                </span>
              ) : (
                <small>{items.length}</small>
              )}
            </header>
            {!sort &&
              items.map(i => (
                <div key={i.id} className={cx("stock-row", !i.on && "off")}>
                  <button type="button" onClick={() => setEdit(i)}>
                    <Photo src={i.photo} />
                    <span>
                      <b>
                        <Diet kind={i.diet} />
                        {i.name}
                      </b>
                      <small>
                        {inr(i.price)}
                        {i.sizes.length > 0 && ` for ${i.sizes[0].name}`}
                        {!i.on && i.back > 0 && `, back ${soon(i.back)}`}
                      </small>
                    </span>
                    <Pencil size={16} aria-hidden />
                  </button>
                  <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    aria-label={`${i.name} available`}
                    checked={i.on}
                    onChange={() => (i.on ? setOff(i) : stock(i, true))}
                  />
                </div>
              ))}
          </section>
        ) : null;
      })}
      <Sheet open={!!off} onClose={() => setOff(null)} title={`${off?.name} has run out`}>
        <p className="muted">When should it come back?</p>
        {BACK.map(([k, t]) => (
          <button key={k} type="button" className="jump-row" onClick={() => stock(off, false, k)}>
            {t}
          </button>
        ))}
      </Sheet>
      <ItemEditor
        value={edit}
        cats={cats}
        onClose={() => setEdit(null)}
        onSaved={i => {
          setItem(i);
          setEdit(null);
          refresh();
        }}
        onGone={i => {
          setItem(i, true);
          setEdit(null);
        }}
      />
    </main>
  );
}

const blank = {
  name: "",
  cat: "",
  diet: "veg",
  descr: "",
  photo: "",
  price: 0,
  best: false,
  sizes: [],
  groups: [],
  tags: "",
  serves: 0
};
function ItemEditor({ value, cats, onClose, onSaved, onGone }) {
  const { shop } = useShop(),
    say = useSay(),
    [v, setV] = useState(blank),
    [newCat, setNewCat] = useState(false),
    open = !!value;
  useEffect(() => {
    if (value) {
      setV({ ...blank, ...structuredClone(value), price: value.base ?? value.price ?? 0 });
      setNewCat(!cats.length);
    }
  }, [value]);
  const set = p => setV(x => ({ ...x, ...p }));
  const save = useAction(async () => onSaved((await api.post("/shop/items", v)).item));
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
      onGone(v);
    } catch (e) {
      say.fail(e);
    }
  };
  const size = (i, p) => set({ sizes: v.sizes.map((s, j) => (j === i ? { ...s, ...p } : s)) }),
    group = (i, p) => set({ groups: v.groups.map((g, j) => (j === i ? { ...g, ...p } : g)) }),
    option = (i, k, p) =>
      group(i, { options: v.groups[i].options.map((o, j) => (j === k ? { ...o, ...p } : o)) });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={v.id ? "Edit dish" : "Add a dish"}
      tall
      wide
      foot={
        <div className={v.id ? "pair" : ""}>
          {v.id && (
            <Button kind="quiet" icon={Trash2} onClick={remove}>
              Delete
            </Button>
          )}
          <Button wide busy={save.busy} onClick={save.run} disabled={v.name.trim().length < 2}>
            Save dish
          </Button>
        </div>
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
        {!v.sizes.length && <RupeeField label="Price" value={v.price} onChange={p => set({ price: p })} />}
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
        <section className="sub-form">
          <header>
            <h3>Sizes</h3>
            <Button
              kind="text"
              size="small"
              onClick={() =>
                set({
                  sizes: [
                    ...v.sizes,
                    ...(v.sizes.length
                      ? [{ id: shortId(), name: "", price: 0 }]
                      : [
                          { id: shortId(), name: "Half", price: Math.round((v.price * 0.6) / 100) * 100 },
                          { id: shortId(), name: "Full", price: v.price }
                        ])
                  ]
                })
              }
            >
              Add size
            </Button>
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
        <section className="sub-form">
          <header>
            <h3>Extras and choices</h3>
            <Button
              kind="text"
              size="small"
              onClick={() =>
                set({
                  groups: [
                    ...v.groups,
                    {
                      id: shortId(),
                      name: "",
                      min: 0,
                      max: 3,
                      options: [{ id: shortId(), name: "", price: 0, diet: "veg" }]
                    }
                  ]
                })
              }
            >
              Add group
            </Button>
          </header>
          {v.groups.map((g, i) => (
            <fieldset key={g.id} className="group">
              <div className="opt">
                <input
                  aria-label="Group heading"
                  value={g.name}
                  onChange={e => group(i, { name: e.target.value })}
                  maxLength={40}
                  placeholder="Extra toppings"
                />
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
                    onClick={() => group(i, { options: g.options.filter((_, j) => j !== k) })}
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
      </div>
    </Sheet>
  );
}
