import { useEffect, useState } from "react";
import {
  Bell,
  Bike,
  Building2,
  Check,
  CircleDashed,
  CreditCard,
  Gift,
  KeyRound,
  LogOut,
  MapPin,
  ReceiptText,
  Rocket,
  ShieldCheck,
  Store
} from "lucide-react";
import { api } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { pushState, turnOnPush } from "../shared/device.js";
import { signOut } from "../shared/partner.jsx";
import { useRouter } from "../shared/router.jsx";
import {
  Button,
  Empty,
  Field,
  Row,
  RupeeField,
  Seek,
  Sheet,
  Strip,
  Switch,
  Tag,
  useSay
} from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import { useSaver } from "./parts.jsx";
// How the platform works. Everyone sees their own sign-in here; the rest is for whoever may change it.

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
    "Checking riders",
    "Papers, safety test and a daily photo",
    [
      [
        "verify.papers",
        "Papers have to be approved",
        "switch",
        "Photo, identity, licence, RC and insurance. A paper that runs out stops them until it's renewed."
      ],
      ["verify.safety", "Safety test", "switch", "Five questions about helmets, phones, PINs and SOS"],
      [
        "verify.selfie",
        "A photo before each day's work",
        "switch",
        "With a pose that changes daily, so nobody can ride on someone else's account"
      ],
      [
        "verify.grace",
        "Days for riders approved earlier",
        "number",
        "How long they can keep riding before their papers are in"
      ]
    ]
  ],
  [
    "Restaurants",
    "Commission and how fast they answer",
    [
      ["resto.commission", "Usual commission, %", "number", "Each restaurant can have its own on its page"],
      ["resto.acceptMin", "Minutes to answer an order", "number"],
      [
        "resto.seePhone",
        "Restaurants can call the customer",
        "switch",
        "Shows the customer's number on live orders only. Off keeps numbers private."
      ]
    ]
  ],
  [
    "Riders",
    "Pay, bonuses and offers",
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
    "What customers pay",
    "Delivery, small orders and the rain fee",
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
    "Payment and tax",
    "Cash, online payment and GST",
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
    "Where you deliver",
    "Your town, how far you go and how fast",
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
    "Membership and invites",
    "Agamani Plus, and credit for bringing friends",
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
  ],
  [
    "Signing in",
    "Codes for customers by email",
    [
      [
        "signin.code",
        "Customers confirm their email with a code",
        "switch",
        "Needs SMTP_USER and SMTP_PASS in Vercel. While it's off, customers sign in with just their email address."
      ]
    ]
  ]
];
const ICONS = [Building2, ShieldCheck, Store, Bike, ReceiptText, CreditCard, MapPin, Gift, KeyRound]; // one for each group above
const spot = title => `set-${title.toLowerCase().replaceAll(" ", "-")}`; // where a group is on the page
const pick = (o, path) => path.split(".").reduce((x, k) => x[k], o),
  put = (o, path, v) => {
    const [a, b] = path.split(".");
    return b ? { ...o, [a]: { ...o[a], [b]: v } } : { ...o, [a]: v };
  };

export function SettingsPage() {
  const { may } = useAdmin();
  return (
    <>
      <Me />
      {may("settings") && (
        <>
          <GoLive />
          <All />
        </>
      )}
    </>
  );
}
/** Whoever is signed in: this phone, their password, signing out. */
function Me() {
  const { boot, me } = useAdmin(),
    [push, setPush] = useState(pushState()),
    [open, setOpen] = useState(false),
    [v, setV] = useState({ old: "", password: "" }),
    say = useSay();
  const notify = async () => {
      try {
        await turnOnPush("/admin", boot.push);
        setPush("on");
        say.toast("Notifications are on");
      } catch (e) {
        say.fail(e);
      }
    },
    save = useAction(async () => {
      await api.post("/admin/my-password", v);
      setV({ old: "", password: "" });
      setOpen(false);
      say.toast("Password changed");
    });
  return (
    <section className="block">
      <h2>{me.name}</h2>
      {push !== "none" && (
        <Row
          icon={Bell}
          title="Notifications on this device"
          text={
            push === "on"
              ? "Problems, applications and SOS calls"
              : push === "blocked"
                ? "Blocked in your browser settings"
                : "Hear about problems, applications and SOS calls"
          }
          onClick={push === "off" ? notify : undefined}
          end={push === "on" ? <Tag tone="good">On</Tag> : undefined}
        />
      )}
      {!me.owner && <Row icon={KeyRound} title="Change password" onClick={() => setOpen(true)} />}
      <Row icon={LogOut} title="Sign out" onClick={() => signOut("admin")} />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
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
    </section>
  );
}
function All() {
  const { boot, setBoot, refresh } = useAdmin(),
    [s, setS] = useState(boot.settings),
    [q, setQ] = useState(""),
    words = q.trim().toLowerCase(),
    dirty = JSON.stringify(s) !== JSON.stringify(boot.settings),
    save = useSaver(r => {
      setBoot(b => ({ ...b, ...r }));
      refresh();
    });
  useEffect(() => setS(boot.settings), [boot.settings]);
  const send = next => save.run(() => api.post("/admin/settings", next), "Settings saved");
  const groups = GROUPS.map(([title, text, list], i) => ({
    title,
    text,
    Icon: ICONS[i],
    shown: list.filter(([, label, , note]) => `${title} ${label} ${note || ""}`.toLowerCase().includes(words))
  })).filter(g => g.shown.length);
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
    <>
      <section className="block">
        <Switch
          on={s.open.ordering}
          onChange={v => send(put(s, "open.ordering", v))}
          label="Taking orders"
          note="Turn off to pause every restaurant at once"
        />
        {!s.open.ordering && (
          <Field
            label="Message for customers"
            value={s.open.note}
            onChange={e => setS(put(s, "open.note", e.target.value))}
            placeholder="Back tomorrow at 11 am"
          />
        )}
      </section>
      <Seek value={q} onChange={setQ} placeholder="Find a setting" />
      <section className="block folds">
        {groups.map(({ title, text, Icon, shown }) => (
          <details key={title + (words ? "q" : "")} id={spot(title)} className="fold" open={!!words}>
            <summary>
              <span className="row-icon">
                <Icon size={20} aria-hidden />
              </span>
              <h2>{title}</h2>
              <small>{text}</small>
            </summary>
            <div className="setting-grid">{shown.map(field)}</div>
          </details>
        ))}
        {!groups.length && <Empty title="No setting matches" text="Try one word, like rain or commission." />}
      </section>
      {dirty && (
        <div className="save-bar">
          <span>Not saved yet</span>
          <Button kind="line" size="small" onClick={() => setS(boot.settings)}>
            Undo
          </Button>
          <Button size="small" busy={save.busy} onClick={() => send(s)}>
            Save
          </Button>
        </div>
      )}
    </>
  );
}
/** Where a step is done in this panel: a group of settings, or a page. The others need a key in Vercel, as their text says. */
const FIX = {
  fssai: "Your business",
  support: "Your business",
  legal: "Your business",
  gst: "Your business",
  shops: "/restaurants?add=1",
  riders: "/riders?add=1"
};
function GoLive() {
  const { boot, setBoot, may } = useAdmin(),
    { go: visit } = useRouter(),
    [open, setOpen] = useState(false),
    [sure, setSure] = useState(""),
    say = useSay(),
    live = !boot.settings.preview,
    must = boot.setup.filter(x => x.must),
    done = must.filter(x => x.done).length,
    ready = done === must.length,
    todo = boot.setup.filter(x => !x.done).sort((a, b) => b.must - a.must);
  const fix = to => {
    if (to[0] === "/") return visit(to);
    const group = document.getElementById(spot(to));
    group.open = true;
    group.scrollIntoView({ block: "start" });
  };
  const go = useAction(async () => {
    try {
      setBoot(await api.post("/admin/live", { on: true, sure }));
      setOpen(false);
      say.toast("Agamani is live");
    } catch (e) {
      say.fail(e);
    }
  });
  if (!boot.setup.length || (live && ready)) return null;
  return (
    <section className="block go-live">
      <header>
        <span className="row-icon">
          <Rocket size={20} aria-hidden />
        </span>
        <h2>{live ? "Setup" : "Get ready to go live"}</h2>
        <b>
          {done} of {must.length}
        </b>
        <p className="muted">
          {live
            ? "You're live. A few things still need attention."
            : "Customers see sample restaurants until you finish this."}
        </p>
      </header>
      <div className="meter" aria-hidden>
        <i style={{ width: `${(done / must.length) * 100}%` }} />
      </div>
      <ul>
        {todo.map(x => (
          <li key={x.id}>
            <CircleDashed size={20} aria-hidden />
            <span>
              <b>
                {x.text} {!x.must && <Tag>Optional</Tag>}
              </b>
              <small>{x.help}</small>
            </span>
            {FIX[x.id] && (
              <Button size="small" kind="line" onClick={() => fix(FIX[x.id])}>
                {FIX[x.id][0] === "/" ? "Add" : "Fill in"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <p className="done">
        {boot.setup
          .filter(x => x.done)
          .map(x => (
            <span key={x.id}>
              <Check size={17} aria-hidden /> {x.text}
            </span>
          ))}
      </p>
      {!live &&
        (may("team") ? (
          <Button wide disabled={!ready} onClick={() => setOpen(true)}>
            Go live
          </Button>
        ) : (
          <Strip>Only the owner can switch to live.</Strip>
        ))}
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
          className="pad-top"
          label="Type GO LIVE to confirm"
          value={sure}
          onChange={e => setSure(e.target.value.toUpperCase())}
          autoCapitalize="characters"
        />
      </Sheet>
    </section>
  );
}
