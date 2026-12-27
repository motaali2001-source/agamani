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
import {
  Bike,
  Check,
  ChevronLeft,
  ChevronRight,
  CookingPot,
  Eye,
  EyeOff,
  MapPinHouse,
  Minus,
  Plus,
  ReceiptText,
  Search,
  ShoppingBag,
  Star,
  UtensilsCrossed,
  X
} from "lucide-react";
import { inr, count } from "../../../lib/core/util.js";
import { STEPS } from "../../../lib/core/flow.js";
import { api } from "./api.js";
import { endSplash } from "./device.js";
import { buzz } from "./hooks.js";
import { useBackCloses } from "./layers.js";
import { BRAND, NAME, POT } from "./mark.js";

const cx = (...list) => list.filter(Boolean).join(" ");
export { cx };

/* ---------- the brand, spinner and order progress ---------- */
const PotShape = ({ go }) => (
  <>
    <path className="pot-lines" d={POT.lines} />
    <path className="pot-body" d={POT.body} />
    {POT.wheels.map(at => (
      <g key={at[0]} transform={`translate(${at.join(" ")})`}>
        <path className="pot-wheel" d={go ? POT.tyre : POT.wheel} />
      </g>
    ))}
  </>
);
/** The pot on wheels, in the colour of the text around it. "go" makes it roll. */
export const Pot = ({ size = 44, go = false }) => (
  <svg className={cx("pot", go && "go")} viewBox={POT.box} height={size} aria-hidden>
    <PotShape go={go} />
  </svg>
);
/** The pot on a tile, like the app's icon. "tone" turns the tile dark, green or plain for the partner apps. */
export const Logo = ({ size = 44, tone = "" }) => (
  <span className={cx("logo", tone)} style={{ "--size": `${size}px` }}>
    <Pot />
  </span>
);
/** The pot and the name, for headers and sign-in. */
export const Brand = ({ height = 34 }) => (
  <svg className="brand" viewBox={BRAND.box} height={height} role="img" aria-label="Agamani">
    <g transform={BRAND.pot}>
      <PotShape />
    </g>
    <path transform={BRAND.name} d={NAME.path} />
  </svg>
);
export const Spinner = ({ size = 22 }) => (
  <span className="spinner" style={{ "--size": `${size}px` }} aria-hidden />
);
const STEP_ICONS = [ReceiptText, CookingPot, ShoppingBag, Bike, MapPinHouse, Check];
/** How far an order is: a ring that fills in six steps, with the current step's picture inside. */
export function Progress({ step, big = false }) {
  const at = Math.min(6, Math.max(1, step)),
    Icon = STEP_ICONS[at - 1];
  return (
    <span
      className={cx("progress", big && "big", at === 6 && "done")}
      style={{ "--part": at / 6 }}
      role="img"
      aria-label={`${STEPS[at - 1]}, step ${at} of 6`}
    >
      <Icon size={big ? 32 : 18} aria-hidden />
    </span>
  );
}
export const Loader = ({ text = "" }) => (
  <div className="loader" role="status">
    <Pot size={70} go />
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
      {busy ? <Spinner /> : Icon && <Icon size={size === "small" ? 17 : 20} aria-hidden />}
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
/** A password that can be looked at while it is typed or pasted. */
export function PasswordField({ label, note, error, className, ...rest }) {
  const [seen, setSeen] = useState(false);
  return (
    <Field label={label} note={note} error={error} className={className}>
      {ids => (
        <span className="peek">
          <input
            type={seen ? "text" : "password"}
            autoCapitalize="none"
            spellCheck={false}
            {...ids}
            {...rest}
          />
          <IconButton
            icon={seen ? EyeOff : Eye}
            size={20}
            label={seen ? "Hide it" : "Show it"}
            onClick={() => setSeen(!seen)}
          />
        </span>
      )}
    </Field>
  );
}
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
/** The same choice as a Segmented, drawn as separate solid buttons that can scroll sideways. Used for lists with counts. */
export function Lanes({ value, onChange, options, label }) {
  return (
    <div className="lanes" role="radiogroup" aria-label={label}>
      {options.map(([v, text, count]) => (
        <button
          type="button"
          key={v}
          role="radio"
          aria-checked={v === value}
          onClick={e => {
            buzz();
            e.currentTarget.scrollIntoView({ block: "nearest", inline: "center" });
            onChange(v);
          }}
        >
          {text}
          {count > 0 && <em>{count}</em>}
        </button>
      ))}
    </div>
  );
}
/** One control in a grid of them: an icon over a word. `on` lights it up, `badge` counts something waiting behind it. */
export const Tile = ({ icon: Icon, children, on, badge, note, ...rest }) => (
  <button type="button" className={cx("tile", on && "on")} aria-pressed={on} {...rest}>
    <Icon size={23} aria-hidden />
    <span>{children}</span>
    {note && <small>{note}</small>}
    {badge > 0 && <i>{badge}</i>}
  </button>
);
/** Where something stands, in one or two words. tone: good, wait, bad, sky or red. */
export const Tag = ({ tone = "", icon: Icon, children }) => (
  <span className={cx("tag", tone)}>
    {Icon && <Icon size={14} aria-hidden />}
    {children}
  </span>
);
/** A line of news across the page. Give it `onClick` and it becomes a button. */
export const Strip = ({ tone = "", icon: Icon, onClick, children, end }) => {
  const Box = onClick ? "button" : "div";
  return (
    <Box className={cx("strip", tone)} onClick={onClick} type={onClick ? "button" : undefined}>
      {Icon && <Icon size={20} aria-hidden />}
      <span>{children}</span>
      {end || (onClick && <ChevronRight size={18} aria-hidden />)}
    </Box>
  );
};
export const Seek = ({ value, onChange, placeholder, label = placeholder, children, ...rest }) => (
  <label className="seek">
    <Search size={20} aria-hidden />
    <input
      type="search"
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={label}
      autoComplete="off"
      {...rest}
    />
    {children}
  </label>
);
/** Numbers side by side. list: [label, value, note, tone]; empty ones are left out. */
export const Figures = ({ list }) => (
  <dl className="figures">
    {list.filter(Boolean).map(([label, value, note, tone]) => (
      <div key={label} className={tone}>
        <dt>{label}</dt>
        <dd>{value}</dd>
        {note && <small>{note}</small>}
      </div>
    ))}
  </dl>
);
/** Lines to choose one thing from, closing whatever they sit in. list: [value, text, note, danger] */
export const Choices = ({ list, onPick, value }) =>
  list.filter(Boolean).map(([v, text, note, danger]) => (
    <button
      key={String(v)}
      type="button"
      className={cx("jump-row", danger && "danger")}
      onClick={() => {
        buzz();
        onPick(v);
      }}
    >
      <span>
        {text}
        {note && <small>{note}</small>}
      </span>
      {value === v && <Check size={20} aria-hidden />}
    </button>
  ));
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
      {value.toFixed(1)}
      <Star size={big ? 15 : 12} fill="currentColor" aria-hidden />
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
/** A photo that keeps its place while loading, then fades in. A plain plate mark stands in if there is none. */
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
        <UtensilsCrossed size={26} aria-hidden />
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
      <Logo size={60} />
    )}
    <h2>{title}</h2>
    {text && <p>{text}</p>}
    {children}
  </div>
);
export const Failed = ({ error, retry }) => (
  <Empty title={error?.code === "offline" ? "No connection" : "This didn't load"} text={error?.message}>
    {retry && (
      <Button kind="line" onClick={retry}>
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
        {busy || done ? <Spinner size={24} /> : <ChevronRight size={28} aria-hidden />}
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
    endSplash();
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
