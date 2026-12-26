import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../shared/api.js";
import { usePoll } from "../shared/hooks.js";
// Who is signed in to the panel, what they may open, and what is happening right now.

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
  const look = useCallback(async () => {
    try {
      setLive(await api.get("/admin/live"));
    } catch (e) {
      if (e.code === "sign_in") refresh(); // signed out from somewhere else
      throw e;
    }
  }, [refresh]);
  useEffect(() => {
    if (boot) look().catch(() => {});
  }, [!!boot, look]);
  usePoll(look, 5000, { hidden: 30000, on: !!boot });
  usePoll(refresh, 60000, { on: !!boot }); // the counts beside the menu
  return (
    <Ctx.Provider
      value={{
        boot,
        setBoot,
        me: boot?.me,
        may: area => !!boot && (area === "team" ? boot.me.owner : !area || boot.me.areas.includes(area)),
        settings: boot?.settings,
        error,
        refresh,
        live,
        look,
        order,
        openOrder
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
