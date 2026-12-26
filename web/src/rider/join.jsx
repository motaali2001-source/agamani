import { useState } from "react";
import { BadgeIndianRupee, CalendarCheck, HeartHandshake, MapPinned } from "lucide-react";
import { api } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { wakeSound } from "../shared/device.js";
import { PartnerSignIn } from "../shared/partner.jsx";
import { Button, Chip, Field, Sheet, Wordmark } from "../shared/ui.jsx";
// The first page a rider sees. Joining asks only for what makes an account; papers come after, one at a time.

const VEHICLES = ["Bicycle", "Electric scooter", "Scooter", "Motorcycle"];
const WHY = [
  [BadgeIndianRupee, "See the pay first", "Every offer shows what you earn before you accept."],
  [HeartHandshake, "Tips are yours", "All of them, on top of the trip pay."],
  [CalendarCheck, "Your own hours", "Go on duty when you like, and take breaks."],
  [MapPinned, "Close to home", "Orders come from kitchens near you."]
];
export function Join({ onDone }) {
  const [sheet, setSheet] = useState(""),
    [v, setV] = useState({
      name: "",
      phone: "",
      email: "",
      password: "",
      vehicle: "",
      plate: "",
      agree: false
    }),
    set = k => e => setV(x => ({ ...x, [k]: e.target.value })),
    motor = ["Scooter", "Motorcycle"].includes(v.vehicle);
  const done = async () => {
      wakeSound();
      await onDone();
    },
    send = useAction(async () => {
      await api.post("/ride/apply", { ...v, plate: motor ? v.plate : "" });
      await done();
    });
  const ok =
    v.name.trim().length > 1 &&
    v.phone.replace(/\D/g, "").length >= 10 &&
    v.password.length >= 8 &&
    v.vehicle &&
    (!motor || v.plate.length > 5) &&
    v.agree;
  return (
    <main className="join">
      <section>
        <Wordmark height={34} />
        <h1>Ride for Agamani</h1>
        <p>Short trips in your own town. Keep every tip.</p>
        <Button wide className="solid" onClick={() => setSheet("apply")}>
          Start riding
        </Button>
        <Button wide kind="line" className="ghost" onClick={() => setSheet("sign")}>
          Sign in
        </Button>
        <ul>
          {WHY.map(([Icon, title, text]) => (
            <li key={title}>
              <Icon size={24} aria-hidden />
              <span>
                <b>{title}</b>
                {text}
              </span>
            </li>
          ))}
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
            Make my account
          </Button>
        }
      >
        <div className="form">
          <Field
            label="Full name, as on your ID"
            value={v.name}
            onChange={set("name")}
            autoComplete="name"
            maxLength={60}
          />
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
            label="Choose a password"
            type="password"
            value={v.password}
            onChange={set("password")}
            autoComplete="new-password"
            note="At least 8 characters"
          />
          <Field
            label="Email"
            type="email"
            value={v.email}
            onChange={set("email")}
            autoComplete="email"
            note="For password resets. Optional."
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
            <Field
              label="Number plate"
              value={v.plate}
              onChange={e => setV(x => ({ ...x, plate: e.target.value.toUpperCase() }))}
              autoCapitalize="characters"
              placeholder="WB 33 A 1234"
              maxLength={14}
            />
          )}
          <label className="agree">
            <input
              type="checkbox"
              checked={v.agree}
              onChange={e => setV(x => ({ ...x, agree: e.target.checked }))}
            />
            <span>
              I agree that Agamani checks my papers, and takes a photo of me before each day's work.{" "}
              <a href="/privacy" target="_blank" rel="noopener">
                How this is kept private
              </a>
            </span>
          </label>
          {send.error && (
            <p className="error" role="alert">
              {send.error.message}
            </p>
          )}
          <p className="note">
            Next you'll send your photo, an ID
            {motor || !v.vehicle ? ", your licence, the RC and insurance" : ""}, from this phone.
          </p>
        </div>
      </Sheet>
    </main>
  );
}
