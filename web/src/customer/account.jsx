import { useEffect, useState } from "react";
import {
  BadgePercent,
  Bell,
  Crown,
  Gift,
  Heart,
  HelpCircle,
  LogOut,
  MapPin,
  Minus,
  Package,
  Phone,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  UserPen,
  Wallet,
  Wand2
} from "lucide-react";
import { day, inr, when } from "../../../lib/core/util.js";
import { LIVE } from "../../../lib/core/flow.js";
import { api, query } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { payWith, pushEndpoint, pushState, share, turnOnPush } from "../shared/device.js";
import { Link, useRouter } from "../shared/router.jsx";
import {
  Bones,
  Button,
  Chip,
  Diet,
  Empty,
  Failed,
  Field,
  Flower,
  Photo,
  Progress,
  Rating,
  Row,
  Segmented,
  Sheet,
  TopBar,
  cx,
  useSay
} from "../shared/ui.jsx";
import { PhotoClip } from "../shared/photo.jsx";
import { TicketSheet } from "../shared/partner.jsx";
import { PlaceCard } from "./cards.jsx";
import { useStore } from "./store.jsx";

/** Screens that need an account show this until someone signs in. */
function Members({ title, children }) {
  const { user, needUser } = useStore(),
    { back } = useRouter();
  return (
    <main className="page">
      <TopBar title={title} onBack={() => back()} />
      {user?.name ? (
        children
      ) : (
        <Empty title="Sign in to see this" text="It takes a few seconds and a one-time code.">
          <Button onClick={needUser}>Sign in</Button>
        </Empty>
      )}
    </main>
  );
}

export function OrdersPage() {
  const { user } = useStore(),
    { data, error, refresh, put } = useLoad(user ? "orders" : null, () => api.get("/orders"));
  const more = useAction(async () => {
    const r = await api.get(`/orders?before=${data.more}`);
    put(d => ({ orders: [...d.orders, ...r.orders], more: r.more }));
  });
  return (
    <Members title="Your orders">
      <div className="pad">
        {error && !data ? (
          <Failed error={error} retry={refresh} />
        ) : !data ? (
          <Bones kind="line" count={5} />
        ) : !data.orders.length ? (
          <Empty icon={Package} title="No orders yet" text="Your first one will show up here.">
            <Link to="/" className="btn btn-main">
              Find something good
            </Link>
          </Empty>
        ) : (
          data.orders.map(o => (
            <Link
              key={o.id}
              to={`/order/${o.id}`}
              className={cx("order-card", LIVE.includes(o.status) && "live")}
            >
              <Photo src={o.rest.photo} />
              <span>
                <b>{o.rest.name}</b>
                <small>{o.lines.map(l => `${l.qty} x ${l.name}`).join(", ")}</small>
                <small>{when(o.created, Date.now())}</small>
              </span>
              <span className="order-end-col">
                <strong>{inr(o.total)}</strong>
                {LIVE.includes(o.status) ? (
                  <Progress petals={o.petals} />
                ) : (
                  <em className={o.status}>{o.status === "delivered" ? "Delivered" : o.text}</em>
                )}
                {o.review ? <Rating value={o.review.food} /> : null}
              </span>
            </Link>
          ))
        )}
        {data?.more > 0 && (
          <Button kind="quiet" wide busy={more.busy} onClick={more.run}>
            Show older orders
          </Button>
        )}
      </div>
    </Members>
  );
}

export function AccountPage() {
  const { boot, user, needUser, refresh, settings, openPlaces } = useStore(),
    { go, back } = useRouter(),
    say = useSay(),
    [edit, setEdit] = useState(false),
    [push, setPush] = useState(pushState());
  const out = async () => {
    if (!(await say.confirm({ title: "Sign out?", text: "Your cart stays on this phone.", yes: "Sign out" })))
      return;
    await api.post("/auth/out", { kind: "user", push: await pushEndpoint() }).catch(() => {});
    localStorage.removeItem("ag-push");
    localStorage.removeItem("ag-spot");
    await refresh();
    go("/");
  };
  const remove = async () => {
    if (
      !(await say.confirm({
        title: "Delete your account?",
        text: "Your name, number, addresses, credit and membership are erased for good. Bills are kept without your details, as tax law asks.",
        yes: "Delete for good",
        danger: true
      }))
    )
      return;
    try {
      await api.del("/me");
      localStorage.clear();
      say.toast("Your account is deleted");
      await refresh();
      go("/");
    } catch (e) {
      say.fail(e);
    }
  };
  const notify = async () => {
    try {
      await turnOnPush("", boot.push);
      setPush("on");
      say.toast("Notifications are on");
    } catch (e) {
      say.fail(e);
    }
  };
  return (
    <main className="page account">
      <TopBar title="Account" onBack={() => back()} />
      {user?.name ? (
        <section className="me-card">
          <span className="me-face">{user.name[0].toUpperCase()}</span>
          <span>
            <h2>{user.name}</h2>
            <small>
              {user.phone && `+91 ${user.phone}`}
              {user.email && (
                <>
                  <br />
                  {user.email}
                </>
              )}
            </small>
          </span>
          <Button kind="quiet" size="small" icon={UserPen} onClick={() => setEdit(true)}>
            Edit
          </Button>
        </section>
      ) : (
        <section className="me-card out">
          <Flower size={48} />
          <span>
            <h2>Sign in</h2>
            <small>Track orders, save addresses, collect credit</small>
          </span>
          <Button size="small" onClick={needUser}>
            Sign in
          </Button>
        </section>
      )}
      {settings.plus.on && (
        <Link to="/plus" className="plus-card">
          <Crown size={26} aria-hidden />
          <span>
            <b>Agamani Plus</b>
            <small>
              {user?.plusUntil
                ? `Active until ${day(user.plusUntil)}`
                : `Free delivery above ${inr(settings.plus.freeAbove)}, from ${inr(settings.plus.price)}`}
            </small>
          </span>
        </Link>
      )}
      <div className="pad list">
        <Row icon={Package} title="Your orders" onClick={() => go("/orders")} />
        <Row icon={Heart} title="Favourite kitchens" onClick={() => go("/favourites")} />
        <Row
          icon={MapPin}
          title="Addresses"
          text={boot.addresses.length ? `${boot.addresses.length} saved` : ""}
          onClick={openPlaces}
        />
        <Row
          icon={Wallet}
          title="Credit and invites"
          text={
            user?.credit
              ? `${inr(user.credit)} to spend`
              : settings.refer.on
                ? `Give ${inr(settings.refer.give)}, get ${inr(settings.refer.get)}`
                : ""
          }
          onClick={() => go("/wallet")}
        />
        <Row icon={BadgePercent} title="Offers" onClick={() => go("/offers")} />
        <Row icon={Wand2} title="Decide for me" onClick={() => go("/decide")} />
        <Row icon={HelpCircle} title="Help" onClick={() => go("/help")} />
        {push !== "none" && (
          <Row
            icon={Bell}
            title="Notifications"
            text={
              push === "on"
                ? "On"
                : push === "blocked"
                  ? "Blocked in your browser settings"
                  : "Know when food is at the door"
            }
            onClick={push === "off" ? notify : undefined}
            end={push === "on" ? "On" : undefined}
          />
        )}
        {user && (
          <>
            <Row icon={LogOut} title="Sign out" onClick={out} />
            <Row icon={Trash2} title="Delete account" danger onClick={remove} />
          </>
        )}
      </div>
      {user && <EditMe open={edit} onClose={() => setEdit(false)} />}
    </main>
  );
}
function EditMe({ open, onClose }) {
  const { user, refresh } = useStore(),
    [v, setV] = useState({ name: "", phone: "" }),
    say = useSay();
  useEffect(() => {
    if (open) setV({ name: user.name, phone: user.phone });
  }, [open]);
  const save = useAction(async () => {
    await api.post("/me", v);
    await refresh();
    onClose();
    say.toast("Saved");
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Your details"
      foot={
        <Button wide busy={save.busy} onClick={save.run}>
          Save
        </Button>
      }
    >
      <div className="form">
        <Field
          label="Name"
          value={v.name}
          onChange={e => setV({ ...v, name: e.target.value })}
          maxLength={60}
          autoComplete="name"
        />
        <Field
          label="Mobile number"
          type="tel"
          inputMode="numeric"
          value={v.phone}
          onChange={e => setV({ ...v, phone: e.target.value })}
          error={save.error?.message}
          note="Riders call this number"
        />
        {user.email && <p className="muted">Signed in with {user.email}</p>}
      </div>
    </Sheet>
  );
}

export function FavouritesPage() {
  const { user, spot, favs } = useStore(),
    { data } = useLoad(user ? `favs${favs.length}` : null, () =>
      api.get(`/favs${query({ lat: spot.lat, lng: spot.lng })}`)
    );
  return (
    <Members title="Favourite kitchens">
      <div className="pad">
        {!data ? (
          <Bones count={2} />
        ) : data.cards.length ? (
          <div className="places">
            {data.cards.map(c => (
              <PlaceCard key={c.id} card={c} />
            ))}
          </div>
        ) : (
          <Empty icon={Heart} title="No favourites yet" text="Tap the heart on a kitchen to keep it here." />
        )}
      </div>
    </Members>
  );
}
const KIND = {
  spent: "Used on an order",
  returned: "Returned from a cancelled order",
  welcome: "Welcome credit",
  referral: "Friend's first order",
  refund: "Refund",
  gift: "From Agamani"
};
export function WalletPage() {
  const { user } = useStore(),
    say = useSay(),
    { data } = useLoad(user ? "wallet" : null, () => api.get("/wallet"));
  const invite = async () => {
    const r = await share({
      title: "Agamani",
      text: `Use my link for ${inr(data.give)} off your first order on Agamani.`,
      url: `${location.origin}/?ref=${data.code}`
    }).catch(() => "");
    if (r === "copied") say.toast("Invite link copied");
  };
  return (
    <Members title="Credit and invites">
      {!data ? (
        <div className="pad">
          <Bones kind="line" />
        </div>
      ) : (
        <div className="pad">
          <section className="wallet">
            <small>Your credit</small>
            <strong>{inr(data.credit)}</strong>
            <p>Used automatically on your next order. You can switch it off in the cart.</p>
          </section>
          {data.on && (
            <section className="invite">
              <Gift size={28} aria-hidden />
              <h2>
                Give {inr(data.give)}, get {inr(data.get)}
              </h2>
              <p>
                Your friend gets credit when they join. You get yours when their first order of{" "}
                {inr(data.min)} or more arrives.
              </p>
              <Button icon={Send} onClick={invite}>
                Send your link
              </Button>
              <small>
                {data.invited
                  ? `${data.invited} friend${data.invited > 1 ? "s have" : " has"} joined with code ${data.code}`
                  : `Your code is ${data.code}`}
              </small>
            </section>
          )}
          {data.rows.length > 0 && (
            <>
              <h3 className="sub">History</h3>
              {data.rows.map(r => (
                <div key={r.id} className="money-row">
                  <span>
                    <b>{KIND[r.kind] || r.kind}</b>
                    <small>{[r.note, r.code].filter(Boolean).join(", ") || day(r.at)}</small>
                  </span>
                  <strong className={r.amount > 0 ? "good" : ""}>
                    {r.amount > 0 ? "+" : ""}
                    {inr(r.amount)}
                  </strong>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </Members>
  );
}
export function OffersPage() {
  const { spot } = useStore(),
    { back, go } = useRouter(),
    ask = `/home${query({ lat: spot.lat.toFixed(4), lng: spot.lng.toFixed(4) })}`,
    { data } = useLoad(`home${ask}offers`, () => api.get(ask)),
    mine = data?.cards.filter(c => c.offer) || [];
  return (
    <main className="page">
      <TopBar title="Offers" onBack={() => back()} />
      <div className="pad">
        {!data ? (
          <Bones kind="line" />
        ) : (
          <>
            {data.offers.map(o => (
              <article key={o.code} className="ticket big">
                <b>{o.text}</b>
                <span>{o.title}</span>
                <code>{o.code}</code>
                {o.ends > 0 && <small>Ends {day(o.ends)}</small>}
              </article>
            ))}
            {mine.length > 0 && <h2 className="sub">From the kitchens</h2>}
            <div className="places">
              {mine.map(c => (
                <PlaceCard key={c.id} card={c} />
              ))}
            </div>
            {!data.offers.length && !mine.length && (
              <Empty icon={BadgePercent} title="No offers right now" text="Check again soon.">
                <Button onClick={() => go("/")}>See kitchens</Button>
              </Empty>
            )}
          </>
        )}
      </div>
    </main>
  );
}
export function PlusPage() {
  const { settings, user, needUser, refresh, boot } = useStore(),
    { back } = useRouter(),
    say = useSay(),
    p = settings.plus;
  const buy = useAction(async () => {
    if (!(await needUser())) return;
    try {
      const { pay } = await api.post("/plus"),
        paid = await payWith(pay);
      if (!paid) return;
      await api.post("/pay/verify", paid);
      await refresh();
      say.toast("Welcome to Agamani Plus");
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <main className="page plus">
      <TopBar title="" onBack={() => back()} line={false} />
      <section>
        <Flower size={84} />
        <h1>Agamani Plus</h1>
        <p>For homes that order often.</p>
        <ul>
          <li>
            <b>Free delivery</b>on every order above {inr(p.freeAbove)}, up to {p.maxKm} km
          </li>
          <li>
            <b>Works everywhere</b>on every kitchen in the app, with every offer
          </li>
          <li>
            <b>No auto-renewal</b>It simply ends after {p.days} days
          </li>
        </ul>
        {user?.plusUntil ? <p className="plus-on">You're a member until {day(user.plusUntil)}</p> : null}
        <Button kind="brass" wide busy={buy.busy} onClick={buy.run} disabled={!boot.pay.online}>
          {user?.plusUntil ? `Add ${p.days} days for ${inr(p.price)}` : `Join for ${inr(p.price)}`}
        </Button>
        {!boot.pay.online && <small>Membership opens once online payment is switched on.</small>}
        <small>{p.days} days, one payment.</small>
      </section>
    </main>
  );
}

const TOPICS = [
  "Something is missing",
  "Food quality",
  "Wrong item",
  "Late delivery",
  "Payment or refund",
  "Rider behaviour",
  "Something else"
];
export function HelpPage() {
  const { user, settings } = useStore(),
    { query: at } = useRouter(),
    say = useSay(),
    { data, refresh } = useLoad(user ? "tickets" : null, () => api.get("/tickets")),
    { data: orders } = useLoad(user ? "orders" : null, () => api.get("/orders"));
  const [topic, setTopic] = useState(""),
    [text, setText] = useState(""),
    [oid, setOid] = useState(at.order || ""),
    [photo, setPhoto] = useState(""),
    [open, setOpen] = useState(null),
    b = settings.brand;
  const send = useAction(async () => {
    try {
      await api.post("/tickets", { topic, text, oid, photo });
      setText("");
      setTopic("");
      setPhoto("");
      refresh();
      say.toast("Sent. We'll reply here.");
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <Members title="Help">
      <div className="pad">
        <div className="pair">
          {b.supportPhone && (
            <a className="btn btn-quiet" href={`tel:${b.supportPhone}`}>
              <Phone size={19} aria-hidden />
              Call us
            </a>
          )}
          {b.supportWhatsapp && (
            <a
              className="btn btn-quiet"
              href={`https://wa.me/91${b.supportWhatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              WhatsApp
            </a>
          )}
        </div>
        <section className="block">
          <h2>What went wrong?</h2>
          <div className="wrap">
            {TOPICS.map(t => (
              <Chip key={t} on={topic === t} onClick={() => setTopic(t)}>
                {t}
              </Chip>
            ))}
          </div>
          {topic && (
            <div className="form">
              {orders?.orders.length > 0 && (
                <Field label="Which order?" as="select">
                  {a => (
                    <select {...a} value={oid} onChange={e => setOid(e.target.value)}>
                      <option value="">Not about an order</option>
                      {orders.orders.map(o => (
                        <option key={o.id} value={o.id}>
                          {o.rest.name}, {when(o.created, Date.now())}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              <Field
                as="textarea"
                label="Tell us what happened"
                value={text}
                onChange={e => setText(e.target.value)}
                maxLength={1000}
                rows={4}
              />
              <PhotoClip
                value={photo}
                onChange={setPhoto}
                label="Add a photo of the food"
                kind="help"
                width={1000}
              />
              <Button wide busy={send.busy} disabled={text.trim().length < 5} onClick={send.run}>
                Send
              </Button>
            </div>
          )}
        </section>
        {data?.tickets.length > 0 && (
          <>
            <h3 className="sub">Your messages</h3>
            {data.tickets.map(t => (
              <Row
                key={t.id}
                title={t.topic}
                text={t.talk.at(-1)?.text}
                end={t.status === "answered" ? "Replied" : t.status === "closed" ? "Closed" : "Open"}
                onClick={() => setOpen(t)}
              />
            ))}
          </>
        )}
        <TicketSheet
          prefix=""
          value={open}
          onClose={() => setOpen(null)}
          onChange={t => {
            setOpen(t);
            refresh();
          }}
        />
      </div>
    </Members>
  );
}
/** Three full meals within a budget, picked from kitchens open right now. */
export function DecidePage() {
  const { spot, addLine, veg } = useStore(),
    { back, go } = useRouter(),
    [people, setPeople] = useState(2),
    [budget, setBudget] = useState(400),
    [diet, setDiet] = useState(veg ? "veg" : "any"),
    [turn, setTurn] = useState(0);
  const ask = `/decide${query({ lat: spot.lat.toFixed(4), lng: spot.lng.toFixed(4), people, budget: budget * 100, diet, turn })}`,
    { data, error, refresh } = useLoad(ask, () => api.get(ask), { keep: false });
  const take = async m => {
    const place = { id: m.rest.id, slug: m.rest.slug, name: m.rest.name, photo: m.card.photo };
    for (const p of m.picks)
      if (
        !(await addLine(place, {
          id: p.item.id,
          name: p.item.name,
          diet: p.item.diet,
          photo: p.item.photo,
          unit: p.price,
          qty: p.qty,
          size: p.size,
          extras: [],
          about: p.sizeName,
          note: ""
        }))
      )
        return;
    go("/cart");
  };
  return (
    <main className="page decide">
      <TopBar title="Decide for me" onBack={() => back()} />
      <section className="decide-ask">
        <div className="between">
          <span>People</span>
          <span className="count">
            <button
              type="button"
              aria-label="One less"
              disabled={people < 2}
              onClick={() => setPeople(people - 1)}
            >
              <Minus size={18} />
            </button>
            <output>{people}</output>
            <button
              type="button"
              aria-label="One more"
              disabled={people > 9}
              onClick={() => setPeople(people + 1)}
            >
              <Plus size={18} />
            </button>
          </span>
        </div>
        <label>
          <span className="between">
            <span>Spend up to</span>
            <b>₹{budget}</b>
          </span>
          <input
            type="range"
            min={100}
            max={2000}
            step={50}
            value={budget}
            onChange={e => setBudget(Number(e.target.value))}
            aria-label="Budget in rupees"
          />
        </label>
        <Segmented
          label="Food"
          value={diet}
          onChange={setDiet}
          options={[
            ["any", "Anything"],
            ["veg", "Veg"],
            ["egg", "Egg"],
            ["nonveg", "Non-veg"]
          ]}
        />
      </section>
      <div className="pad">
        {error && !data ? (
          <Failed error={error} retry={refresh} />
        ) : !data ? (
          <Bones count={2} />
        ) : data.meals.length ? (
          <>
            {data.meals.map(m => (
              <article key={m.rest.id} className="meal">
                <div className="meal-photos">
                  {m.picks.slice(0, 3).map(p => (
                    <Photo key={p.item.id} src={p.item.photo || m.card.photo} />
                  ))}
                </div>
                <h2>{m.rest.name}</h2>
                <p className="muted">Arrives in {m.card.eta.text}</p>
                <ul>
                  {m.picks.map(p => (
                    <li key={p.item.id}>
                      <Diet kind={p.item.diet} />
                      {p.qty} x {p.item.name}
                      {p.sizeName && `, ${p.sizeName}`}
                    </li>
                  ))}
                </ul>
                <div className="between">
                  <span>
                    <b>{inr(m.total)}</b>
                    <small> about {inr(m.each)} each</small>
                  </span>
                  <Button size="small" onClick={() => take(m)}>
                    Add this meal
                  </Button>
                </div>
              </article>
            ))}
            <Button kind="quiet" wide icon={RotateCcw} onClick={() => setTurn(turn + 1)}>
              Show others
            </Button>
          </>
        ) : (
          <Empty title="Nothing fits that budget" text="Raise it a little, or change the kind of food." />
        )}
      </div>
    </main>
  );
}
