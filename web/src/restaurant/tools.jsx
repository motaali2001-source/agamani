import { useMemo, useState } from "react";
import { Download, Printer } from "lucide-react";
import { DAY, clock, day, inr, ist, count } from "../../../lib/core/util.js";
import { api, saveFile } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import {
  Bones,
  Button,
  Chip,
  Choices,
  Diet,
  Empty,
  Figures,
  Lanes,
  Seek,
  Segmented,
  Sheet,
  Switch,
  useSay
} from "../shared/ui.jsx";
import { useShop } from "./store.jsx";
import { printDay, printTicket, testTicket } from "./print.js";
// What opens from the grid of tools on the first screen.

/** post is the caller's action: it saves, refreshes the board and closes the sheet. */
export const PauseSheet = ({ open, onClose, post }) => (
  <Sheet open={open} onClose={onClose} title="Stop new orders?">
    <p className="muted">Orders you've already accepted carry on.</p>
    <Choices
      list={[
        [30, "For 30 minutes"],
        [60, "For an hour"],
        [120, "For two hours"],
        ["tomorrow", "Until tomorrow", "Opens by itself at your usual time"],
        ["off", "Until I open again", "", true]
      ]}
      onPick={v =>
        post.run(
          "/shop/open",
          { on: false, ...(v === "tomorrow" ? { until: v } : v === "off" ? {} : { minutes: v }) },
          "Orders are paused"
        )
      }
    />
  </Sheet>
);
export function BusySheet({ open, onClose, post }) {
  const { live } = useShop(),
    [extra, setExtra] = useState(10);
  return (
    <Sheet open={open} onClose={onClose} title="Busy kitchen">
      <p className="muted">Customers are promised more time, so food isn't late. Orders keep coming in.</p>
      <h3 className="lab pad-top">Add to every order</h3>
      <div className="wrap">
        {[10, 15, 20, 30].map(m => (
          <Chip key={m} on={extra === m} onClick={() => setExtra(m)}>
            {m} minutes
          </Chip>
        ))}
      </div>
      <h3 className="lab pad-top">For how long</h3>
      <Choices
        list={[
          [30, "30 minutes"],
          [60, "An hour"],
          [120, "Two hours"],
          live.busyUntil > 0 && [0, "Turn it off", `On until ${clock(live.busyUntil)}`, true]
        ]}
        onPick={minutes =>
          post.run(
            "/shop/busy",
            { minutes, extra },
            minutes ? `Customers now see ${extra} more minutes` : "Back to your usual time"
          )
        }
      />
    </Sheet>
  );
}

const BACK = [
  ["tomorrow", "Tomorrow"],
  ["hour", "In an hour"],
  ["evening", "This evening"],
  ["manual", "When I turn it on"]
];
/** Every extra on the menu once, however many dishes offer it. */
export const extrasOf = menu => {
  const by = new Map();
  for (const i of menu)
    for (const g of i.groups)
      for (const o of g.options) {
        const k = o.name.toLowerCase(),
          e = by.get(k) || { name: o.name, dishes: 0, on: true };
        e.dishes++;
        if (o.off) e.on = false;
        by.set(k, e);
      }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
};
/** Switches dishes and extras off and on in a hurry, with one choice for when they come back. */
export function SoldOutSheet({ open, onClose, onMenu }) {
  const { menu, setItems, can } = useShop(),
    say = useSay(),
    [tab, setTab] = useState("dishes"),
    [q, setQ] = useState(""),
    [back, setBack] = useState("tomorrow"),
    words = q.toLowerCase().trim(),
    extras = useMemo(() => extrasOf(menu), [menu]);
  const flip = async (i, on) => {
    setItems([{ ...i, on }]);
    try {
      setItems([(await api.post(`/shop/items/${i.id}/stock`, { on, back })).item]);
    } catch (e) {
      setItems([i]);
      say.fail(e);
    }
  };
  const flipExtra = async (name, on) => {
    try {
      setItems((await api.post("/shop/menu/extra", { name, on })).items);
    } catch (e) {
      say.fail(e);
    }
  };
  const shown = menu
    .filter(i => !words || i.name.toLowerCase().includes(words))
    .sort((a, b) => a.on - b.on || b.sold - a.sold);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="What has run out?"
      tall
      foot={
        can("menu") && (
          <Button
            kind="line"
            wide
            onClick={() => {
              onClose();
              onMenu();
            }}
          >
            Open the full menu
          </Button>
        )
      }
    >
      <div className="on-grey">
        <Segmented
          label="Show"
          value={tab}
          onChange={setTab}
          options={[
            ["dishes", "Dishes", menu.filter(i => !i.on).length],
            ["extras", "Extras", extras.filter(e => !e.on).length]
          ]}
        />
        <div className="seek-edge">
          <Seek value={q} onChange={setQ} placeholder={tab === "dishes" ? "Find a dish" : "Find an extra"} />
        </div>
      </div>
      {tab === "dishes" ? (
        <>
          <h3 className="lab pad-top">Comes back</h3>
          <Lanes label="Comes back" value={back} onChange={setBack} options={BACK} />
          <div className="pad-top">
            {shown.map(i => (
              <label key={i.id} className="switch-row">
                <span className="switch-text">
                  <span>
                    <Diet kind={i.diet} /> {i.name}
                  </span>
                  {!i.on && <small>{i.back > 0 ? `Back ${soon(i.back)}` : "Off until you turn it on"}</small>}
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  className="switch"
                  checked={i.on}
                  onChange={e => flip(i, e.target.checked)}
                />
              </label>
            ))}
          </div>
        </>
      ) : extras.length ? (
        <div className="pad-top">
          <p className="muted">An extra switched off here disappears from every dish that offers it.</p>
          {extras
            .filter(e => !words || e.name.toLowerCase().includes(words))
            .map(e => (
              <Switch
                key={e.name}
                on={e.on}
                onChange={on => flipExtra(e.name, on)}
                label={e.name}
                note={`On ${count(e.dishes, "dish", "dishes")}`}
              />
            ))}
        </div>
      ) : (
        <Empty
          title="No extras on your menu"
          text="Add extras such as cheese or raita while editing a dish."
        />
      )}
    </Sheet>
  );
}
export const soon = t => (t - Date.now() < 20 * 36e5 ? clock(t) : `${day(t)}, ${clock(t)}`);

/** What a day came to, ready to print or download at closing time. */
export function DaySheet({ open, onClose }) {
  const { shop, prefs } = useShop(),
    say = useSay(),
    [date, setDate] = useState(ist(Date.now()).date),
    { data: d } = useLoad(open ? `shop-day${date}` : null, () => api.get(`/shop/day?date=${date}`), {
      keep: false
    }),
    days = [0, 1, 2, 3, 4, 5, 6].map(n => Date.now() - n * DAY);
  const file = useAction(() => saveFile("/shop/file/orders?days=31").catch(say.fail));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Day report"
      tall
      foot={
        <div className="pair">
          <Button kind="line" icon={Download} busy={file.busy} onClick={file.run}>
            Last 31 days
          </Button>
          <Button icon={Printer} disabled={!d} onClick={() => printDay(d, shop, prefs)}>
            Print
          </Button>
        </div>
      }
    >
      <Lanes
        label="Day"
        value={date}
        onChange={setDate}
        options={days.map((t, n) => [ist(t).date, n === 0 ? "Today" : n === 1 ? "Yesterday" : day(t)])}
      />
      {!d ? (
        <div className="pad-top">
          <Bones kind="line" count={4} />
        </div>
      ) : (
        <div className="block day-sheet">
          <Figures
            list={[
              ["You earn", inr(d.net), `after ${inr(d.commission)} commission and GST`, "good"],
              ["Delivered", d.orders, `${d.online} online, ${d.cash} cash`],
              ["Food sold", inr(d.food), d.packing ? `and ${inr(d.packing)} packing` : ""],
              d.cancelled > 0 && ["Cancelled", d.cancelled, "", "bad"],
              d.offers > 0 && ["Your offers", inr(d.offers)]
            ]}
          />
          <h3 className="sub">Dishes sold</h3>
          {d.dishes.map(x => (
            <div key={x.name} className="money-row">
              <b>{x.name}</b>
              <strong>{x.qty}</strong>
            </div>
          ))}
          {!d.dishes.length && <p className="muted">Nothing delivered on this day.</p>}
        </div>
      )}
    </Sheet>
  );
}
/** How this phone or tablet prints. Other people's devices keep their own choices. */
export function PrinterSheet({ open, onClose }) {
  const { prefs, setPrefs, shop } = useShop(),
    set = p => setPrefs({ ...prefs, ...p });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Printer"
      foot={
        <Button kind="line" wide icon={Printer} onClick={() => printTicket(testTicket(shop), prefs)}>
          Print a test ticket
        </Button>
      }
    >
      <p className="muted">
        Works with any printer this device can already print to, by Bluetooth, USB or Wi-Fi.
      </p>
      <Switch
        on={prefs.auto}
        onChange={auto => set({ auto })}
        label="Print every order once it's accepted"
        note="On this device only"
      />
      <Switch on={prefs.big} onChange={big => set({ big })} label="Larger letters" />
      <h3 className="lab pad-top">Paper roll</h3>
      <Segmented
        label="Paper roll"
        value={prefs.width}
        onChange={width => set({ width })}
        options={[
          [58, "58 mm"],
          [80, "80 mm"]
        ]}
      />
      <h3 className="lab pad-top">Copies of each ticket</h3>
      <Segmented
        label="Copies"
        value={prefs.copies}
        onChange={copies => set({ copies })}
        options={[
          [1, "One"],
          [2, "Two"],
          [3, "Three"]
        ]}
      />
    </Sheet>
  );
}
