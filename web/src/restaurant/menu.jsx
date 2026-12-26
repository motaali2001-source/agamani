import { useMemo, useState } from "react";
import {
  CheckSquare2,
  Copy,
  Download,
  FolderTree,
  ListPlus,
  Pencil,
  Plus,
  Salad,
  Square,
  UtensilsCrossed
} from "lucide-react";
import { count, inr } from "../../../lib/core/util.js";
import { MARKS } from "../../../lib/core/menu-list.js";
import { api, saveFile } from "../shared/api.js";
import {
  Button,
  Choices,
  Diet,
  Empty,
  IconButton,
  Lanes,
  Photo,
  Seek,
  Sheet,
  Tag,
  Tile,
  cx,
  useSay
} from "../shared/ui.jsx";
import { useShop } from "./store.jsx";
import { DishSheet } from "./dish.jsx";
import { BulkBar, ExtrasSheet, HeadingsSheet, ImportSheet } from "./menu-tools.jsx";
import { soon } from "./tools.jsx";
// The menu: every dish with its switch, tools for many at once, and an editor for one.

export const BACK = [
  ["hour", "In an hour"],
  ["evening", "This evening"],
  ["tomorrow", "Tomorrow"],
  ["manual", "When I turn it on"]
];
/** The headings in the restaurant's own order, leaving out empty ones. */
export const headingsOf = (shop, menu) =>
  [...new Set([...shop.cats, ...menu.map(i => i.cat)])].filter(c => menu.some(i => i.cat === c));
const SHOW = {
  all: ["All", () => true],
  on: ["On sale", i => i.on],
  off: ["Sold out", i => !i.on],
  bare: ["No photo", i => !i.photo],
  best: ["Bestsellers", i => i.best],
  timed: ["Only some hours", i => i.hours.length > 0]
};

export function MenuPage() {
  const { menu, shop, setItems, setMenu, can } = useShop(),
    say = useSay(),
    [q, setQ] = useState(""),
    [show, setShow] = useState("all"),
    [edit, setEdit] = useState(null),
    [off, setOff] = useState(null),
    [sheet, setSheet] = useState(""),
    [picked, setPicked] = useState(null), // a Set while choosing several
    mayEdit = can("menu"),
    cats = useMemo(() => headingsOf(shop, menu), [shop.cats, menu]),
    words = q.toLowerCase().trim();
  const stock = async (item, on, back) => {
    setOff(null);
    setItems([{ ...item, on }]);
    try {
      setItems([(await api.post(`/shop/items/${item.id}/stock`, { on, back })).item]);
    } catch (e) {
      setItems([item]);
      say.fail(e);
    }
  };
  const bulk = async (ids, body) => {
    const r = await api.post("/shop/menu/bulk", { ids, ...body });
    if (r.gone.length) setMenu(m => m.filter(i => !r.gone.includes(i.id)));
    else setItems(r.items);
    return r;
  };
  const copy = async i => {
    try {
      const { item } = await api.post(`/shop/items/${i.id}/copy`);
      setItems([item]);
      setEdit(item);
      say.toast("Copied. It stays off until you switch it on.");
    } catch (e) {
      say.fail(e);
    }
  };
  const shown = menu.filter(
      i => SHOW[show][1](i) && (!words || `${i.name} ${i.cat} ${i.tags}`.toLowerCase().includes(words))
    ),
    pick = (id, on) =>
      setPicked(p => {
        const n = new Set(p);
        on ? n.add(id) : n.delete(id);
        return n;
      });
  return (
    <main className={cx("menu-page", picked && "picking")}>
      <div className="menu-top">
        <Seek value={q} onChange={setQ} placeholder={`Search ${count(menu.length, "dish", "dishes")}`} />
        {mayEdit && (
          <div className="tiles">
            <Tile icon={Plus} onClick={() => setEdit({})}>
              Add dish
            </Tile>
            <Tile icon={ListPlus} onClick={() => setSheet("import")}>
              Add a list
            </Tile>
            <Tile icon={CheckSquare2} on={!!picked} onClick={() => setPicked(picked ? null : new Set())}>
              Choose many
            </Tile>
            <Tile icon={FolderTree} onClick={() => setSheet("headings")}>
              Headings
            </Tile>
            <Tile icon={Salad} onClick={() => setSheet("extras")}>
              Extras
            </Tile>
            <Tile icon={Download} onClick={() => saveFile("/shop/file/menu").catch(say.fail)}>
              Download
            </Tile>
          </div>
        )}
        <Lanes
          label="Show"
          value={show}
          onChange={setShow}
          options={Object.entries(SHOW)
            .map(([k, [name, f]]) => [k, name, menu.filter(f).length])
            .filter(([k, , n]) => k === "all" || k === show || n > 0)}
        />
      </div>
      {!menu.length && (
        <Empty
          icon={UtensilsCrossed}
          title="Your menu is empty"
          text="Start with your five best sellers. Good photos bring more orders."
        >
          {mayEdit && (
            <Button icon={Plus} onClick={() => setEdit({})}>
              Add your first dish
            </Button>
          )}
        </Empty>
      )}
      {cats.map(c => {
        const items = shown.filter(i => i.cat === c),
          all = items.every(i => i.on);
        return items.length ? (
          <section key={c} className="block">
            <header>
              <h2>{c}</h2>
              {picked ? (
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    const every = items.every(i => picked.has(i.id));
                    setPicked(p => {
                      const n = new Set(p);
                      for (const i of items) every ? n.delete(i.id) : n.add(i.id);
                      return n;
                    });
                  }}
                >
                  {items.every(i => picked.has(i.id)) ? "Choose none" : `Choose all ${items.length}`}
                </button>
              ) : (
                items.length > 1 && (
                  <button
                    type="button"
                    className="link"
                    onClick={() =>
                      bulk(
                        items.map(i => i.id),
                        { act: all ? "off" : "on", back: "tomorrow" }
                      ).then(() => say.toast(all ? `${c} is off until tomorrow` : `${c} is on`), say.fail)
                    }
                  >
                    {all ? "Switch all off" : "Switch all on"}
                  </button>
                )
              )}
            </header>
            {items.map(i => (
              <DishRow
                key={i.id}
                i={i}
                picked={picked}
                onPick={on => pick(i.id, on)}
                onEdit={mayEdit ? () => setEdit(i) : null}
                onCopy={mayEdit ? () => copy(i) : null}
                onSwitch={() => (i.on ? setOff(i) : stock(i, true))}
              />
            ))}
          </section>
        ) : null;
      })}
      {menu.length > 0 && !shown.length && (
        <Empty icon={UtensilsCrossed} title="No dishes match" text="Try another word or show all dishes." />
      )}
      {picked && (
        <BulkBar
          ids={[...picked]}
          cats={cats}
          run={bulk}
          onDone={() => setPicked(null)}
          onClose={() => setPicked(null)}
        />
      )}
      <Sheet open={!!off} onClose={() => setOff(null)} title={`${off?.name} has run out`}>
        <p className="muted">When should it come back?</p>
        <Choices list={BACK} onPick={k => stock(off, false, k)} />
      </Sheet>
      <DishSheet value={edit} cats={cats} onClose={() => setEdit(null)} />
      <ImportSheet open={sheet === "import"} onClose={() => setSheet("")} />
      <HeadingsSheet open={sheet === "headings"} onClose={() => setSheet("")} cats={cats} />
      <ExtrasSheet open={sheet === "extras"} onClose={() => setSheet("")} />
    </main>
  );
}

function DishRow({ i, picked, onPick, onEdit, onCopy, onSwitch }) {
  const on = picked?.has(i.id),
    Main = onEdit || picked ? "button" : "div";
  return (
    <div className={cx("dish-row", !i.on && "off", on && "picked")}>
      <Main
        type={Main === "button" ? "button" : undefined}
        onClick={picked ? () => onPick(!on) : onEdit || undefined}
        aria-pressed={picked ? on : undefined}
      >
        {picked ? (
          <span className="dish-tick">
            {on ? <CheckSquare2 size={26} aria-hidden /> : <Square size={26} aria-hidden />}
          </span>
        ) : null}
        <Photo src={i.photo} />
        <span className="dish-text">
          <b>
            <Diet kind={i.diet} /> {i.name}
          </b>
          <span>
            {i.was > i.price && <s>{inr(i.was)}</s>} {inr(i.price)}
            {i.sizes.length > 0 && ` for ${i.sizes[0].name}`}
          </span>
          <span className="dish-tags">
            {!i.on && <Tag tone="bad">{i.back > 0 ? `Off, back ${soon(i.back)}` : "Off"}</Tag>}
            {i.best && <Tag tone="wait">Bestseller</Tag>}
            {i.marks.map(m => (
              <Tag key={m}>{MARKS[m]}</Tag>
            ))}
            {i.times && <Tag tone="sky">{i.times}</Tag>}
            {i.most > 0 && <Tag>Up to {i.most} each</Tag>}
          </span>
        </span>
        {!picked && onEdit && <Pencil size={17} className="row-tool" aria-hidden />}
      </Main>
      {!picked && onCopy && (
        <IconButton icon={Copy} size={18} className="row-tool" label={`Copy ${i.name}`} onClick={onCopy} />
      )}
      {!picked && (
        <input
          type="checkbox"
          role="switch"
          className="switch"
          aria-label={`${i.name} available`}
          checked={i.on}
          onChange={onSwitch}
        />
      )}
    </div>
  );
}
