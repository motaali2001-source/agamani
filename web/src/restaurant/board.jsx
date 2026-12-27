import { useState, useSyncExternalStore } from "react";
import {
  BadgePercent,
  Ban,
  Bike,
  CalendarClock,
  ChartNoAxesColumn,
  CheckCheck,
  Clock3,
  Flame,
  PackageCheck,
  Pause,
  Play,
  Printer,
  TriangleAlert,
  Users,
  UtensilsCrossed
} from "lucide-react";
import { clock, day, inr, count } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useNow } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import { soundReady, wakeSound } from "../shared/device.js";
import { News } from "../shared/news.jsx";
import { Empty, Lanes, Logo, Strip, Tile, cx, useSay } from "../shared/ui.jsx";
import { useShop } from "./store.jsx";
import { Incoming, Ticket } from "./ticket.jsx";
import { Past } from "./past.jsx";
import { BusySheet, DaySheet, PauseSheet, PrinterSheet, SoldOutSheet } from "./tools.jsx";
import { OffersSheet } from "./offers.jsx";
import { StaffSheet } from "./staff.jsx";
import { HoursSheet } from "./shop-sheets.jsx";
// The first screen: whether the shop is open, a grid of tools, and every order that needs something.

const WIDE = "(min-width: 1180px)";
const watch = fn => {
  const m = matchMedia(WIDE);
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
};
/** Tablets and counters with a big screen get every lane side by side. */
const useWide = () => useSyncExternalStore(watch, () => matchMedia(WIDE).matches);
const LANES = {
  cooking: ["Cooking", UtensilsCrossed, "Nothing on the stove"],
  packed: ["Packed", PackageCheck, "Nothing waiting to go"],
  out: ["Out", Bike, "No orders on the road"],
  later: ["Later", CalendarClock, "Nothing scheduled"]
};

export function Board() {
  const { live, shop, boot } = useShop(),
    [tab, setTab] = useState("cooking"),
    tick = useNow(1000),
    wide = useWide();
  if (!live) return null;
  const now = tick + live.skew, // the server's clock, so a phone with the wrong time still counts down correctly
    by = s => live.orders.filter(o => o.status === s),
    fresh = by("placed"),
    lanes = { cooking: by("preparing"), packed: by("ready"), out: by("picked_up"), later: live.later };
  const lane = key => (
    <div className="lane" key={key}>
      {wide && (
        <h2>
          {LANES[key][0]} <em>{lanes[key].length}</em>
        </h2>
      )}
      {lanes[key].map(o => (
        <Ticket key={o.id} o={o} now={now} />
      ))}
      {!lanes[key].length && <Quiet lane={key} />}
    </div>
  );
  return (
    <main className="board">
      <Head />
      <div className="board-body">
        <News list={boot.news} app="resto" />
        {shop.status === "applied" && <Waiting />}
        {!soundReady() && <SoundAsk />}
        <Lanes
          label="Orders"
          value={wide && tab !== "past" ? "now" : tab}
          onChange={v => setTab(v === "now" ? "cooking" : v)}
          options={[
            ...(wide
              ? [["now", "Orders now", live.orders.length + live.later.length]]
              : Object.entries(LANES).map(([k, [name]]) => [k, name, lanes[k].length])),
            ["past", "Past"]
          ]}
        />
        {tab === "past" ? (
          <Past />
        ) : wide ? (
          <div className="lanes-wide">{Object.keys(LANES).map(lane)}</div>
        ) : (
          lane(tab)
        )}
      </div>
      {fresh.length > 0 && (
        <Incoming o={fresh[0]} more={fresh.length - 1} now={now} prep={shop.prep} accept={boot.acceptMin} />
      )}
    </main>
  );
}
function Quiet({ lane }) {
  const { live } = useShop(),
    [, Icon, title] = LANES[lane];
  return (
    <Empty
      icon={Icon}
      title={title}
      text={
        lane !== "cooking"
          ? undefined
          : live.state.open
            ? "New orders ring here. Keep this screen open."
            : live.state.reason
      }
    />
  );
}

/** The shop's name, its open switch, and the tools used most during service. */
function Head() {
  const { live, shop, can, menu, setShop, look, prefs } = useShop(),
    { go } = useRouter(),
    say = useSay(),
    [sheet, setSheet] = useState(""),
    open = live.state.open,
    paused = live.pausedUntil > 0,
    hidden = menu.filter(i => !i.on).length,
    close = () => setSheet("");
  const post = useAction(async (path, body, done) => {
    try {
      setShop((await api.post(path, body)).shop);
      await look();
      close();
      if (done) say.toast(done);
    } catch (e) {
      say.fail(e);
    }
  });
  const flip = () =>
    open ? setSheet("pause") : post.run("/shop/open", { on: true }, "You're open for orders");
  const line = open
    ? `Open until ${clock(live.state.closesAt)}`
    : paused
      ? live.pausedFor === "full"
        ? "Paused until an order leaves"
        : `Paused until ${live.pausedUntil - Date.now() < 12 * 36e5 ? clock(live.pausedUntil) : day(live.pausedUntil)}`
      : live.state.reason;
  const tools = [
    [
      "orders",
      <Tile
        key="pause"
        icon={paused ? Play : Pause}
        on={paused}
        onClick={() =>
          paused ? post.run("/shop/open", { on: true }, "You're open again") : setSheet("pause")
        }
        disabled={shop.status !== "live"}
      >
        {paused ? "Open again" : "Pause"}
      </Tile>
    ],
    [
      "orders",
      <Tile key="busy" icon={Flame} on={live.busyUntil > 0} onClick={() => setSheet("busy")}>
        {live.busyUntil ? `Busy +${live.busyExtra}` : "Busy"}
      </Tile>
    ],
    [
      "shop",
      <Tile
        key="auto"
        icon={CheckCheck}
        on={live.autoAccept}
        onClick={async () => {
          if (
            live.autoAccept ||
            (await say.confirm({
              title: "Accept every order by itself?",
              text: `New orders go straight to cooking, ready in ${shop.prep} minutes. Switch dishes off as soon as they run out.`,
              yes: "Turn on"
            }))
          )
            post.run(
              "/shop/profile",
              { autoAccept: !live.autoAccept },
              live.autoAccept ? "You answer each order again" : "New orders are accepted for you"
            );
        }}
      >
        Auto-accept
      </Tile>
    ],
    [
      "stock",
      <Tile key="stock" icon={Ban} badge={hidden} onClick={() => setSheet("stock")}>
        Sold out
      </Tile>
    ],
    [
      "offers",
      <Tile key="offers" icon={BadgePercent} onClick={() => setSheet("offers")}>
        Offers
      </Tile>
    ],
    [
      "staff",
      <Tile key="staff" icon={Users} onClick={() => setSheet("staff")}>
        Staff
      </Tile>
    ],
    [
      "numbers",
      <Tile key="day" icon={ChartNoAxesColumn} onClick={() => setSheet("day")}>
        Day report
      </Tile>
    ],
    [
      "",
      <Tile key="printer" icon={Printer} on={prefs.auto} onClick={() => setSheet("printer")}>
        Printer
      </Tile>
    ],
    [
      "shop",
      <Tile key="hours" icon={Clock3} onClick={() => setSheet("hours")}>
        Hours
      </Tile>
    ]
  ]
    .filter(([duty]) => !duty || can(duty))
    .slice(0, 8);
  return (
    <header className="board-head">
      <div className="board-name">
        <Logo size={48} tone="ink" />
        <div>
          <h1>{shop.name}</h1>
          <p className={cx(open ? "good" : "down")}>{line}</p>
        </div>
        <input
          type="checkbox"
          role="switch"
          className="switch big"
          aria-label="Open for orders"
          checked={open}
          disabled={post.busy || shop.status !== "live"}
          onChange={flip}
        />
      </div>
      <div className="tiles">{tools.map(([, tile]) => tile)}</div>
      <p className="board-today">
        <span>
          <b>{live.today.orders}</b> {live.today.orders === 1 ? "order" : "orders"} today
        </span>
        <span>
          <b>{inr(live.today.sales)}</b> sales
        </span>
        {live.today.cancelled > 0 && (
          <span>
            <b>{live.today.cancelled}</b> cancelled
          </span>
        )}
      </p>
      <PauseSheet open={sheet === "pause"} onClose={close} post={post} />
      <BusySheet open={sheet === "busy"} onClose={close} post={post} />
      <SoldOutSheet open={sheet === "stock"} onClose={close} onMenu={() => go("/menu")} />
      <OffersSheet open={sheet === "offers"} onClose={close} />
      <StaffSheet open={sheet === "staff"} onClose={close} />
      <DaySheet open={sheet === "day"} onClose={close} />
      <PrinterSheet open={sheet === "printer"} onClose={close} />
      <HoursSheet open={sheet === "hours"} onClose={close} />
    </header>
  );
}
const SoundAsk = () => {
  const [, again] = useState(0);
  return (
    <Strip
      tone="warn"
      icon={TriangleAlert}
      onClick={() => {
        wakeSound();
        setTimeout(() => again(n => n + 1), 200);
      }}
    >
      <b>Tap to let new orders ring.</b> Phones stay silent until you touch the screen once.
    </Strip>
  );
};
/** A new restaurant sees what is left to do before it can open. */
function Waiting() {
  const { boot, shop } = useShop(),
    { go } = useRouter(),
    left = boot.todo.filter(t => !t.done).length;
  return (
    <section className="block pending">
      <h2>{left ? `${count(left, "thing")} left before you can open` : "We're checking your details"}</h2>
      <p className="muted">
        {left
          ? "Finish these and we'll check them, usually within a day."
          : "Usually within a day. You'll get a message as soon as you're approved."}
      </p>
      {shop.note && <Strip tone="warn">{shop.note}</Strip>}
      <ul>
        {boot.todo.map(t => (
          <li key={t.id} className={t.done ? "done" : ""}>
            <button type="button" onClick={() => go(t.id === "menu" ? "/menu" : "/shop")}>
              {t.text}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
