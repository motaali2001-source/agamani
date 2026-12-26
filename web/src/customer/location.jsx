import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Briefcase, Home, LocateFixed, MapPin, Pencil, Search, Trash2 } from "lucide-react";
import { api, query } from "../shared/api.js";
import { useAction, useDebounced } from "../shared/hooks.js";
import { locate } from "../shared/device.js";
import { Button, Chip, Field, IconButton, Row, Sheet, useSay } from "../shared/ui.jsx";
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

/** Where should food go: this place, a saved address, or a search. */
export function PlacesSheet() {
  const { asking, closePlaces, boot, setBoot, chooseSpot, user, spot, settings } = useStore(),
    say = useSay(),
    [q, setQ] = useState(""),
    typed = q.trim().replace(/\s+/g, " ").toLowerCase(),
    term = useDebounced(typed, 200),
    [answer, setAnswer] = useState(null),
    [asked, setAsked] = useState(""),
    [edit, setEdit] = useState(null),
    [pin, setPin] = useState(null),
    [finding, setFinding] = useState(false),
    [lost, setLost] = useState(""),
    turn = useRef(0),
    warmed = useRef(false);
  const open = asking.place;
  useEffect(() => {
    if (open) {
      setQ("");
      setAnswer(null);
      setLost("");
      warmed.current = false;
      mapCode().then(m => m.warmMap()); // the map is usually the next thing they see
    }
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
  /** The phone's position, then straight onto the map so the pin can be put on the right door. */
  const findMe = async () => {
    const mine = ++turn.current;
    setFinding(true);
    setLost("");
    try {
      const p = await locate();
      if (mine !== turn.current) return;
      if (p.moved)
        say.toast(`This demo is set in ${settings.city.name}, so you've been placed there`, { ms: 5000 });
      start({ lat: p.lat, lng: p.lng, acc: p.acc });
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
  // Signed-in people save a full address; everyone else places a pin to see who delivers there.
  const start = p => (user ? setEdit({ ...p, label: "Home" }) : setPin(p));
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
        open={open && !edit && !pin}
        onClose={() => {
          stopFinding();
          closePlaces();
        }}
        title="Where should it go?"
        tall
      >
        {finding ? (
          <Locating onCancel={stopFinding} />
        ) : (
          <>
            <div className="seek plain">
              <Search size={20} aria-hidden />
              <input
                data-autofocus={!user || undefined}
                type="search"
                value={q}
                onChange={e => typing(e.target.value)}
                onKeyDown={e => e.key === "Enter" && e.currentTarget.blur()}
                placeholder="Area, street or landmark"
                aria-label="Search for a place"
                enterKeyHint="search"
              />
            </div>
            <Row
              icon={LocateFixed}
              title="Use my current location"
              text={lost || "Most accurate outdoors"}
              onClick={findMe}
            />
            {searching && (
              <div className={`finds${waiting ? " busy" : ""}`} aria-busy={waiting} aria-live="polite">
                {shown.map(p => (
                  <Row
                    key={`${p.lat},${p.lng},${p.label}`}
                    icon={MapPin}
                    title={p.label}
                    text={p.full}
                    onClick={() => start(p)}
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
            {!searching && boot?.addresses.length > 0 && (
              <>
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
                      <IconButton
                        icon={Pencil}
                        size={18}
                        label={`Edit ${a.label}`}
                        onClick={() => setEdit(a)}
                      />
                      <IconButton
                        icon={Trash2}
                        size={18}
                        label={`Delete ${a.label}`}
                        onClick={() => remove(a)}
                      />
                    </div>
                  );
                })}
              </>
            )}
            {(!searching || (!waiting && !shown.length)) && (
              <Row
                icon={MapPin}
                title="Choose on the map"
                text={`Around ${settings?.city.name}`}
                onClick={() => start({ lat: spot.lat, lng: spot.lng, area: spot.guess ? "" : spot.area })}
              />
            )}
          </>
        )}
      </Sheet>
      <SpotSheet
        value={pin}
        onClose={() => setPin(null)}
        onDone={s => {
          setPin(null);
          chooseSpot(s);
        }}
      />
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

/** Pin on the map first, then the details a rider needs at the door. */
export function AddressSheet({ value, onClose, onSaved }) {
  const { user } = useStore(),
    [a, setA] = useState({}),
    open = !!value;
  useEffect(() => {
    if (value) setA({ line: "", landmark: "", note: "", name: "", phone: "", label: "Home", ...value });
  }, [value]);
  const name = usePlaceName(open && a, value?.area, text => setA(x => ({ ...x, area: text })));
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
      {open && a.lat && <PinPicker spot={a} name={name} onMove={p => setA(x => ({ ...x, ...p, acc: 0 }))} />}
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
          note="Helps the rider find you faster"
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

/** The map with a pin in the middle, the name under it, and how sure the phone was. */
function PinPicker({ spot, name, onMove }) {
  return (
    <>
      <Suspense
        fallback={
          <div className="map wait pick-map">
            <Waiting />
          </div>
        }
      >
        <LiveMap
          center={{ lat: spot.lat, lng: spot.lng }}
          zoom={17}
          onPick={onMove}
          className="pick-map"
          label="Move the map to put the pin on your door"
        />
      </Suspense>
      <p className="pick-name">
        <MapPin size={18} aria-hidden />
        <span>{name || "Move the map until the pin is on your door"}</span>
      </p>
      {spot.acc > 60 && (
        <p className="pick-acc">
          Your phone placed you within about {Math.round(spot.acc / 10) * 10} m. Move the map so the pin is on
          your door.
        </p>
      )}
    </>
  );
}
const Waiting = () => (
  <div className="map-loading" role="status">
    <span className="map-spin" aria-hidden />
    Loading map
  </div>
);

/** For people who aren't signed in: a pin on the map is enough to see who delivers there. */
function SpotSheet({ value, onClose, onDone }) {
  const [at, setAt] = useState(null),
    open = !!value;
  useEffect(() => {
    if (value) setAt(value);
  }, [value]);
  const name = usePlaceName(open && at, value?.area);
  const done = () =>
    onDone({
      lat: at.lat,
      lng: at.lng,
      label: name.split(", ")[0] || "Pinned location",
      area: name.split(", ").slice(1).join(", ") || "Pinned on the map"
    });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Put the pin on your door"
      tall
      foot={
        <Button wide disabled={!at?.lat} onClick={done}>
          Deliver here
        </Button>
      }
    >
      {open && at?.lat && (
        <PinPicker spot={at} name={name} onMove={p => setAt(x => ({ ...x, ...p, acc: 0 }))} />
      )}
      <p className="muted">You can add the house number and a landmark when you order.</p>
    </Sheet>
  );
}

/** While the phone works out where it is: a pulse, and a way out. */
function Locating({ onCancel }) {
  return (
    <div className="locating" role="status">
      <div className="locating-dot" aria-hidden>
        <i />
        <i />
        <i />
        <LocateFixed size={30} />
      </div>
      <b>Finding your location</b>
      <span className="muted">If your phone asks, allow location. It's most accurate outdoors.</span>
      <Button kind="text" onClick={onCancel}>
        Search instead
      </Button>
    </div>
  );
}
