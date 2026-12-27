import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, query } from "../shared/api.js";
import { buzz, forget, preload, useStored } from "../shared/hooks.js";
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
  doorNote: "",
  other: null // { name, phone } of whoever receives it, when that is someone else
};
export const lineKey = l =>
  [l.id, l.size || "", [...(l.extras || [])].sort().join("+"), l.note || ""].join("|");
export const cartCount = cart => cart.lines.reduce((n, l) => n + l.qty, 0);
export const cartTotal = cart => cart.lines.reduce((n, l) => n + l.qty * l.unit, 0);
/** Starting over with another kitchen. An offer picked while the cart was still empty stays. */
const freshCart = old => ({ ...EMPTY, cutlery: old.cutlery, coupon: old.lines.length ? "" : old.coupon });
/** A line from a past order, the way the cart keeps it. */
const lineAgain = l => ({
  id: l.id,
  name: l.name,
  diet: l.diet,
  photo: l.photo,
  unit: l.unit,
  qty: l.qty,
  size: l.sizeId,
  extras: l.extras.map(e => e.id),
  about: [l.size, ...l.extras.map(e => e.name)].filter(Boolean).join(", "),
  note: l.note || ""
});

const placeKey = (spot, veg) => query({ lat: spot.lat.toFixed(4), lng: spot.lng.toFixed(4), veg });
/** The two requests behind the home screen. */
export const homeAsk = (spot, veg, more = {}) => {
  const ask = `/home${placeKey(spot, veg)}${query(more).replace("?", "&")}`;
  return [`home${ask}`, () => api.get(ask)];
};
export const shelvesAsk = (spot, veg) => {
  const ask = `/shelves${placeKey(spot, veg)}`;
  return [`home${ask}`, () => api.get(ask)];
};

export function Store({ children }) {
  const say = useSay(),
    [boot, setBoot] = useState(null),
    [error, setError] = useState(null);
  const [spot, setSpot] = useStored("ag-spot", null),
    [cart, setCart] = useStored("ag-cart", EMPTY),
    [veg, setVeg] = useStored("ag-veg", false),
    [host, setHost] = useStored("ag-host", false), // prices are hidden while guests choose
    [met, setMet] = useStored("ag-met", false); // they pressed Skip on the welcome screen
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
    // Someone who has been here before gets the home screen's data in the same trip as their account.
    if (spot && location.pathname === "/") {
      preload(...homeAsk(spot, veg));
      preload(...shelvesAsk(spot, veg));
    }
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

  /** Puts dishes in the cart. Resolves to false if someone would rather keep the food they already picked elsewhere. */
  const addLines = useCallback(
    async (place, lines) => {
      if (cart.lines.length && cart.place?.id !== place.id) {
        const swap = await say.confirm({
          title: "Replace cart items?",
          text: `Your cart has food from ${cart.place.name}. One order can come from one restaurant.`,
          yes: "Replace",
          no: "Keep them"
        });
        if (!swap) return false;
      }
      buzz(12);
      setCart(old => {
        const base = old.place?.id === place.id ? old : freshCart(old),
          all = [...base.lines];
        for (const line of lines) {
          const key = lineKey(line),
            at = all.findIndex(l => l.key === key);
          if (at < 0) all.push({ ...line, key });
          else all[at] = { ...all[at], qty: Math.min(20, all[at].qty + line.qty) };
        }
        return {
          ...base,
          place: { id: place.id, slug: place.slug, name: place.name, photo: place.photo },
          lines: all
        };
      });
      return true;
    },
    [cart.lines.length, cart.place?.id, cart.place?.name, say, setCart]
  );
  const addLine = useCallback((place, line) => addLines(place, [line]), [addLines]);
  const orderAgain = useCallback((rest, lines) => addLines(rest, lines.map(lineAgain)), [addLines]);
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
    addLines,
    orderAgain,
    setQty,
    changeCart,
    clearCart,
    veg,
    setVeg,
    host,
    setHost,
    met,
    setMet,
    toggleFav,
    favs: boot?.favs || [],
    needUser,
    endSignIn,
    asking: ask,
    openPlaces: () => setAsk(a => ({ ...a, place: true })),
    closePlaces: () => setAsk(a => ({ ...a, place: false }))
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
