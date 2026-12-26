import { useEffect, useState } from "react";
import { BadgeCheck, Bell, Bike, HelpCircle, KeyRound, LogOut, Trash2 } from "lucide-react";
import { count, day } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { pushState, turnOnPush } from "../shared/device.js";
import { PartnerHelp, signOut } from "../shared/partner.jsx";
import { Button, Chip, Field, Photo, Rating, Row, Sheet, Strip, Tag, useSay } from "../shared/ui.jsx";
import { useRide } from "./store.jsx";
import { Steps } from "./steps.jsx";
// Who the rider is, where their papers stand, and this phone.

export function AccountPage() {
  const { rider: r, boot } = useRide(),
    say = useSay(),
    [sheet, setSheet] = useState(""),
    [push, setPush] = useState(pushState()),
    close = () => setSheet("");
  const notify = async () => {
    try {
      await turnOnPush("/ride", boot.push);
      setPush("on");
      say.toast("New deliveries will notify this phone");
    } catch (e) {
      say.fail(e);
    }
  };
  const leave = async () => {
    if (
      !(await say.confirm({
        title: "Delete your rider account?",
        text: "Your papers, number and photos are erased. Payout records are kept without them, as tax law asks.",
        yes: "Delete for good",
        danger: true
      }))
    )
      return;
    try {
      await api.del("/ride/me");
      location.reload();
    } catch (e) {
      say.fail(e);
    }
  };
  return (
    <main className="plain">
      <section className="who">
        {r.photo ? <Photo src={r.photo} /> : <span className="who-letter">{r.name[0]}</span>}
        <div>
          <h1>{r.name}</h1>
          <p>
            {r.vehicle}
            {r.plate && `, ${r.plate}`}
          </p>
          <span className="wrap">
            <Rating value={r.rating} votes={r.votes || undefined} />
            {r.checked && (
              <Tag tone="good" icon={BadgeCheck}>
                Papers checked
              </Tag>
            )}
          </span>
        </div>
      </section>
      {r.note && <Strip tone="warn">{r.note}</Strip>}
      {r.graceTill > 0 && r.left > 0 && (
        <Strip tone="warn">
          <b>Send your papers by {day(r.graceTill)}</b> to keep riding. {count(r.left, "step")} left.
        </Strip>
      )}
      <section className="block list">
        <h2>Papers and checks</h2>
        <Steps />
      </section>
      <section className="block list">
        <h2>Your account</h2>
        <Row
          icon={Bike}
          title="Vehicle"
          text={[r.vehicle, r.plate].filter(Boolean).join(", ")}
          onClick={() => setSheet("vehicle")}
        />
        {push !== "none" && (
          <Row
            icon={Bell}
            title="Notifications"
            text={
              push === "on"
                ? "On for new orders"
                : push === "blocked"
                  ? "Blocked in your browser settings"
                  : "Hear about orders with the screen off"
            }
            onClick={push === "off" ? notify : undefined}
            end={push === "on" ? <Tag tone="good">On</Tag> : undefined}
          />
        )}
        <Row
          icon={HelpCircle}
          title="Help"
          text="Write to support or call"
          onClick={() => setSheet("help")}
        />
        <Row icon={KeyRound} title="Change password" onClick={() => setSheet("password")} />
        <Row
          icon={LogOut}
          title="Sign out"
          onClick={async () =>
            (await say.confirm({ title: "Sign out?", yes: "Sign out" })) && signOut("rider")
          }
        />
        <Row icon={Trash2} title="Delete account" danger onClick={leave} />
      </section>
      <VehicleSheet open={sheet === "vehicle"} onClose={close} />
      <PasswordSheet open={sheet === "password"} onClose={close} />
      <Sheet open={sheet === "help"} onClose={close} title="Help" tall>
        <PartnerHelp
          prefix="/ride"
          brand={boot.brand}
          topics={["My papers", "My payout", "Cash deposit", "An order", "A restaurant", "The app"]}
        />
      </Sheet>
    </main>
  );
}
function VehicleSheet({ open, onClose }) {
  const { rider, boot, setRider } = useRide(),
    say = useSay(),
    [v, setV] = useState({ vehicle: "", plate: "" }),
    motor = ["Scooter", "Motorcycle"].includes(v.vehicle);
  useEffect(() => {
    if (open) setV({ vehicle: rider.vehicle, plate: rider.plate });
  }, [open]);
  const save = useAction(async () => {
    setRider((await api.post("/ride/profile", v)).rider);
    onClose();
    say.toast("Saved");
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Your vehicle"
      foot={
        <Button
          wide
          busy={save.busy}
          disabled={!v.vehicle || (motor && v.plate.length < 6)}
          onClick={save.run}
        >
          Save
        </Button>
      }
    >
      <div className="form">
        <div className="wrap" role="group" aria-label="Vehicle">
          {boot.vehicles.map(x => (
            <Chip key={x} on={v.vehicle === x} onClick={() => setV({ ...v, vehicle: x })}>
              {x}
            </Chip>
          ))}
        </div>
        {motor && (
          <Field
            label="Number plate"
            value={v.plate}
            onChange={e => setV({ ...v, plate: e.target.value.toUpperCase() })}
            maxLength={14}
            autoCapitalize="characters"
            placeholder="WB 33 A 1234"
            error={save.error?.message}
          />
        )}
        {rider.status === "live" && v.vehicle !== rider.vehicle && (
          <Strip tone="warn">
            The papers for a new vehicle have to be checked before you can go on duty again.
          </Strip>
        )}
      </div>
    </Sheet>
  );
}
function PasswordSheet({ open, onClose }) {
  const [v, setV] = useState({ old: "", password: "" }),
    say = useSay(),
    save = useAction(async () => {
      await api.post("/ride/profile", v);
      setV({ old: "", password: "" });
      onClose();
      say.toast("Password changed");
    });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Change password"
      foot={
        <Button wide busy={save.busy} disabled={v.password.length < 8} onClick={save.run}>
          Change password
        </Button>
      }
    >
      <div className="form">
        <Field
          label="Current password"
          type="password"
          autoComplete="current-password"
          value={v.old}
          onChange={e => setV({ ...v, old: e.target.value })}
          error={save.error?.message}
        />
        <Field
          label="New password"
          type="password"
          autoComplete="new-password"
          value={v.password}
          onChange={e => setV({ ...v, password: e.target.value })}
          note="At least 8 characters"
        />
      </div>
    </Sheet>
  );
}
