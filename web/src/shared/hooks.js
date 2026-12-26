import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

/** Keeps a value in localStorage. Private windows and full storage are fine: it just stops being remembered. */
export function useStored(key, initial) {
  const [value, set] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : JSON.parse(raw);
    } catch {
      return initial;
    }
  });
  const save = useCallback(
    next =>
      set(old => {
        const v = typeof next === "function" ? next(old) : next;
        try {
          localStorage.setItem(key, JSON.stringify(v));
        } catch {}
        return v;
      }),
    [key]
  );
  return [value, save];
}

const cache = new Map(),
  coming = new Map();
function ask(key, load) {
  const job = load().then(data => {
    if (cache.size > 60) cache.delete(cache.keys().next().value);
    cache.set(key, data);
    return data;
  });
  coming.set(key, job);
  const done = () => coming.get(key) === job && coming.delete(key);
  job.then(done, done);
  return job;
}
/** Asks for a screen's data before the screen is there. The screen then joins the same request. */
export const preload = (key, load) => void ask(key, load);
/** Loads data for a screen. A screen seen before shows its last data at once and refreshes behind it. */
export function useLoad(key, load, { keep = true } = {}) {
  const [state, set] = useState(() => ({ key, data: keep ? cache.get(key) : undefined, error: null }));
  const run = useRef(load);
  run.current = load;
  const live = useRef(0);
  const get = useCallback(
    async join => {
      const turn = ++live.current;
      try {
        const data = await ((join && coming.get(key)) || ask(key, () => run.current()));
        if (turn === live.current) set({ key, data, error: null });
        return data;
      } catch (error) {
        if (turn === live.current) set(s => ({ key, data: s.key === key ? s.data : undefined, error }));
        return undefined;
      }
    },
    [key]
  );
  const refresh = useCallback(() => get(false), [get]);
  useEffect(() => {
    if (key === null) return undefined;
    set(s => (s.key === key ? s : { key, data: keep ? cache.get(key) : undefined, error: null }));
    get(true); // two parts of a screen that need the same data share one request
    return () => {
      live.current++;
    };
  }, [key, get]);
  const put = useCallback(
    next =>
      set(s => {
        const data = typeof next === "function" ? next(s.data) : next;
        cache.set(key, data);
        return { ...s, data };
      }),
    [key]
  );
  return {
    data: state.key === key ? state.data : keep ? cache.get(key) : undefined,
    error: state.key === key ? state.error : null,
    refresh,
    put
  };
}
export const forget = part => {
  for (const k of cache.keys()) if (String(k).startsWith(part)) cache.delete(k);
};

/** Repeats a job while the page is visible, slower when it's hidden, and at once when someone comes back to it. */
export function usePoll(job, ms, { hidden = 0, on = true } = {}) {
  const run = useRef(job);
  run.current = job;
  useEffect(() => {
    if (!on || !ms) return undefined;
    let timer,
      stopped = false,
      busy = false;
    const next = () => {
      clearTimeout(timer);
      const wait = document.hidden ? hidden : ms;
      if (!stopped && wait) timer = setTimeout(tick, wait);
    };
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        await run.current();
      } catch {}
      busy = false;
      next();
    };
    const wake = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        tick();
      } else next();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("agamani:poke", wake);
    next();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("agamani:poke", wake);
    };
  }, [ms, hidden, on]);
}
/** The height of an element, kept up to date as its content changes. */
export function useHeight(ref) {
  const [height, set] = useState(0);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => set(Math.round(e.target.getBoundingClientRect().height)));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return height;
}
export function useNow(every = 1000) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}
export function useDebounced(value, ms = 180) {
  const [v, set] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => set(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
const onlineEvents = fn => {
  window.addEventListener("online", fn);
  window.addEventListener("offline", fn);
  return () => {
    window.removeEventListener("online", fn);
    window.removeEventListener("offline", fn);
  };
};
export const useOnline = () => useSyncExternalStore(onlineEvents, () => navigator.onLine !== false);
/** Runs one async action at a time and hands back { busy, error, run }. */
export function useAction(fn) {
  const [state, set] = useState({ busy: false, error: null });
  const job = useRef(fn),
    lock = useRef(false);
  job.current = fn;
  const run = useCallback(async (...args) => {
    if (lock.current) return undefined;
    lock.current = true;
    set({ busy: true, error: null });
    try {
      const r = await job.current(...args);
      set({ busy: false, error: null });
      return r;
    } catch (error) {
      set({ busy: false, error });
      return undefined;
    } finally {
      lock.current = false;
    }
  }, []);
  return { ...state, run, clear: () => set({ busy: false, error: null }) };
}
/** Browsers only allow vibration after the first tap. */
export const buzz = (ms = 10) => {
  if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ms);
};
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
