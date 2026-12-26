import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { km } from "../../../lib/core/util.js";
import { api, demoHelper, isDemo } from "../shared/api.js";
import { usePoll } from "../shared/hooks.js";
import { hush, ring, stayAwake } from "../shared/device.js";
// The rider app's shared state: who is riding, where they are, and what they are carrying.

const Ctx = createContext(null);
export const useRide = () => useContext(Ctx);
const SEND_EVERY = 8000,
  MOVED = 0.03;

/** Where the rider has to go next: the kitchen until the food is collected, then the customer. */
export const targetOf = t => (t ? (["to_shop", "at_shop"].includes(t.stage) ? t.rest : t.to) : null);
/** With two orders, everything is collected before anything is delivered. */
const inOrder = trips =>
  [...trips].sort(
    (a, b) => (a.status === "picked_up") - (b.status === "picked_up") || a.accepted - b.accepted
  );

export function RideStore({ children }) {
  const [boot, setBoot] = useState(null),
    [error, setError] = useState(null),
    [live, setLive] = useState(null),
    [spot, setSpot] = useState(null),
    [gps, setGps] = useState(""),
    sent = useRef({ at: 0, spot: null }),
    goal = useRef(null);
  const refresh = useCallback(async () => {
    try {
      const b = await api.get("/ride/boot");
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
    const l = await api.get("/ride/live");
    setLive({ ...l, trips: inOrder(l.trips), skew: l.now - Date.now() });
    return l;
  }, []);
  useEffect(() => {
    if (boot) look().catch(() => {});
  }, [!!boot, look]);
  const online = !!live?.online,
    asked = !!live?.asks.length;
  usePoll(look, online ? 3500 : 20000, { hidden: 10000, on: !!boot });
  useEffect(() => {
    if (!asked) return undefined;
    ring("ask");
    return hush;
  }, [asked]);
  useEffect(() => (online ? stayAwake() : undefined), [online]);

  const moved = useCallback(async (p, now = false) => {
    setSpot(p);
    setGps("");
    const last = sent.current;
    if (!now && Date.now() - last.at < SEND_EVERY && last.spot && km(last.spot, p) < MOVED) return;
    sent.current = { at: Date.now(), spot: p };
    await api.post("/ride/spot", p).catch(() => {});
  }, []);
  const target = targetOf(live?.trips[0]);
  goal.current = target;
  useEffect(() => {
    if (!online) return undefined;
    if (isDemo())
      return demoHelper().crew.driveMe(
        () => goal.current,
        p => moved(p, true)
      );
    if (!navigator.geolocation) return void setGps("This phone can't share its location.");
    const id = navigator.geolocation.watchPosition(
      p => moved({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
      e =>
        setGps(
          e.code === 1
            ? "Location is blocked. Allow it in your browser's settings to get orders."
            : "Your location is weak. Move to an open spot."
        ),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [online, moved]);

  const value = useMemo(
    () => ({
      boot,
      rider: boot?.rider,
      error,
      refresh,
      live,
      look,
      spot,
      gps,
      setRider: rider => setBoot(b => ({ ...b, rider })),
      setOnlineNow: rider => {
        setBoot(b => ({ ...b, rider }));
        setLive(l => l && { ...l, online: rider.online });
      },
      /** Sends one step of a trip and shows the result without waiting for the next check. */
      step: async (id, what, body) => {
        const r = await api.post(`/ride/orders/${id}/${what}`, body);
        if (r.trip)
          setLive(l => ({
            ...l,
            trips: inOrder(
              ["delivered", "cancelled"].includes(r.trip.status)
                ? l.trips.filter(t => t.id !== id)
                : l.trips.some(t => t.id === id)
                  ? l.trips.map(t => (t.id === id ? r.trip : t))
                  : [...l.trips, r.trip]
            )
          }));
        look().catch(() => {});
        return r;
      },
      take: async path => {
        const r = await api.post(path);
        setLive(l => ({
          ...l,
          asks: [],
          trips: inOrder([...l.trips.filter(t => t.id !== r.trip.id), r.trip])
        }));
        look().catch(() => {});
        return r;
      }
    }),
    [boot, error, live, spot, gps, refresh, look]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
