import { useEffect, useState } from "react";
import { Download, Plus } from "lucide-react";
import { count, inr, when } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import { Bones, Button, Chip, Empty, Field, Lanes, Seek, Sheet, Switch, Tag } from "../shared/ui.jsx";
import { PasswordSheet, PersonRow, Status, useDownload } from "./parts.jsx";
// Every rider, with whoever is waiting for an answer first.

const LANES = {
  all: ["All", () => true],
  wait: ["Waiting", r => r.status === "applied" || r.papers > 0],
  on: ["On duty", r => r.online],
  off: ["Off duty", r => r.status === "live" && !r.online],
  cash: ["Holding cash", r => r.cash > 0],
  hold: ["On hold", r => r.status === "blocked"]
};
export function RidersPage() {
  const { go, query } = useRouter(),
    { data, refresh } = useLoad("admin-riders", () => api.get("/admin/riders")),
    [lane, setLane] = useState("all"),
    [q, setQ] = useState(""),
    [adding, setAdding] = useState(!!query.add),
    [pass, setPass] = useState(null),
    file = useDownload(),
    all = data?.riders || [],
    words = q.trim().toLowerCase(),
    rows = all.filter(
      r => LANES[lane][1](r) && (!words || `${r.name} ${r.phone} ${r.plate}`.toLowerCase().includes(words))
    );
  return (
    <>
      <div className="tools">
        <Seek value={q} onChange={setQ} placeholder="Name, mobile or plate" />
        <Button icon={Plus} onClick={() => setAdding(true)}>
          Add
        </Button>
      </div>
      <Lanes
        label="Which riders"
        value={lane}
        onChange={setLane}
        options={Object.entries(LANES)
          .map(([k, [name, f]]) => [k, name, all.filter(f).length])
          .filter(([k, , n]) => n || k === "all" || k === lane)}
      />
      <section className="block">
        {!data ? (
          <Bones kind="line" count={5} />
        ) : rows.length ? (
          rows.map(r => (
            <PersonRow
              key={r.id}
              name={r.name}
              photo={r.photo}
              on={r.online}
              text={[r.vehicle, count(r.trips, "trip"), r.cash > 0 && `holding ${inr(r.cash)}`]
                .filter(Boolean)
                .join(", ")}
              end={r.papers > 0 ? <Tag tone="wait">{r.papers} to check</Tag> : <Status is={r.status} />}
              sub={r.online ? "On duty" : r.seen ? when(r.seen, Date.now()) : "Never on duty"}
              onClick={() => go(`/riders/${r.id}`)}
            />
          ))
        ) : (
          <Empty
            title={words ? "No riders match" : "No riders here yet"}
            text={`Share ${location.host}/rider, or add one yourself.`}
          >
            <Button icon={Plus} onClick={() => setAdding(true)}>
              Add a rider
            </Button>
          </Empty>
        )}
      </section>
      {all.length > 0 && (
        <Button kind="line" icon={Download} busy={file.busy} onClick={() => file.get("riders")}>
          Download as a sheet
        </Button>
      )}
      <AddRider
        open={adding}
        onClose={() => setAdding(false)}
        onDone={r => {
          setAdding(false);
          refresh();
          setPass({ name: r.rider.name, phone: r.rider.phone, password: r.password, kind: "rider" });
        }}
      />
      <PasswordSheet value={pass} onClose={() => setPass(null)} />
    </>
  );
}
const BLANK = { name: "", phone: "", vehicle: "Motorcycle", plate: "", licence: "", checked: false };
function AddRider({ open, onClose, onDone }) {
  const [v, setV] = useState(BLANK),
    add = useAction(async () => onDone(await api.post("/admin/riders", v))),
    motor = ["Scooter", "Motorcycle"].includes(v.vehicle);
  useEffect(() => {
    if (open) setV(BLANK);
  }, [open]);
  const text = (k, label, more) => (
    <Field label={label} value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} {...more} />
  );
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add a rider"
      tall
      foot={
        <Button wide busy={add.busy} disabled={v.name.length < 2 || v.phone.length < 10} onClick={add.run}>
          Add rider
        </Button>
      }
    >
      <div className="form">
        {text("name", "Full name, as on their ID")}
        {text("phone", "Mobile", { type: "tel", inputMode: "numeric" })}
        <div>
          <span className="lab">Vehicle</span>
          <div className="wrap">
            {["Bicycle", "Electric scooter", "Scooter", "Motorcycle"].map(x => (
              <Chip key={x} on={v.vehicle === x} onClick={() => setV({ ...v, vehicle: x })}>
                {x}
              </Chip>
            ))}
          </div>
        </div>
        {motor && (
          <div className="two">
            {text("plate", "Number plate", { placeholder: "WB 33 A 1234" })}
            {text("licence", "Driving licence")}
          </div>
        )}
        <Switch
          on={v.checked}
          onChange={checked => setV({ ...v, checked })}
          label="I have seen their papers myself"
          note={
            v.checked
              ? "They can start today. Your name is written down as the person who checked."
              : "Off: they send photos from their phone, and you approve them here"
          }
        />
        {add.error && (
          <p className="error" role="alert">
            {add.error.message}
          </p>
        )}
      </div>
    </Sheet>
  );
}
