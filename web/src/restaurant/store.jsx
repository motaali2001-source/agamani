import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "../shared/api.js";
import { usePoll, useStored } from "../shared/hooks.js";
import { chime, hush, ring, stayAwake } from "../shared/device.js";
import { useSay } from "../shared/ui.jsx";
import { PRINT, printTicket } from "./print.js";
// The restaurant app's shared state: the shop, its menu, and the live orders, checked every few seconds.

const Ctx = createContext(null);
export const useShop = () => useContext(Ctx);

export function ShopStore({ children }) {
  const [boot, setBoot] = useState(null),
    [error, setError] = useState(null),
    [live, setLive] = useState(null),
    [prefs, setPrefs] = useStored("ag-printer", PRINT), // this phone's own printing choices
    known = useRef(null), // what each order looked like the last time, to notice what is new
    say = useSay();
  const settings = useRef(prefs);
  settings.current = { ...PRINT, ...prefs };
  const refresh = useCallback(async () => {
    try {
      const b = await api.get("/shop/boot");
      setBoot(b);
      setError(null);
      return b;
    } catch (e) {
      setError(e);
      return null;
    }
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);
  usePoll(refresh, 15 * 60e3, { on: !!boot }); // the app stays open all day; news and settings still arrive
  const print = useCallback(o => printTicket(o, settings.current), []);

  /** Sounds and prints whatever arrived since the last look. */
  const notice = useCallback(
    orders => {
      const before = known.current,
        now = new Map();
      for (const o of orders) {
        const said = o.messages.filter(m => m.from !== "resto").length,
          was = before?.get(o.id);
        now.set(o.id, { stage: o.stage, said });
        if (!before) continue; // the first look: nothing is news
        if (!was && o.auto && o.status === "preparing") {
          for (const wait of [0, 1300, 2600]) setTimeout(() => chime("order"), wait);
          say.toast(`${o.code} was accepted for you`, { ms: 5000 });
          if (settings.current.auto) print(o);
        }
        if (was && was.stage !== o.stage && o.stage === "at_shop") chime("ping");
        if (was && said > was.said) {
          const m = o.messages.at(-1);
          chime("ping");
          say.toast(
            `${o.code}, ${m.from === "user" ? o.customer : m.from === "rider" ? "rider" : "Agamani"}: ${m.text}`,
            { ms: 7000 }
          );
        }
      }
      known.current = now;
    },
    [print, say]
  );
  const look = useCallback(async () => {
    const l = await api.get("/shop/live");
    notice(l.orders);
    setLive({ ...l, skew: l.now - Date.now() });
    return l;
  }, [notice]);
  useEffect(() => {
    if (boot) look().catch(() => {});
  }, [!!boot, look]);
  usePoll(look, 4000, { hidden: 8000, on: !!boot });

  // Rings until every new order has an answer, and keeps the screen on while the kitchen is working.
  const waiting = live?.orders.some(o => o.status === "placed"),
    busy = !!live?.orders.length;
  useEffect(() => {
    if (!waiting) return undefined;
    ring("order");
    return hush;
  }, [waiting]);
  useEffect(() => (busy ? stayAwake() : undefined), [busy]);

  const setShop = shop => setBoot(b => ({ ...b, shop })),
    setMenu = next => setBoot(b => ({ ...b, menu: typeof next === "function" ? next(b.menu) : next }));
  /** Puts changed dishes back in their places; new ones go to the end. */
  const setItems = items =>
    setMenu(menu => {
      const by = new Map(items.map(i => [i.id, i])),
        next = menu.map(i => {
          const n = by.get(i.id);
          by.delete(i.id);
          return n || i;
        });
      return [...next, ...by.values()];
    });
  /** Does something to an order and shows the answer straight away. */
  const act = useCallback(
    async (id, what, body) => {
      const { order } = await api.post(`/shop/orders/${id}/${what}`, body);
      setLive(l => ({
        ...l,
        orders: ["cancelled", "delivered"].includes(order.status)
          ? l.orders.filter(o => o.id !== id)
          : l.orders.map(o => (o.id === id ? { ...order, orders: o.orders } : o))
      }));
      if (what === "accept" && settings.current.auto) print(order);
      look().catch(() => {});
      return order;
    },
    [look, print]
  );
  return (
    <Ctx.Provider
      value={{
        boot,
        error,
        refresh,
        shop: boot?.shop,
        me: boot?.me,
        can: duty => !!boot?.me.can.includes(duty),
        menu: boot?.menu || [],
        live,
        look,
        act,
        setShop,
        setMenu,
        setItems,
        setBoot,
        prefs: settings.current,
        setPrefs,
        print
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
