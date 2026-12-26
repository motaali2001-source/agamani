import { lazy, Suspense, useEffect, useState } from "react";
import { CheckSquare2, Download, Plus, X } from "lucide-react";
import { count, day } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import {
  Bones,
  Button,
  Choices,
  Empty,
  Field,
  IconButton,
  Lanes,
  Loader,
  Seek,
  Sheet,
  Switch,
  Tag
} from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import { PasswordSheet, PersonRow, Status, useDownload, useSaver } from "./parts.jsx";
// Every restaurant, the ones waiting first, and changes for many of them at once.

const LiveMap = lazy(() => import("../shared/map.jsx").then(m => ({ default: m.LiveMap })));
const LANES = {
  all: ["All", s => !s.sample],
  wait: ["Waiting", s => !s.sample && (s.status === "applied" || s.papers)],
  open: ["Open now", s => !s.sample && s.status === "live" && s.state],
  closed: ["Closed now", s => !s.sample && s.status === "live" && !s.state],
  hold: ["On hold", s => !s.sample && s.status === "blocked"],
  sample: ["Samples", s => s.sample]
};
export function ShopsPage() {
  const { settings } = useAdmin(),
    { go, query } = useRouter(),
    { data, put, refresh } = useLoad("admin-shops", () => api.get("/admin/shops")),
    [tab, setTab] = useState(""),
    [q, setQ] = useState(""),
    [adding, setAdding] = useState(!!query.add),
    [picked, setPicked] = useState(null),
    [pass, setPass] = useState(null),
    file = useDownload(),
    all = data?.shops || [],
    lane = tab || (all.some(LANES.all[1]) || !all.length ? "all" : "sample"),
    words = q.trim().toLowerCase(),
    rows = all.filter(
      s =>
        LANES[lane][1](s) &&
        (!words || `${s.name} ${s.area} ${s.owner} ${s.phone}`.toLowerCase().includes(words))
    );
  const flip = id =>
    setPicked(p => {
      const n = new Set(p);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  return (
    <>
      <div className="tools">
        <Seek value={q} onChange={setQ} placeholder="Name, area or mobile" />
        <Button icon={Plus} onClick={() => setAdding(true)}>
          Add
        </Button>
      </div>
      <Lanes
        label="Which restaurants"
        value={lane}
        onChange={setTab}
        options={Object.entries(LANES)
          .map(([k, [name, f]]) => [k, name, all.filter(f).length])
          .filter(([k, , n]) => n || k === "all" || k === lane)}
      />
      <div className="wrap">
        <Button
          size="small"
          kind="line"
          icon={CheckSquare2}
          onClick={() => setPicked(picked ? null : new Set())}
        >
          {picked ? "Stop choosing" : "Choose many"}
        </Button>
        <Button
          size="small"
          kind="line"
          icon={Download}
          busy={file.busy}
          onClick={() => file.get("restaurants")}
        >
          Sheet
        </Button>
      </div>
      <section className="block">
        {!data ? (
          <Bones kind="line" count={5} />
        ) : rows.length ? (
          rows.map(s => (
            <PersonRow
              key={s.id}
              name={s.name}
              photo={s.photo}
              round={false}
              picked={picked?.has(s.id)}
              text={[s.area, count(s.items, "dish", "dishes"), count(s.orders, "order")]
                .filter(Boolean)
                .join(", ")}
              end={
                <span className="wrap">
                  {s.featured && <Tag tone="sky">Featured</Tag>}
                  {s.papers && <Tag tone="wait">Paper to check</Tag>}
                  <Status is={s.status} />
                </span>
              }
              sub={s.status === "live" ? (s.state ? "Open now" : s.reason || "Closed") : day(s.created)}
              onClick={() => (picked ? flip(s.id) : go(`/restaurants/${s.id}`))}
            />
          ))
        ) : (
          <Empty
            title={words ? "No restaurants match" : "No restaurants here yet"}
            text={`Share ${location.host}/restaurant with kitchens near you, or add one yourself.`}
          >
            <Button icon={Plus} onClick={() => setAdding(true)}>
              Add a restaurant
            </Button>
          </Empty>
        )}
      </section>
      {picked && <Many ids={[...picked]} onClose={() => setPicked(null)} onDone={put} />}
      <AddShop
        open={adding}
        onClose={() => setAdding(false)}
        city={settings.city}
        onDone={r => {
          setAdding(false);
          refresh();
          setPass({ name: r.shop.name, phone: r.shop.phone, password: r.password, kind: "restaurant" });
        }}
      />
      <PasswordSheet value={pass} onClose={() => setPass(null)} />
    </>
  );
}
function Many({ ids, onClose, onDone }) {
  const [sheet, setSheet] = useState(""),
    [cut, setCut] = useState(15),
    save = useSaver(r => {
      onDone(r);
      setSheet("");
      onClose();
    }),
    go = (act, value, done) => save.run(() => api.post("/admin/shops/bulk", { ids, act, value }), done),
    n = count(ids.length, "restaurant");
  return (
    <div className="bulk" role="toolbar" aria-label="Change the chosen restaurants">
      <header>
        <b>{ids.length ? `${n} chosen` : "Tap restaurants to choose them"}</b>
        <IconButton icon={X} size={20} label="Stop choosing" onClick={onClose} />
      </header>
      <div className="bulk-acts">
        {[
          ["Commission", () => setSheet("cut")],
          ["Feature", () => go("feature", 0, `${n} featured`)],
          ["Stop featuring", () => go("plain", 0, "No longer featured")],
          ["Open orders", () => go("open", 0, `${n} open`)],
          ["Pause orders", () => setSheet("pause")]
        ].map(([t, f]) => (
          <button key={t} type="button" disabled={!ids.length || save.busy} onClick={f}>
            {t}
          </button>
        ))}
      </div>
      <Sheet
        open={sheet === "cut"}
        onClose={() => setSheet("")}
        title={`Commission for ${n}`}
        foot={
          <Button wide busy={save.busy} onClick={() => go("commission", cut, "Commission changed")}>
            Set {cut}%
          </Button>
        }
      >
        <Field
          label="Percent of the food's price"
          type="number"
          inputMode="decimal"
          min={0}
          max={40}
          step={0.5}
          value={cut}
          onChange={e => setCut(Number(e.target.value))}
          note="Used for orders from now on. Tell them first."
        />
      </Sheet>
      <Sheet open={sheet === "pause"} onClose={() => setSheet("")} title={`Pause ${n}`}>
        <p className="muted">They are told, and open again by themselves.</p>
        <Choices
          list={[
            [30, "For 30 minutes"],
            [60, "For an hour"],
            [180, "For three hours"],
            [720, "For the rest of the day"]
          ]}
          onPick={m => go("pause", m, `${n} paused`)}
        />
      </Sheet>
    </div>
  );
}
function AddShop({ open, onClose, onDone, city }) {
  const blank = {
      name: "",
      owner: "",
      phone: "",
      area: "",
      address: "",
      fssai: "",
      lat: city.lat,
      lng: city.lng,
      veg: false
    },
    [v, setV] = useState(blank),
    set = k => e => setV(x => ({ ...x, [k]: e.target.value }));
  useEffect(() => {
    if (open) setV(blank);
  }, [open]);
  const add = useAction(async () => onDone(await api.post("/admin/shops", v)));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add a restaurant"
      tall
      wide
      foot={
        <Button wide busy={add.busy} disabled={v.name.length < 2 || v.phone.length < 10} onClick={add.run}>
          Add restaurant
        </Button>
      }
    >
      <div className="form">
        <Field label="Restaurant name" value={v.name} onChange={set("name")} />
        <div className="two">
          <Field label="Owner" value={v.owner} onChange={set("owner")} />
          <Field label="Mobile" type="tel" inputMode="numeric" value={v.phone} onChange={set("phone")} />
        </div>
        {open && (
          <Suspense fallback={<Loader />}>
            <LiveMap
              center={v}
              zoom={15}
              onPick={p => setV(x => ({ ...x, ...p }))}
              className="small-map"
              label="Put the pin on the restaurant"
            />
          </Suspense>
        )}
        <div className="two">
          <Field label="Area" value={v.area} onChange={set("area")} />
          <Field
            label="FSSAI number"
            inputMode="numeric"
            value={v.fssai}
            onChange={set("fssai")}
            note="Needed to go live"
          />
        </div>
        <Field label="Address" value={v.address} onChange={set("address")} />
        <Switch on={v.veg} onChange={veg => setV({ ...v, veg })} label="Pure veg kitchen" />
        {add.error && (
          <p className="error" role="alert">
            {add.error.message}
          </p>
        )}
      </div>
    </Sheet>
  );
}
