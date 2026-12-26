import { lazy, Suspense, useState } from "react";
import { Copy, KeyRound, Phone, Plus, Search } from "lucide-react";
import { day, inr, when, count } from "../../../lib/core/util.js";
import { api, query } from "../shared/api.js";
import { useAction, useDebounced, useLoad } from "../shared/hooks.js";
import {
  Bones,
  Button,
  Chip,
  Empty,
  Field,
  Loader,
  Photo,
  Rating,
  RupeeField,
  Sheet,
  Switch,
  cx,
  useSay
} from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";

const LiveMap = lazy(() => import("../shared/map.jsx").then(m => ({ default: m.LiveMap })));
const STATUS = { applied: "Waiting for you", live: "Approved", blocked: "On hold" };
const Status = ({ is }) => <em className={`tag ${is}`}>{STATUS[is]}</em>;

/** A new password is shown once. Nobody, not even the owner, can look it up again. */
function PasswordSheet({ value: v, onClose }) {
  const say = useSay(),
    text = v ? `Sign in at ${location.origin}/${v.kind}\nMobile: ${v.phone}\nPassword: ${v.password}` : "";
  return (
    <Sheet open={!!v} onClose={onClose} title="Give them this">
      <p className="muted">It's shown only once. They can change it after signing in.</p>
      {v && (
        <dl className="secret">
          <div>
            <dt>Mobile</dt>
            <dd>{v.phone}</dd>
          </div>
          <div>
            <dt>Password</dt>
            <dd>{v.password}</dd>
          </div>
        </dl>
      )}
      <Button
        wide
        icon={Copy}
        onClick={() =>
          navigator.clipboard
            .writeText(text)
            .then(() => say.toast("Copied"))
            .catch(() => say.toast("Couldn't copy. Write it down.", { bad: true }))
        }
      >
        Copy sign-in details
      </Button>
    </Sheet>
  );
}
const isOf = (tab, row) =>
  tab === "sample" ? row.sample : tab ? row.status === tab && !row.sample : !row.sample;

export function ShopsPage() {
  const { boot } = useAdmin(),
    { data, refresh } = useLoad("admin-shops", () => api.get("/admin/shops")),
    [tab, setTab] = useState(""),
    [q, setQ] = useState(""),
    [open, setOpen] = useState(null),
    [adding, setAdding] = useState(false),
    [pass, setPass] = useState(null),
    say = useSay();
  const rows =
      data?.shops.filter(
        s => isOf(tab, s) && (!q || `${s.name} ${s.area} ${s.phone}`.toLowerCase().includes(q.toLowerCase()))
      ) || [],
    n = k => data?.shops.filter(s => isOf(k, s)).length;
  const save = useAction(async body => {
    try {
      const r = await api.post(`/admin/shops/${open.id}`, body);
      setOpen(r.shop);
      refresh();
      say.toast("Saved");
    } catch (e) {
      say.fail(e);
    }
  });
  const reset = async s => {
    if (
      !(await say.confirm({
        title: `New password for ${s.name}?`,
        text: "They're signed out everywhere until they use it.",
        yes: "Make a new one"
      }))
    )
      return;
    try {
      const r = await api.post(`/admin/shops/${s.id}/password`, {});
      setPass({ ...r, kind: "restaurant" });
    } catch (e) {
      say.fail(e);
    }
  };
  return (
    <div className="page-in">
      <div className="tools">
        <label className="seek">
          <Search size={18} aria-hidden />
          <input
            type="search"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Find a restaurant"
            aria-label="Find a restaurant"
          />
        </label>
        <Button size="small" icon={Plus} onClick={() => setAdding(true)}>
          Add
        </Button>
      </div>
      <div className="wrap">
        {[
          ["", "Yours"],
          ["applied", "Waiting"],
          ["live", "Approved"],
          ["blocked", "On hold"],
          ["sample", "Samples"]
        ].map(([k, t]) => (
          <Chip key={k} on={tab === k} onClick={() => setTab(k)}>
            {t}
            {n(k) ? ` ${n(k)}` : ""}
          </Chip>
        ))}
      </div>
      <section className="card">
        {!data ? (
          <Bones kind="line" count={5} />
        ) : rows.length ? (
          rows.map(s => (
            <button key={s.id} type="button" className="who-row" onClick={() => setOpen(s)}>
              <Photo src={s.photo} />
              <span>
                <b>{s.name}</b>
                <small>
                  {[s.area, `${s.items} dishes`, `${s.orders} orders`].filter(Boolean).join(", ")}
                </small>
              </span>
              <span className="end">
                <Status is={s.status} />
                <small>{s.status === "live" ? (s.state ? "Open now" : "Closed now") : day(s.created)}</small>
              </span>
            </button>
          ))
        ) : (
          <Empty
            title={tab === "applied" ? "No applications waiting" : "No restaurants here yet"}
            text={`Share ${location.host}/restaurant with kitchens near you, or add one yourself.`}
          >
            <Button icon={Plus} onClick={() => setAdding(true)}>
              Add a restaurant
            </Button>
          </Empty>
        )}
      </section>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.name} tall wide>
        {open && (
          <ShopDetail
            s={open}
            save={save}
            onReset={() => reset(open)}
            base={boot.settings.resto.commission}
          />
        )}
      </Sheet>
      <AddShop
        open={adding}
        onClose={() => setAdding(false)}
        city={boot.settings.city}
        onDone={r => {
          setAdding(false);
          refresh();
          setPass({ phone: r.shop.phone, password: r.password, kind: "restaurant" });
        }}
      />
      <PasswordSheet value={pass} onClose={() => setPass(null)} />
    </div>
  );
}
function ShopDetail({ s, save, onReset }) {
  const [note, setNote] = useState(s.note),
    [cut, setCut] = useState(s.commission),
    ok = s.fssai.length === 14;
  return (
    <div className="detail">
      <div className="wrap">
        <Status is={s.status} />
        {s.rating > 0 && <Rating value={s.rating} votes={s.votes} />}
        {s.veg && <em className="tag live">Pure veg</em>}
      </div>
      <dl className="kvs">
        <div>
          <dt>Owner</dt>
          <dd>{s.owner || "Not given"}</dd>
        </div>
        <div>
          <dt>Mobile</dt>
          <dd>
            {s.phone ? (
              <a href={`tel:${s.phone}`}>
                <Phone size={15} aria-hidden />
                {s.phone}
              </a>
            ) : (
              "None"
            )}
          </dd>
        </div>
        <div>
          <dt>Address</dt>
          <dd>{s.address}</dd>
        </div>
        <div>
          <dt>FSSAI</dt>
          <dd className={ok ? "" : "bad"}>{s.fssai || "Missing"}</dd>
        </div>
        <div>
          <dt>GSTIN</dt>
          <dd>{s.gstin || "None"}</dd>
        </div>
        <div>
          <dt>UPI</dt>
          <dd>{s.upi || "Not added"}</dd>
        </div>
      </dl>
      {s.fssai && (
        <a className="link" href="https://foscos.fssai.gov.in/" target="_blank" rel="noopener noreferrer">
          Check this licence on the FSSAI site
        </a>
      )}
      <Suspense fallback={<Loader />}>
        <LiveMap
          center={s}
          markers={[{ id: "s", kind: "shop", lat: s.lat, lng: s.lng, label: s.name }]}
          zoom={15}
          className="small-map"
        />
      </Suspense>
      <div className="act-form">
        <Field
          label="Note to them"
          value={note}
          onChange={e => setNote(e.target.value)}
          maxLength={300}
          placeholder="Please send a clearer photo of your licence"
          note="Shown in their app while they wait"
        />
        <Field
          label="Commission, percent"
          type="number"
          inputMode="decimal"
          min={0}
          max={40}
          step={0.5}
          value={cut}
          onChange={e => setCut(Number(e.target.value))}
        />
        <Button kind="quiet" busy={save.busy} onClick={() => save.run({ note, commission: cut })}>
          Save note and commission
        </Button>
      </div>
      <div className="acts">
        {s.status !== "live" && (
          <Button busy={save.busy} onClick={() => save.run({ status: "live", note })}>
            Approve and go live
          </Button>
        )}
        {s.status === "live" && (
          <Button kind="danger" size="small" onClick={() => save.run({ status: "blocked" })}>
            Put on hold
          </Button>
        )}
        <Button kind="quiet" size="small" icon={KeyRound} onClick={onReset}>
          New password
        </Button>
        <a className="btn btn-quiet btn-small" href={`/r/${s.slug}`} target="_blank" rel="noopener">
          See their page
        </a>
      </div>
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
  const add = useAction(async () => {
    const r = await api.post("/admin/shops", v);
    setV(blank);
    onDone(r);
  });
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

export function RidersPage() {
  const { data, refresh } = useLoad("admin-riders", () => api.get("/admin/riders")),
    [open, setOpen] = useState(null),
    [adding, setAdding] = useState(false),
    [pass, setPass] = useState(null),
    [cash, setCash] = useState(0),
    [v, setV] = useState({ name: "", phone: "", vehicle: "Motorcycle", plate: "", licence: "" }),
    say = useSay();
  const save = useAction(async body => {
      try {
        const r = await api.post(`/admin/riders/${open.id}`, body);
        setOpen(r.rider);
        refresh();
        say.toast("Saved");
      } catch (e) {
        say.fail(e);
      }
    }),
    took = useAction(async () => {
      try {
        const r = await api.post(`/admin/riders/${open.id}/cash`, { amount: cash });
        setOpen(r.rider);
        setCash(0);
        refresh();
        say.toast("Cash recorded");
      } catch (e) {
        say.fail(e);
      }
    });
  const add = useAction(async () => {
    const r = await api.post("/admin/riders", v);
    setAdding(false);
    refresh();
    setPass({ phone: r.rider.phone, password: r.password, kind: "rider" });
  });
  const reset = async () => {
    if (!(await say.confirm({ title: `New password for ${open.name}?`, yes: "Make a new one" }))) return;
    try {
      setPass({ ...(await api.post(`/admin/riders/${open.id}/password`, {})), kind: "rider" });
    } catch (e) {
      say.fail(e);
    }
  };
  return (
    <div className="page-in">
      <div className="tools">
        <p className="muted grow">
          {data ? `${data.riders.filter(r => r.online).length} on duty, ${data.riders.length} in all` : ""}
        </p>
        <Button size="small" icon={Plus} onClick={() => setAdding(true)}>
          Add
        </Button>
      </div>
      <section className="card">
        {!data ? (
          <Bones kind="line" count={5} />
        ) : data.riders.length ? (
          data.riders.map(r => (
            <button
              key={r.id}
              type="button"
              className="who-row"
              onClick={() => {
                setOpen(r);
                setCash(r.cash);
              }}
            >
              {r.photo ? (
                <Photo src={r.photo} className="round" />
              ) : (
                <span className={cx("face", r.online && "on")}>{r.name[0]}</span>
              )}
              <span>
                <b>{r.name}</b>
                <small>
                  {[r.vehicle, `${r.trips} trips`, r.cash > 0 && `holding ${inr(r.cash)}`]
                    .filter(Boolean)
                    .join(", ")}
                </small>
              </span>
              <span className="end">
                <Status is={r.status} />
                <small>{r.online ? "On duty" : r.seen ? when(r.seen, Date.now()) : "Never on duty"}</small>
              </span>
            </button>
          ))
        ) : (
          <Empty title="No riders yet" text={`Share ${location.host}/rider, or add one yourself.`}>
            <Button icon={Plus} onClick={() => setAdding(true)}>
              Add a rider
            </Button>
          </Empty>
        )}
      </section>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.name} tall>
        {open && (
          <div className="detail">
            <div className="wrap">
              <Status is={open.status} />
              {open.rating > 0 && <Rating value={open.rating} votes={open.votes} />}
            </div>
            <dl className="kvs">
              <div>
                <dt>Mobile</dt>
                <dd>
                  {open.phone ? (
                    <a href={`tel:${open.phone}`}>
                      <Phone size={15} aria-hidden />
                      {open.phone}
                    </a>
                  ) : (
                    "None"
                  )}
                </dd>
              </div>
              <div>
                <dt>Vehicle</dt>
                <dd>{[open.vehicle, open.plate].filter(Boolean).join(", ")}</dd>
              </div>
              <div>
                <dt>Licence</dt>
                <dd>{open.licence || "Not given"}</dd>
              </div>
              <div>
                <dt>UPI</dt>
                <dd>{open.upi || "Not added"}</dd>
              </div>
              <div>
                <dt>Emergency contact</dt>
                <dd>{open.contact || "Not given"}</dd>
              </div>
            </dl>
            {open.cash > 0 && (
              <div className="act-form">
                <h3>Holding {inr(open.cash)}</h3>
                <RupeeField label="Cash received from them" value={cash} onChange={setCash} />
                <Button kind="quiet" busy={took.busy} disabled={!cash} onClick={took.run}>
                  Record {inr(cash)} received
                </Button>
              </div>
            )}
            <div className="acts">
              {open.status !== "live" && (
                <Button busy={save.busy} onClick={() => save.run({ status: "live" })}>
                  Approve
                </Button>
              )}
              {open.status === "live" && (
                <Button kind="danger" size="small" onClick={() => save.run({ status: "blocked" })}>
                  Put on hold
                </Button>
              )}
              <Button kind="quiet" size="small" icon={KeyRound} onClick={reset}>
                New password
              </Button>
            </div>
          </div>
        )}
      </Sheet>
      <Sheet
        open={adding}
        onClose={() => setAdding(false)}
        title="Add a rider"
        foot={
          <Button wide busy={add.busy} disabled={v.name.length < 2 || v.phone.length < 10} onClick={add.run}>
            Add rider
          </Button>
        }
      >
        <div className="form">
          {[
            ["name", "Full name"],
            ["phone", "Mobile"],
            ["plate", "Number plate"],
            ["licence", "Driving licence"]
          ].map(([k, t]) => (
            <Field
              key={k}
              label={t}
              value={v[k]}
              onChange={e => setV({ ...v, [k]: e.target.value })}
              inputMode={k === "phone" ? "numeric" : undefined}
            />
          ))}
          {add.error && (
            <p className="error" role="alert">
              {add.error.message}
            </p>
          )}
        </div>
      </Sheet>
      <PasswordSheet value={pass} onClose={() => setPass(null)} />
    </div>
  );
}

export function CustomersPage() {
  const [q, setQ] = useState(""),
    term = useDebounced(q.trim(), 300),
    ask = `/admin/customers${query({ q: term })}`,
    { data, refresh } = useLoad(ask, () => api.get(ask)),
    [open, setOpen] = useState(null),
    [v, setV] = useState({ credit: 0, note: "" }),
    say = useSay();
  const save = useAction(async body => {
    try {
      await api.post(`/admin/customers/${open.id}`, body);
      refresh();
      setOpen(null);
      say.toast("Saved");
    } catch (e) {
      say.fail(e);
    }
  });
  const endPlus = async () => {
    const yes = await say.confirm({
      title: `End ${open.name}'s membership?`,
      text: "Their latest membership payment goes back to the way they paid, and the days it bought are removed.",
      yes: "End and refund",
      danger: true
    });
    if (yes) save.run({ endPlus: true });
  };
  return (
    <div className="page-in">
      <div className="tools">
        <label className="seek">
          <Search size={18} aria-hidden />
          <input
            type="search"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Name, mobile or email"
            aria-label="Find a customer"
          />
        </label>
      </div>
      <section className="card">
        {!data ? (
          <Bones kind="line" count={6} />
        ) : data.users.length ? (
          data.users.map(u => (
            <button
              key={u.id}
              type="button"
              className="who-row"
              onClick={() => {
                setOpen(u);
                setV({ credit: 0, note: "" });
              }}
            >
              <span className="face">{(u.name || "?")[0]}</span>
              <span>
                <b>{u.name || "No name yet"}</b>
                <small>{[u.phone, u.email].filter(Boolean).join(", ")}</small>
              </span>
              <span className="end">
                <b>{count(u.orders, "order")}</b>
                <small>
                  {u.blocked
                    ? "On hold"
                    : u.plus
                      ? "Plus member"
                      : u.credit
                        ? `${inr(u.credit)} credit`
                        : day(u.created)}
                </small>
              </span>
            </button>
          ))
        ) : (
          <Empty title="No customers match" />
        )}
      </section>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.name || "Customer"}>
        {open && (
          <div className="detail">
            <dl className="kvs">
              <div>
                <dt>Mobile</dt>
                <dd>{open.phone ? <a href={`tel:${open.phone}`}>{open.phone}</a> : "None"}</dd>
              </div>
              <div>
                <dt>Joined</dt>
                <dd>{day(open.created)}</dd>
              </div>
              <div>
                <dt>Orders</dt>
                <dd>{open.orders}</dd>
              </div>
              <div>
                <dt>Credit</dt>
                <dd>{inr(open.credit)}</dd>
              </div>
            </dl>
            <div className="act-form">
              <RupeeField label="Give credit" value={v.credit} onChange={credit => setV({ ...v, credit })} />
              <Field
                label="Reason, shown to them"
                value={v.note}
                onChange={e => setV({ ...v, note: e.target.value })}
              />
              <Button busy={save.busy} disabled={!v.credit || v.note.length < 3} onClick={() => save.run(v)}>
                Give {inr(v.credit)}
              </Button>
            </div>
            {open.plus && (
              <Button kind="quiet" size="small" onClick={endPlus}>
                End membership and refund it
              </Button>
            )}
            <Button
              kind={open.blocked ? "quiet" : "danger"}
              size="small"
              onClick={() => save.run({ blocked: !open.blocked })}
            >
              {open.blocked ? "Let them order again" : "Put on hold"}
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
