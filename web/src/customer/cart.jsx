import { useEffect, useMemo, useRef, useState } from "react";
import {
  BadgePercent,
  Banknote,
  CalendarClock,
  ChevronRight,
  CreditCard,
  HandHeart,
  Home,
  MapPin,
  NotebookPen,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Wallet
} from "lucide-react";
import { ist, inr, when, count } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useStored } from "../shared/hooks.js";
import { payWith } from "../shared/device.js";
import { Link, useRouter } from "../shared/router.jsx";
import {
  Bones,
  Button,
  Chip,
  Diet,
  Empty,
  Field,
  Photo,
  RupeeField,
  Sheet,
  Stepper,
  Switch,
  TopBar,
  cx,
  useSay
} from "../shared/ui.jsx";
import { AddressSheet, addressText } from "./location.jsx";
import { cartCount, cartTotal, useStore } from "./store.jsx";

const TIPS = [2000, 3000, 5000],
  DOOR = ["Don't ring the bell", "Call when you arrive", "Leave with the guard"];
const newKey = () => crypto.randomUUID?.() || String(Math.random()).slice(2) + Date.now();

/** The strip that follows people around while there is food in the cart. */
export function CartBar() {
  const { cart } = useStore(),
    { path } = useRouter(),
    n = cartCount(cart);
  if (!n || ["/cart", "/search"].includes(path) || path.startsWith("/order")) return null;
  return (
    <Link to="/cart" className="cart-bar">
      <Photo src={cart.place.photo} />
      <span>
        <b>{cart.place.name}</b>
        <small key={n}>
          {count(n, "item")}, {inr(cartTotal(cart))}
        </small>
      </span>
      <strong>View cart</strong>
    </Link>
  );
}

export function CartPage() {
  const store = useStore(),
    { cart, spot, boot, user, needUser, setQty, changeCart, clearCart, refresh, openPlaces } = store,
    { go, back } = useRouter(),
    say = useSay();
  const [q, setQ] = useState(null),
    [wait, setWait] = useState(false),
    [pay, setPay] = useStored("ag-pay", "online"),
    [credit, setCredit] = useState(true),
    [sched, setSched] = useState(0),
    [sheet, setSheet] = useState(""),
    [adding, setAdding] = useState(null),
    turn = useRef(0);
  const lines = cart.lines.map(l => ({
      key: l.key,
      id: l.id,
      size: l.size,
      extras: l.extras,
      qty: l.qty,
      note: l.note
    })),
    online = q?.pay.online ?? boot.pay.online,
    method = online && pay === "online" ? "online" : "cod";
  const body = {
      rid: cart.place?.id,
      lines,
      spot: { lat: spot.lat, lng: spot.lng },
      coupon: cart.coupon,
      tip: cart.tip,
      credit,
      pay: method,
      schedAt: sched
    },
    print = JSON.stringify(body),
    key = useMemo(newKey, [print, spot.address]);
  const price = async () => {
    const mine = ++turn.current;
    setWait(true);
    try {
      const r = await api.post("/quote", body);
      if (mine === turn.current) setQ(r);
    } catch (e) {
      if (mine === turn.current) {
        say.fail(e);
        if (e.status === 404 || e.code === "closed") setQ(null);
      }
    } finally {
      if (mine === turn.current) setWait(false);
    }
  };
  useEffect(() => {
    if (!lines.length) return undefined;
    const t = setTimeout(price, q ? 160 : 0);
    return () => clearTimeout(t);
  }, [print]);
  useEffect(() => {
    if (q && !q.open && !sched && q.slots.length) setSched(q.slots[0]);
  }, [q?.open]);

  const place = useAction(async () => {
    if (!(await needUser())) return;
    const b = store.boot.user ? store.boot : await refresh();
    if (!b.user.phone) return void setSheet("phone");
    if (!spot.address)
      return void setAdding({ lat: spot.lat, lng: spot.lng, area: spot.guess ? "" : spot.area });
    try {
      const r = await api.post("/orders", {
        ...body,
        address: spot.address,
        expect: q.bill.total,
        key,
        kitchen: cart.kitchen,
        cutlery: cart.cutlery,
        leave: cart.leave && method === "online",
        doorNote: cart.doorNote
      });
      if (r.pay) {
        const paid = await payWith(r.pay);
        if (paid) await api.post("/pay/verify", paid).catch(e => e.code !== "pay_wait" && say.fail(e));
        if (paid) clearCart();
        go(`/order/${r.id}${paid ? "?new=1" : ""}`, { replace: true });
      } else {
        clearCart();
        go(`/order/${r.id}?new=1`, { replace: true });
      }
      refresh();
    } catch (e) {
      if (e.data?.quote) setQ(e.data.quote);
      if (e.code === "need_phone") return void setSheet("phone");
      say.fail(e);
    }
  });
  if (!cart.lines.length)
    return (
      <main className="page">
        <TopBar title="Your cart" onBack={() => back()} />
        <Empty icon={ShoppingBag} title="Your cart is empty" text="Dishes you add will wait for you here.">
          <Button onClick={() => go("/")}>Find something good</Button>
        </Empty>
      </main>
    );
  const bill = q?.bill,
    stop = q?.problems.find(p => p.code !== "closed" || !sched),
    view = Object.fromEntries((q?.lines || []).map(l => [l.key, l])),
    bad = new Set(q?.problems.filter(p => p.id).map(p => p.id));
  return (
    <main className="page cart">
      <TopBar title={cart.place.name} onBack={() => back(`/r/${cart.place.slug}`)} />
      <div className="cart-cols">
        <div>
          <button type="button" className="cart-when" onClick={() => setSheet("time")}>
            <CalendarClock size={24} aria-hidden />
            <span>
              <b>
                {sched
                  ? when(sched, Date.now())
                  : q
                    ? `Arrives in ${q.promise.text}`
                    : "Working out the time"}
              </b>
              <small>{sched ? "Scheduled" : "Tap to choose a later time"}</small>
            </span>
            <ChevronRight size={19} aria-hidden />
          </button>
          {q?.problems.map((p, i) => (
            <p key={i} className="strip warn" role="alert">
              {p.code === "closed" && sched
                ? `${p.text} It will be cooked for ${when(sched, Date.now())}.`
                : p.text}
            </p>
          ))}
          <section className="block">
            {cart.lines.map(l => (
              <div key={l.key} className={cx("line", bad.has(l.id) && "bad")}>
                <Diet kind={l.diet} />
                <span>
                  <b>{l.name}</b>
                  {l.about && <small>{l.about}</small>}
                  {l.note && <small>Note: {l.note}</small>}
                </span>
                <Stepper small value={l.qty} onChange={n => setQty(l.key, n)} label={l.name} />
                <strong>{inr(view[l.key]?.total ?? l.unit * l.qty)}</strong>
              </div>
            ))}
            <Link to={`/r/${cart.place.slug}`} className="add-more">
              <Plus size={18} aria-hidden />
              Add more dishes
            </Link>
            <button type="button" className="ask-row" onClick={() => setSheet("kitchen")}>
              <NotebookPen size={19} aria-hidden />
              <span>{cart.kitchen || "Add a note for the kitchen"}</span>
            </button>
            <Switch
              on={cart.cutlery}
              onChange={v => changeCart({ cutlery: v })}
              label="Send cutlery"
              note={cart.cutlery ? "" : "Off. Thank you for saving plastic."}
            />
          </section>
          <div className={cx("block coupon-row", bill?.coupon && "on")}>
            <button type="button" onClick={() => setSheet("coupon")}>
              <BadgePercent size={24} aria-hidden />
              <span>
                <b>{bill?.coupon ? `${bill.coupon} applied` : "Apply an offer"}</b>
                <small>{offerLine(bill, cart.coupon, q?.offers)}</small>
              </span>
              {!bill?.coupon && <ChevronRight size={19} aria-hidden />}
            </button>
            {bill?.coupon && (
              <button type="button" className="link" onClick={() => changeCart({ coupon: "" })}>
                Remove
              </button>
            )}
          </div>
          <section className="block tip">
            <h2>
              <HandHeart size={20} aria-hidden />
              Tip your rider
            </h2>
            <p className="muted">All of it goes to them.</p>
            <div className="wrap">
              {TIPS.map(t => (
                <Chip key={t} on={cart.tip === t} onClick={() => changeCart({ tip: cart.tip === t ? 0 : t })}>
                  {inr(t)}
                </Chip>
              ))}
              <Chip on={cart.tip > 0 && !TIPS.includes(cart.tip)} onClick={() => setSheet("tip")}>
                {cart.tip > 0 && !TIPS.includes(cart.tip) ? inr(cart.tip) : "Other"}
              </Chip>
            </div>
          </section>
          <section className="block">
            <h2>At the door</h2>
            <div className="wrap">
              {method === "online" && (
                <Chip icon={Home} on={cart.leave} onClick={() => changeCart({ leave: !cart.leave })}>
                  Leave it at the door
                </Chip>
              )}
              {DOOR.map(d => (
                <Chip
                  key={d}
                  on={cart.doorNote === d}
                  onClick={() => changeCart({ doorNote: cart.doorNote === d ? "" : d })}
                >
                  {d}
                </Chip>
              ))}
            </div>
          </section>
        </div>
        <div className="cart-side">
          <section className="block bill">
            <h2>Bill</h2>
            {bill ? (
              <Bill bill={bill} km={q.km} gst={boot.settings.gst.on} />
            ) : (
              <Bones kind="line" count={3} />
            )}
            {q?.credit > 0 && (
              <Switch on={credit} onChange={setCredit} label={`Use ${inr(q.credit)} credit`} />
            )}
          </section>
          {bill?.saved > 0 && <p className="saved-line">You save {inr(bill.saved)} on this order</p>}
          {boot.settings.plus.on && !q?.plus && bill?.delivery > 0 && (
            <Link to="/plus" className="plus-hint">
              <span>Free delivery on every order with Agamani Plus</span>
              <ChevronRight size={17} aria-hidden />
            </Link>
          )}
          <p className="cart-promise">
            <ShieldCheck size={18} aria-hidden />
            You can cancel for free until the kitchen accepts. After that the food is being cooked for you.
          </p>
          <footer className="checkout">
            <div className="checkout-to">
              <MapPin size={20} aria-hidden />
              <span>
                <b>{spot.address ? `To ${spot.label}` : "Add your full address"}</b>
                <small>{spot.address ? spot.area : "House number and landmark"}</small>
              </span>
              <button type="button" className="link" onClick={openPlaces}>
                Change
              </button>
            </div>
            <div className="checkout-pay">
              <button type="button" onClick={() => setSheet("pay")}>
                {method === "online" ? (
                  <CreditCard size={21} aria-hidden />
                ) : (
                  <Banknote size={21} aria-hidden />
                )}
                <span>
                  <small>Pay with</small>
                  <b>{method === "online" ? "UPI or card" : q?.pay.test ? "Cash (test)" : "Cash"}</b>
                </span>
              </button>
              <Button onClick={place.run} busy={place.busy} disabled={!q || wait || !!stop} className="grow">
                {!bill ? (
                  "One moment"
                ) : (
                  <>
                    {sched ? "Schedule" : "Place order"}
                    <em>{inr(bill.total)}</em>
                  </>
                )}
              </Button>
            </div>
          </footer>
        </div>
      </div>
      <TimeSheet
        open={sheet === "time"}
        onClose={() => setSheet("")}
        q={q}
        value={sched}
        onChange={v => {
          setSched(v);
          setSheet("");
        }}
      />
      <CouponSheet
        open={sheet === "coupon"}
        onClose={() => setSheet("")}
        offers={q?.offers || []}
        why={bill?.couponWhy}
        on={bill?.coupon}
        onUse={code => {
          changeCart({ coupon: code });
        }}
        code={cart.coupon}
      />
      <PaySheet
        open={sheet === "pay"}
        onClose={() => setSheet("")}
        q={q}
        value={method}
        onChange={v => {
          setPay(v);
          setSheet("");
        }}
      />
      <NoteSheet
        open={sheet === "kitchen"}
        onClose={() => setSheet("")}
        value={cart.kitchen}
        onSave={v => {
          changeCart({ kitchen: v });
          setSheet("");
        }}
      />
      <TipSheet
        open={sheet === "tip"}
        onClose={() => setSheet("")}
        value={cart.tip}
        onSave={v => {
          changeCart({ tip: v });
          setSheet("");
        }}
      />
      <PhoneSheet
        open={sheet === "phone"}
        onClose={() => setSheet("")}
        onDone={() => {
          setSheet("");
          refresh().then(() => place.run());
        }}
      />
      <AddressSheet
        value={adding}
        onClose={() => setAdding(null)}
        onSaved={a => {
          setAdding(null);
          store.setBoot(b => ({ ...b, addresses: [a, ...b.addresses] }));
          store.chooseSpot({ lat: a.lat, lng: a.lng, label: a.label, area: addressText(a), address: a.id });
          say.toast("Address saved. Check the bill and place your order.");
        }}
      />
      {!user && <span className="hush">You will sign in before the order is placed.</span>}
    </main>
  );
}

function offerLine(bill, code, offers = []) {
  if (bill?.coupon) return bill.off ? `You save ${inr(bill.off)}` : "Free delivery";
  if (code && bill?.couponWhy) return bill.couponWhy;
  const ready = offers.filter(o => !o.why).length;
  return ready ? `${ready} you can use now` : "Codes and kitchen offers";
}
export function Bill({ bill: b, km, gst }) {
  const row = (name, value, note, was) => (
    <div key={name}>
      <dt>
        {name}
        {note && <small>{note}</small>}
      </dt>
      <dd className={value < 0 ? "good" : ""}>
        {was > value && value >= 0 && <s>{inr(was)}</s>}
        {value === 0 ? "Free" : inr(value)}
      </dd>
    </div>
  );
  return (
    <dl className="bill-rows">
      {row("Food", b.items)}
      {b.packing > 0 && row("Packing", b.packing, "Set by the restaurant")}
      {row("Delivery", b.delivery, km ? `${km} km` : "", b.deliveryWas)}
      {b.surge > 0 && row(b.surgeLabel || "Busy time", b.surge, "Goes to the rider")}
      {b.small > 0 && row("Small order fee", b.small)}
      {b.platform > 0 && row("Platform fee", b.platform)}
      {gst || b.gstFood + b.gstFees > 0
        ? row("GST", b.gstFood + b.gstFees, `Food ${inr(b.gstFood)}, fees ${inr(b.gstFees)}`)
        : null}
      {b.off > 0 && row(b.coupon || "Offer", -b.off)}
      {b.tip > 0 && row("Rider's tip", b.tip)}
      {b.credit > 0 && row("Credit used", -b.credit)}
      {b.round !== 0 && row("Rounded", b.round)}
      <div className="sum">
        <dt>To pay</dt>
        <dd>{inr(b.total)}</dd>
      </div>
    </dl>
  );
}
function TimeSheet({ open, onClose, q, value, onChange }) {
  const days = useMemo(() => {
    const m = new Map();
    for (const t of q?.slots || []) {
      const d = ist(t).date;
      m.set(d, [...(m.get(d) || []), t]);
    }
    return [...m.values()];
  }, [q?.slots]);
  return (
    <Sheet open={open} onClose={onClose} title="When would you like it?">
      <button
        type="button"
        className={cx("pick-row", !value && "on")}
        disabled={!q?.open}
        onClick={() => onChange(0)}
      >
        <b>As soon as possible</b>
        <small>{q?.open ? `Arrives in ${q.promise.text}` : q?.closed}</small>
      </button>
      {days.map(list => (
        <div key={list[0]}>
          <h3 className="sub">{when(list[0], Date.now()).split(",")[0]}</h3>
          <div className="wrap">
            {list.map(t => (
              <Chip key={t} on={value === t} onClick={() => onChange(t)}>
                {when(t, Date.now()).split(", ").at(-1)}
              </Chip>
            ))}
          </div>
        </div>
      ))}
      {!days.length && <p className="muted">No later times are open right now.</p>}
    </Sheet>
  );
}
function CouponSheet({ open, onClose, offers, onUse, why, on, code }) {
  const [text, setText] = useState(""),
    asked = useRef("");
  useEffect(() => {
    if (open && on && asked.current === on) onClose();
  }, [on]);
  const use = c => {
    asked.current = c.toUpperCase();
    onUse(c.toUpperCase());
    if (on === c.toUpperCase()) onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Offers" tall>
      <form
        className="code-form"
        onSubmit={e => {
          e.preventDefault();
          if (text.trim()) use(text.trim());
        }}
      >
        <input
          value={text}
          onChange={e => setText(e.target.value.toUpperCase())}
          placeholder="Have a code?"
          aria-label="Offer code"
          maxLength={24}
          autoCapitalize="characters"
        />
        <Button type="submit" size="small" disabled={text.trim().length < 3}>
          Apply
        </Button>
      </form>
      {code && why && (
        <p className="error" role="alert">
          {why}
        </p>
      )}
      {offers.map(o => (
        <article key={o.code} className={cx("coupon", o.why && "off")}>
          <div>
            <b>{o.text}</b>
            <span>
              {o.title}
              {o.mine ? ", from this kitchen" : ""}
            </span>
            <code>{o.code}</code>
            {o.why ? <small>{o.why}</small> : <small className="good">You save {inr(o.off)}</small>}
          </div>
          <Button
            kind={on === o.code ? "quiet" : "line"}
            size="small"
            disabled={!!o.why}
            onClick={() => use(o.code)}
          >
            {on === o.code ? "Applied" : "Apply"}
          </Button>
        </article>
      ))}
      {!offers.length && (
        <Empty icon={BadgePercent} title="No offers right now" text="New ones show up here." />
      )}
    </Sheet>
  );
}
const PaySheet = ({ open, onClose, q, value, onChange }) => (
  <Sheet open={open} onClose={onClose} title="How would you like to pay?">
    <button
      type="button"
      className={cx("pick-row", value === "online" && "on")}
      disabled={!q?.pay.online}
      onClick={() => onChange("online")}
    >
      <b>
        <CreditCard size={20} aria-hidden />
        UPI, card, wallet or net banking
      </b>
      <small>
        {q?.pay.online
          ? "Paid safely through Razorpay. Refunds go back the same way."
          : q?.pay.test
            ? "Sample restaurants take test orders only."
            : "Not available right now."}
      </small>
    </button>
    <button
      type="button"
      className={cx("pick-row", value === "cod" && "on")}
      disabled={!q?.pay.cod}
      onClick={() => onChange("cod")}
    >
      <b>
        <Banknote size={20} aria-hidden />
        Cash on delivery
      </b>
      <small>
        {q?.pay.cod ? "Keep change ready if you can." : q ? `For orders up to ${inr(q.pay.codMax)}.` : ""}
      </small>
    </button>
    <p className="fine">
      <Wallet size={15} aria-hidden /> Agamani never asks for your card number, PIN or OTP on a call.
    </p>
  </Sheet>
);
function NoteSheet({ open, onClose, value, onSave }) {
  const [t, setT] = useState(value);
  useEffect(() => {
    if (open) setT(value);
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Note for the kitchen"
      foot={
        <Button wide onClick={() => onSave(t.trim())}>
          Save note
        </Button>
      }
    >
      <Field
        as="textarea"
        data-autofocus
        label="What should they know?"
        value={t}
        onChange={e => setT(e.target.value)}
        maxLength={200}
        rows={3}
        placeholder="Less spicy, please"
        note="Allergies: call the restaurant as well. A note alone isn't enough."
      />
    </Sheet>
  );
}
function TipSheet({ open, onClose, value, onSave }) {
  const [t, setT] = useState(value);
  useEffect(() => {
    if (open) setT(value);
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Choose a tip"
      foot={
        <Button wide onClick={() => onSave(Math.min(50000, t || 0))}>
          {t ? `Tip ${inr(Math.min(50000, t))}` : "No tip"}
        </Button>
      }
    >
      <RupeeField label="Amount" value={t} onChange={setT} note="Up to ₹500" />
    </Sheet>
  );
}
function PhoneSheet({ open, onClose, onDone }) {
  const [p, setP] = useState(""),
    save = useAction(async () => {
      await api.post("/me", { phone: p });
      onDone();
    });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Your mobile number"
      foot={
        <Button wide busy={save.busy} disabled={p.replace(/\D/g, "").length < 10} onClick={save.run}>
          Save and continue
        </Button>
      }
    >
      <Field
        data-autofocus
        label="Mobile number"
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        value={p}
        onChange={e => setP(e.target.value)}
        note="The rider calls this number if they can't find you."
        error={save.error?.message}
      />
    </Sheet>
  );
}
