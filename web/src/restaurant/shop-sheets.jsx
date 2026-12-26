import { lazy, Suspense, useEffect, useState } from "react";
import { CalendarOff, Plus, Trash2 } from "lucide-react";
import { timesText } from "../../../lib/core/hours.js";
import { day, fromIstDate, ist } from "../../../lib/core/util.js";
import { SHOP_PAPERS } from "../../../lib/core/papers.js";
import { api } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { PhotoPick } from "../shared/photo.jsx";
import { PaperSheet, PaperTag, paperNote } from "../shared/papers.jsx";
import {
  Button,
  Chip,
  Field,
  IconButton,
  Loader,
  RupeeField,
  Row,
  Segmented,
  Sheet,
  Switch,
  useSay
} from "../shared/ui.jsx";
import { useShop } from "./store.jsx";
import { HoursEditor, SpanEditor } from "./hours.jsx";
// The forms behind the Shop screen. Each saves only what it shows.

const LiveMap = lazy(() => import("../shared/map.jsx").then(m => ({ default: m.LiveMap })));
/** Saves some of the shop's details, then closes the sheet they were edited in. */
export function useSave(onClose) {
  const { setShop, look } = useShop(),
    say = useSay();
  return useAction(async patch => {
    setShop((await api.post("/shop/profile", patch)).shop);
    look().catch(() => {});
    onClose?.();
    say.toast("Saved");
    return true;
  });
}
const Problem = ({ of }) =>
  of.error ? (
    <p className="error" role="alert">
      {of.error.message}
    </p>
  ) : null;

export function HoursSheet({ open, onClose }) {
  const { shop } = useShop(),
    [h, setH] = useState(shop.hours),
    save = useSave(onClose),
    first = h.find(d => d.length);
  useEffect(() => {
    if (open) setH(shop.hours.map(d => d.map(s => [...s])));
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Opening hours"
      tall
      foot={
        <Button wide busy={save.busy} onClick={() => save.run({ hours: h })}>
          Save hours
        </Button>
      }
    >
      {first && (
        <button type="button" className="link" onClick={() => setH(h.map(() => first.map(s => [...s])))}>
          Copy {timesText(first)} to every day
        </button>
      )}
      <HoursEditor value={h} onChange={setH} />
      <Problem of={save} />
    </Sheet>
  );
}
/** Days that are different: closed, or open at other hours. */
export function SpecialSheet({ open, onClose }) {
  const { shop } = useShop(),
    [v, setV] = useState(null), // { date, closed, spans }
    save = useSave(),
    today = ist(Date.now()).date,
    days = [
      ...shop.holidays.map(date => ({ date, closed: true })),
      ...Object.entries(shop.special).map(([date, spans]) => ({ date, closed: false, spans }))
    ].sort((a, b) => (a.date < b.date ? -1 : 1));
  const without = date => ({
    holidays: shop.holidays.filter(d => d !== date),
    special: Object.fromEntries(Object.entries(shop.special).filter(([d]) => d !== date))
  });
  const keep = async () => {
    const x = without(v.date);
    if (v.closed) x.holidays.push(v.date);
    else x.special[v.date] = v.spans;
    if (await save.run(x)) setV(null);
  };
  return (
    <Sheet
      open={open}
      onClose={() => (v ? setV(null) : onClose())}
      title={v ? "A different day" : "Holidays and special days"}
      tall
      foot={
        v ? (
          <div className="pair">
            <Button kind="line" onClick={() => setV(null)}>
              Back
            </Button>
            <Button busy={save.busy} disabled={!v.date || (!v.closed && !v.spans.length)} onClick={keep}>
              Save
            </Button>
          </div>
        ) : (
          <Button
            wide
            icon={Plus}
            onClick={() =>
              setV({
                date: "",
                closed: true,
                spans: shop.hours.find(d => d.length)?.map(s => [...s]) || [[600, 1320]]
              })
            }
          >
            Add a day
          </Button>
        )
      }
    >
      {v ? (
        <div className="form">
          <Field
            label="Which day"
            type="date"
            min={today}
            value={v.date}
            onChange={e => setV({ ...v, date: e.target.value })}
          />
          <Segmented
            label="On this day"
            value={v.closed}
            onChange={closed => setV({ ...v, closed })}
            options={[
              [true, "Closed"],
              [false, "Different hours"]
            ]}
          />
          {!v.closed && (
            <SpanEditor value={v.spans} onChange={spans => setV({ ...v, spans })} label="This day" />
          )}
          <Problem of={save} />
        </div>
      ) : (
        <>
          <p className="muted">Customers are told before they order, and it goes back to normal by itself.</p>
          {days.map(d => (
            <Row
              key={d.date}
              icon={CalendarOff}
              title={day(fromIstDate(d.date))}
              text={d.closed ? "Closed all day" : `Open ${timesText(d.spans)}`}
              end={
                <IconButton
                  icon={Trash2}
                  size={19}
                  label="Remove this day"
                  onClick={() => save.run(without(d.date))}
                />
              }
            />
          ))}
        </>
      )}
    </Sheet>
  );
}
export function OrderRulesSheet({ open, onClose }) {
  const { shop } = useShop(),
    [v, setV] = useState(shop),
    save = useSave(onClose),
    set = p => setV(x => ({ ...x, ...p }));
  useEffect(() => {
    if (open) setV(shop);
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="How orders come in"
      tall
      foot={
        <Button
          wide
          busy={save.busy}
          onClick={() =>
            save.run({
              autoAccept: v.autoAccept,
              noCash: v.noCash,
              noLater: v.noLater,
              maxLive: v.maxLive,
              prep: v.prep
            })
          }
        >
          Save
        </Button>
      }
    >
      <Switch
        on={v.autoAccept}
        onChange={autoAccept => set({ autoAccept })}
        label="Accept orders by themselves"
        note="They go straight to cooking with your usual time"
      />
      <Switch
        on={!v.noCash}
        onChange={on => set({ noCash: !on })}
        label="Cash on delivery"
        note="Off means customers have to pay online"
      />
      <Switch
        on={!v.noLater}
        onChange={on => set({ noLater: !on })}
        label="Orders for later"
        note="Customers can choose a time up to a few days ahead"
      />
      <h3 className="lab pad-top">Your usual cooking time</h3>
      <div className="wrap">
        {[...new Set([10, 15, 20, 25, 30, 40, 50, 60, shop.prep])]
          .sort((a, b) => a - b)
          .map(m => (
            <Chip key={m} on={v.prep === m} onClick={() => set({ prep: m })}>
              {m} min
            </Chip>
          ))}
      </div>
      <h3 className="lab pad-top">Most orders you can cook at once</h3>
      <div className="wrap">
        {[0, 3, 5, 8, 10, 15, 20].map(n => (
          <Chip key={n} on={v.maxLive === n} onClick={() => set({ maxLive: n })}>
            {n || "No limit"}
          </Chip>
        ))}
      </div>
      <p className="note pad-top">
        When you reach the limit, your shop pauses and opens again as soon as an order leaves.
      </p>
      <Problem of={save} />
    </Sheet>
  );
}
export function NotesSheet({ open, onClose }) {
  const { shop } = useShop(),
    [v, setV] = useState({ notice: "", riderNote: "" }),
    save = useSave(onClose);
  useEffect(() => {
    if (open) setV({ notice: shop.notice, riderNote: shop.riderNote });
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Notes"
      foot={
        <Button wide busy={save.busy} onClick={() => save.run(v)}>
          Save notes
        </Button>
      }
    >
      <div className="form">
        <Field
          as="textarea"
          rows={2}
          maxLength={120}
          label="For customers, at the top of your menu"
          value={v.notice}
          onChange={e => setV({ ...v, notice: e.target.value })}
          placeholder="Biryani is ready from 12 noon on Sundays"
        />
        <Field
          as="textarea"
          rows={2}
          maxLength={160}
          label="For riders coming to collect"
          value={v.riderNote}
          onChange={e => setV({ ...v, riderNote: e.target.value })}
          placeholder="Use the side door next to the medicine shop"
        />
        <Problem of={save} />
      </div>
    </Sheet>
  );
}

const CUISINES =
  "Biryani,Chinese,North Indian,South Indian,Mughlai,Rolls,Momo,Pizza,Burgers,Street food,Sweets,Cakes,Tea,Seafood,Bengali,Thali,Fast food,Healthy".split(
    ","
  );
export const CuisinePick = ({ value, onChange }) => (
  <div>
    <span className="lab">What do you cook? Choose up to five</span>
    <div className="wrap">
      {CUISINES.map(c => (
        <Chip
          key={c}
          on={value.includes(c)}
          onClick={() =>
            onChange(
              value.includes(c) ? value.filter(x => x !== c) : value.length < 5 ? [...value, c] : value
            )
          }
        >
          {c}
        </Chip>
      ))}
    </div>
  </div>
);
const DETAILS = [
  "name",
  "about",
  "cuisines",
  "cost2",
  "packing",
  "minOrder",
  "publicPhone",
  "veg",
  "photo",
  "radiusKm"
];
export function DetailsSheet({ open, onClose }) {
  const { shop, boot } = useShop(),
    [v, setV] = useState(shop),
    save = useSave(onClose),
    set = p => setV(x => ({ ...x, ...p }));
  useEffect(() => {
    if (open) setV(shop);
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Name, photo and details"
      tall
      foot={
        <Button
          wide
          busy={save.busy}
          onClick={() => save.run(Object.fromEntries(DETAILS.map(k => [k, v[k]])))}
        >
          Save details
        </Button>
      }
    >
      <div className="form">
        <PhotoPick
          value={v.photo}
          onChange={photo => set({ photo })}
          add="Add a cover photo"
          change="Change cover photo"
          width={1400}
          ratio={1.5}
        />
        <Problem of={save} />
        <Field
          label="Restaurant name"
          value={v.name}
          onChange={e => set({ name: e.target.value })}
          maxLength={60}
        />
        <Field
          as="textarea"
          label="One line about you"
          value={v.about}
          onChange={e => set({ about: e.target.value })}
          maxLength={300}
          rows={2}
        />
        <CuisinePick value={v.cuisines} onChange={cuisines => set({ cuisines })} />
        <Switch on={v.veg} onChange={veg => set({ veg })} label="Pure veg kitchen" />
        <div className="two">
          <RupeeField label="Cost for two" value={v.cost2} onChange={cost2 => set({ cost2 })} />
          <RupeeField label="Smallest order" value={v.minOrder} onChange={minOrder => set({ minOrder })} />
        </div>
        <div className="two">
          <RupeeField
            label="Packing per order"
            value={v.packing}
            onChange={packing => set({ packing })}
            note="Up to ₹100"
          />
          <Field
            label="Deliver up to, in km"
            type="number"
            inputMode="decimal"
            min={1}
            max={boot.maxKm}
            step={0.5}
            value={v.radiusKm}
            onChange={e => set({ radiusKm: Number(e.target.value) })}
            note={`At most ${boot.maxKm}`}
          />
        </div>
        <Field
          label="Phone for customers and riders"
          type="tel"
          inputMode="numeric"
          value={v.publicPhone}
          onChange={e => set({ publicPhone: e.target.value })}
        />
      </div>
    </Sheet>
  );
}
export function PlaceSheet({ open, onClose }) {
  const { shop } = useShop(),
    [v, setV] = useState(shop),
    save = useSave(onClose);
  useEffect(() => {
    if (open) setV({ lat: shop.lat, lng: shop.lng, address: shop.address, area: shop.area });
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Address and map pin"
      tall
      foot={
        <Button wide busy={save.busy} onClick={() => save.run(v)}>
          Save address
        </Button>
      }
    >
      {open && (
        <Suspense fallback={<Loader />}>
          <LiveMap
            center={{ lat: v.lat, lng: v.lng }}
            zoom={17}
            onPick={p => setV(x => ({ ...x, ...p }))}
            className="pick-map"
            label="Move the map to put the pin on your door"
          />
        </Suspense>
      )}
      <div className="form pad-top">
        <p className="muted">Riders follow this pin to your door.</p>
        <Field
          label="Full address"
          value={v.address}
          onChange={e => setV({ ...v, address: e.target.value })}
          maxLength={200}
        />
        <Field
          label="Area"
          value={v.area}
          onChange={e => setV({ ...v, area: e.target.value })}
          maxLength={60}
        />
        <Problem of={save} />
      </div>
    </Sheet>
  );
}
/** Numbers the bills need, and photos of the papers behind them. */
export function PapersSheet({ open, onClose }) {
  const { shop, boot, setBoot, refresh } = useShop(),
    [v, setV] = useState(shop),
    [send, setSend] = useState(""),
    say = useSay(),
    save = useSave();
  useEffect(() => {
    if (open) setV(shop);
  }, [open]);
  const paper = kind => boot.papers.find(p => p.kind === kind),
    changed = ["fssai", "gstin", "legalName"].some(k => v[k] !== shop[k]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Licence and papers"
      tall
      foot={
        <Button
          wide
          busy={save.busy}
          disabled={!changed}
          onClick={() => save.run({ fssai: v.fssai, gstin: v.gstin, legalName: v.legalName })}
        >
          Save numbers
        </Button>
      }
    >
      <h3 className="lab">Photos we check</h3>
      {Object.entries(SHOP_PAPERS).map(([kind, spec]) => {
        const p = paper(kind);
        return (
          <Row
            key={kind}
            title={spec.title}
            text={paperNote(p) || spec.text}
            end={<PaperTag state={p?.state || "missing"} />}
            onClick={p?.state === "ok" && !p.expires ? undefined : () => setSend(kind)}
          />
        );
      })}
      <div className="form pad-top">
        <Field
          label="FSSAI number"
          inputMode="numeric"
          value={v.fssai}
          onChange={e => setV({ ...v, fssai: e.target.value })}
          maxLength={17}
          note="14 digits. Shown to customers on your page and every bill."
        />
        <Field
          label="Registered business name"
          value={v.legalName}
          onChange={e => setV({ ...v, legalName: e.target.value })}
        />
        <Field
          label="GSTIN, if you have one"
          value={v.gstin}
          onChange={e => setV({ ...v, gstin: e.target.value.toUpperCase() })}
          maxLength={15}
          error={save.error?.message}
        />
      </div>
      <PaperSheet
        open={!!send}
        onClose={() => setSend("")}
        as="resto"
        kind={send}
        spec={SHOP_PAPERS[send] || SHOP_PAPERS.fssai}
        paper={paper(send)}
        onSend={async body => {
          const r = await api.post("/shop/papers", body);
          setBoot(b => ({ ...b, papers: [r.paper, ...b.papers.filter(p => p.kind !== body.kind)] }));
          refresh();
          say.toast("Sent. We'll check it soon.");
        }}
      />
    </Sheet>
  );
}
export function PasswordSheet({ open, onClose }) {
  const [v, setV] = useState({ old: "", password: "" }),
    say = useSay(),
    save = useAction(async () => {
      await api.post("/shop/password", v);
      setV({ old: "", password: "" });
      onClose();
      say.toast("Password changed");
    });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Change password"
      foot={
        <Button wide busy={save.busy} disabled={v.password.length < 8} onClick={save.run}>
          Change password
        </Button>
      }
    >
      <div className="form">
        <Field
          label="Current password"
          type="password"
          autoComplete="current-password"
          value={v.old}
          onChange={e => setV({ ...v, old: e.target.value })}
          error={save.error?.message}
        />
        <Field
          label="New password"
          type="password"
          autoComplete="new-password"
          value={v.password}
          onChange={e => setV({ ...v, password: e.target.value })}
          note="At least 8 characters"
        />
      </div>
    </Sheet>
  );
}
