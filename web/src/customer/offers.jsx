import { useState } from "react";
import { BadgePercent, Bike, CalendarCheck, Copy, Gift, Send, Store } from "lucide-react";
import { day, inr } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { payWith, share } from "../shared/device.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import { Bones, Button, Empty, Failed, IconButton, TopBar, useSay } from "../shared/ui.jsx";
import { Places, offerParts } from "./cards.jsx";
import { Members } from "./members.jsx";
import { homeAsk, useStore } from "./store.jsx";
import "./offers.css";
// Everything about saving money: coupons, the membership, and credits.

export function OffersPage() {
  const { spot, veg, cart, changeCart } = useStore(),
    { back, go } = useRouter(),
    say = useSay(),
    { data, error, refresh } = useLoad(...homeAsk(spot, veg)),
    places = data?.cards.filter(c => c.offer) || [];
  const use = code => {
    changeCart({ coupon: code });
    say.toast(cart.lines.length ? `${code} is in your cart` : `${code} will be used on your next order`);
    if (cart.lines.length) go("/cart");
  };
  return (
    <main className="page">
      <TopBar title="Coupons and offers" onBack={() => back()} />
      <div className="pad">
        {error && !data ? (
          <Failed error={error} retry={refresh} />
        ) : !data ? (
          <Bones count={2} />
        ) : !data.offers.length && !places.length ? (
          <Empty icon={BadgePercent} title="No offers right now" text="Check again soon.">
            <Button onClick={() => go("/")}>See restaurants</Button>
          </Empty>
        ) : (
          <>
            {data.offers.length > 0 && <h2 className="caps">For every restaurant</h2>}
            {data.offers.map(o => (
              <Coupon key={o.code} o={o} on={cart.coupon === o.code} onUse={() => use(o.code)} />
            ))}
            {places.length > 0 && <h2 className="caps">Restaurants with their own offers</h2>}
            <Places cards={places} />
          </>
        )}
      </div>
    </main>
  );
}
/** One coupon: what it gives, its terms, and a wide button to use it. */
function Coupon({ o, on, onUse }) {
  const say = useSay(),
    [off, terms] = offerParts(o.text);
  const copy = () =>
    navigator.clipboard?.writeText(o.code).then(
      () => say.toast(`${o.code} copied`),
      () => {}
    );
  return (
    <article className="coupon">
      <header>
        <BadgePercent size={30} aria-hidden />
        <span>
          <b>Get {off}</b>
          <small>{terms ? `${terms.replace(/\babove\b/, "on orders above")}` : o.title}</small>
        </span>
      </header>
      <p>
        <code>{o.code}</code>
        <IconButton icon={Copy} size={17} label={`Copy ${o.code}`} onClick={copy} />
        {o.ends > 0 && <small>Ends {day(o.ends)}</small>}
      </p>
      <button type="button" onClick={onUse} disabled={on}>
        {on ? "Picked for your order" : "Tap to apply"}
      </button>
    </article>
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
  const gives = [
    [Bike, "Free delivery", `On every order above ${inr(p.freeAbove)}, up to ${p.maxKm} km`],
    [Store, "At every restaurant", "With every coupon and offer on top"],
    [CalendarCheck, "No auto-renewal", `It simply ends after ${p.days} days`]
  ];
  return (
    <main className="page plus">
      <TopBar title="" onBack={() => back()} line={false} />
      <section>
        <h1>
          Agamani <span>Plus</span>
        </h1>
        <p>Free delivery for {p.days} days</p>
        {user?.plusUntil > 0 && <p className="plus-on">You're a member until {day(user.plusUntil)}</p>}
        <ul>
          {gives.map(([Icon, title, text]) => (
            <li key={title}>
              <Icon size={24} aria-hidden />
              <span>
                <b>{title}</b>
                <small>{text}</small>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <footer>
        <Button kind="brass" wide busy={buy.busy} onClick={buy.run} disabled={!boot.pay.online}>
          {user?.plusUntil ? `Add ${p.days} days for ${inr(p.price)}` : `Join for ${inr(p.price)}`}
        </Button>
        <small>
          {boot.pay.online
            ? `One payment for ${p.days} days.`
            : "Coming soon. Memberships need online payment."}
        </small>
      </footer>
    </main>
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
    [all, setAll] = useState(false),
    { data } = useLoad(user ? "wallet" : null, () => api.get("/wallet"));
  const invite = async () => {
    const r = await share({
      title: "Agamani",
      text: `Use my link for ${inr(data.give)} off your first order on Agamani.`,
      url: `${location.origin}/?ref=${data.code}`
    }).catch(() => "");
    if (r === "copied") say.toast("Invite link copied");
  };
  const rows = all ? data?.rows : data?.rows.slice(0, 6);
  return (
    <Members title="Credits">
      {!data ? (
        <div className="pad">
          <Bones kind="line" />
        </div>
      ) : (
        <div className="pad">
          <section className="wallet">
            <small>Available credits</small>
            <strong>{inr(data.credit)}</strong>
            <p>Used automatically on your next order. You can switch it off in the cart.</p>
          </section>
          {data.on && (
            <section className="invite">
              <Gift size={30} aria-hidden />
              <h2>
                Give {inr(data.give)}, get {inr(data.get)}
              </h2>
              <p>
                Your friend gets credit when they join. You get yours when their first order of{" "}
                {inr(data.min)} or more arrives.
              </p>
              <Button wide icon={Send} onClick={invite}>
                Invite friends
              </Button>
              <small>
                {data.invited
                  ? `${data.invited} friend${data.invited > 1 ? "s have" : " has"} joined with code ${data.code}`
                  : `Your code is ${data.code}`}
              </small>
            </section>
          )}
          {rows.length > 0 && <h2 className="caps">History</h2>}
          {rows.map(r => (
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
          {!all && data.rows.length > 6 && (
            <Button kind="text" onClick={() => setAll(true)}>
              Show all
            </Button>
          )}
        </div>
      )}
    </Members>
  );
}
