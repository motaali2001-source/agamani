import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Briefcase, Home, LocateFixed, MapPin, Pencil, Search, Trash2 } from "lucide-react";
import { api, query } from "../shared/api.js";
import { useAction, useDebounced } from "../shared/hooks.js";
import { locate } from "../shared/device.js";
import { Button, Chip, Field, IconButton, Loader, Row, Sheet, useSay } from "../shared/ui.jsx";
import { useStore } from "./store.jsx";

const LiveMap = lazy(() => import("../shared/map.jsx").then(m => ({ default: m.LiveMap })));
const ICON = { Home, Work: Briefcase },
  iconOf = label => ICON[label] || MapPin;
export const addressText = a => [a.line, a.landmark, a.area].filter(Boolean).join(", ");

/** Where should food go: this place, a saved address, or a search. */
export function PlacesSheet() {
  const { asking, closePlaces, boot, setBoot, chooseSpot, user, spot, settings } = useStore(),
    say = useSay(),
    [q, setQ] = useState(""),
    term = useDebounced(q.trim(), 450),
    [found, setFound] = useState(null),
    [edit, setEdit] = useState(null);
  const open = asking.place;
  useEffect(() => {
    if (open) {
      setQ("");
      setFound(null);
    }
  }, [open]);
  useEffect(() => {
    if (term.length < 3) return void setFound(null);
    let on = true;
    setFound("wait");
    api
      .get(`/geo${query({ q: term })}`)
      .then(r => on && setFound(r.results))
      .catch(() => on && setFound([]));
    return () => {
      on = false;
    };
  }, [term]);
  const here = useAction(async () => {
    const p = await locate();
    if (p.moved)
      say.toast(`This demo is set in ${settings.city.name}, so you've been placed there`, { ms: 5000 });
    const name = await api.get(`/geo${query({ lat: p.lat, lng: p.lng })}`).catch(() => ({}));
    start({
      lat: p.lat,
      lng: p.lng,
      area: name.area || name.label || "",
      label: name.label || "Current location"
    });
  });
  // Signed-in people save a full address; everyone else can look around from a point on the map.
  const start = p =>
    user
      ? setEdit({ ...p, label: "Home" })
      : chooseSpot({ lat: p.lat, lng: p.lng, label: p.label || "Current location", area: p.area || "" });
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
      <Sheet open={open && !edit} onClose={closePlaces} title="Where should it go?" tall>
        <div className="seek plain">
          <Search size={20} aria-hidden />
          <input
            data-autofocus={!user || undefined}
            type="search"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Area, street or landmark"
            aria-label="Search for a place"
            enterKeyHint="search"
          />
        </div>
        <Row
          icon={LocateFixed}
          title={here.busy ? "Finding you" : "Use my current location"}
          text={here.error?.message || "Most accurate outdoors"}
          onClick={here.run}
        />
        {found === "wait" ? (
          <p className="muted pad">Searching</p>
        ) : found ? (
          found.length ? (
            found.map(p => (
              <Row
                key={p.lat + p.full}
                icon={MapPin}
                title={p.label}
                text={p.full}
                onClick={() => start(p)}
              />
            ))
          ) : (
            <p className="muted pad">No place found. Try a nearby landmark, or move the pin on the map.</p>
          )
        ) : null}
        {!found && boot?.addresses.length > 0 && (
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
                  <IconButton icon={Pencil} size={18} label={`Edit ${a.label}`} onClick={() => setEdit(a)} />
                  <IconButton icon={Trash2} size={18} label={`Delete ${a.label}`} onClick={() => remove(a)} />
                </div>
              );
            })}
          </>
        )}
        {!found && (
          <Row
            icon={MapPin}
            title="Choose on the map"
            text={`Around ${settings?.city.name}`}
            onClick={() => start({ lat: spot.lat, lng: spot.lng, area: spot.guess ? "" : spot.area })}
          />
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

/** Pin on the map first, then the details a rider needs at the door. */
export function AddressSheet({ value, onClose, onSaved }) {
  const { user } = useStore(),
    [a, setA] = useState({}),
    [name, setName] = useState(""),
    asked = useRef(""),
    open = !!value;
  useEffect(() => {
    if (value) {
      setA({ line: "", landmark: "", note: "", name: "", phone: "", label: "Home", ...value });
      setName(value.area || "");
    }
  }, [value]);
  const place = `${a.lat?.toFixed(4)},${a.lng?.toFixed(4)}`;
  useEffect(() => {
    if (!open || !a.lat || asked.current === place) return undefined;
    asked.current = place;
    const t = setTimeout(
      () =>
        api
          .get(`/geo${query({ lat: a.lat, lng: a.lng })}`)
          .then(r => {
            const text = [r.label, r.area].filter(Boolean).join(", ");
            if (text) {
              setName(text);
              setA(x => ({ ...x, area: text }));
            }
          })
          .catch(() => {}),
      500
    );
    return () => clearTimeout(t);
  }, [place, open]);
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
      {open && a.lat && (
        <Suspense fallback={<Loader />}>
          <LiveMap
            center={{ lat: a.lat, lng: a.lng }}
            zoom={17}
            onPick={p => setA(x => ({ ...x, ...p }))}
            className="pick-map"
            label="Move the map to put the pin on your door"
          />
        </Suspense>
      )}
      <p className="pick-name">
        <MapPin size={18} aria-hidden />
        <span>{name || "Move the map until the pin is on your door"}</span>
      </p>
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
