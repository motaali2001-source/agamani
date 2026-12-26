import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "../shared/api.js";
import { usePoll } from "../shared/hooks.js";
import { chime, hush, ring, stayAwake } from "../shared/device.js";
// The restaurant app's shared state: the shop, its menu, and the live orders, checked every few seconds.

const Ctx = createContext(null);
export const useShop = () => useContext(Ctx);

export function ShopStore({ children }) {
  const [boot, setBoot] = useState(null),
    [error, setError] = useState(null),
    [live, setLive] = useState(null),
    known = useRef(new Map());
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
  const look = useCallback(async () => {
    const l = await api.get("/shop/live");
    for (const o of l.orders) {
      const was = known.current.get(o.id);
      if (was && was !== o.stage && o.stage === "at_shop") chime("ping");
      known.current.set(o.id, o.stage);
    }
    setLive({ ...l, skew: l.now - Date.now() });
    return l;
  }, []);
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

  const setShop = shop => setBoot(b => ({ ...b, shop }));
  const setItem = (item, gone = false) =>
    setBoot(b => ({
      ...b,
      menu: gone
        ? b.menu.filter(i => i.id !== item.id)
        : b.menu.some(i => i.id === item.id)
          ? b.menu.map(i => (i.id === item.id ? item : i))
          : [...b.menu, item]
    }));
  /** Does something to an order and shows the answer straight away. */
  const act = useCallback(
    async (id, what, body) => {
      const { order } = await api.post(`/shop/orders/${id}/${what}`, body);
      setLive(l => ({
        ...l,
        orders: ["cancelled", "delivered"].includes(order.status)
          ? l.orders.filter(o => o.id !== id)
          : l.orders.map(o => (o.id === id ? order : o))
      }));
      look().catch(() => {});
      return order;
    },
    [look]
  );
  return (
    <Ctx.Provider
      value={{
        boot,
        error,
        refresh,
        shop: boot?.shop,
        menu: boot?.menu || [],
        live,
        look,
        act,
        setShop,
        setItem,
        setBoot
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
