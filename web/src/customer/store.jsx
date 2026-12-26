import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { inr } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { buzz, forget, useStored } from "../shared/hooks.js";
import { useSay } from "../shared/ui.jsx";
// What every customer screen shares: who is signed in, where food goes, and the cart.

const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

const EMPTY = {
  place: null,
  lines: [],
  coupon: "",
  tip: 0,
  kitchen: "",
  cutlery: false,
  leave: false,
  doorNote: ""
};
export const lineKey = l =>
  [l.id, l.size || "", [...(l.extras || [])].sort().join("+"), l.note || ""].join("|");
export const cartCount = cart => cart.lines.reduce((n, l) => n + l.qty, 0);
export const cartTotal = cart => cart.lines.reduce((n, l) => n + l.qty * l.unit, 0);

export function Store({ children }) {
  const say = useSay(),
    [boot, setBoot] = useState(null),
    [error, setError] = useState(null);
  const [spot, setSpot] = useStored("ag-spot", null),
    [cart, setCart] = useStored("ag-cart", EMPTY),
    [veg, setVeg] = useStored("ag-veg", false);
  const [ask, setAsk] = useState({ place: false, sign: false }),
    waiting = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const b = await api.get("/boot");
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

  /** Resolves to true once someone is signed in, or false if they closed the form. */
  const needUser = useCallback(
    () =>
      boot?.user?.name
        ? Promise.resolve(true)
        : new Promise(done => {
            waiting.current = done;
            setAsk(a => ({ ...a, sign: true }));
          }),
    [boot?.user?.name]
  );
  const endSignIn = useCallback(ok => {
    setAsk(a => ({ ...a, sign: false }));
    waiting.current?.(ok);
    waiting.current = null;
  }, []);

  const addLine = useCallback(
    async (place, line) => {
      if (cart.lines.length && cart.place?.id !== place.id) {
        const swap = await say.confirm({
          title: "Start a new cart?",
          text: `Your cart has food from ${cart.place.name}. One order can come from one kitchen.`,
          yes: "Start new cart",
          no: "Keep it"
        });
        if (!swap) return false;
      }
      buzz(12);
      setCart(old => {
        const base = old.place?.id === place.id ? old : { ...EMPTY, cutlery: old.cutlery },
          key = lineKey(line),
          same = base.lines.find(l => l.key === key);
        const lines = same
          ? base.lines.map(l => (l.key === key ? { ...l, qty: Math.min(20, l.qty + line.qty) } : l))
          : [...base.lines, { ...line, key }];
        return {
          ...base,
          place: { id: place.id, slug: place.slug, name: place.name, photo: place.photo },
          lines
        };
      });
      return true;
    },
    [cart.lines.length, cart.place?.id, cart.place?.name, say, setCart]
  );
  const setQty = useCallback(
    (key, qty) =>
      setCart(old => {
        const lines =
          qty > 0
            ? old.lines.map(l => (l.key === key ? { ...l, qty } : l))
            : old.lines.filter(l => l.key !== key);
        return lines.length ? { ...old, lines } : { ...EMPTY, cutlery: old.cutlery };
      }),
    [setCart]
  );
  const changeCart = useCallback(patch => setCart(old => ({ ...old, ...patch })), [setCart]);
  const clearCart = useCallback(() => setCart(old => ({ ...EMPTY, cutlery: old.cutlery })), [setCart]);

  const where = useMemo(
    () =>
      spot ||
      (boot
        ? {
            ...boot.settings.city,
            label: boot.settings.city.name,
            area: "Set your exact location",
            guess: true
          }
        : null),
    [spot, boot]
  );
  const chooseSpot = useCallback(
    s => {
      setSpot(s);
      forget("home");
      setAsk(a => ({ ...a, place: false }));
    },
    [setSpot]
  );
  const toggleFav = useCallback(
    async id => {
      if (!(await needUser())) return;
      const on = !(boot?.favs || []).includes(id);
      buzz(12);
      setBoot(b => ({ ...b, favs: on ? [...b.favs, id] : b.favs.filter(x => x !== id) }));
      api.post("/favs", { rid: id, on }).catch(say.fail);
    },
    [boot?.favs, needUser, say]
  );

  const value = {
    boot,
    error,
    refresh,
    setBoot,
    user: boot?.user || null,
    settings: boot?.settings,
    spot: where,
    chooseSpot,
    cart,
    addLine,
    setQty,
    changeCart,
    clearCart,
    veg,
    setVeg,
    toggleFav,
    favs: boot?.favs || [],
    needUser,
    endSignIn,
    asking: ask,
    openPlaces: () => setAsk(a => ({ ...a, place: true })),
    closePlaces: () => setAsk(a => ({ ...a, place: false })),
    money: inr
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
