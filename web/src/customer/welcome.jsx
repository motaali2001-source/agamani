import { useEffect, useRef, useState } from "react";
import { POT } from "../shared/mark.js";
import { Brand, cx } from "../shared/ui.jsx";
import { SignInForm } from "./signin.jsx";
import { useStore } from "./store.jsx";
import "./welcome.css";
// The first screen for someone who isn't signed in: banners to swipe through, every way to sign in, and Skip.
// The banners only promise what this site really does: the offer is a live one, and ways to pay are the ones switched on.

const STAY = 5200; // how long a banner stays before the next one rolls in
const art = name => `/food/welcome/${name}.webp`;

/* ---------- the pictures: one idea each, drawn in our own shapes ---------- */
const PLATES = [
  ["thali", 74, 146, 108],
  ["noodles", 318, 160, 88],
  ["momo", 212, 62, 48],
  ["dosa", 312, 32, 36],
  ["biryani", 206, 186, 44]
];
const Plate = ({ name, x = 0, y = 0, r, i = 0 }) => (
  <g transform={`translate(${x} ${y})`}>
    <g className="w-plate" style={{ "--i": i }}>
      <circle r={r} cy={r * 0.08} className="w-shade" />
      <circle r={r} fill="#fff" />
      <image
        href={art(name)}
        x={-r * 0.9}
        y={-r * 0.9}
        width={r * 1.8}
        height={r * 1.8}
        clipPath="url(#w-round)"
      />
    </g>
  </g>
);
const Table = () => (
  <svg className="w-art" viewBox="0 0 390 214" preserveAspectRatio="xMidYMin slice" aria-hidden>
    {PLATES.map(([name, x, y, r], i) => (
      <Plate key={name} {...{ name, x, y, r, i }} />
    ))}
  </svg>
);

const teeth = (x, y, r) => (
  <>
    <circle cx={x} cy={y} r={r * 0.92} />
    {Array.from({ length: 13 }, (_, i) => {
      const a = (i / 13) * Math.PI * 2 + 0.2;
      return <circle key={i} cx={x + Math.cos(a) * r * 0.84} cy={y + Math.sin(a) * r * 0.84} r={r * 0.27} />;
    })}
  </>
);
const CRUMBS = [
  [46, -58, 6],
  [70, -20, 4],
  [28, -76, 4],
  [84, 14, 6],
  [58, 40, 4],
  [-6, -80, 5]
];
/** A price tag with a live offer on it, and somebody's bite taken out of it. */
const Tag = ({ offer }) => {
  const [big, ...rest] = offer.text
    .split(/ up to | above /)[0]
    .replace(" off", " OFF")
    .split(" ");
  return (
    <svg className="w-art" viewBox="0 0 390 300" aria-hidden>
      <g className="w-tag">
        <path className="w-string" d="M84 140C52 96 6 176 -60 96" />
        <g transform="translate(210 136) rotate(-7)">
          <path className="w-tag-shade" d={TAG} transform="translate(6 12)" />
          <path fill="#c8102e" d={TAG} />
          <circle cx="-120" r="13" className="w-hole" />
          <text x="14" y={rest.length ? 20 : 34} fontSize={big.length > 4 ? 80 : 100}>
            {big}
          </text>
          {rest.length > 0 && (
            <text x="14" y="70" fontSize="48">
              {rest.join(" ")}
            </text>
          )}
          <g className="w-bite one">{teeth(156, -92, 52)}</g>
          <g className="w-bite two">{teeth(188, 0, 40)}</g>
          <g transform="translate(150 -60)">
            {CRUMBS.map(([x, y, r], i) => (
              <circle key={i} className="w-crumb" r={r} style={{ "--x": `${x}px`, "--y": `${y}px` }} />
            ))}
          </g>
        </g>
      </g>
    </svg>
  );
};
const TAG = "M-158 0-112-82Q-106-92-94-92H138Q158-92 158-72V72Q158 92 138 92H-94Q-106 92-112 82Z";

/** Our pot, rolling in on rupee coins. */
const Coins = () => (
  <svg className="w-art" viewBox="0 0 390 300" aria-hidden>
    <rect x="-900" y="244" width="2200" height="400" fill="#0f6031" />
    {[0, 1, 2, 3, 4].map(i => (
      <g key={i} className="w-drop" style={{ "--i": i }}>
        <rect x={310 + [0, 4, -2, 3, 1][i]} y={229 - i * 14} width="62" height="13" rx="5" fill="#ff9a24" />
        <rect x={318 + [0, 4, -2, 3, 1][i]} y={234 - i * 14} width="46" height="3" rx="1.5" fill="#d87608" />
      </g>
    ))}
    <g className="w-roll">
      <g transform="translate(40 -14) scale(2.75)">
        <g className="w-bob">
          <path fill="#fff" d={POT.lines} />
          <path fill="#fff" d={POT.body} />
        </g>
        {POT.wheels.map(([x, y]) => (
          <g key={x} transform={`translate(${x} ${y})`}>
            <g className="w-wheel">
              <Coin r={10} />
            </g>
          </g>
        ))}
      </g>
    </g>
  </svg>
);
const Coin = ({ r }) => (
  <>
    <circle r={r} fill="#ff9a24" />
    <circle r={r * 0.8} fill="none" stroke="#d87608" strokeWidth={r * 0.09} />
    <text className="w-rupee" y={r * 0.42} fontSize={r * 1.2}>
      ₹
    </text>
  </>
);

const ICON = {
  shop: "M3 9 5 4h14l2 5M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0",
  home: "m3 11 9-8 9 8M5 9.500V20h5v-6h4v6h5V9.500"
};
const Pin = ({ x, y, kind }) => (
  <g transform={`translate(${x} ${y})`} className={`w-pin ${kind}`}>
    <circle r="50" fill="#fff" />
    <circle r="42" className="w-pin-in" />
    <path d={ICON[kind]} transform="translate(-25 -25) scale(2.1)" />
  </g>
);
const ROAD = "M1133 693 600 1000 334 846 67 1000 334 1154"; // the streets in town.webp
/** A small night town, and the pot finding its way through it. */
const Town = () => (
  <div className="w-town" aria-hidden>
    <img src={art("town")} alt="" decoding="async" />
    <svg viewBox="0 0 1200 1400" preserveAspectRatio="xMidYMid slice">
      <path className="w-road" d={ROAD} />
      <path className="w-road ahead" d={ROAD} pathLength="100" />
      <Pin x={1118} y={640} kind="shop" />
      <Pin x={352} y={1164} kind="home" />
      <g className="w-ride">
        <ellipse className="w-pulse" rx="96" ry="54" />
        <g transform="translate(0 -46)">
          <circle r="66" fill="#fff" />
          <circle r="56" fill="#c8102e" />
          <g transform="translate(-40 -46) scale(.92)">
            <path fill="#fff" d={POT.lines} />
            <path fill="#fff" d={POT.body} />
            {POT.wheels.map(([x, y]) => (
              <circle key={x} cx={x} cy={y} r="7.600" fill="#ff9a24" />
            ))}
          </g>
        </g>
      </g>
    </svg>
  </div>
);

/** A switch as big as dinner: the plate rolls across and turns it green. */
const VegSwitch = () => (
  <svg className="w-art" viewBox="0 0 390 300" aria-hidden>
    <rect className="w-track" x="42" y="68" width="306" height="156" rx="78" />
    <g className="w-mark" transform="translate(116 146)">
      <rect x="-23" y="-23" width="46" height="46" rx="8" />
      <circle r="11" />
    </g>
    <g className="w-knob">
      <circle r="70" cy="6" fill="rgb(16 45 28 / .28)" />
      <circle r="70" fill="#fff" />
      <g className="w-spin">
        <image href={art("dosa")} x="-63" y="-63" width="126" height="126" clipPath="url(#w-round)" />
      </g>
    </g>
  </svg>
);

/** The banners this site can stand behind today, in order. */
function banners({ offer, pay, settings }) {
  const online = pay?.online;
  return [
    {
      id: "table",
      title: "Good food, arriving.",
      text: "From kitchens near you to your door.",
      picture: <Table />
    },
    offer && {
      id: "deal",
      title: "A bite off the price.",
      text: `${offer.text}. Use ${offer.code}.`,
      picture: <Tag offer={offer} />
    },
    (online || settings.cod.on) && {
      id: "pay",
      title: !online
        ? "Pay cash at your door."
        : settings.cod.on
          ? "Pay by UPI, card or cash."
          : "Pay by UPI or card.",
      text: online ? "Your payment goes safely through Razorpay." : "Pay only when your food reaches you.",
      picture: <Coins />
    },
    {
      id: "track",
      title: "Watch it come to you.",
      text: "Live on the map, from kitchen to door.",
      picture: <Town />
    },
    {
      id: "veg",
      title: "Veg today? One switch.",
      text: "Turn on Veg mode and only veg shows.",
      picture: <VegSwitch />
    }
  ].filter(Boolean);
}

/** still: someone is typing below, so nothing moves by itself. */
function Banners({ list, still }) {
  const rail = useRef(null),
    rest = useRef(0),
    [at, setAt] = useState(0),
    [held, setHeld] = useState(false),
    n = list.length;
  const place = () => rail.current.scrollLeft / rail.current.clientWidth;
  useEffect(() => {
    if (still || held || matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const t = setInterval(() => {
      if (!document.hidden)
        rail.current?.scrollTo({
          left: (Math.round(place()) + 1) * rail.current.clientWidth,
          behavior: "smooth"
        });
    }, STAY);
    return () => clearInterval(t);
  }, [at, still, held]);
  useEffect(() => () => clearTimeout(rest.current), []);
  /** A finger on the banners stops them, and they carry on a little after it lets go. */
  const touch = () => {
    setHeld(true);
    clearTimeout(rest.current);
    rest.current = setTimeout(() => setHeld(false), 7000);
  };
  const scrolled = () => {
    const x = place();
    if (x > n - 0.01) rail.current.scrollTo({ left: 0, behavior: "instant" }); // the copy at the end gives way to the first
    setAt(Math.round(x) % n);
  };
  return (
    <section className="w-show" aria-roledescription="carousel" aria-label="What Agamani does">
      <svg width="0" height="0" className="hush" aria-hidden>
        <clipPath id="w-round" clipPathUnits="objectBoundingBox">
          <circle cx=".5" cy=".5" r=".5" />
        </clipPath>
      </svg>
      <div className="w-rail" ref={rail} onScroll={scrolled} onPointerDown={touch} onTouchStart={touch}>
        {[...list, { ...list[0], copy: true }].map((b, i) => (
          <article
            key={b.copy ? "copy" : b.id}
            className={cx("w-slide", `w-${b.id}`, i % n === at && "on")}
            aria-hidden={b.copy || i !== at || undefined}
          >
            <div className="w-say">
              <Brand height={38} />
              <h2>{b.title}</h2>
              <p>{b.text}</p>
              {b.id === "track" && (
                <span className="w-pill">
                  <b>Arriving in 8 mins</b>
                  <i /> Live
                </span>
              )}
            </div>
            {b.picture}
          </article>
        ))}
      </div>
      <div className="w-dots" aria-hidden>
        {list.map((b, i) => (
          <i key={b.id} className={i === at ? "on" : ""} />
        ))}
      </div>
    </section>
  );
}

export function Welcome({ onSkip }) {
  const { boot } = useStore(),
    [typing, setTyping] = useState(false),
    [list] = useState(() => banners(boot));
  useEffect(() => {
    document.documentElement.classList.add("at-welcome"); // no room is kept for the tabs and the cart bar
    return () => document.documentElement.classList.remove("at-welcome");
  }, []);
  return (
    <main className="welcome">
      <h1 className="hush">Agamani</h1>
      <Banners list={list} still={typing} />
      <button type="button" className="w-skip" onClick={onSkip}>
        Skip
      </button>
      <section
        className="w-panel"
        onFocus={e => setTyping(e.target.tagName === "INPUT")}
        onBlur={() => setTyping(false)}
      >
        <SignInForm />
      </section>
    </main>
  );
}
