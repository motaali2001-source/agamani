import { useEffect, useState } from "react";
import { Check, CircleDashed, Plus, Rocket, Trash2 } from "lucide-react";
import { day, when } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { pushState, turnOnPush } from "../shared/device.js";
import { Talk, signOut } from "../shared/partner.jsx";
import {
  Bones,
  Button,
  Chip,
  Empty,
  Field,
  IconButton,
  Rating,
  Row,
  RupeeField,
  Sheet,
  Switch,
  useSay
} from "../shared/ui.jsx";
import { OfferForm, newOffer, offerForEdit } from "../restaurant/offers.jsx";
import { useAdmin } from "./store.jsx";

/* Each setting: [path, label, kind, note]. kind is money, number, text, phone or switch. */
const GROUPS = [
  [
    "Your business",
    "Printed on bills and policies",
    [
      ["brand.legalName", "Legal name", "text"],
      ["brand.address", "Registered address", "text"],
      ["brand.supportPhone", "Support phone", "phone"],
      ["brand.supportWhatsapp", "WhatsApp for customers", "phone"],
      ["brand.supportEmail", "Support email", "text"],
      ["brand.fssai", "Your FSSAI licence", "text", "The platform's own licence, not a restaurant's"],
      [
        "brand.gstin",
        "Your GSTIN",
        "text",
        "GST is charged on every bill once this is filled in. Check with your CA first."
      ]
    ]
  ],
  [
    "Signing in",
    "",
    [
      [
        "signin.code",
        "Customers confirm their email with a code",
        "switch",
        "Needs SMTP_USER and SMTP_PASS in Vercel. While it's off, customers sign in with just their email address."
      ]
    ]
  ],
  [
    "Where you deliver",
    "",
    [
      ["city.name", "Town", "text"],
      ["city.lat", "Centre, latitude", "number"],
      ["city.lng", "Centre, longitude", "number"],
      ["city.radiusKm", "Radius, km", "number"],
      ["fees.maxKm", "Longest delivery, km", "number"],
      ["speed", "Riders' average speed, km/h", "number", "Used to work out arrival times"]
    ]
  ],
  [
    "What customers pay",
    "",
    [
      ["fees.base", "Delivery fee", "money"],
      ["fees.baseKm", "Covers the first, km", "number"],
      ["fees.perKm", "Each km after that", "money"],
      ["fees.platform", "Platform fee", "money"],
      ["fees.smallBelow", "Small order is below", "money"],
      ["fees.small", "Small order fee", "money"],
      ["surge.on", "Rain or rush fee", "switch", "Turn it on when riders are short. All of it goes to them."],
      ["surge.amount", "Extra per order", "money"],
      ["surge.label", "Shown as", "text"]
    ]
  ],
  [
    "Paying",
    "",
    [
      ["online.on", "Online payment", "switch"],
      ["cod.on", "Cash on delivery", "switch"],
      ["cod.max", "Largest cash order", "money"],
      ["gst.food", "GST on food, %", "number"],
      ["gst.delivery", "GST on delivery, %", "number"],
      ["gst.platform", "GST on platform fees, %", "number"]
    ]
  ],
  [
    "Riders",
    "",
    [
      ["rider.base", "Pay per trip", "money"],
      ["rider.baseKm", "Covers the first, km", "number"],
      ["rider.perKm", "Each km after that", "money"],
      ["rider.waitFree", "Free waiting, minutes", "number"],
      ["rider.waitPer", "Each minute after that", "money"],
      ["rider.cashLimit", "Most cash a rider can hold", "money"],
      ["rider.target1", "First daily target, trips", "number"],
      ["rider.bonus1", "Bonus for it", "money"],
      ["rider.target2", "Second target, trips", "number"],
      ["rider.bonus2", "Total bonus for it", "money"],
      ["dispatch.offerSec", "Seconds to answer an offer", "number"],
      ["dispatch.near", "Look for riders within, km", "number"],
      ["dispatch.wide", "Then within, km", "number"],
      ["dispatch.far", "Finally within, km", "number"]
    ]
  ],
  [
    "Restaurants",
    "",
    [
      [
        "resto.commission",
        "Usual commission, %",
        "number",
        "You can set a different one for each restaurant"
      ],
      ["resto.acceptMin", "Minutes to answer an order", "number"]
    ]
  ],
  [
    "Membership and invites",
    "",
    [
      ["plus.on", "Agamani Plus", "switch"],
      ["plus.price", "Price", "money"],
      ["plus.days", "Lasts, days", "number"],
      ["plus.freeAbove", "Free delivery above", "money"],
      ["plus.maxKm", "Up to, km", "number"],
      ["refer.on", "Invite a friend", "switch"],
      ["refer.give", "Friend gets", "money"],
      ["refer.get", "Inviter gets", "money"],
      ["refer.min", "After a first order of", "money"]
    ]
  ]
];
const pick = (o, path) => path.split(".").reduce((x, k) => x[k], o),
  put = (o, path, v) => {
    const [a, b] = path.split(".");
    return b ? { ...o, [a]: { ...o[a], [b]: v } } : { ...o, [a]: v };
  };

export function SettingsPage() {
  const { boot, setBoot, refresh } = useAdmin(),
    say = useSay(),
    [s, setS] = useState(boot.settings),
    [push, setPush] = useState(pushState()),
    dirty = JSON.stringify(s) !== JSON.stringify(boot.settings);
  useEffect(() => setS(boot.settings), [boot.settings]);
  const save = useAction(async next => {
    try {
      const r = await api.post("/admin/settings", next || s);
      setBoot(b => ({ ...b, ...r }));
      say.toast("Settings saved");
    } catch (e) {
      say.fail(e);
    }
  });
  const field = ([path, label, kind, note]) => {
    const v = pick(s, path),
      set = x => setS(o => put(o, path, x));
    if (kind === "switch") return <Switch key={path} on={v} onChange={set} label={label} note={note} />;
    if (kind === "money") return <RupeeField key={path} label={label} value={v} onChange={set} note={note} />;
    return (
      <Field
        key={path}
        label={label}
        note={note}
        type={kind === "number" ? "number" : kind === "phone" ? "tel" : "text"}
        step="any"
        inputMode={kind === "number" ? "decimal" : undefined}
        value={v}
        onChange={e =>
          set(kind === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)
        }
      />
    );
  };
  return (
    <div className="page-in settings">
      <GoLive />
      <section className="card">
        <Switch
          on={s.open.ordering}
          onChange={v => save.run(put(s, "open.ordering", v))}
          label="Taking orders"
          note="Turn off to pause the whole platform"
        />
        {!s.open.ordering && (
          <Field
            label="Message for customers"
            value={s.open.note}
            onChange={e => setS(put(s, "open.note", e.target.value))}
            placeholder="Back tomorrow at 11 am"
          />
        )}
        {push === "off" && (
          <Row
            title="Notify this phone"
            text="Problems, applications and SOS calls"
            onClick={async () => {
              try {
                await turnOnPush("/admin", boot.push);
                setPush("on");
                say.toast("Notifications are on");
              } catch (e) {
                say.fail(e);
              }
            }}
          />
        )}
      </section>
      {GROUPS.map(([title, text, list]) => (
        <details key={title} className="card">
          <summary>
            <h2>{title}</h2>
            {text && <small>{text}</small>}
          </summary>
          <div className="setting-grid">{list.map(field)}</div>
        </details>
      ))}
      <History />
      <Button kind="quiet" onClick={() => signOut("admin")}>
        Sign out
      </Button>
      {dirty && (
        <div className="save-bar">
          <span>Not saved yet</span>
          <Button kind="quiet" size="small" onClick={() => setS(boot.settings)}>
            Undo
          </Button>
          <Button size="small" busy={save.busy} onClick={() => save.run().then(refresh)}>
            Save changes
          </Button>
        </div>
      )}
    </div>
  );
}
function GoLive() {
  const { boot, setBoot } = useAdmin(),
    [open, setOpen] = useState(false),
    [sure, setSure] = useState(""),
    say = useSay(),
    live = !boot.settings.preview,
    ready = boot.setup.filter(x => x.must).every(x => x.done);
  const go = useAction(async () => {
    try {
      setBoot(await api.post("/admin/live", { on: true, sure }));
      setOpen(false);
      say.toast("Agamani is live");
    } catch (e) {
      say.fail(e);
    }
  });
  if (live && ready) return null;
  return (
    <section className="card go-live">
      <h2>
        <Rocket size={22} aria-hidden />
        {live ? "Setup" : "Get ready to go live"}
      </h2>
      <p className="muted">
        {live
          ? "You're live. A few things still need attention."
          : "Customers see sample restaurants until you finish this."}
      </p>
      <ul>
        {boot.setup.map(x => (
          <li key={x.id} className={x.done ? "done" : ""}>
            {x.done ? <Check size={19} aria-hidden /> : <CircleDashed size={19} aria-hidden />}
            <span>
              <b>
                {x.text}
                {!x.must && <small> optional</small>}
              </b>
              {!x.done && <small>{x.help}</small>}
            </span>
          </li>
        ))}
      </ul>
      {!live && (
        <Button wide disabled={!ready} onClick={() => setOpen(true)}>
          Go live
        </Button>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Go live?"
        foot={
          <Button wide busy={go.busy} disabled={sure !== "GO LIVE"} onClick={go.run}>
            Go live
          </Button>
        }
      >
        <p className="muted">
          The sample restaurants and every test order are deleted for good. Real restaurants, riders and
          customers stay.
        </p>
        <Field
          label="Type GO LIVE to confirm"
          value={sure}
          onChange={e => setSure(e.target.value.toUpperCase())}
          autoCapitalize="characters"
        />
      </Sheet>
    </section>
  );
}
function History() {
  const [open, setOpen] = useState(false),
    { data } = useLoad(open ? "admin-audit" : null, () => api.get("/admin/audit"));
  return (
    <details className="card" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>
        <h2>Who changed what</h2>
      </summary>
      {!data ? (
        <Bones kind="line" count={3} />
      ) : !data.rows.length ? (
        <p className="muted pad-top">Nothing yet. Every important change is listed here with its time.</p>
      ) : (
        <ol className="log pad-top">
          {data.rows.map(r => (
            <li key={r.id}>
              <time>{when(r.created, Date.now())}</time>
              <span>
                {r.what}
                <small>
                  {r.who}
                  {r.ref && `, ${r.ref}`}
                </small>
              </span>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}

export function OffersPage() {
  const { data, put: keep } = useLoad("admin-offers", () => api.get("/admin/offers")),
    [v, setV] = useState(null),
    say = useSay();
  const save = useAction(async o => {
      try {
        keep(await api.post("/admin/offers", o));
        setV(null);
        say.toast("Offer saved");
      } catch (e) {
        say.fail(e);
      }
    }),
    drop = async o => {
      if (
        await say.confirm({
          title: `Delete ${o.code}?`,
          text: "People who used it keep their discount.",
          yes: "Delete",
          danger: true
        })
      )
        try {
          keep(await api.del(`/admin/offers/${o.code}`));
        } catch (e) {
          say.fail(e);
        }
    };
  return (
    <div className="page-in">
      <div className="tools">
        <p className="muted grow">Agamani pays for these. Restaurants make their own in their app.</p>
        <Button size="small" icon={Plus} onClick={() => setV(newOffer())}>
          New offer
        </Button>
      </div>
      <section className="card">
        {!data ? (
          <Bones kind="line" />
        ) : data.offers.length ? (
          data.offers.map(o => (
            <div key={o.code} className="pay-row">
              <button type="button" className="grow" disabled={!!o.rid} onClick={() => setV(offerForEdit(o))}>
                <b>{o.code}</b>
                <small>
                  {o.text}, used {o.used} times{o.rid && ", by a restaurant"}
                  {o.sample && ", sample"}
                </small>
              </button>
              {!o.rid && (
                <input
                  type="checkbox"
                  role="switch"
                  className="switch"
                  aria-label={`${o.code} running`}
                  checked={o.on}
                  onChange={e => save.run({ ...offerForEdit(o), on: e.target.checked })}
                />
              )}
              <IconButton icon={Trash2} size={18} label={`Delete ${o.code}`} onClick={() => drop(o)} />
            </div>
          ))
        ) : (
          <Empty title="No offers yet" text="A first-order offer is a good start." />
        )}
      </section>
      <Sheet
        open={!!v}
        onClose={() => setV(null)}
        title={v?.saved ? v.code : "New offer"}
        tall
        foot={
          <Button wide busy={save.busy} disabled={(v?.code || "").length < 4} onClick={() => save.run(v)}>
            Save offer
          </Button>
        }
      >
        {v && (
          <>
            <OfferForm value={v} onChange={setV} />
            <div className="form pad-top">
              <Switch
                on={!!v.online}
                onChange={online => setV({ ...v, online })}
                label="Only when paying online"
              />
              <Switch
                on={!!v.hidden}
                onChange={hidden => setV({ ...v, hidden })}
                label="Hidden"
                note="Works only for people who have the code"
              />
              <Field
                label="Total uses"
                type="number"
                inputMode="numeric"
                min={0}
                value={v.limit}
                onChange={e => setV({ ...v, limit: Number(e.target.value) })}
                note="0 for no limit"
              />
            </div>
          </>
        )}
      </Sheet>
    </div>
  );
}
const FROM = { user: "Customer", resto: "Restaurant", rider: "Rider" };
export function HelpPage() {
  const [all, setAll] = useState(false),
    ask = `/admin/tickets${all ? "?all=1" : ""}`,
    { data, put: keep } = useLoad(ask, () => api.get(ask)),
    [open, setOpen] = useState(null),
    [text, setText] = useState(""),
    say = useSay(),
    { openOrder } = useAdmin();
  const send = useAction(async close => {
    try {
      const r = await api.post(`/admin/tickets/${open.id}`, { text, close });
      keep(r);
      setText("");
      setOpen(close ? null : { ...open, talk: [...open.talk, { by: "us", text, at: Date.now() }] });
      say.toast(close ? "Closed" : "Reply sent");
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <div className="page-in">
      <div className="wrap">
        <Chip on={!all} onClick={() => setAll(false)}>
          Open
        </Chip>
        <Chip on={all} onClick={() => setAll(true)}>
          All
        </Chip>
      </div>
      <section className="card">
        {!data ? (
          <Bones kind="line" />
        ) : data.tickets.length ? (
          data.tickets.map(t => (
            <Row
              key={t.id}
              title={`${t.topic}${t.name ? `, ${t.name}` : ""}`}
              text={t.talk.at(-1)?.text}
              end={`${FROM[t.kind]}, ${when(t.updated, Date.now())}`}
              onClick={() => setOpen(t)}
            />
          ))
        ) : (
          <Empty
            title="Nobody is waiting"
            text="Messages from customers, restaurants and riders land here."
          />
        )}
      </section>
      <Sheet
        open={!!open}
        onClose={() => setOpen(null)}
        title={open?.topic}
        tall
        foot={
          <div className="form">
            <textarea
              className="plain-input"
              rows={2}
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder="Write a reply"
              aria-label="Reply"
            />
            <div className="pair">
              <Button kind="quiet" onClick={() => send.run(true)}>
                {text.trim() ? "Send and close" : "Close"}
              </Button>
              <Button busy={send.busy} disabled={!text.trim()} onClick={() => send.run(false)}>
                Send
              </Button>
            </div>
          </div>
        }
      >
        {open && (
          <>
            {open.oid && (
              <Button
                kind="quiet"
                size="small"
                onClick={() => {
                  setOpen(null);
                  openOrder(open.oid);
                }}
              >
                Open order {open.code}
              </Button>
            )}
            <div className="pad-top">
              <Talk list={open.talk} mine="us" />
            </div>
          </>
        )}
      </Sheet>
    </div>
  );
}
export function ReviewsPage() {
  const { data, put: keep } = useLoad("admin-reviews", () => api.get("/admin/reviews")),
    say = useSay(),
    { openOrder } = useAdmin();
  return (
    <div className="page-in">
      <section className="card">
        {!data ? (
          <Bones kind="line" />
        ) : data.reviews.length ? (
          data.reviews.map(r => (
            <article key={r.id} className="review">
              <header>
                <Rating value={r.food} />
                <b>{r.rest}</b>
                <small>
                  {r.name}, {day(r.at)}
                </small>
              </header>
              {r.body && <p>{r.body}</p>}
              {r.reply && <p className="muted">Reply: {r.reply}</p>}
              <div className="acts">
                <Button kind="text" size="small" onClick={() => openOrder(r.oid)}>
                  Order {r.code}
                </Button>
                <Button
                  kind="text"
                  size="small"
                  onClick={async () => {
                    try {
                      keep(await api.post(`/admin/reviews/${r.id}`, { hidden: !r.hidden }));
                    } catch (e) {
                      say.fail(e);
                    }
                  }}
                >
                  {r.hidden ? "Show again" : "Hide"}
                </Button>
              </div>
            </article>
          ))
        ) : (
          <Empty title="No reviews yet" />
        )}
      </section>
    </div>
  );
}
