import { useState } from "react";
import { BadgePercent, Plus, Trash2 } from "lucide-react";
import { count, day, inr, ist } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import {
  Bones,
  Button,
  Empty,
  Field,
  IconButton,
  RupeeField,
  Segmented,
  Sheet,
  Switch,
  Tag,
  useSay
} from "../shared/ui.jsx";
// Offers a restaurant pays for. The owner's panel uses the same form for Agamani's own.

const FRESH = {
  code: "",
  title: "",
  kind: "pct",
  value: 20,
  max: 10000,
  min: 29900,
  perUser: 0,
  limit: 0,
  first: false,
  online: false,
  hidden: false,
  starts: "",
  ends: ""
};
export const newOffer = () => ({ ...FRESH });
export const offerForEdit = o => ({
  ...FRESH,
  ...o,
  starts: o.startsOn || "",
  ends: o.endsOn || "",
  saved: true
});
/** Ready-made starting points, so nobody has to begin with an empty form. */
const READY = [
  ["Lunch offer", { title: "Lunch special", kind: "pct", value: 20, max: 8000, min: 19900 }],
  ["Family meal", { title: "Family dinner", kind: "flat", value: 10000, min: 59900 }],
  ["First order", { title: "Welcome", kind: "flat", value: 5000, min: 19900, first: true, perUser: 1 }],
  ["Free delivery", { title: "Free delivery", kind: "freedel", value: 0, min: 24900 }]
];
export function OfferForm({ value: v, onChange }) {
  const set = p => onChange({ ...v, ...p }),
    today = ist(Date.now()).date;
  return (
    <div className="form">
      {!v.saved && !v.title && (
        <div>
          <span className="lab">Start from</span>
          <div className="wrap">
            {READY.map(([name, p]) => (
              <button key={name} type="button" className="chip" onClick={() => set(p)}>
                {name}
              </button>
            ))}
          </div>
        </div>
      )}
      <Segmented
        label="Kind of offer"
        value={v.kind}
        onChange={kind => set({ kind, value: kind === "flat" ? 5000 : 20 })}
        options={[
          ["pct", "Percent"],
          ["flat", "Rupees"],
          ["freedel", "Free delivery"]
        ]}
      />
      <div className="two">
        <Field
          label="Code"
          value={v.code}
          onChange={e => set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })}
          maxLength={16}
          placeholder="FAMILY20"
          disabled={v.saved}
        />
        {v.kind === "pct" ? (
          <Field
            label="Percent off"
            type="number"
            inputMode="numeric"
            min={5}
            max={80}
            value={v.value}
            onChange={e => set({ value: Number(e.target.value) })}
          />
        ) : v.kind === "flat" ? (
          <RupeeField label="Amount off" value={v.value} onChange={value => set({ value })} />
        ) : (
          <span />
        )}
      </div>
      <Field
        label="Short name"
        value={v.title}
        onChange={e => set({ title: e.target.value })}
        maxLength={60}
        placeholder="Family dinner"
      />
      <div className="two">
        <RupeeField label="For orders above" value={v.min} onChange={min => set({ min })} />
        {v.kind === "pct" && (
          <RupeeField
            label="Most it can take off"
            value={v.max}
            onChange={max => set({ max })}
            note="0 for no limit"
          />
        )}
      </div>
      <div className="two">
        <Field
          label="Starts"
          type="date"
          min={v.saved ? undefined : today}
          value={v.starts || ""}
          onChange={e => set({ starts: e.target.value })}
          note="Empty to start now"
        />
        <Field
          label="Last day"
          type="date"
          min={v.starts || today}
          value={v.ends || ""}
          onChange={e => set({ ends: e.target.value })}
          note="Empty to keep running"
        />
      </div>
      <div className="two">
        <Field
          label="Uses per customer"
          type="number"
          inputMode="numeric"
          min={0}
          value={v.perUser}
          onChange={e => set({ perUser: Number(e.target.value) })}
          note="0 for no limit"
        />
        <Field
          label="Uses in all"
          type="number"
          inputMode="numeric"
          min={0}
          value={v.limit}
          onChange={e => set({ limit: Number(e.target.value) })}
          note="Stops by itself. 0 for no limit"
        />
      </div>
      <Switch on={v.first} onChange={first => set({ first })} label="Only for a customer's first order" />
      <Switch on={v.online} onChange={online => set({ online })} label="Only when paid online" />
      <Switch
        on={v.hidden}
        onChange={hidden => set({ hidden })}
        label="Keep it secret"
        note="Works only for people you give the code to"
      />
    </div>
  );
}
/** list() and save() come from whoever uses it: a restaurant's own offers, or Agamani's. */
export function OfferList({ data, onEdit, onSwitch, onDelete, empty }) {
  if (!data) return <Bones kind="line" count={3} />;
  if (!data.offers.length) return empty;
  return data.offers.map(o => (
    <div key={o.code} className="offer-row">
      <button type="button" onClick={() => onEdit(offerForEdit(o))}>
        <b>{o.code}</b>
        <span>{o.text}</span>
        <small>
          Used {count(o.used, "time")}
          {o.limit > 0 && ` of ${o.limit}`}
          {o.starts > Date.now() && `, from ${day(o.starts)}`}
          {o.ends > 0 && `, until ${day(o.ends)}`}
        </small>
        {(o.first || o.online || o.hidden || (o.ends > 0 && o.ends < Date.now())) && (
          <span className="dish-tags">
            {o.ends > 0 && o.ends < Date.now() && <Tag tone="bad">Ended</Tag>}
            {o.first && <Tag>First order</Tag>}
            {o.online && <Tag>Online payment</Tag>}
            {o.hidden && <Tag>Secret</Tag>}
          </span>
        )}
      </button>
      <input
        type="checkbox"
        role="switch"
        className="switch"
        aria-label={`${o.code} running`}
        checked={o.on}
        onChange={e => onSwitch({ ...offerForEdit(o), on: e.target.checked })}
      />
      <IconButton icon={Trash2} size={18} label={`Delete ${o.code}`} onClick={() => onDelete(o)} />
    </div>
  ));
}
/** Offers with their form in one sheet. prefix is "/shop" or "/admin". */
export function OffersSheet({ open, onClose, prefix = "/shop", note }) {
  const { data, put, refresh } = useLoad(open ? `offers${prefix}` : null, () => api.get(`${prefix}/offers`)),
    [v, setV] = useState(null),
    say = useSay();
  const save = useAction(async o => {
    await api.post(`${prefix}/offers`, o);
    setV(null);
    refresh();
    say.toast("Offer saved");
  });
  const drop = async o => {
    if (!(await say.confirm({ title: `Delete ${o.code}?`, yes: "Delete", danger: true }))) return;
    try {
      await api.del(`${prefix}/offers/${o.code}`);
      put(d => ({ offers: d.offers.filter(x => x.code !== o.code) }));
    } catch (e) {
      say.fail(e);
    }
  };
  return (
    <Sheet
      open={open}
      onClose={() => (v ? setV(null) : onClose())}
      title={v ? (v.saved ? v.code : "New offer") : "Offers"}
      tall
      foot={
        v ? (
          <div className="pair">
            <Button kind="line" onClick={() => setV(null)}>
              Back
            </Button>
            <Button
              busy={save.busy}
              disabled={v.code.length < 4 || v.title.length < 3}
              onClick={() => save.run(v)}
            >
              Save offer
            </Button>
          </div>
        ) : (
          <Button wide icon={Plus} onClick={() => setV(newOffer())}>
            New offer
          </Button>
        )
      }
    >
      {v ? (
        <>
          <OfferForm value={v} onChange={setV} />
          {save.error && (
            <p className="error pad-top" role="alert">
              {save.error.message}
            </p>
          )}
          <p className="muted pad-top">
            {note ||
              "You pay for this discount. It comes out of your payout, and commission is worked out on the lower amount."}
          </p>
        </>
      ) : (
        <OfferList
          data={data}
          onEdit={setV}
          onSwitch={save.run}
          onDelete={drop}
          empty={
            <Empty
              icon={BadgePercent}
              title="No offers yet"
              text={`Even ${inr(5000)} off above ${inr(39900)} brings people back.`}
            />
          }
        />
      )}
    </Sheet>
  );
}
