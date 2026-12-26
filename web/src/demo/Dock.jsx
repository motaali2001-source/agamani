import { useEffect, useState } from "react";
import { Bike, BellRing, Gauge, RotateCcw, Store, UtensilsCrossed } from "lucide-react";
import { demoHelper } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { Button, Row, Sheet, Switch, useSay } from "../shared/ui.jsx";
import "./dock.css";
// Shown only while the site runs without a database: moves between the four apps and sends practice orders.

const APPS = [
  ["/", "Customer app", "Order food and follow it", UtensilsCrossed],
  ["/restaurant", "Restaurant app", "Accept and cook orders", Store],
  ["/rider", "Rider app", "Collect and deliver", Bike],
  ["/admin", "Owner panel", "Run the whole platform", Gauge]
];
export default function Dock({ app }) {
  const [open, setOpen] = useState(false),
    [shops, setShops] = useState([]),
    [note, setNote] = useState(null),
    demo = demoHelper(),
    [robots, setRobots] = useState(demo.crew.isOn()),
    say = useSay();
  useEffect(() => {
    if (open && app === "/restaurant") demo.shops().then(setShops);
  }, [open]);
  useEffect(() => {
    const mine = { "/": "user", "/restaurant": "resto", "/rider": "rider", "/admin": "admin" }[app];
    const hear = e => {
      if (e.detail.kind !== mine || (e.detail.ring && mine !== "user")) return; // a ringing order already fills the screen
      setNote(e.detail);
      setTimeout(() => setNote(n => (n === e.detail ? null : n)), 4500);
    };
    window.addEventListener("agamani:tell", hear);
    return () => window.removeEventListener("agamani:tell", hear);
  }, [app]);
  const send = useAction(async () => {
    try {
      await demo.crew.sendOrder(app === "/restaurant");
      setOpen(false);
      if (app !== "/restaurant") say.toast("A practice customer has ordered"); // there, the order itself fills the screen
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <>
      <button type="button" className="dock" onClick={() => setOpen(true)}>
        <i />
        <span>This is a demo</span>
        <b>Switch app</b>
      </button>
      {note && (
        <div className="dock-note" role="status">
          <BellRing size={19} aria-hidden />
          <span>
            <b>{note.title}</b>
            {note.body}
          </span>
        </div>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="You're trying Agamani">
        <p className="muted">
          Everything here runs inside this browser. No real orders, calls or payments. Open two apps side by
          side, or let the robots play the other people.
        </p>
        {APPS.map(([to, name, text, Icon]) => (
          <Row
            key={to}
            icon={Icon}
            title={name}
            text={text}
            end={to === app ? "Open now" : undefined}
            href={to === app ? undefined : to}
          />
        ))}
        {app === "/restaurant" && shops.length > 0 && (
          <label className="field dock-shop">
            <span>Show the app as</span>
            <select
              defaultValue={localStorage.getItem("ag-demo-shop") || ""}
              onChange={e => {
                demo.pickShop(e.target.value);
                location.reload();
              }}
            >
              <option value="">The kitchen with an order</option>
              {shops.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <Switch
          on={robots}
          onChange={v => {
            demo.crew.set(v);
            setRobots(v);
          }}
          label="Robots play everyone else"
          note="They accept, cook and ride when you don't"
        />
        <div className="pair dock-acts">
          <Button kind="night" busy={send.busy} onClick={send.run}>
            Send a test order
          </Button>
          <Button kind="quiet" icon={RotateCcw} onClick={demo.reset}>
            Start again
          </Button>
        </div>
      </Sheet>
    </>
  );
}
