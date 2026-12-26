import { useEffect, useState } from "react";
import { Bell, Camera, HelpCircle, IdCard, KeyRound, LogOut, Trash2, Wallet } from "lucide-react";
import { api } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { pushState, turnOnPush } from "../shared/device.js";
import { PartnerHelp, signOut } from "../shared/partner.jsx";
import { usePhoto } from "../shared/photo.jsx";
import { Button, Chip, Field, Photo, Rating, Row, Sheet, useSay } from "../shared/ui.jsx";
import { useRide } from "./store.jsx";

export function AccountPage() {
  const { rider: r, boot, setRider } = useRide(),
    say = useSay(),
    [sheet, setSheet] = useState(""),
    [push, setPush] = useState(pushState()),
    close = () => setSheet(""),
    face = usePhoto(async photo => setRider((await api.post("/ride/profile", { photo })).rider), {
      capture: "user",
      width: 400,
      ratio: 1
    });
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
        text: "Your papers, number and photo are erased. Payout records are kept without them, as tax law asks.",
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
        <button type="button" onClick={face.choose} aria-label="Change your photo">
          {r.photo ? <Photo src={r.photo} /> : <span>{r.name[0]}</span>}
          <i>
            <Camera size={15} aria-hidden />
          </i>
        </button>
        {face.input}
        <div>
          <h1>{r.name}</h1>
          <p>
            {r.vehicle}
            {r.plate && `, ${r.plate}`}
          </p>
          <Rating value={r.rating} votes={r.votes || undefined} />
        </div>
      </section>
      <section className="block list">
        <Row
          icon={IdCard}
          title="Vehicle and licence"
          text={r.licence || "Add your licence"}
          onClick={() => setSheet("papers")}
        />
        <Row
          icon={Wallet}
          title="Payout account"
          text={r.upi || "Add your UPI ID"}
          onClick={() => setSheet("bank")}
        />
        {push !== "none" && (
          <Row
            icon={Bell}
            title="Notifications"
            text={
              push === "on"
                ? "On"
                : push === "blocked"
                  ? "Blocked in your browser settings"
                  : "Hear about orders with the screen off"
            }
            onClick={push === "off" ? notify : undefined}
          />
        )}
        <Row icon={HelpCircle} title="Help" onClick={() => setSheet("help")} />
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
      <EditSheet
        open={sheet === "papers"}
        onClose={close}
        title="Vehicle and licence"
        fields={["vehicle", "plate", "licence", "contact"]}
      />
      <EditSheet open={sheet === "bank"} onClose={close} title="Payout account" fields={["upi"]} />
      <EditSheet
        open={sheet === "password"}
        onClose={close}
        title="Change password"
        fields={["old", "password"]}
      />
      <Sheet open={sheet === "help"} onClose={close} title="Help" tall>
        <PartnerHelp
          prefix="/ride"
          brand={boot.brand}
          topics={["My payout", "Cash deposit", "An order", "A customer", "A restaurant", "The app"]}
        />
      </Sheet>
    </main>
  );
}
const LABEL = {
  vehicle: ["Vehicle"],
  plate: ["Number plate", { maxLength: 14, autoCapitalize: "characters" }],
  licence: ["Driving licence number", { maxLength: 20, autoCapitalize: "characters" }],
  contact: ["Emergency contact number", { type: "tel", inputMode: "numeric" }],
  upi: [
    "UPI ID",
    {
      placeholder: "name@okbank",
      autoCapitalize: "none",
      note: "Payouts are sent here. We never ask for a PIN or OTP."
    }
  ],
  old: ["Current password", { type: "password", autoComplete: "current-password" }],
  password: [
    "New password",
    { type: "password", autoComplete: "new-password", note: "At least 8 characters" }
  ]
};
function EditSheet({ open, onClose, title, fields }) {
  const { rider, boot, setRider } = useRide(),
    say = useSay(),
    [v, setV] = useState({});
  useEffect(() => {
    if (open) setV(Object.fromEntries(fields.map(f => [f, rider[f] || ""])));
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
      title={title}
      foot={
        <Button wide busy={save.busy} onClick={save.run}>
          Save
        </Button>
      }
    >
      <div className="form">
        {fields.map(f =>
          f === "vehicle" ? (
            <div key={f} className="wrap" role="group" aria-label="Vehicle">
              {boot.vehicles.map(x => (
                <Chip key={x} on={v.vehicle === x} onClick={() => setV({ ...v, vehicle: x })}>
                  {x}
                </Chip>
              ))}
            </div>
          ) : (
            <Field
              key={f}
              label={LABEL[f][0]}
              {...LABEL[f][1]}
              value={v[f] || ""}
              onChange={e => setV({ ...v, [f]: e.target.value })}
            />
          )
        )}
        {save.error && (
          <p className="error" role="alert">
            {save.error.message}
          </p>
        )}
      </div>
    </Sheet>
  );
}
