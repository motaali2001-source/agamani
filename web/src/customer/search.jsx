import { useEffect, useRef, useState } from "react";
import { Clock3, History, Mic, Search as Glass, X } from "lucide-react";
import { api, query } from "../shared/api.js";
import { buzz, useDebounced, useLoad, useStored } from "../shared/hooks.js";
import { Link, useRouter } from "../shared/router.jsx";
import {
  Bones,
  Chip,
  Empty,
  Failed,
  IconButton,
  Photo,
  Rating,
  Segmented,
  TopBar,
  cx,
  useSay
} from "../shared/ui.jsx";
import { DishRow, PlaceCard } from "./cards.jsx";
import { useStore } from "./store.jsx";

const Speech = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
/** Listens once in English, Bengali or Hindi, depending on the phone, and hands back the words. */
function useVoice(onWords) {
  const [on, setOn] = useState(false),
    rec = useRef(null),
    say = useSay();
  const start = lang => {
    if (!Speech) return say.toast("This browser can't listen. Try Chrome.", { bad: true });
    const r = (rec.current = new Speech());
    r.lang = lang || (/^(bn|hi)/.test(navigator.language) ? navigator.language : "en-IN");
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onresult = e =>
      onWords(
        [...e.results]
          .map(x => x[0].transcript)
          .join(" ")
          .replace(/[.?।]/g, ""),
        e.results[0].isFinal
      );
    r.onerror = e => {
      if (!["aborted", "no-speech"].includes(e.error))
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
export function SearchPage() {
  const { query: at, back } = useRouter(),
    { spot, veg, boot } = useStore(),
    [q, setQ] = useState(at.q || ""),
    [tab, setTab] = useState("dishes"),
    [recent, setRecent] = useStored("ag-recent", []),
    box = useRef(null),
    term = useDebounced(q.trim(), 200);
  const voice = useVoice(words => setQ(words));
  useEffect(() => {
    if (at.voice) voice.start();
    else if (!at.q) box.current?.focus();
  }, []);
  const ask =
      term.length > 1
        ? `/search${query({ q: term, lat: spot.lat.toFixed(4), lng: spot.lng.toFixed(4), veg })}`
        : null,
    { data, error, refresh } = useLoad(ask, () => api.get(ask));
  const keep = () =>
    term.length > 2 &&
    setRecent(r => [term, ...r.filter(x => x.toLowerCase() !== term.toLowerCase())].slice(0, 6));
  const empty = data && !data.places.length && !data.dishes.length,
    show =
      data &&
      (tab === "dishes" && !data.dishes.length
        ? "places"
        : tab === "places" && !data.places.length
          ? "dishes"
          : tab);
  return (
    <main className="page search" onClickCapture={keep}>
      <TopBar title="Search" onBack={() => back()} line={false} />
      <form
        className={cx("seek plain sticky", voice.on && "hear")}
        role="search"
        onSubmit={e => {
          e.preventDefault();
          keep();
          box.current.blur();
        }}
      >
        <Glass size={20} aria-hidden />
        <input
          ref={box}
          type="search"
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder={voice.on ? "Listening" : "Dish, kitchen or cuisine"}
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
      {voice.on && (
        <div className="hearing" role="status">
          <i />
          <i />
          <i />
          <i />
          <span>Say a dish, in English, বাংলা or हिन्दी</span>
          <div className="wrap">
            {[
              ["en-IN", "English"],
              ["bn-IN", "বাংলা"],
              ["hi-IN", "हिन्दी"]
            ].map(([l, t]) => (
              <Chip
                key={l}
                onClick={() => {
                  voice.stop();
                  setTimeout(() => voice.start(l), 250);
                }}
              >
                {t}
              </Chip>
            ))}
          </div>
        </div>
      )}
      {!ask ? (
        <div className="pad">
          {recent.length > 0 && (
            <>
              <h2 className="sub">Recent</h2>
              <div className="wrap">
                {recent.map(r => (
                  <Chip key={r} icon={History} onClick={() => setQ(r)}>
                    {r}
                  </Chip>
                ))}
              </div>
            </>
          )}
          <h2 className="sub">People order these a lot</h2>
          <div className="crave-grid">
            {boot.cravings.slice(0, 12).map(c => (
              <button type="button" key={c.name} onClick={() => setQ(c.name)}>
                <Photo src={c.photo} />
                <span>{c.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : error && !data ? (
        <Failed error={error} retry={refresh} />
      ) : !data ? (
        <div className="pad">
          <Bones kind="line" count={6} />
        </div>
      ) : empty ? (
        <Empty
          title={`Nothing found for "${term}"`}
          text={
            veg
              ? "Veg only is on. Turn it off to see more, or try another word."
              : "Check the spelling or try a simpler word, such as roll or rice."
          }
        />
      ) : (
        <div className="pad">
          <Segmented
            label="Show"
            value={show}
            onChange={setTab}
            options={[
              ["dishes", `Dishes ${data.dishes.length}`],
              ["places", `Restaurants ${data.places.length}`]
            ]}
          />
          {show === "dishes" ? (
            data.dishes.map(d => {
              const place = {
                id: d.rest.id,
                slug: d.rest.slug,
                name: d.rest.name,
                open: d.open,
                reason: d.reason
              };
              return (
                <DishRow
                  key={d.item.id}
                  item={d.item}
                  place={place}
                  from={
                    <Link className="from" to={`/r/${d.rest.slug}?d=${d.item.id}`}>
                      <b>{d.rest.name}</b>
                      <Rating value={d.rating} />
                      <span>
                        <Clock3 size={13} aria-hidden />
                        {d.open ? d.eta.text : d.reason}
                      </span>
                    </Link>
                  }
                />
              );
            })
          ) : (
            <div className="places">
              {data.places.map(c => (
                <PlaceCard key={c.id} card={c} />
              ))}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
