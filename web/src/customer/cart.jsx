import { useEffect, useMemo, useRef, useState } from "react";
import {
  BadgePercent,
  Banknote,
  BellOff,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock3,
  CreditCard,
  Crown,
  DoorOpen,
  Gift,
  Home,
  MapPin,
  NotebookPen,
  PartyPopper,
  Phone,
  PhoneCall,
  Plus,
  ShieldCheck,
  ShoppingBag,
  TriangleAlert,
  UserRound,
  Utensils
} from "lucide-react";
import { count, inr, when } from "../../../lib/core/util.js";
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
  IconButton,
  Photo,
  Stepper,
  Strip,
  Switch,
  TopBar,
  cx,
  useSay
} from "../shared/ui.jsx";
import { Bill } from "./bill.jsx";
import {
  CouponSheet,
  NoteSheet,
  OtherSheet,
  PaySheet,
  PhoneSheet,
  TimeSheet,
  TipSheet
} from "./cart-sheets.jsx";
import { soon } from "./cards.jsx";
import { DishCard } from "./dishes.jsx";
import { AddressSheet, addressText } from "./location.jsx";
import { cartCount, cartTotal, useStore } from "./store.jsx";
import "./cart.css";

const TIPS = [2000, 3000, 5000];
const DOOR = [
  ["Don't ring the bell", BellOff],
  ["Call when you arrive", PhoneCall],
  ["Leave with the guard", UserRound]
];
const newKey = () => crypto.randomUUID?.() || String(Math.random()).slice(2) + Date.now();

/** The strip that follows people around while there is food in the cart. */
export function CartBar() {
  const { cart, host } = useStore(),
    { path } = useRouter(),
    n = cartCount(cart);
  if (!n || ["/cart", "/plus"].includes(path) || path.startsWith("/order/")) return null;
  return (
    <Link to="/cart" className="cart-bar">
      <Photo src={cart.place.photo} />
      <span>
        <b>{cart.place.name}</b>
        <small key={n}>
          {count(n, "item")}
          {!host && `, ${inr(cartTotal(cart))}`}
        </small>
      </span>
      <strong>View cart</strong>
    </Link>
  );
}

/** The server's price for the cart. Only the newest answer counts. */
function useQuote() {
  const say = useSay(),
    [q, setQ] = useState(null),
    [wait, setWait] = useState(false),
    turn = useRef(0);
  // A refused order comes back with a fresh quote, but without suggestions: keep the ones on screen.
  const take = next => setQ(old => ({ more: old?.more || [], ...next }));
  const ask = async body => {
    const mine = ++turn.current;
    setWait(true);
    try {
      const r = await api.post("/quote", body);
      if (mine === turn.current) take(r);
    } catch (e) {
      if (mine !== turn.current) return;
      say.fail(e);
      if (e.status === 404 || e.code === "closed") setQ(null);
    } finally {
      if (mine === turn.current) setWait(false);
    }
  };
  return { q, wait, take, ask };
}

export function CartPage() {
  const store = useStore(),
    { cart, spot, boot, user, needUser, setQty, changeCart, clearCart, refresh, openPlaces } = store,
    { go, back } = useRouter(),
    say = useSay();
  const { q, wait, take, ask } = useQuote(),
    [pay, setPay] = useStored("ag-pay", "online"),
    [credit, setCredit] = useState(true),
    [sched, setSched] = useState(0),
    [sheet, setSheet] = useState(""),
    [adding, setAdding] = useState(null),
    shut = () => setSheet("");
  const online = q?.pay.online ?? boot.pay.online,
    method = online && pay === "online" ? "online" : "cod";
  const body = {
      rid: cart.place?.id,
      lines: cart.lines.map(({ key, id, size, extras, qty, note }) => ({ key, id, size, extras, qty, note })),
      spot: { lat: spot.lat, lng: spot.lng },
      coupon: cart.coupon,
      tip: cart.tip,
      credit,
      pay: method,
      schedAt: sched
    },
    print = JSON.stringify(body),
    key = useMemo(newKey, [print, spot.address]);
  useEffect(() => {
    if (!cart.lines.length) return undefined;
    const t = setTimeout(() => ask(body), q ? 160 : 0);
    return () => clearTimeout(t);
  }, [print]);
  useEffect(() => {
    if (q && !q.open && !sched && q.slots.length) setSched(q.slots[0]);
  }, [q?.open]);

  const place = useAction(async () => {
    if (!(await needUser())) return;
    const b = store.boot.user ? store.boot : await refresh();
    if (!b.user.phone) return void setSheet("phone");
    if (!spot.address) {
      if (b.addresses.length) return void openPlaces();
      return void setAdding({ lat: spot.lat, lng: spot.lng, area: spot.guess ? "" : spot.area });
    }
    try {
      const r = await api.post("/orders", {
        ...body,
        address: spot.address,
        expect: q.bill.total,
        key,
        kitchen: cart.kitchen,
        cutlery: cart.cutlery,
        leave: cart.leave && method === "online",
        doorNote: cart.doorNote,
        other: cart.other
      });
      let paid = true;
      if (r.pay) {
        paid = await payWith(r.pay);
        if (paid) await api.post("/pay/verify", paid).catch(e => e.code !== "pay_wait" && say.fail(e));
      }
      if (paid) clearCart();
      go(`/order/${r.id}${paid ? "?new=1" : ""}`, { replace: true });
      refresh();
    } catch (e) {
      if (e.data?.quote) take(e.data.quote);
      if (e.code === "need_phone") return void setSheet("phone");
      if (e.code === "bad_phone") setSheet("other");
      say.fail(e);
    }
  });
  if (!cart.lines.length)
    return (
      <main className="page">
        <TopBar title="Your cart" onBack={() => back()} />
        <Empty icon={ShoppingBag} title="Your cart is empty" text="Dishes you add will wait for you here.">
          <Button onClick={() => go("/")}>See restaurants</Button>
        </Empty>
      </main>
    );
  const bill = q?.bill,
    stop = q?.problems.find(p => p.code !== "closed" || !sched),
    priced = Object.fromEntries((q?.lines || []).map(l => [l.key, l])),
    bad = new Set(q?.problems.filter(p => p.id).map(p => p.id));
  const next = !user?.name ? "Sign in" : !spot.address ? "Add address" : sched ? "Schedule" : "Place order";
  return (
    <main className="page cart">
      <header className="cart-head">
        <IconButton icon={ChevronLeft} label="Back" size={26} onClick={() => back(`/r/${cart.place.slug}`)} />
        <div>
          <h1>{cart.place.name}</h1>
          <button type="button" onClick={openPlaces}>
            {q?.open && !sched ? `${soon(q.promise)} to ` : "To "}
            <b>{spot.label}</b>
            <span>{spot.area}</span>
            <ChevronDown size={16} strokeWidth={2.4} aria-hidden />
          </button>
        </div>
      </header>
      {bill?.saved > 0 && (
        <p className="cart-saved">
          <PartyPopper size={18} aria-hidden />
          You saved {inr(bill.saved)} on this order
        </p>
      )}
      <div className="cart-cols">
        <div>
          {q?.problems.map((p, i) => (
            <Strip key={i} tone="warn" icon={TriangleAlert}>
              {p.code === "closed" && sched
                ? `${p.text} It will be cooked for ${when(sched, Date.now())}.`
                : p.text}
            </Strip>
          ))}
          <section className="block" aria-label="Your dishes">
            {cart.lines.map(l => (
              <div key={l.key} className={cx("line", bad.has(l.id) && "bad")}>
                <Diet kind={l.diet} />
                <span>
                  <b>{l.name}</b>
                  {l.about && <small>{l.about}</small>}
                  {l.note && <small>Note: {l.note}</small>}
                </span>
                <Stepper
                  small
                  value={l.qty}
                  max={Math.min(20, l.most || 20)}
                  onChange={n => setQty(l.key, n)}
                  label={l.name}
                />
                <strong>{inr(priced[l.key]?.total ?? l.unit * l.qty)}</strong>
              </div>
            ))}
            <Link to={`/r/${cart.place.slug}`} className="cart-more">
              <Plus size={18} strokeWidth={2.6} aria-hidden />
              Add more items
            </Link>
            <div className="cart-asks rail">
              <Chip icon={NotebookPen} on={!!cart.kitchen || undefined} onClick={() => setSheet("kitchen")}>
                {cart.kitchen ? "Edit note" : "Add a note"}
              </Chip>
              <Chip icon={Utensils} onClick={() => changeCart({ cutlery: !cart.cutlery })}>
                {cart.cutlery ? "Send cutlery" : "Don't send cutlery"}
              </Chip>
            </div>
            {cart.kitchen && <p className="cart-note">{cart.kitchen}</p>}
          </section>
          {q?.more.length > 1 && (
            <section className="block flush" aria-labelledby="more">
              <h2 id="more">Goes well with this</h2>
              <div className="rail">
                {q.more.map(it => (
                  <DishCard key={it.id} item={it} place={{ ...cart.place, open: true }} />
                ))}
              </div>
            </section>
          )}
          <Saving
            q={q}
            code={cart.coupon}
            onUse={coupon => changeCart({ coupon })}
            onAll={() => setSheet("coupon")}
          />
          <Delivery
            q={q}
            sched={sched}
            spot={spot}
            user={user}
            other={cart.other}
            onTime={() => setSheet("time")}
            onPlace={openPlaces}
            onOther={() => setSheet("other")}
          />
          <section className="block tip">
            <h2>Tip your delivery partner</h2>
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
          <section className="block flush" aria-labelledby="door">
            <h2 id="door">Delivery instructions</h2>
            <div className="rail door">
              {method === "online" && (
                <DoorPick icon={DoorOpen} on={cart.leave} onClick={() => changeCart({ leave: !cart.leave })}>
                  Leave at the door
                </DoorPick>
              )}
              {DOOR.map(([text, icon]) => (
                <DoorPick
                  key={text}
                  icon={icon}
                  on={cart.doorNote === text}
                  onClick={() => changeCart({ doorNote: cart.doorNote === text ? "" : text })}
                >
                  {text}
                </DoorPick>
              ))}
            </div>
          </section>
        </div>
        <div className="cart-side">
          <section className="block bill">
            <h2>Bill summary</h2>
            {bill ? (
              <Bill bill={bill} km={q.km} gst={boot.settings.gst.on} />
            ) : (
              <Bones kind="line" count={3} />
            )}
            {q?.credit > 0 && (
              <Switch on={credit} onChange={setCredit} label={`Use ${inr(q.credit)} credit`} />
            )}
          </section>
          {boot.settings.plus.on && boot.pay.online && !q?.plus && bill?.delivery > 0 && (
            <Link to="/plus" className="plus-hint">
              <Crown size={21} aria-hidden />
              <span>Free delivery with Agamani Plus</span>
              <ChevronRight size={17} aria-hidden />
            </Link>
          )}
          <p className="cart-promise">
            <ShieldCheck size={18} aria-hidden />
            Free cancellation until the restaurant accepts. After that your food is already being cooked.
          </p>
          <footer className="checkout">
            <div className="checkout-pay">
              <button type="button" onClick={() => setSheet("pay")}>
                {method === "online" ? (
                  <CreditCard size={21} aria-hidden />
                ) : (
                  <Banknote size={21} aria-hidden />
                )}
                <span>
                  <small>
                    Pay using
                    <ChevronUp size={14} strokeWidth={2.6} aria-hidden />
                  </small>
                  <b>{method === "online" ? "UPI or card" : q?.pay.test ? "Cash (test)" : "Cash"}</b>
                </span>
              </button>
              <Button onClick={place.run} busy={place.busy} disabled={!q || wait || !!stop} className="grow">
                {!bill ? (
                  "One moment"
                ) : (
                  <>
                    <em>
                      {inr(bill.total)}
                      <small>Total</small>
                    </em>
                    {next}
                    <ChevronRight size={19} strokeWidth={2.6} aria-hidden />
                  </>
                )}
              </Button>
            </div>
          </footer>
        </div>
      </div>
      <TimeSheet
        open={sheet === "time"}
        onClose={shut}
        q={q}
        value={sched}
        onChange={v => {
          setSched(v);
          shut();
        }}
      />
      <CouponSheet
        open={sheet === "coupon"}
        onClose={shut}
        offers={q?.offers || []}
        why={bill?.couponWhy}
        on={bill?.coupon}
        code={cart.coupon}
        onUse={coupon => changeCart({ coupon })}
      />
      <PaySheet
        open={sheet === "pay"}
        onClose={shut}
        q={q}
        value={method}
        onChange={v => {
          setPay(v);
          shut();
        }}
      />
      <NoteSheet
        open={sheet === "kitchen"}
        onClose={shut}
        value={cart.kitchen}
        onSave={kitchen => {
          changeCart({ kitchen });
          shut();
        }}
      />
      <TipSheet
        open={sheet === "tip"}
        onClose={shut}
        value={cart.tip}
        onSave={tip => {
          changeCart({ tip });
          shut();
        }}
      />
      <OtherSheet
        open={sheet === "other"}
        onClose={shut}
        value={cart.other}
        onSave={other => {
          changeCart({ other });
          shut();
        }}
      />
      <PhoneSheet
        open={sheet === "phone"}
        onClose={shut}
        onDone={() => {
          shut();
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
    </main>
  );
}

/** When it comes, where to, and who takes it. */
function Delivery({ q, sched, spot, user, other, onTime, onPlace, onOther }) {
  let time = "Working out the time";
  if (sched) time = `Delivery ${when(sched, Date.now())}`;
  else if (q?.open) time = `Delivery in ${soon(q.promise)}`;
  else if (q) time = "Choose a delivery time";
  const rows = [
    [Clock3, time, sched ? "Change the time" : "Want this later? Schedule it", onTime],
    [
      spot.label === "Home" ? Home : MapPin,
      spot.address ? `Delivery at ${spot.label}` : `Delivery near ${spot.label}`,
      spot.address ? spot.area : "Add your house number and landmark",
      onPlace
    ],
    other
      ? [Gift, `For ${other.name}`, `+91 ${other.phone}`, onOther]
      : [
          user?.phone ? Phone : Gift,
          user?.phone ? user.name : "Who receives it?",
          user?.phone ? `+91 ${user.phone}. For someone else?` : "Order for someone else",
          onOther
        ]
  ];
  return (
    <section className="block delivery">
      {rows.map(([Icon, title, text, onClick]) => (
        <button type="button" key={title} onClick={onClick}>
          <Icon size={20} aria-hidden />
          <span>
            <b>{title}</b>
            <small>{text}</small>
          </span>
          <ChevronRight size={19} aria-hidden />
        </button>
      ))}
    </section>
  );
}

/** The best offer for this cart, or how close it is to one. */
function Saving({ q, code, onUse, onAll }) {
  const offers = q?.offers || [],
    on = q?.bill.coupon,
    best = offers.find(o => !o.why),
    near = offers.filter(o => o.short > 0).sort((a, b) => a.short - b.short)[0],
    ready = offers.filter(o => !o.why).length;
  let title = "Offers and codes",
    text = ready ? `${ready} you can use now` : "Have a code? Add it here",
    act = null;
  if (on) {
    title = q.bill.off ? `${inr(q.bill.off)} off with ${on}` : `Free delivery with ${on}`;
    text = "Applied to this order";
    act = ["Remove", ""];
  } else if (code && q?.bill.couponWhy) {
    title = code;
    text = q.bill.couponWhy;
    act = ["Remove", ""];
  } else if (best) {
    title = best.off ? `Save ${inr(best.off)} with ${best.code}` : best.text;
    text = best.title;
    act = ["Apply", best.code];
  } else if (near) {
    title = `Add ${inr(near.short)} more`;
    text = `to get ${near.text.replace(/ above .*/, "")} with ${near.code}`;
  }
  return (
    <section className={cx("block saving", on && "on")}>
      <BadgePercent size={26} aria-hidden />
      <span>
        <b>{title}</b>
        <small>{text}</small>
      </span>
      {act && (
        <Button
          kind={act[1] ? "main" : "text"}
          size="small"
          onClick={() => onUse(act[1])}
          aria-label={act[1] ? `Apply ${act[1]}` : "Remove the offer"}
        >
          {act[0]}
        </Button>
      )}
      {near && !on && !best && (
        <i style={{ "--part": 1 - near.short / (near.short + q.bill.items) }} aria-hidden />
      )}
      {offers.length > 0 && (
        <button type="button" className="saving-all" onClick={onAll}>
          See all offers
          <ChevronRight size={16} aria-hidden />
        </button>
      )}
    </section>
  );
}
const DoorPick = ({ icon: Icon, on, onClick, children }) => (
  <button type="button" className={cx("door-pick", on && "on")} aria-pressed={on} onClick={onClick}>
    <Icon size={21} aria-hidden />
    <span>{children}</span>
  </button>
);
