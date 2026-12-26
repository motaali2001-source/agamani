import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../shared/api.js";
import { usePoll } from "../shared/hooks.js";

const Ctx = createContext(null);
export const useAdmin = () => useContext(Ctx);
export function AdminStore({ children }) {
  const [boot, setBoot] = useState(null),
    [error, setError] = useState(null),
    [live, setLive] = useState(null),
    [order, openOrder] = useState("");
  const refresh = useCallback(async () => {
    try {
      const b = await api.get("/admin/boot");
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
  const look = useCallback(async () => setLive(await api.get("/admin/live")), []);
  useEffect(() => {
    if (boot) look().catch(() => {});
  }, [!!boot, look]);
  usePoll(look, 5000, { hidden: 30000, on: !!boot });
  return (
    <Ctx.Provider value={{ boot, setBoot, error, refresh, live, look, order, openOrder }}>
      {children}
    </Ctx.Provider>
  );
}
