import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Pencil, X } from "lucide-react";
import { count, inr } from "../../../lib/core/util.js";
import { readMenu } from "../../../lib/core/menu-list.js";
import { api } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import {
  Button,
  Chip,
  Choices,
  Diet,
  Empty,
  Field,
  IconButton,
  RupeeField,
  Segmented,
  Sheet,
  Strip,
  Switch,
  useSay
} from "../shared/ui.jsx";
import { useShop } from "./store.jsx";
import { extrasOf } from "./tools.jsx";
import { BACK } from "./menu.jsx";
// Changing many dishes at once: a bar for the chosen ones, a typed or pasted list, headings, and extras.

export function BulkBar({ ids, cats, run, onDone, onClose }) {
  const say = useSay(),
    [sheet, setSheet] = useState(""),
    [by, setBy] = useState({ kind: "pct", up: true, pct: 10, add: 1000 }),
    [cat, setCat] = useState(""),
    n = ids.length,
    dishes = count(n, "dish", "dishes");
  const go = useAction(async (body, done) => {
    try {
      await run(ids, body);
      setSheet("");
      onDone();
      say.toast(done);
    } catch (e) {
      say.fail(e);
    }
  });
  const remove = async () =>
    (await say.confirm({
      title: `Delete ${dishes}?`,
      text: "They disappear from your menu. Past orders keep them.",
      yes: "Delete",
      danger: true
    })) && go.run({ act: "delete" }, `${dishes} deleted`);
  const sign = by.up ? 1 : -1;
  return (
    <div className="bulk" role="toolbar" aria-label="Change the chosen dishes">
      <header>
        <b>{n ? `${dishes} chosen` : "Tap dishes to choose them"}</b>
        <IconButton icon={X} size={20} label="Stop choosing" onClick={onClose} />
      </header>
      <div className="bulk-acts">
        {[
          ["Switch on", () => go.run({ act: "on" }, `${dishes} on sale`)],
          ["Switch off", () => setSheet("off")],
          ["Change price", () => setSheet("price")],
          ["Move", () => setSheet("cat")],
          ["Bestseller", () => go.run({ act: "best" }, `${dishes} marked as bestsellers`)],
          ["Not a bestseller", () => go.run({ act: "plain" }, "Marks removed")],
          ["Delete", remove]
        ].map(([t, f]) => (
          <button key={t} type="button" disabled={!n || go.busy} onClick={f}>
            {t}
          </button>
        ))}
      </div>
      <Sheet open={sheet === "off"} onClose={() => setSheet("")} title={`Switch ${dishes} off`}>
        <p className="muted">When should they come back?</p>
        <Choices list={BACK} onPick={back => go.run({ act: "off", back }, `${dishes} switched off`)} />
      </Sheet>
      <Sheet
        open={sheet === "price"}
        onClose={() => setSheet("")}
        title={`Change the price of ${dishes}`}
        foot={
          <Button
            wide
            busy={go.busy}
            disabled={by.kind === "pct" ? !by.pct : !by.add}
            onClick={() =>
              go.run(
                { act: "price", ...(by.kind === "pct" ? { pct: sign * by.pct } : { add: sign * by.add }) },
                "Prices changed"
              )
            }
          >
            {by.up ? "Raise" : "Lower"} prices
          </Button>
        }
      >
        <div className="form">
          <Segmented
            label="Up or down"
            value={by.up}
            onChange={up => setBy({ ...by, up })}
            options={[
              [true, "Raise"],
              [false, "Lower"]
            ]}
          />
          <Segmented
            label="By"
            value={by.kind}
            onChange={kind => setBy({ ...by, kind })}
            options={[
              ["pct", "Percent"],
              ["add", "Rupees"]
            ]}
          />
          {by.kind === "pct" ? (
            <Field
              label="Percent"
              type="number"
              inputMode="numeric"
              min={1}
              max={by.up ? 100 : 50}
              value={by.pct}
              onChange={e => setBy({ ...by, pct: Math.abs(Number(e.target.value)) })}
              note={`${inr(20000)} becomes ${inr(Math.round((20000 * (1 + (sign * by.pct) / 100)) / 100) * 100)}`}
            />
          ) : (
            <RupeeField
              label="Amount"
              value={by.add}
              onChange={add => setBy({ ...by, add })}
              note={`${inr(20000)} becomes ${inr(20000 + sign * by.add)}`}
            />
          )}
          <p className="muted">Prices are rounded to whole rupees. Every size changes too.</p>
        </div>
      </Sheet>
      <Sheet
        open={sheet === "cat"}
        onClose={() => setSheet("")}
        title={`Move ${dishes}`}
        foot={
          <Button
            wide
            busy={go.busy}
            disabled={!cat.trim()}
            onClick={() => go.run({ act: "cat", cat }, `Moved to ${cat}`)}
          >
            Move here
          </Button>
        }
      >
        <div className="wrap">
          {cats.map(c => (
            <Chip key={c} on={cat === c} onClick={() => setCat(c)}>
              {c}
            </Chip>
          ))}
        </div>
        <Field
          className="pad-top"
          label="Or a new heading"
          value={cats.includes(cat) ? "" : cat}
          onChange={e => setCat(e.target.value)}
          maxLength={40}
        />
      </Sheet>
    </div>
  );
}

export function ImportSheet({ open, onClose }) {
  const { shop, setBoot } = useShop(),
    say = useSay(),
    [text, setText] = useState(""),
    [rows, setRows] = useState(null),
    read = useMemo(() => readMenu(text, shop.veg), [text, shop.veg]);
  useEffect(() => {
    if (open) setRows(null);
  }, [open]);
  const save = useAction(async () => {
    const r = await api.post("/shop/menu/import", { rows });
    setBoot(b => ({ ...b, menu: r.menu, shop: { ...b.shop, cats: r.cats } }));
    setText("");
    onClose();
    say.toast(
      [r.added && `${r.added} added`, r.changed && `${r.changed} updated`].filter(Boolean).join(", ")
    );
  });
  const file = async e => {
    const f = e.target.files[0];
    e.target.value = "";
    if (f) setText((await f.text()).replace(/^\ufeff/, ""));
  };
  const kind = (i, diet) => setRows(rows.map((r, j) => (j === i ? { ...r, diet } : r)));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={rows ? "Is this right?" : "Add a list of dishes"}
      tall
      wide
      foot={
        rows ? (
          <div className="pair">
            <Button kind="line" onClick={() => setRows(null)}>
              Back
            </Button>
            <Button busy={save.busy} onClick={save.run}>
              Add {count(rows.length, "dish", "dishes")}
            </Button>
          </div>
        ) : (
          <Button wide disabled={!read.rows.length} onClick={() => setRows(read.rows)}>
            {read.rows.length ? `Check ${count(read.rows.length, "dish", "dishes")}` : "Check the list"}
          </Button>
        )
      }
    >
      {rows ? (
        <>
          {save.error && <Strip tone="bad">{save.error.message}</Strip>}
          <p className="muted">
            A dish with the same name as one you already have gets the new price. Photos can be added after.
          </p>
          <div className="import-rows">
            {rows.map((r, i) => (
              <div key={i}>
                <span>
                  <b>{r.name}</b>
                  <small>
                    {r.cat}, {inr(r.price)}
                  </small>
                </span>
                {!shop.veg && (
                  <Segmented
                    label={`${r.name} is`}
                    value={r.diet}
                    onChange={d => kind(i, d)}
                    options={["veg", "egg", "nonveg"].map(d => [d, <Diet key={d} kind={d} />])}
                  />
                )}
                <IconButton
                  icon={X}
                  size={17}
                  label={`Leave out ${r.name}`}
                  onClick={() => setRows(rows.length > 1 ? rows.filter((_, j) => j !== i) : null)}
                />
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="form">
          <p className="muted">
            One dish on each line, with its price. A line without a price becomes the heading for the dishes
            under it. You can also paste from Excel or Google Sheets.
          </p>
          <Field
            as="textarea"
            label="Your dishes"
            rows={10}
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={"Rolls\nEgg roll 50\nChicken roll 80\n\nMains\nChicken curry 180"}
          />
          {read.bad.length > 0 && (
            <Strip tone="warn">
              {read.bad.length === 1 ? "Line" : "Lines"} {read.bad.slice(0, 6).join(", ")} can't be read. Each
              dish needs a name and a price.
            </Strip>
          )}
          <label className="btn btn-line">
            <span>Choose a file (CSV)</span>
            <input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden onChange={file} />
          </label>
        </div>
      )}
    </Sheet>
  );
}

export function HeadingsSheet({ open, onClose, cats }) {
  const { menu, setBoot, setMenu, refresh } = useShop(),
    say = useSay(),
    [edit, setEdit] = useState(null); // { from, to }
  const move = (i, by) => {
    const next = [...cats],
      [x] = next.splice(i, 1);
    next.splice(i + by, 0, x);
    setBoot(b => ({ ...b, shop: { ...b.shop, cats: next } }));
    api.post("/shop/menu", { cats: next }).catch(say.fail);
  };
  const rename = useAction(async () => {
    const { from, to } = edit,
      name = to.trim();
    if (!name || name === from) return setEdit(null);
    try {
      await api.post("/shop/menu", { from, to: name });
      setMenu(m => m.map(i => (i.cat === from ? { ...i, cat: name } : i)));
      setEdit(null);
      refresh();
    } catch (e) {
      say.fail(e);
    }
    return undefined;
  });
  return (
    <Sheet open={open} onClose={onClose} title="Menu headings" tall>
      <p className="muted">Customers see your menu in this order.</p>
      {cats.map((c, i) => (
        <div key={c} className="heading-row">
          {edit?.from === c ? (
            <form
              onSubmit={e => {
                e.preventDefault();
                rename.run();
              }}
            >
              <input
                className="plain-input"
                autoFocus
                aria-label={`New name for ${c}`}
                value={edit.to}
                maxLength={40}
                onChange={e => setEdit({ from: c, to: e.target.value })}
              />
              <Button type="submit" size="small" busy={rename.busy}>
                Save
              </Button>
            </form>
          ) : (
            <>
              <span>
                <b>{c}</b>
                <small>{count(menu.filter(x => x.cat === c).length, "dish", "dishes")}</small>
              </span>
              <IconButton
                icon={Pencil}
                size={18}
                label={`Rename ${c}`}
                onClick={() => setEdit({ from: c, to: c })}
              />
              <IconButton
                icon={ArrowUp}
                size={20}
                label={`Move ${c} up`}
                disabled={!i}
                onClick={() => move(i, -1)}
              />
              <IconButton
                icon={ArrowDown}
                size={20}
                label={`Move ${c} down`}
                disabled={i === cats.length - 1}
                onClick={() => move(i, 1)}
              />
            </>
          )}
        </div>
      ))}
      {!cats.length && <Empty title="No headings yet" text="They appear once you add dishes." />}
    </Sheet>
  );
}
export function ExtrasSheet({ open, onClose }) {
  const { menu, setItems } = useShop(),
    say = useSay(),
    extras = useMemo(() => extrasOf(menu), [menu]);
  return (
    <Sheet open={open} onClose={onClose} title="Extras" tall>
      {extras.length ? (
        <>
          <p className="muted">An extra switched off here disappears from every dish that offers it.</p>
          {extras.map(e => (
            <Switch
              key={e.name}
              on={e.on}
              onChange={on =>
                api.post("/shop/menu/extra", { name: e.name, on }).then(r => setItems(r.items), say.fail)
              }
              label={e.name}
              note={`On ${count(e.dishes, "dish", "dishes")}`}
            />
          ))}
        </>
      ) : (
        <Empty
          title="No extras on your menu"
          text="Add extras such as cheese or raita while editing a dish."
        />
      )}
    </Sheet>
  );
}
