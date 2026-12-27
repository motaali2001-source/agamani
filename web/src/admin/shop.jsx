import { lazy, Suspense, useEffect, useState } from "react";
import {
  BadgeCheck,
  CirclePause,
  ExternalLink,
  KeyRound,
  MessageSquareText,
  Pause,
  Pencil,
  Phone,
  Play,
  Sparkles,
  Store
} from "lucide-react";
import { JOBS } from "../../../lib/core/access.js";
import { count, day, inr } from "../../../lib/core/util.js";
import { api, isDemo } from "../shared/api.js";
import { useLoad } from "../shared/hooks.js";
import {
  Bones,
  Button,
  Choices,
  Diet,
  Failed,
  Field,
  Figures,
  Loader,
  Rating,
  RupeeField,
  Sheet,
  Strip,
  Switch,
  Tag,
  Tile,
  useSay
} from "../shared/ui.jsx";
import { CallLink, Facts, History, OrderRow, PageHead, PasswordSheet, Status, useSaver } from "./parts.jsx";
import { PapersPanel } from "./checks.jsx";
// One restaurant: how it is doing, its papers, and running it for them when they need a hand.

const LiveMap = lazy(() => import("../shared/map.jsx").then(m => ({ default: m.LiveMap })));
export function ShopPage({ id }) {
  const ask = `/admin/shops/${id}`,
    { data: d, error, refresh, put } = useLoad(ask, () => api.get(ask)),
    [sheet, setSheet] = useState(""),
    [pass, setPass] = useState(null),
    [menu, setMenu] = useState(false),
    say = useSay(),
    save = useSaver(async () => {
      setSheet("");
      await refresh();
    });
  if (!d) return error ? <Failed error={error} retry={refresh} /> : <Bones kind="line" count={6} />;
  const s = d.shop,
    set = (body, done) => save.run(() => api.post(ask, body), done),
    waiting = s.status === "applied",
    ready = s.fssai.length === 14;
  const enter = async () => {
    if (
      !(await say.confirm({
        title: `Open ${s.name}'s app?`,
        text: "You'll be signed in as them for an hour, to change their menu or settings. It is written down here.",
        yes: "Open their app"
      }))
    )
      return;
    try {
      await api.post(`${ask}/enter`);
      if (isDemo()) localStorage.setItem("ag-demo-shop", s.id);
      location.href = "/restaurant";
    } catch (e) {
      say.fail(e);
    }
  };
  const reset = async () => {
    if (
      !(await say.confirm({
        title: `New password for ${s.name}?`,
        text: "They're signed out everywhere until they use it.",
        yes: "Make a new one"
      }))
    )
      return;
    save.run(async () => {
      const r = await api.post(`${ask}/password`, {});
      setPass({ name: s.name, ...r, kind: "restaurant" });
    }, "");
  };
  const hold = async () => {
    if (
      await say.confirm({
        title: `Put ${s.name} on hold?`,
        text: "It disappears from the app and they're signed out. You can approve it again any time.",
        yes: "Put on hold",
        danger: true
      })
    )
      set({ status: "blocked" }, "On hold");
  };
  return (
    <>
      <PageHead
        name={s.name}
        photo={s.photo}
        round={false}
        text={[s.area, s.cuisines.join(", ")].filter(Boolean).join(". ")}
        tags={
          <>
            <Status is={s.status} />
            {s.status === "live" && (
              <Tag tone={s.state ? "good" : ""}>{s.state ? "Open now" : s.reason || "Closed"}</Tag>
            )}
            <Rating value={s.rating} votes={s.votes || undefined} />
            {s.featured && <Tag tone="sky">Featured</Tag>}
            {s.veg && <Tag tone="good">Pure veg</Tag>}
            {s.sample && <Tag>Sample</Tag>}
          </>
        }
      />
      {waiting && !ready && (
        <Strip tone="warn">A 14-digit FSSAI number is needed before this restaurant can go live.</Strip>
      )}
      {s.payAt > Date.now() - 2 * 864e5 && (
        <Strip tone="warn">
          Where they get paid was changed on {day(s.payAt)}. Call them to make sure before the next payout.
        </Strip>
      )}
      <div className="tiles white">
        {s.status !== "live" ? (
          <Tile
            icon={BadgeCheck}
            disabled={save.busy}
            onClick={() => set({ status: "live" }, `${s.name} is live`)}
          >
            Approve
          </Tile>
        ) : s.pausedUntil || !s.open ? (
          <Tile icon={Play} on disabled={save.busy} onClick={() => set({ pause: 0 }, "Open for orders")}>
            Open orders
          </Tile>
        ) : (
          <Tile icon={Pause} onClick={() => setSheet("pause")}>
            Pause
          </Tile>
        )}
        <Tile icon={Store} onClick={enter}>
          Open app
        </Tile>
        <Tile icon={Pencil} onClick={() => setSheet("edit")}>
          Edit
        </Tile>
        <Tile
          icon={Sparkles}
          on={s.featured}
          disabled={save.busy}
          onClick={() =>
            set({ featured: !s.featured }, s.featured ? "No longer featured" : "Featured on the home screen")
          }
        >
          Feature
        </Tile>
        <Tile icon={MessageSquareText} on={!!s.note} onClick={() => setSheet("note")}>
          Note
        </Tile>
        {s.phone && (
          <a className="tile" href={`tel:${s.phone}`}>
            <Phone size={23} aria-hidden />
            <span>Call</span>
          </a>
        )}
        <a className="tile" href={`/r/${s.slug}`} target="_blank" rel="noopener">
          <ExternalLink size={23} aria-hidden />
          <span>Their page</span>
        </a>
        <Tile icon={KeyRound} onClick={reset}>
          Password
        </Tile>
      </div>
      <Figures
        list={[
          ["Orders, 30 days", d.month.orders, d.live ? `${d.live} live now` : ""],
          ["Sales, 30 days", inr(d.month.sales)],
          ["Not answered", d.month.missed, "", d.month.missed > 3 ? "bad" : ""],
          ["Cancelled", d.month.cancelled],
          ["Time to pack", d.month.cook ? `${d.month.cook} min` : "None yet"],
          ["Due to them", inr(d.due)]
        ]}
      />
      <div className="cols">
        <div>
          <PapersPanel
            papers={d.papers}
            onAnswer={async (pid, body) => put(await api.post(`/admin/shop-papers/${pid}`, body))}
          />
          <section className="block">
            <h2>Details</h2>
            <Facts
              list={[
                ["Owner", s.owner],
                ["Mobile", s.phone && <CallLink key="p" phone={s.phone} />],
                ["Email", s.email],
                ["Address", s.address],
                ["FSSAI", s.fssai],
                ["GSTIN", s.gstin || "None"],
                ["Commission", `${s.commission}%${s.ownCut ? "" : ", the usual"}`],
                ["Paid into", s.bank ? `${s.bank.name}, ${s.bank.number}, ${s.bank.ifsc}` : s.upi],
                ["Joined", day(s.created)]
              ]}
            />
            {s.fssai && (
              <a
                className="link"
                href="https://foscos.fssai.gov.in/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Check this licence on the FSSAI site
              </a>
            )}
          </section>
          <Suspense fallback={<Loader />}>
            <LiveMap
              center={s}
              markers={[{ id: "s", kind: "shop", lat: s.lat, lng: s.lng, label: s.name }]}
              zoom={15}
              className="small-map"
            />
          </Suspense>
        </div>
        <div>
          <section className="block">
            <h2>Latest orders</h2>
            {d.orders.map(o => (
              <OrderRow key={o.id} o={o} about="customer" />
            ))}
            {!d.orders.length && <p className="muted">No orders yet.</p>}
          </section>
          <section className="block">
            <header>
              <h2>Menu, {count(d.menu.length, "dish", "dishes")}</h2>
              {d.menu.length > 6 && (
                <button type="button" className="link" onClick={() => setMenu(!menu)}>
                  {menu ? "Show less" : "Show all"}
                </button>
              )}
            </header>
            {(menu ? d.menu : d.menu.slice(0, 6)).map(i => (
              <div key={i.id} className="kv">
                <span>
                  <Diet kind={i.diet} /> {i.name}
                  {!i.on && <Tag tone="bad">Off</Tag>}
                </span>
                <b>{inr(i.price)}</b>
              </div>
            ))}
            {!d.menu.length && (
              <p className="muted">Nothing on the menu yet. Open their app to add dishes.</p>
            )}
          </section>
          {d.staff.length > 0 && (
            <section className="block">
              <h2>Staff</h2>
              {d.staff.map(p => (
                <div key={p.id} className="kv">
                  <span>
                    {p.name}, {JOBS[p.job]?.name.toLowerCase()}
                    {!p.on && <Tag tone="bad">Stopped</Tag>}
                  </span>
                  <CallLink phone={p.phone} />
                </div>
              ))}
            </section>
          )}
          {d.reviews.length > 0 && (
            <section className="block">
              <h2>Latest reviews</h2>
              {d.reviews.map(r => (
                <div key={r.id} className="kv">
                  <span>
                    <Rating value={r.food} /> {r.body || r.name}
                  </span>
                  <small>{day(r.at)}</small>
                </div>
              ))}
            </section>
          )}
          <History list={d.history} />
        </div>
      </div>
      {s.status === "live" && (
        <Button kind="line" className="down" icon={CirclePause} onClick={hold}>
          Put this restaurant on hold
        </Button>
      )}
      <Sheet open={sheet === "pause"} onClose={() => setSheet("")} title={`Pause ${s.name}`}>
        <p className="muted">No new orders for a while. They are told, and it opens again by itself.</p>
        <Choices
          list={[
            [30, "For 30 minutes"],
            [60, "For an hour"],
            [180, "For three hours"],
            [720, "For the rest of the day"]
          ]}
          onPick={m => set({ pause: m }, "Paused")}
        />
      </Sheet>
      <NoteSheet
        open={sheet === "note"}
        onClose={() => setSheet("")}
        value={s.note}
        name={s.name}
        save={save}
        set={set}
      />
      <EditShop open={sheet === "edit"} onClose={() => setSheet("")} s={s} save={save} set={set} />
      <PasswordSheet value={pass} onClose={() => setPass(null)} />
    </>
  );
}
/** A line they see in their own app until it is taken away. */
export function NoteSheet({ open, onClose, value, name, save, set }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    if (open) setText(value);
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Note to ${name}`}
      foot={
        <Button wide busy={save.busy} disabled={text === value} onClick={() => set({ note: text }, "Saved")}>
          {text ? "Send note" : "Take the note away"}
        </Button>
      }
    >
      <Field
        as="textarea"
        rows={3}
        label="They see this in their app, and get a notification"
        value={text}
        onChange={e => setText(e.target.value)}
        maxLength={300}
        placeholder="Please send a clearer photo of your licence"
      />
    </Sheet>
  );
}
const FIELDS = [
  "name",
  "owner",
  "phone",
  "area",
  "address",
  "fssai",
  "legalName",
  "commission",
  "minOrder",
  "radiusKm",
  "prep",
  "autoAccept"
];
function EditShop({ open, onClose, s, save, set }) {
  const start = () => Object.fromEntries(FIELDS.map(f => [f, s[f]])),
    [v, setV] = useState(start),
    text = (k, label, more = {}) => (
      <Field label={label} value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} {...more} />
    ),
    number = (k, label, more = {}) => (
      <Field
        label={label}
        type="number"
        inputMode="decimal"
        value={v[k]}
        onChange={e => setV({ ...v, [k]: Number(e.target.value) })}
        {...more}
      />
    ),
    changed = Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== s[k]));
  useEffect(() => {
    if (open) setV(start());
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Edit ${s.name}`}
      tall
      wide
      foot={
        <Button wide busy={save.busy} disabled={!Object.keys(changed).length} onClick={() => set(changed)}>
          Save
        </Button>
      }
    >
      <div className="form">
        {text("name", "Restaurant name", { maxLength: 60 })}
        <div className="two">
          {text("owner", "Owner")}
          {text("phone", "Mobile they sign in with", { type: "tel", inputMode: "numeric" })}
        </div>
        <div className="two">
          {text("area", "Area")}
          {text("fssai", "FSSAI number", { inputMode: "numeric" })}
        </div>
        {text("address", "Address")}
        {text("legalName", "Registered business name")}
        <div className="two">
          {number("commission", "Commission, %", { min: 0, max: 40, step: 0.5 })}
          {number("prep", "Usual cooking time, minutes", { min: 5, max: 90 })}
        </div>
        <div className="two">
          <RupeeField
            label="Smallest order"
            value={v.minOrder}
            onChange={minOrder => setV({ ...v, minOrder })}
          />
          {number("radiusKm", "Delivers up to, km", { min: 1, step: 0.5 })}
        </div>
        <Switch
          on={v.autoAccept}
          onChange={autoAccept => setV({ ...v, autoAccept })}
          label="Accept orders by themselves"
        />
      </div>
    </Sheet>
  );
}
