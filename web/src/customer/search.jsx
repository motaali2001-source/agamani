import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, History, Mic, X } from "lucide-react";
import { api, query } from "../shared/api.js";
import { buzz, useDebounced, useLoad, useStored } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import { Bones, Chip, Diet, Empty, Failed, IconButton, Photo, cx, useSay } from "../shared/ui.jsx";
import { PlaceDishes, Places } from "./cards.jsx";
import { useStore } from "./store.jsx";
import "./search.css";

const Speech = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
/** Listens once, in the phone's own language when that is Hindi or Bengali and in Indian English otherwise. */
function useVoice(onWords) {
  const [on, setOn] = useState(false),
    rec = useRef(null),
    say = useSay();
  const start = () => {
    if (!Speech) return say.toast("This browser can't listen. Try Chrome.", { bad: true });
    const r = (rec.current = new Speech());
    r.lang = /^(bn|hi)/.test(navigator.language) ? navigator.language : "en-IN";
    r.interimResults = true;
    r.onresult = e =>
      onWords(
        [...e.results]
          .map(x => x[0].transcript)
          .join(" ")
          .replace(/[.?।]/g, "")
      );
    r.onerror = e => {
      if (["aborted", "no-speech"].includes(e.error)) return;
      say.toast(
        e.error === "not-allowed"
          ? "Allow the microphone to search by voice."
          : "That wasn't heard. Please try again.",
        { bad: true }
      );
    };
    r.onend = () => setOn(false);
    r.start();
    buzz(20);
    setOn(true);
  };
  useEffect(() => () => rec.current?.abort(), []);
  return { on, start, stop: () => rec.current?.stop() };
}

/** Matching dishes under the restaurant that makes them, in the order the server ranked them. */
function byPlace(data) {
  const cards = new Map(data.places.map(c => [c.id, c])),
    groups = new Map();
  for (const { item, rest } of data.dishes) {
    if (!cards.has(rest.id)) continue;
    if (!groups.has(rest.id)) groups.set(rest.id, { card: cards.get(rest.id), items: [] });
    groups.get(rest.id).items.push(item);
  }
  return [...groups.values()];
}

export function SearchPage() {
  const { query: at, back } = useRouter(),
    { spot, veg, boot } = useStore(),
    [q, setQ] = useState(at.q || ""),
    [tab, setTab] = useState("dishes"),
    [f, setF] = useState({ fast: false, rated: false, veg: false }),
    [recent, setRecent] = useStored("ag-recent", []),
    box = useRef(null),
    term = useDebounced(q.trim(), 200),
    voice = useVoice(setQ);
  useEffect(() => {
    if (at.voice) voice.start();
    else if (!at.q) box.current?.focus();
  }, []);
  const ask =
      term.length > 1
        ? `/search${query({ q: term, lat: spot.lat.toFixed(4), lng: spot.lng.toFixed(4), veg: veg || f.veg })}`
        : null,
    { data, error, refresh } = useLoad(ask, () => api.get(ask));
  const keep = () =>
    term.length > 2 &&
    setRecent(r => [term, ...r.filter(x => x.toLowerCase() !== term.toLowerCase())].slice(0, 8));
  const fits = c => (!f.fast || c.eta.hi <= 30) && (!f.rated || c.rating >= 4),
    groups = useMemo(() => (data ? byPlace(data) : []), [data]).filter(g => fits(g.card)),
    places = (data?.places || []).filter(fits),
    shown = tab === "dishes" && !groups.length && places.length ? "places" : tab,
    none = data && !places.length && !groups.length;
  return (
    <main className="page search" onClickCapture={keep}>
      <header className="search-top">
        <div className="search-bar">
          <form
            className={cx("seek", voice.on && "hear")}
            role="search"
            onSubmit={e => {
              e.preventDefault();
              keep();
              box.current.blur();
            }}
          >
            <IconButton icon={ChevronLeft} label="Back" size={26} onClick={() => back()} />
            <input
              ref={box}
              type="search"
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder={voice.on ? "Listening" : "Restaurant or dish"}
              aria-label="Search dishes and restaurants"
              enterKeyHint="search"
            />
            {q ? (
              <IconButton
                icon={X}
                label="Clear"
                onClick={() => {
                  setQ("");
                  box.current.focus();
                }}
              />
            ) : (
              <IconButton
                icon={Mic}
                label={voice.on ? "Stop listening" : "Search by voice"}
                onClick={() => (voice.on ? voice.stop() : voice.start())}
              />
            )}
          </form>
        </div>
        {ask && (
          <>
            <div className="search-tabs" role="tablist">
              {[
                ["dishes", "Dishes"],
                ["places", "Restaurants"]
              ].map(([k, t]) => (
                <button
                  type="button"
                  role="tab"
                  key={k}
                  aria-selected={shown === k}
                  onClick={() => setTab(k)}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="search-chips rail">
              <Chip on={f.fast} onClick={() => setF({ ...f, fast: !f.fast })}>
                Under 30 mins
              </Chip>
              <Chip on={f.rated} onClick={() => setF({ ...f, rated: !f.rated })}>
                Rating 4.0+
              </Chip>
              {!veg && (
                <Chip on={f.veg} onClick={() => setF({ ...f, veg: !f.veg })}>
                  <Diet kind="veg" />
                  Pure veg
                </Chip>
              )}
            </div>
          </>
        )}
      </header>
      {voice.on && (
        <div className="hearing" role="status">
          <i />
          <i />
          <i />
          <i />
          <span>Say a dish or a restaurant</span>
        </div>
      )}
      {!ask ? (
        <Start recent={recent} onClear={() => setRecent([])} foods={boot.cravings} onPick={setQ} />
      ) : error && !data ? (
        <Failed error={error} retry={refresh} />
      ) : !data ? (
        <div className="pad">
          <Bones kind="line" count={6} />
        </div>
      ) : none ? (
        <Empty
          title={`Nothing found for "${term}"`}
          text={
            veg || f.veg || f.fast || f.rated
              ? "Take a filter off to see more, or try another word."
              : "Check the spelling or try a simpler word, such as roll or rice."
          }
        />
      ) : (
        <div className="pad">
          {shown === "dishes" ? (
            groups.map(g => <PlaceDishes key={g.card.id} card={g.card} items={g.items} />)
          ) : (
            <Places cards={places} />
          )}
        </div>
      )}
    </main>
  );
}

/** Before anything is typed: what was looked for last time, and food to tap. */
const Start = ({ recent, onClear, foods, onPick }) => (
  <div className="pad">
    {recent.length > 0 && (
      <section className="recent">
        <div>
          <h2 className="heading">Your last searches</h2>
          <button type="button" className="link" onClick={onClear}>
            Clear
          </button>
        </div>
        <div className="wrap">
          {recent.map(r => (
            <Chip key={r} icon={History} onClick={() => onPick(r)}>
              {r}
            </Chip>
          ))}
        </div>
      </section>
    )}
    <h2 className="heading">What are you hungry for?</h2>
    <div className="mind">
      {foods.map(c => (
        <button type="button" key={c.name} onClick={() => onPick(c.name)}>
          <Photo src={c.photo} />
          <span>{c.name}</span>
        </button>
      ))}
    </div>
  </div>
);
