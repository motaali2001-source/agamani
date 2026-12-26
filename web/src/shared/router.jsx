import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { calm } from "./hooks.js";
import { pastLayers } from "./layers.js";
// A small router over the browser's own history. Moving between screens uses View Transitions where the browser has them,
// which is what lets a restaurant's photo grow from its card into its page.

const Ctx = createContext(null);
const plain = s => {
  try {
    return decodeURI(s);
  } catch {
    return s; // a broken % code in the address
  }
};
const read = base => ({
  path: plain(location.pathname).slice(base.length).replace(/\/+$/, "") || "/",
  query: Object.fromEntries(new URLSearchParams(location.search)),
  state: history.state || {}
});

export function Router({ base = "", children }) {
  const [at, set] = useState(() => read(base)),
    scrolls = useRef(new Map()),
    depth = useRef(history.state?.depth || 0);
  const show = useCallback((next, { back = false } = {}) => {
    const paint = () => {
      flushSync(() => set(next));
      window.scrollTo(0, back ? scrolls.current.get(next.state.key) || 0 : 0);
    };
    if (document.startViewTransition && !calm() && !document.hidden) {
      document.documentElement.dataset.move = back ? "back" : "on";
      const move = document.startViewTransition(paint);
      move.ready.catch(() => {}); // the browser may skip the animation, for example when the phone is being turned
      move.finished.finally(() => delete document.documentElement.dataset.move).catch(() => {});
    } else paint();
  }, []);
  useEffect(() => {
    history.scrollRestoration = "manual";
    if (!history.state?.key) history.replaceState({ key: "start", depth: 0 }, "");
    const pop = () => {
      depth.current = history.state?.depth || 0;
      show(read(base), { back: true });
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [base, show]);
  const nav = useMemo(() => {
    const go = (to, { replace = false } = {}) =>
      pastLayers(fromPanel => {
        scrolls.current.set(history.state?.key, window.scrollY);
        if (!replace) depth.current++;
        history[replace || fromPanel ? "replaceState" : "pushState"](
          { key: Math.random().toString(36).slice(2), depth: depth.current },
          "",
          base + (to === "/" && base ? "" : to)
        );
        show(read(base));
      });
    /** Back if there is a screen of ours behind this one; otherwise the given place. */
    const back = (fallback = "/") =>
      depth.current > 0
        ? pastLayers(fromPanel => history.go(fromPanel ? -2 : -1))
        : go(fallback, { replace: true });
    return { go, back };
  }, [base, show]);
  return <Ctx.Provider value={{ ...at, ...nav, base }}>{children}</Ctx.Provider>;
}
export const useRouter = () => useContext(Ctx);
/** Matches "/r/:slug" against the current path; returns the values or null. */
export function match(pattern, path) {
  const a = pattern.split("/"),
    b = path.split("/"),
    out = {};
  if (a.length !== b.length) return null;
  for (let i = 0; i < a.length; i++) {
    if (a[i][0] === ":") out[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return out;
}
export function Link({ to, children, onClick, ...rest }) {
  const { go, base } = useRouter();
  return (
    <a
      href={base + to}
      onClick={e => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault();
        go(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
