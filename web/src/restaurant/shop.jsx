import { lazy, Suspense, useEffect, useState } from "react";
import {
  BadgePercent,
  Bell,
  CalendarOff,
  Clock3,
  FileCheck2,
  Flame,
  HelpCircle,
  KeyRound,
  LogOut,
  MapPin,
  Plus,
  Store,
  Trash2,
  Wallet
} from "lucide-react";
import { DAYS, clock, clockMin, day, fromIstDate, inr } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { pushState, turnOnPush } from "../shared/device.js";
import { PhotoPick } from "../shared/photo.jsx";
import { PartnerHelp, signOut } from "../shared/partner.jsx";
import {
  Button,
  Chip,
  Empty,
  Field,
  IconButton,
  Loader,
  Photo,
  RupeeField,
  Row,
  Segmented,
  Sheet,
  Switch,
  useSay
} from "../shared/ui.jsx";
import { useShop } from "./store.jsx";

const LiveMap = lazy(() => import("../shared/map.jsx").then(m => ({ default: m.LiveMap })));
/** Saves some of the shop's details, then closes the sheet they were edited in. */
function useSave(onClose) {
  const { setShop, look } = useShop(),
    say = useSay();
  return useAction(async patch => {
    setShop((await api.post("/shop/profile", patch)).shop);
    look().catch(() => {});
    onClose?.();
    say.toast("Saved");
  });
}

export function ShopPage() {
  const { shop, boot, setShop, look } = useShop(),
    say = useSay(),
    [sheet, setSheet] = useState(""),
    [push, setPush] = useState(pushState()),
    close = () => setSheet("");
  const busy = useAction(async minutes => {
    try {
      setShop((await api.post("/shop/busy", { minutes, extra: 10 })).shop);
      await look();
      close();
      say.toast(minutes ? "Customers now see 10 more minutes" : "Back to your usual time");
    } catch (e) {
      say.fail(e);
    }
  });
  const notify = async () => {
    try {
      await turnOnPush("/shop", boot.push);
      setPush("on");
      say.toast("New orders will notify this phone");
    } catch (e) {
      say.fail(e);
    }
  };
  const week = shop.hours.filter(d => d.length).length;
  return (
    <main>
      <header className="shop-top">
        <Photo src={shop.photo} />
        <div>
          <h1>{shop.name}</h1>
          <p>{shop.cuisines.join(", ") || "Add your cuisines"}</p>
        </div>
      </header>
      <div className="pad list">
        <Row
          icon={Flame}
          title="Busy mode"
          text={
            shop.busyUntil ? `On until ${clock(shop.busyUntil)}` : "Give yourself 10 extra minutes per order"
          }
          onClick={() => setSheet("busy")}
          end={shop.busyUntil ? "On" : undefined}
        />
        <Row
          icon={Clock3}
          title="Opening hours"
          text={week ? `Open ${week} days a week` : "Not set yet"}
          onClick={() => setSheet("hours")}
        />
        <Row
          icon={CalendarOff}
          title="Holidays"
          text={
            shop.holidays.length ? shop.holidays.map(d => day(fromIstDate(d))).join(", ") : "None planned"
          }
          onClick={() => setSheet("holidays")}
        />
        <Row
          icon={BadgePercent}
          title="Your offers"
          text="Discounts you pay for"
          onClick={() => setSheet("offers")}
        />
        <Row icon={Store} title="Name, photo and details" onClick={() => setSheet("details")} />
        <Row
          icon={MapPin}
          title="Address and map pin"
          text={shop.address}
          onClick={() => setSheet("place")}
        />
        <Row
          icon={FileCheck2}
          title="Licence and tax"
          text={shop.fssai ? `FSSAI ${shop.fssai}` : "FSSAI number needed"}
          onClick={() => setSheet("papers")}
        />
        <Row
          icon={Wallet}
          title="Payout account"
          text={shop.upi || "Add your UPI ID"}
          onClick={() => setSheet("bank")}
        />
        {push !== "none" && (
          <Row
            icon={Bell}
            title="Notifications on this phone"
            text={
              push === "on"
                ? "On"
                : push === "blocked"
                  ? "Blocked in your browser settings"
                  : "Ring even when the screen is off"
            }
            onClick={push === "off" ? notify : undefined}
          />
        )}
        <Row icon={KeyRound} title="Change password" onClick={() => setSheet("password")} />
        <Row icon={HelpCircle} title="Help" onClick={() => setSheet("help")} />
        <Row
          icon={LogOut}
          title="Sign out"
          onClick={async () =>
            (await say.confirm({
              title: "Sign out?",
              text: "This phone will stop ringing for new orders.",
              yes: "Sign out"
            })) && signOut("resto")
          }
        />
      </div>
      <Sheet open={sheet === "busy"} onClose={close} title="Busy mode">
        <p className="muted">Adds 10 minutes to every promise, so food isn't late.</p>
        {[
          [30, "For 30 minutes"],
          [60, "For an hour"],
          [120, "For two hours"]
        ].map(([m, t]) => (
          <button key={m} type="button" className="jump-row" onClick={() => busy.run(m)}>
            {t}
          </button>
        ))}
        {shop.busyUntil > 0 && (
          <button type="button" className="jump-row danger" onClick={() => busy.run(0)}>
            Turn it off
          </button>
        )}
      </Sheet>
      <HoursSheet open={sheet === "hours"} onClose={close} />
      <HolidaySheet open={sheet === "holidays"} onClose={close} />
      <DetailsSheet open={sheet === "details"} onClose={close} />
      <PlaceSheet open={sheet === "place"} onClose={close} />
      <PapersSheet open={sheet === "papers"} onClose={close} />
      <BankSheet open={sheet === "bank"} onClose={close} />
      <PasswordSheet open={sheet === "password"} onClose={close} />
      <OffersSheet open={sheet === "offers"} onClose={close} />
      <Sheet open={sheet === "help"} onClose={close} title="Help" tall>
        <PartnerHelp
          prefix="/shop"
          brand={boot.brand}
          topics={["An order", "A payout", "A rider", "My menu", "The app", "Something else"]}
        />
      </Sheet>
    </main>
  );
}

const toTime = m =>
    `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`,
  fromTime = t => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
/** Opening hours for each day, with up to three stretches. A closing time earlier than the opening runs past midnight. */
export function HoursEditor({ value, onChange }) {
  const set = (d, list) => onChange(value.map((x, i) => (i === d ? list : x)));
  return (
    <div className="hours">
      {DAYS.map((name, d) => (
        <div key={name} className="hours-day">
          <label>
            <input
              type="checkbox"
              className="switch"
              role="switch"
              checked={value[d].length > 0}
              onChange={e =>
                set(d, e.target.checked ? value.find(x => x.length)?.map(s => [...s]) || [[600, 1320]] : [])
              }
              aria-label={`Open on ${name}`}
            />
            <b>{name}</b>
          </label>
          <div>
            {value[d].map(([a, b], i) => (
              <span key={i} className="span">
                <input
                  type="time"
                  value={toTime(a)}
                  aria-label={`${name} opens`}
                  onChange={e =>
                    e.target.value &&
                    set(
                      d,
                      value[d].map((s, j) => (j === i ? [fromTime(e.target.value), s[1]] : s))
                    )
                  }
                />
                to
                <input
                  type="time"
                  value={toTime(b)}
                  aria-label={`${name} closes`}
                  onChange={e => {
                    if (!e.target.value) return;
                    const t = fromTime(e.target.value);
                    set(
                      d,
                      value[d].map((s, j) => (j === i ? [s[0], t <= s[0] ? t + 1440 : t] : s))
                    );
                  }}
                />
                {value[d].length > 1 && (
                  <IconButton
                    icon={Trash2}
                    size={16}
                    label="Remove"
                    onClick={() =>
                      set(
                        d,
                        value[d].filter((_, j) => j !== i)
                      )
                    }
                  />
                )}
              </span>
            ))}
            {value[d].length > 0 && value[d].length < 3 && value[d].at(-1)[1] < 1380 && (
              <button
                type="button"
                className="link"
                onClick={() => set(d, [...value[d], [Math.min(1320, value[d].at(-1)[1] + 120), 1380]])}
              >
                Add another opening
              </button>
            )}
            {!value[d].length && <small>Closed</small>}
          </div>
        </div>
      ))}
    </div>
  );
}
function HoursSheet({ open, onClose }) {
  const { shop } = useShop(),
    [h, setH] = useState(shop.hours),
    save = useSave(onClose);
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
      {h.some(d => d.length) && (
        <Button
          kind="text"
          size="small"
          onClick={() => {
            const first = h.find(d => d.length);
            setH(h.map(() => first.map(s => [...s])));
          }}
        >
          Copy{" "}
          {h
            .find(d => d.length)
            .map(([a, b]) => `${clockMin(a)} to ${clockMin(b)}`)
            .join(", ")}{" "}
          to every day
        </Button>
      )}
      <HoursEditor value={h} onChange={setH} />
      {save.error && <p className="error">{save.error.message}</p>}
    </Sheet>
  );
}
function HolidaySheet({ open, onClose }) {
  const { shop } = useShop(),
    [d, setD] = useState(""),
    save = useSave(),
    list = shop.holidays;
  return (
    <Sheet open={open} onClose={onClose} title="Holidays">
      <p className="muted">Your shop stays closed all day on these dates.</p>
      {list.map(x => (
        <div key={x} className="between holiday">
          <b>{day(fromIstDate(x))}</b>
          <Button kind="text" size="small" onClick={() => save.run({ holidays: list.filter(y => y !== x) })}>
            Remove
          </Button>
        </div>
      ))}
      <div className="code-form">
        <input
          type="date"
          className="plain-input"
          value={d}
          min={new Date().toISOString().slice(0, 10)}
          onChange={e => setD(e.target.value)}
          aria-label="Holiday date"
        />
        <Button
          size="small"
          disabled={!d}
          busy={save.busy}
          onClick={() => save.run({ holidays: [...list, d] }).then(() => setD(""))}
        >
          Add
        </Button>
      </div>
    </Sheet>
  );
}
const CUISINES = [
  "Bengali",
  "Biryani",
  "Chinese",
  "North Indian",
  "South Indian",
  "Mughlai",
  "Rolls",
  "Momo",
  "Pizza",
  "Burgers",
  "Street food",
  "Sweets",
  "Cakes",
  "Tea",
  "Seafood",
  "Thali",
  "Fast food",
  "Healthy"
];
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
function DetailsSheet({ open, onClose }) {
  const { shop } = useShop(),
    [v, setV] = useState(shop),
    save = useSave(onClose),
    set = p => setV(x => ({ ...x, ...p }));
  useEffect(() => {
    if (open) setV(shop);
  }, [open]);
  const fields = ({
    name,
    about,
    cuisines,
    cost2,
    prep,
    packing,
    minOrder,
    publicPhone,
    veg,
    photo: pic,
    radiusKm
  }) => ({ name, about, cuisines, cost2, prep, packing, minOrder, publicPhone, veg, photo: pic, radiusKm });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Name, photo and details"
      tall
      foot={
        <Button wide busy={save.busy} onClick={() => save.run(fields(v))}>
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
        {save.error && (
          <p className="error" role="alert">
            {save.error.message}
          </p>
        )}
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
          <RupeeField
            label="Packing per order"
            value={v.packing}
            onChange={packing => set({ packing })}
            note="Up to ₹100"
          />
        </div>
        <div className="two">
          <Field
            label="Usual cooking time"
            type="number"
            inputMode="numeric"
            min={5}
            max={90}
            value={v.prep}
            onChange={e => set({ prep: Number(e.target.value) })}
            note="Minutes"
          />
          <RupeeField label="Smallest order" value={v.minOrder} onChange={minOrder => set({ minOrder })} />
        </div>
        <Field
          label="Deliver up to, in km"
          type="number"
          inputMode="decimal"
          min={1}
          step={0.5}
          value={v.radiusKm}
          onChange={e => set({ radiusKm: Number(e.target.value) })}
        />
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
function PlaceSheet({ open, onClose }) {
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
        {save.error && <p className="error">{save.error.message}</p>}
      </div>
    </Sheet>
  );
}
function PapersSheet({ open, onClose }) {
  const { shop } = useShop(),
    [v, setV] = useState(shop),
    save = useSave(onClose);
  useEffect(() => {
    if (open) setV(shop);
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Licence and tax"
      foot={
        <Button
          wide
          busy={save.busy}
          onClick={() => save.run({ fssai: v.fssai, gstin: v.gstin, legalName: v.legalName })}
        >
          Save
        </Button>
      }
    >
      <div className="form">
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
    </Sheet>
  );
}
function BankSheet({ open, onClose }) {
  const { shop } = useShop(),
    [upi, setUpi] = useState(shop.upi),
    save = useSave(onClose);
  useEffect(() => {
    if (open) setUpi(shop.upi);
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Payout account"
      foot={
        <Button wide busy={save.busy} onClick={() => save.run({ upi })}>
          Save UPI ID
        </Button>
      }
    >
      <Field
        label="UPI ID"
        value={upi}
        onChange={e => setUpi(e.target.value.trim())}
        placeholder="yourshop@okbank"
        autoCapitalize="none"
        note="Agamani sends your earnings here. We never ask for a PIN or OTP."
        error={save.error?.message}
      />
    </Sheet>
  );
}
function PasswordSheet({ open, onClose }) {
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
  ends: ""
};
/** The form for one offer. The owner panel uses the same one. */
export function OfferForm({ value: v, onChange }) {
  const set = p => onChange({ ...v, ...p });
  return (
    <div className="form">
      <Segmented
        label="Kind of offer"
        value={v.kind}
        onChange={kind => set({ kind, value: kind === "flat" ? 5000 : 20 })}
        options={[
          ["pct", "Percent off"],
          ["flat", "Rupees off"],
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
          label="Uses per customer"
          type="number"
          inputMode="numeric"
          min={0}
          value={v.perUser}
          onChange={e => set({ perUser: Number(e.target.value) })}
          note="0 for no limit"
        />
        <Field
          label="Last day"
          type="date"
          value={v.ends || ""}
          onChange={e => set({ ends: e.target.value })}
          note="Empty to keep running"
        />
      </div>
      <Switch on={v.first} onChange={first => set({ first })} label="Only for a customer's first order" />
    </div>
  );
}
export const offerForEdit = o => ({ ...FRESH, ...o, ends: o.endsOn || "", saved: true });
export const newOffer = () => ({ ...FRESH });
function OffersSheet({ open, onClose }) {
  const { data, put, refresh } = useLoad(open ? "shop-offers" : null, () => api.get("/shop/offers")),
    [v, setV] = useState(null),
    say = useSay();
  const save = useAction(async o => {
    await api.post("/shop/offers", o);
    setV(null);
    refresh();
    say.toast("Offer saved");
  });
  const drop = async o => {
    if (!(await say.confirm({ title: `Delete ${o.code}?`, yes: "Delete", danger: true }))) return;
    await api.del(`/shop/offers/${o.code}`).catch(say.fail);
    put(d => ({ offers: d.offers.filter(x => x.code !== o.code) }));
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={v ? (v.saved ? v.code : "New offer") : "Your offers"}
      tall
      foot={
        v ? (
          <div className="pair">
            <Button kind="quiet" onClick={() => setV(null)}>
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
            <p className="error" role="alert">
              {save.error.message}
            </p>
          )}
          <p className="muted pad-top">
            You pay for this discount. It comes out of your payout, and commission is worked out on the lower
            amount.
          </p>
        </>
      ) : data?.offers.length ? (
        data.offers.map(o => (
          <div key={o.code} className="offer-row">
            <button type="button" onClick={() => setV(offerForEdit(o))}>
              <b>{o.code}</b>
              <span>{o.text}</span>
              <small>
                Used {o.used} times{o.ends > 0 && `, until ${day(o.ends)}`}
              </small>
            </button>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              aria-label={`${o.code} running`}
              checked={o.on}
              onChange={e => save.run({ ...offerForEdit(o), on: e.target.checked })}
            />
            <IconButton icon={Trash2} size={18} label={`Delete ${o.code}`} onClick={() => drop(o)} />
          </div>
        ))
      ) : (
        data && (
          <Empty
            icon={BadgePercent}
            title="No offers yet"
            text={`Even ${inr(5000)} off above ${inr(39900)} brings people back.`}
          />
        )
      )}
    </Sheet>
  );
}
