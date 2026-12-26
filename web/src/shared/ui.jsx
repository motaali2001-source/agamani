import {
  Component,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft, ChevronRight, Minus, Plus, Star, X } from "lucide-react";
import { inr, count } from "../../../lib/core/util.js";
import { STEPS } from "../../../lib/core/flow.js";
import { api } from "./api.js";
import { buzz } from "./hooks.js";
import { useBackCloses } from "./layers.js";

const cx = (...list) => list.filter(Boolean).join(" ");
export { cx };

/* ---------- the shiuli flower: brand mark, loader and order progress ---------- */
const PETAL =
  "M0-5.2C-5.4-9.6-6.6-17.4-2.4-23.4c1-1.4 2.2-1.5 2.9-.1.6 1.2 1.7 1 2.6-.2 5.2 5.6 4.4 14-3.1 18.5Z";
export function Flower({ size = 32, lit = 6, now = -1, spin = false, label }) {
  return (
    <svg
      className={cx("flower", spin && "spin")}
      width={size}
      height={size}
      viewBox="-26 -26 52 52"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {Array.from({ length: 6 }, (_, i) => (
        <path
          key={i}
          d={PETAL}
          transform={`rotate(${i * 60})`}
          className={cx("petal", i < lit && "lit", i === now && "now")}
        />
      ))}
      <circle r="4.6" className="heart" />
    </svg>
  );
}
/** Six petals, one for each step from the order being placed to it being handed over. */
export function Progress({ petals, big = false }) {
  const step = STEPS[Math.max(0, petals - 1)];
  return (
    <Flower
      size={big ? 88 : 40}
      lit={petals}
      now={petals < 6 ? petals - 1 : -1}
      label={`${step}, step ${petals} of 6`}
    />
  );
}
export const Loader = ({ text = "" }) => (
  <div className="loader" role="status">
    <Flower size={44} lit={0} spin />
    <span className={text ? "" : "hush"}>{text || "Loading"}</span>
  </div>
);

/* ---------- buttons and small controls ---------- */
export function Button({
  kind = "main",
  size = "",
  busy = false,
  wide = false,
  icon: Icon,
  children,
  className,
  ...rest
}) {
  return (
    <button
      type="button"
      className={cx("btn", `btn-${kind}`, size && `btn-${size}`, wide && "btn-wide", className)}
      disabled={busy || rest.disabled}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy ? (
        <Flower size={22} lit={0} spin />
      ) : (
        Icon && <Icon size={size === "small" ? 17 : 20} aria-hidden />
      )}
      {children && <span>{children}</span>}
    </button>
  );
}
export const IconButton = ({ icon: Icon, label, size = 22, className, ...rest }) => (
  <button type="button" className={cx("icon-btn", className)} aria-label={label} title={label} {...rest}>
    <Icon size={size} aria-hidden />
  </button>
);
export function Switch({ on, onChange, label, note, disabled }) {
  return (
    <label className={cx("switch-row", disabled && "off")}>
      <span className="switch-text">
        <span>{label}</span>
        {note && <small>{note}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="switch"
        checked={on}
        disabled={disabled}
        onChange={e => {
          buzz();
          onChange(e.target.checked);
        }}
      />
    </label>
  );
}
export function Stepper({ value, onChange, min = 0, max = 20, label, small = false, busy = false }) {
  const step = n => {
    buzz();
    onChange(Math.min(max, Math.max(min, value + n)));
  };
  return (
    <div className={cx("stepper", small && "small")} role="group" aria-label={label}>
      <button
        type="button"
        onClick={() => step(-1)}
        disabled={busy || value <= min}
        aria-label={`Remove one ${label}`}
      >
        <Minus size={16} aria-hidden />
      </button>
      <output aria-live="polite" key={value}>
        {value}
      </output>
      <button
        type="button"
        onClick={() => step(1)}
        disabled={busy || value >= max}
        aria-label={`Add one ${label}`}
      >
        <Plus size={16} aria-hidden />
      </button>
    </div>
  );
}
export function Field({ label, note, error, children, as = "input", className, ...rest }) {
  const id = useId(),
    Tag = as;
  return (
    <div className={cx("field", error && "bad", className)}>
      <label htmlFor={id}>{label}</label>
      {children ? (
        children({ id, "aria-invalid": !!error, "aria-describedby": error || note ? id + "n" : undefined })
      ) : (
        <Tag
          id={id}
          aria-invalid={!!error}
          aria-describedby={error || note ? id + "n" : undefined}
          {...rest}
        />
      )}
      {(error || note) && (
        <p id={id + "n"} className={error ? "error" : "note"} role={error ? "alert" : undefined}>
          {error || note}
        </p>
      )}
    </div>
  );
}
/** Prices are typed in rupees and kept in paise. */
export function RupeeField({ label, value, onChange, note, error, ...rest }) {
  const [text, set] = useState(value ? String(value / 100) : value === 0 ? "0" : ""),
    last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      set(value || value === 0 ? String(value / 100) : "");
    }
  }, [value]);
  return (
    <Field label={label} note={note} error={error}>
      {a => (
        <div className="rupee">
          <span aria-hidden>₹</span>
          <input
            {...a}
            {...rest}
            inputMode="decimal"
            value={text}
            onChange={e => {
              const t = e.target.value
                .replace(/[^\d.]/g, "")
                .replace(/(\..*)\./g, "$1")
                .replace(/(\.\d\d).+/, "$1");
              set(t);
              last.current = t === "" ? 0 : Math.round(Number(t) * 100);
              onChange(last.current);
            }}
          />
        </div>
      )}
    </Field>
  );
}
export function Segmented({ value, onChange, options, label }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text, count]) => (
        <button
          type="button"
          key={v}
          role="radio"
          aria-checked={v === value}
          onClick={() => {
            buzz();
            onChange(v);
          }}
        >
          {text}
          {count ? <em>{count}</em> : null}
        </button>
      ))}
    </div>
  );
}
export const Chip = ({ on, children, icon: Icon, ...rest }) => (
  <button
    type="button"
    className={cx("chip", on && "on")}
    aria-pressed={on === undefined ? undefined : !!on}
    {...rest}
  >
    {Icon && <Icon size={15} aria-hidden />}
    {children}
  </button>
);

/* ---------- food bits ---------- */
const DIET = { veg: "Vegetarian", egg: "Contains egg", nonveg: "Non-vegetarian" };
export const Diet = ({ kind }) => (
  <span className={`diet ${kind}`} role="img" aria-label={DIET[kind]} title={DIET[kind]}>
    <i />
  </span>
);
export const Rating = ({ value, votes, big }) =>
  value ? (
    <span className={cx("rating", big && "big", value < 3 ? "low" : value < 4 ? "mid" : "")}>
      <Star size={big ? 15 : 12} fill="currentColor" aria-hidden />
      {value.toFixed(1)}
      {votes !== undefined && <span className="votes">({votes})</span>}
    </span>
  ) : (
    <span className={cx("rating new", big && "big")}>New</span>
  );
export function StarPicker({ value, onChange, label }) {
  return (
    <div className="stars" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map(n => (
        <button
          type="button"
          key={n}
          role="radio"
          aria-checked={value === n}
          aria-label={count(n, "star")}
          className={n <= value ? "on" : ""}
          onClick={() => {
            buzz(15);
            onChange(n);
          }}
        >
          <Star size={34} fill="currentColor" aria-hidden />
        </button>
      ))}
    </div>
  );
}
/** A photo that keeps its place while loading, then fades in. Falls back to the flower if it can't load. */
export function Photo({ src, alt = "", eager = false, className, style }) {
  const [state, set] = useState(src ? "wait" : "none"),
    img = useRef(null);
  useLayoutEffect(() => {
    if (img.current?.complete && img.current.naturalWidth) set("ok");
    else set(src ? "wait" : "none");
  }, [src]);
  return (
    <span className={cx("photo", state, className)} style={style}>
      {src && state !== "none" ? (
        <img
          ref={img}
          src={src}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : undefined}
          decoding="async"
          onLoad={() => set("ok")}
          onError={() => set("none")}
        />
      ) : (
        <Flower size={38} lit={0} />
      )}
    </span>
  );
}
export const Money = ({ value, was }) => (
  <span className="money">
    {was > value && <s>{inr(was)}</s>}
    {inr(value)}
  </span>
);

/* ---------- sheets, questions, messages ---------- */
const FOCUS = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex="0"]';
/** A panel that slides up on phones and sits in the middle on wide screens. Closes by swipe, Escape, the backdrop or the back button. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  foot,
  tall = false,
  wide = false,
  plain = false,
  className
}) {
  const [here, setHere] = useState(open),
    [out, setOut] = useState(false),
    box = useRef(null),
    drag = useRef(null),
    titleId = useId();
  useBackCloses(open, onClose);
  useEffect(() => {
    if (open) {
      setHere(true);
      setOut(false);
      return undefined;
    }
    if (!here) return undefined;
    setOut(true);
    const t = setTimeout(() => setHere(false), 260);
    return () => clearTimeout(t);
  }, [open]);
  useEffect(() => {
    if (!here || !open) return undefined;
    const before = document.activeElement,
      y = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const first = box.current?.querySelector("[data-autofocus]") || box.current;
    first?.focus({ preventScroll: true });
    const key = e => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
      if (e.key !== "Tab" || !box.current) return;
      const f = [...box.current.querySelectorAll(FOCUS)].filter(x => x.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) {
        e.preventDefault();
        f.at(-1).focus();
      } else if (!e.shiftKey && document.activeElement === f.at(-1)) {
        e.preventDefault();
        f[0].focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = y;
      before?.focus?.({ preventScroll: true });
    };
  }, [here, open]);
  if (!here) return null;
  const down = e => {
    if (e.pointerType === "mouse" || matchMedia("(min-width: 760px)").matches) return;
    drag.current = { y: e.clientY, t: e.timeStamp, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const moveTo = e => {
    const d = drag.current;
    if (!d) return;
    d.dy = Math.max(0, e.clientY - d.y);
    box.current.style.transform = `translateY(${d.dy}px)`;
    box.current.style.transition = "none";
  };
  const up = e => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    box.current.style.transition = "";
    box.current.style.transform = "";
    if (d.dy > 110 || (d.dy > 30 && d.dy / (e.timeStamp - d.t) > 0.5)) onClose();
  };
  return createPortal(
    <div className={cx("sheet-wrap", out && "out")}>
      <div className="sheet-back" onClick={onClose} />
      <section
        ref={box}
        className={cx("sheet", tall && "tall", wide && "wide", plain && "plain", className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
      >
        <header
          className="sheet-top"
          onPointerDown={down}
          onPointerMove={moveTo}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <i className="grip" aria-hidden />
          {title && <h2 id={titleId}>{title}</h2>}
        </header>
        <IconButton icon={X} label="Close" className="sheet-close" onClick={onClose} />
        <div className="sheet-body">{children}</div>
        {foot && <footer className="sheet-foot">{foot}</footer>}
      </section>
    </div>,
    document.body
  );
}

const Say = createContext(null);
export function Messages({ children }) {
  const [list, set] = useState([]),
    [ask, setAsk] = useState(null);
  const toast = useCallback((text, { bad = false, action, ms } = {}) => {
    const id = Math.random();
    set(l => [...l.slice(-1), { id, text, bad, action }]);
    setTimeout(() => set(l => l.filter(t => t.id !== id)), ms || (action ? 6000 : bad ? 4600 : 2800));
  }, []);
  /** await confirm({ title, text, yes, no, danger }) gives true or false. */
  const confirm = useCallback(q => new Promise(done => setAsk({ ...q, done })), []);
  const end = v => {
    ask?.done(v);
    setAsk(null);
  };
  const value = useMemo(
    () => ({
      toast,
      confirm,
      fail: e => {
        console.warn(e);
        buzz([30, 40, 30]);
        toast(e?.message || "Something went wrong. Please try again.", { bad: true });
      }
    }),
    [toast, confirm]
  );
  const kept = useRef(null);
  if (ask) kept.current = ask;
  const q = ask || kept.current || {};
  return (
    <Say.Provider value={value}>
      {children}
      <Sheet
        open={!!ask}
        onClose={() => end(false)}
        title={q.title}
        plain
        foot={
          <div className="pair">
            <Button kind="quiet" onClick={() => end(false)}>
              {q.no || "Go back"}
            </Button>
            <Button kind={q.danger ? "danger" : "main"} onClick={() => end(true)}>
              {q.yes || "Yes"}
            </Button>
          </div>
        }
      >
        {q.text && <p className="ask-text">{q.text}</p>}
      </Sheet>
      {createPortal(
        <div className="toasts" role="status" aria-live="polite">
          {list.map(t => (
            <div key={t.id} className={cx("toast", t.bad && "bad")}>
              {t.bad ? <X size={18} aria-hidden /> : <Check size={18} aria-hidden />}
              <span>{t.text}</span>
              {t.action && (
                <button
                  type="button"
                  onClick={() => {
                    t.action.run();
                    set(l => l.filter(x => x.id !== t.id));
                  }}
                >
                  {t.action.text}
                </button>
              )}
            </div>
          ))}
        </div>,
        document.body
      )}
    </Say.Provider>
  );
}
export const useSay = () => useContext(Say);

/* ---------- page furniture ---------- */
export const TopBar = ({ title, onBack, children, line = true }) => (
  <header className={cx("topbar", line && "ruled")}>
    {onBack && <IconButton icon={ChevronLeft} label="Back" size={26} onClick={onBack} />}
    <h1>{title}</h1>
    <div className="topbar-end">{children}</div>
  </header>
);
export const Empty = ({ icon: Icon, photo, title, text, children }) => (
  <div className="empty">
    {photo ? (
      <Photo src={photo} className="empty-photo" />
    ) : Icon ? (
      <span className="empty-icon">
        <Icon size={30} aria-hidden />
      </span>
    ) : (
      <Flower size={64} lit={6} />
    )}
    <h2>{title}</h2>
    {text && <p>{text}</p>}
    {children}
  </div>
);
export const Failed = ({ error, retry }) => (
  <Empty title={error?.code === "offline" ? "No connection" : "This didn't load"} text={error?.message}>
    {retry && (
      <Button kind="quiet" onClick={retry}>
        Try again
      </Button>
    )}
  </Empty>
);
export const Row = ({ icon: Icon, title, text, end, onClick, danger, href, children }) => {
  const Tag = href ? "a" : onClick ? "button" : "div";
  return (
    <Tag
      className={cx("row", danger && "danger")}
      onClick={onClick}
      href={href}
      type={Tag === "button" ? "button" : undefined}
    >
      {Icon && (
        <span className="row-icon">
          <Icon size={20} aria-hidden />
        </span>
      )}
      <span className="row-text">
        <b>{title}</b>
        {text && <small>{text}</small>}
        {children}
      </span>
      {end !== undefined ? (
        <span className="row-end">{end}</span>
      ) : (
        (onClick || href) && <ChevronRight size={18} className="row-go" aria-hidden />
      )}
    </Tag>
  );
};
export const Bones = ({ kind = "card", count = 3 }) => (
  <div className={`bones ${kind}`} aria-hidden>
    {Array.from({ length: count }, (_, i) => (
      <i key={i} />
    ))}
  </div>
);

/** Drag the handle across to confirm. A keyboard or switch user can press Enter on it instead. */
export function Slide({ children, onDone, busy, disabled, tone = "" }) {
  const track = useRef(null),
    grab = useRef(null),
    [x, setX] = useState(0),
    [done, setDone] = useState(false);
  useEffect(() => {
    if (!busy) {
      setDone(false);
      setX(0);
    }
  }, [busy, children]);
  const reach = () => track.current.offsetWidth - 60;
  const finish = async () => {
    setDone(true);
    setX(reach());
    buzz(25);
    if ((await onDone()) === false) {
      setDone(false);
      setX(0);
    }
  };
  return (
    <div
      className={cx("slide", tone, done && "done", disabled && "off")}
      ref={track}
      style={{ "--x": `${x}px` }}
    >
      <span className="slide-text">{busy || done ? "One moment" : children}</span>
      <button
        type="button"
        className="slide-knob"
        disabled={disabled || busy || done}
        aria-label={typeof children === "string" ? children : "Confirm"}
        onPointerDown={e => {
          grab.current = e.clientX - x;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => {
          if (grab.current !== null) setX(Math.min(reach(), Math.max(0, e.clientX - grab.current)));
        }}
        onPointerUp={() => {
          if (grab.current === null) return;
          grab.current = null;
          if (x > reach() * 0.82) finish();
          else setX(0);
        }}
        onPointerCancel={() => {
          grab.current = null;
          setX(0);
        }}
        onKeyDown={e => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            finish();
          }
        }}
      >
        {busy || done ? <Flower size={26} lit={0} spin /> : <ChevronRight size={28} aria-hidden />}
      </button>
    </div>
  );
}
/** One box per digit, over a single real input so paste, autofill and screen readers all work. */
export function CodeInput({ length = 6, value, onChange, onDone, label, error }) {
  const ref = useRef(null);
  return (
    <label className={cx("code", error && "bad")} onClick={() => ref.current?.focus()}>
      <span className="hush">{label}</span>
      <input
        ref={ref}
        data-autofocus
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d*"
        maxLength={length}
        value={value}
        onChange={e => {
          const v = e.target.value.replace(/\D/g, "").slice(0, length);
          onChange(v);
          if (v.length === length) onDone?.(v);
        }}
      />
      <span className="code-boxes" aria-hidden>
        {Array.from({ length }, (_, i) => (
          <i key={i} className={cx(i === value.length && "at", value[i] && "has")}>
            {value[i] || ""}
          </i>
        ))}
      </span>
    </label>
  );
}

/** Shows a calm message instead of a blank page, and reports what broke. */
export class Guard extends Component {
  state = { broken: null };
  static getDerivedStateFromError(broken) {
    return { broken };
  }
  componentDidCatch(e, info) {
    console.error(e);
    api
      .post("/oops", {
        app: this.props.app,
        message: String(e?.message || e),
        where: String(info?.componentStack || "")
          .split("\n")
          .slice(1, 4)
          .join(" ")
      })
      .catch(() => {});
  }
  render() {
    return this.state.broken ? (
      <Empty title="Something broke on this screen" text="It has been reported. Reloading usually fixes it.">
        <Button onClick={() => location.reload()}>Reload</Button>
      </Empty>
    ) : (
      this.props.children
    );
  }
}
