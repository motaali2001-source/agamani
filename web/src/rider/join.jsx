import { useState } from "react";
import { BadgeIndianRupee, CalendarCheck, HeartHandshake, MapPinned } from "lucide-react";
import { api } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { wakeSound } from "../shared/device.js";
import { PartnerSignIn } from "../shared/partner.jsx";
import { Button, Chip, Field, Sheet, Wordmark } from "../shared/ui.jsx";

const VEHICLES = ["Bicycle", "Electric scooter", "Scooter", "Motorcycle"];
export function Join({ onDone }) {
  const [sheet, setSheet] = useState(""),
    [v, setV] = useState({
      name: "",
      phone: "",
      email: "",
      password: "",
      vehicle: "",
      plate: "",
      licence: "",
      upi: "",
      contact: ""
    }),
    set = k => e => setV(x => ({ ...x, [k]: e.target.value }));
  const done = async () => {
      wakeSound();
      await onDone();
    },
    send = useAction(async () => {
      await api.post("/ride/apply", v);
      await done();
    }),
    motor = ["Scooter", "Motorcycle"].includes(v.vehicle);
  const ok =
    v.name.trim().length > 1 &&
    v.phone.replace(/\D/g, "").length >= 10 &&
    v.password.length >= 8 &&
    v.vehicle &&
    (!motor || (v.plate.length > 5 && v.licence.length > 7));
  return (
    <main className="join">
      <section>
        <Wordmark height={34} />
        <h1>Ride for Agamani</h1>
        <p>Short trips in your own town. Keep every tip.</p>
        <Button wide onClick={() => setSheet("apply")}>
          Start riding
        </Button>
        <Button wide kind="line" className="ghost" onClick={() => setSheet("sign")}>
          Sign in
        </Button>
        <ul>
          <li>
            <BadgeIndianRupee size={24} aria-hidden />
            <span>
              <b>See the pay first</b>Every offer shows what you earn before you accept.
            </span>
          </li>
          <li>
            <HeartHandshake size={24} aria-hidden />
            <span>
              <b>Tips are yours</b>All of them, on top of the trip pay.
            </span>
          </li>
          <li>
            <CalendarCheck size={24} aria-hidden />
            <span>
              <b>Your own hours</b>Go on duty when you like.
            </span>
          </li>
          <li>
            <MapPinned size={24} aria-hidden />
            <span>
              <b>Close to home</b>Orders come from kitchens near you.
            </span>
          </li>
        </ul>
      </section>
      <Sheet open={sheet === "sign"} onClose={() => setSheet("")} title="Sign in">
        <PartnerSignIn kind="rider" onDone={done} />
      </Sheet>
      <Sheet
        open={sheet === "apply"}
        onClose={() => setSheet("")}
        title="Join as a rider"
        tall
        foot={
          <Button wide disabled={!ok} busy={send.busy} onClick={send.run}>
            Send application
          </Button>
        }
      >
        <div className="form">
          <Field label="Your full name" value={v.name} onChange={set("name")} autoComplete="name" />
          <Field
            label="Mobile number"
            type="tel"
            inputMode="numeric"
            value={v.phone}
            onChange={set("phone")}
            autoComplete="tel-national"
            note="You sign in with this"
          />
          <Field
            label="Email"
            type="email"
            value={v.email}
            onChange={set("email")}
            autoComplete="email"
            note="For password resets. Optional."
          />
          <Field
            label="Choose a password"
            type="password"
            value={v.password}
            onChange={set("password")}
            autoComplete="new-password"
            note="At least 8 characters"
          />
          <div>
            <span className="lab">What do you ride?</span>
            <div className="wrap">
              {VEHICLES.map(x => (
                <Chip key={x} on={v.vehicle === x} onClick={() => setV(y => ({ ...y, vehicle: x }))}>
                  {x}
                </Chip>
              ))}
            </div>
          </div>
          {motor && (
            <>
              <Field
                label="Number plate"
                value={v.plate}
                onChange={set("plate")}
                autoCapitalize="characters"
                placeholder="WB 33 A 1234"
              />
              <Field
                label="Driving licence number"
                value={v.licence}
                onChange={set("licence")}
                autoCapitalize="characters"
              />
            </>
          )}
          <Field
            label="Emergency contact number"
            type="tel"
            inputMode="numeric"
            value={v.contact}
            onChange={set("contact")}
            note="Someone we can call if you need help"
          />
          <Field
            label="UPI ID for payouts"
            value={v.upi}
            onChange={set("upi")}
            autoCapitalize="none"
            placeholder="name@okbank"
            note="You can add this later"
          />
          {send.error && (
            <p className="error" role="alert">
              {send.error.message}
            </p>
          )}
        </div>
      </Sheet>
    </main>
  );
}
