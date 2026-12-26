import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Briefcase, Home, LocateFixed, MapPin, Pencil, Search, Trash2 } from "lucide-react";
import { km, kmText } from "../../../lib/core/util.js";
import { api, query } from "../shared/api.js";
import { useAction, useDebounced } from "../shared/hooks.js";
import { locate } from "../shared/device.js";
import { Button, Chip, Field, IconButton, Row, Sheet, cx, useSay } from "../shared/ui.jsx";
import { useStore } from "./store.jsx";
import "./locating.css";

const mapCode = () => import("../shared/map.jsx");
const LiveMap = lazy(() => mapCode().then(m => ({ default: m.LiveMap })));
const ICON = { Home, Work: Briefcase },
  iconOf = label => ICON[label] || MapPin;
export const addressText = a => [a.line, a.landmark, a.area].filter(Boolean).join(", ");

// What each search found, kept while the app is open, so going back over letters is instant.
const finds = new Map();
const keep = (term, list) => {
  finds.set(term, list);
  if (finds.size > 80) finds.delete(finds.keys().next().value);
};
/** Places from the last answer that still fit what's typed now, shown until the new answer comes. */
const stillFit = (list, typed) => {
  const words = typed.split(/[\s,]+/).filter(Boolean);
  return list.filter(p => {
    const text = `${p.label} ${p.full}`.toLowerCase();
    return words.every(w => text.includes(w));
  });
};

/** Where should food go, all on one screen: a search, the phone's position, saved addresses, and a map to put the pin on. */
export function PlacesSheet() {
  const { asking, closePlaces, boot, setBoot, chooseSpot, user, spot, settings } = useStore(),
    say = useSay(),
    city = settings?.city,
    [q, setQ] = useState(""),
    typed = q.trim().replace(/\s+/g, " ").toLowerCase(),
    term = useDebounced(typed, 200),
    [answer, setAnswer] = useState(null),
    [asked, setAsked] = useState(""),
    [pick, setPick] = useState(null),
    [view, setView] = useState(null),
    [edit, setEdit] = useState(null),
    [finding, setFinding] = useState(false),
    [lost, setLost] = useState(""),
    turn = useRef(0),
    warmed = useRef(false);
  const open = asking.place;
  useEffect(() => {
    if (!open) return;
    setQ("");
    setAnswer(null);
    setLost("");
    warmed.current = false;
    const here = spot.guess
      ? null
      : { lat: spot.lat, lng: spot.lng, label: spot.label, area: spot.area, from: "chosen" };
    setPick(here);
    setView(here || { lat: city.lat, lng: city.lng });
    mapCode().then(m => m.warmMap());
    // When the phone already lets this site know where it is, start there without asking.
    if (spot.guess)
      navigator.permissions?.query({ name: "geolocation" }).then(
        p => p.state === "granted" && findMe(),
        () => {}
      );
  }, [open]);
  useEffect(() => {
    if (term.length < 3) return void setAsked("");
    if (finds.has(term)) {
      setAnswer({ term, list: finds.get(term) });
      return void setAsked("");
    }
    let on = true;
    setAsked(term);
    api
      .get(`/geo${query({ q: term })}`)
      .then(r => {
        keep(term, r.results);
        if (on) setAnswer({ term, list: r.results });
      })
      .catch(() => on && setAnswer({ term, list: [] }))
      .finally(() => on && setAsked(""));
    return () => {
      on = false;
    };
  }, [term]);
  // Suggestions open with the third letter: places already found show at once, the rest as they come.
  const searching = typed.length >= 3,
    known = finds.get(typed),
    waiting = searching && !known && (term !== typed || asked === typed),
    shown = !searching ? [] : known || (answer ? stillFit(answer.list, typed) : []);
  const typing = text => {
    if (text && !warmed.current) {
      warmed.current = true;
      api.get("/geo?warm=1").catch(() => {});
    }
    setQ(text);
  };
  /** The phone's position, dropped straight onto the map below. */
  const findMe = async () => {
    const mine = ++turn.current;
    setFinding(true);
    setLost("");
    try {
      const p = await locate();
      if (mine !== turn.current) return;
      if (p.moved) say.toast(`This demo is set in ${city.name}, so you've been placed there`, { ms: 5000 });
      const at = { lat: p.lat, lng: p.lng, acc: p.acc, from: "gps" };
      setPick(at);
      setView(at);
    } catch (e) {
      if (mine === turn.current) setLost(e.message);
    } finally {
      if (mine === turn.current) setFinding(false);
    }
  };
  const stopFinding = () => {
    turn.current++;
    setFinding(false);
  };
  const fromSearch = p => {
    const at = { lat: p.lat, lng: p.lng, label: p.label, area: p.full || p.area, from: "search" };
    setPick(at);
    setView(at);
    setQ("");
    document.activeElement?.blur?.();
  };
  // The map reports where it settled. When that is just where we sent it, nothing was moved by hand.
  const moved = p => {
    if (view && km(p, view) < 0.005) return;
    setPick({ lat: p.lat, lng: p.lng, acc: 0, from: "map" });
  };
  const named = useSpotName(open && pick),
    far = pick && city ? km(pick, city) : 0,
    inside = !!pick && far <= city.radiusKm;
  const confirm = () => {
    if (user)
      return setEdit({
        lat: pick.lat,
        lng: pick.lng,
        area: [named.label, named.area].filter(Boolean).join(", "),
        label: "Home",
        pinned: true
      });
    chooseSpot({
      lat: pick.lat,
      lng: pick.lng,
      label: named.label || "Pinned location",
      area: named.area || "Pinned on the map"
    });
  };
  const choose = a => {
    chooseSpot({ lat: a.lat, lng: a.lng, label: a.label, area: addressText(a), address: a.id });
    api.post("/addresses", a).catch(() => {});
  };
  const remove = async a => {
    if (
      !(await say.confirm({ title: `Delete ${a.label}?`, text: addressText(a), yes: "Delete", danger: true }))
    )
      return;
    api.del(`/addresses/${a.id}`).catch(say.fail);
    setBoot(b => ({ ...b, addresses: b.addresses.filter(x => x.id !== a.id) }));
    if (spot.address === a.id) chooseSpot(null);
  };
  return (
    <>
      <Sheet
        open={open && !edit}
        onClose={() => {
          stopFinding();
          closePlaces();
        }}
        title="Where should it go?"
        tall
        foot={
          <Button wide disabled={!inside} onClick={confirm}>
            Confirm location
          </Button>
        }
      >
        <div className="where-search">
          <div className="seek plain">
            <Search size={20} aria-hidden />
            <input
              type="search"
              value={q}
              onChange={e => typing(e.target.value)}
              onKeyDown={e => e.key === "Enter" && e.currentTarget.blur()}
              placeholder="Search area, street or landmark"
              aria-label="Search for a place"
              enterKeyHint="search"
            />
          </div>
          {searching && (
            <div className={cx("finds", waiting && "busy")} aria-busy={waiting} aria-live="polite">
              {shown.map(p => (
                <Row
                  key={`${p.lat},${p.lng},${p.label}`}
                  icon={MapPin}
                  title={p.label}
                  text={p.full}
                  onClick={() => fromSearch(p)}
                />
              ))}
              {waiting && !shown.length ? (
                <div className="finds-wait" role="status" aria-label="Searching">
                  {[0, 1, 2].map(i => (
                    <span key={i} className="finds-ghost">
                      <i />
                      <span>
                        <b />
                        <b />
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                !waiting &&
                !shown.length && (
                  <p className="muted pad">
                    No place found. Try a nearby landmark, or move the pin on the map.
                  </p>
                )
              )}
            </div>
          )}
        </div>
        <Row
          icon={finding ? Spin : LocateFixed}
          title={finding ? "Finding you…" : "Use my current location"}
          text={lost || "Uses your phone's GPS for the exact spot"}
          onClick={finding ? stopFinding : findMe}
        />
        {user && boot?.addresses.length > 0 && (
          <div className="saved-list">
            <h3 className="sub">Saved addresses</h3>
            {boot.addresses.map(a => {
              const I = iconOf(a.label);
              return (
                <div key={a.id} className="saved">
                  <Row
                    icon={I}
                    title={a.label}
                    text={addressText(a)}
                    onClick={() => choose(a)}
                    end={spot.address === a.id ? "Selected" : undefined}
                  />
                  <IconButton icon={Pencil} size={18} label={`Edit ${a.label}`} onClick={() => setEdit(a)} />
                  <IconButton icon={Trash2} size={18} label={`Delete ${a.label}`} onClick={() => remove(a)} />
                </div>
              );
            })}
          </div>
        )}
        {open && view && <PinPicker center={view} zoom={pick ? 17 : 14} onMove={moved} finding={finding} />}
        <div className="pick-place">
          <MapPin size={20} aria-hidden />
          {pick ? (
            <span>
              <b>{named.label || "Finding the address"}</b>
              {named.area && <small>{named.area}</small>}
            </span>
          ) : (
            <span className="muted">
              Search for your area, use your current location, or move the map to your door.
            </span>
          )}
        </div>
        {pick && (
          <div className="pick-check">
            <span className={inside ? "ok" : "far"}>
              {inside ? "We deliver here" : "Outside delivery area"}
            </span>
            <span>
              {kmText(far)} from {city.name}
            </span>
            {pick.acc > 0 && <span>GPS ±{Math.round(pick.acc)} m</span>}
          </div>
        )}
        {pick && !inside && (
          <p className="pick-far">
            We deliver within {city.radiusKm} km of {city.name}. Move the pin if this isn't where you are.{" "}
            <button
              type="button"
              className="link"
              onClick={() => {
                setPick(null);
                setView({ lat: city.lat, lng: city.lng });
              }}
            >
              Show {city.name}
            </button>
          </p>
        )}
      </Sheet>
      <AddressSheet
        value={edit}
        onClose={() => setEdit(null)}
        onSaved={a => {
          setEdit(null);
          setBoot(b => ({ ...b, addresses: [a, ...b.addresses.filter(x => x.id !== a.id)] }));
          chooseSpot({ lat: a.lat, lng: a.lng, label: a.label, area: addressText(a), address: a.id });
        }}
      />
    </>
  );
}
const Spin = () => <span className="gps-spin" aria-hidden />;

/** The name of the spot under the pin: given by the search when it came from there, otherwise looked up after the map stops. */
function useSpotName(at) {
  const [named, setNamed] = useState({ label: "", area: "" }),
    key = at?.lat ? `${at.lat.toFixed(5)},${at.lng.toFixed(5)}` : "";
  useEffect(() => {
    if (!key) return void setNamed({ label: "", area: "" });
    if (at.label) return void setNamed({ label: at.label, area: at.area || "" });
    setNamed({ label: "", area: "" });
    let on = true;
    const t = setTimeout(() => {
      api
        .get(`/geo${query({ lat: at.lat, lng: at.lng })}`)
        .then(r => {
          if (!on) return;
          const area = r.full ? r.full.replace(/, India$/, "") : r.area;
          setNamed({ label: r.label || "Pinned location", area: area === r.label ? r.area : area });
        })
        .catch(() => on && setNamed({ label: "Pinned location", area: "" }));
    }, 450);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [key]);
  return named;
}

/** Pin on the map first, then the details a rider needs at the door. */
export function AddressSheet({ value, onClose, onSaved }) {
  const { user } = useStore(),
    [a, setA] = useState({}),
    open = !!value;
  useEffect(() => {
    if (value) setA({ line: "", landmark: "", note: "", name: "", phone: "", label: "Home", ...value });
  }, [value]);
  const name = usePlaceName(open && !value?.pinned && a, value?.area, text =>
    setA(x => ({ ...x, area: text }))
  );
  const save = useAction(async () =>
    onSaved((await api.post("/addresses", { ...a, area: a.area || name })).address)
  );
  const set = k => e => setA(x => ({ ...x, [k]: e.target.value }));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={value?.id ? "Edit address" : "Add your address"}
      tall
      foot={
        <Button wide busy={save.busy} onClick={save.run} disabled={(a.line || "").trim().length < 3}>
          Save and deliver here
        </Button>
      }
    >
      {open && a.lat && value.pinned && (
        <div className="pick-pinned">
          <MapPin size={20} aria-hidden />
          <span>
            <b>{(a.area || "Pinned location").split(", ")[0]}</b>
            <small>{(a.area || "").split(", ").slice(1).join(", ")}</small>
          </span>
          <Button kind="text" size="small" onClick={onClose}>
            Change
          </Button>
        </div>
      )}
      {open && a.lat && !value.pinned && (
        <>
          <PinPicker center={{ lat: a.lat, lng: a.lng }} onMove={p => setA(x => ({ ...x, ...p, acc: 0 }))} />
          <p className="pick-name">
            <MapPin size={18} aria-hidden />
            <span>{name || "Move the map until the pin is on your door"}</span>
          </p>
        </>
      )}
      <div className="form">
        <Field
          label="House, floor, building"
          value={a.line || ""}
          onChange={set("line")}
          maxLength={160}
          autoComplete="address-line1"
          placeholder="Flat 3B, Lake View"
          error={save.error?.message}
        />
        <Field
          label="Landmark"
          value={a.landmark || ""}
          onChange={set("landmark")}
          maxLength={120}
          placeholder="Opposite the high school"
          note="Helps your delivery partner find you faster"
        />
        <div className="wrap" role="group" aria-label="Save as">
          {["Home", "Work", "Other"].map(l => (
            <Chip
              key={l}
              icon={iconOf(l)}
              on={l === "Other" ? !["Home", "Work"].includes(a.label) : a.label === l}
              onClick={() => setA(x => ({ ...x, label: l }))}
            >
              {l}
            </Chip>
          ))}
        </div>
        {!["Home", "Work"].includes(a.label) && (
          <Field
            label="Name for this place"
            value={a.label === "Other" ? "" : a.label || ""}
            onChange={e => setA(x => ({ ...x, label: e.target.value || "Other" }))}
            maxLength={24}
            placeholder="Grandmother's house"
          />
        )}
        <details className="more">
          <summary>Someone else is receiving here</summary>
          <div className="two">
            <Field label="Their name" value={a.name || ""} onChange={set("name")} maxLength={60} />
            <Field
              label="Their mobile"
              value={a.phone || ""}
              onChange={set("phone")}
              inputMode="tel"
              maxLength={10}
              placeholder={user?.phone}
            />
          </div>
        </details>
      </div>
    </Sheet>
  );
}

/** The street name under the pin, asked for half a second after the map stops moving. */
function usePlaceName(at, start, onName) {
  const [name, setName] = useState(start || ""),
    asked = useRef(""),
    tell = useRef(onName);
  tell.current = onName;
  useEffect(() => setName(start || ""), [start]);
  const place = at?.lat ? `${at.lat.toFixed(4)},${at.lng.toFixed(4)}` : "";
  useEffect(() => {
    if (!place || asked.current === place) return undefined;
    const t = setTimeout(() => {
      asked.current = place;
      api
        .get(`/geo${query({ lat: at.lat, lng: at.lng })}`)
        .then(r => {
          const text = [r.label, r.area].filter((x, i, all) => x && all.indexOf(x) === i).join(", ");
          if (text) {
            setName(text);
            tell.current?.(text);
          }
        })
        .catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [place]);
  return name;
}

/** The map with a pin in the middle that stays put while the map moves under it. */
function PinPicker({ center, zoom = 17, onMove, finding = false }) {
  return (
    <div className="pick-frame">
      <Suspense
        fallback={
          <div className="map is-wait pick-map">
            <Waiting />
          </div>
        }
      >
        <LiveMap
          center={center}
          zoom={zoom}
          onPick={onMove}
          className="pick-map"
          label="Move the map to put the pin on your door"
        />
      </Suspense>
      {finding ? (
        <div className="pick-finding" role="status">
          <span className="locating-dot" aria-hidden>
            <i />
            <i />
            <i />
            <LocateFixed size={26} />
          </span>
          <b>Finding your location</b>
        </div>
      ) : (
        <p className="pick-hint" aria-hidden>
          Move the map to put the pin on your door
        </p>
      )}
    </div>
  );
}
const Waiting = () => (
  <div className="map-loading" role="status">
    <span className="map-spin" aria-hidden />
    Loading map
  </div>
);
