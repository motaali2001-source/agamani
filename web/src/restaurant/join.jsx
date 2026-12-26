import { lazy, Suspense, useState } from "react";
import { BadgeIndianRupee, BellRing, Bike, ChefHat, LocateFixed } from "lucide-react";
import { api, query } from "../shared/api.js";
import { useAction, useStored } from "../shared/hooks.js";
import { locate, wakeSound } from "../shared/device.js";
import { PartnerSignIn } from "../shared/partner.jsx";
import { Button, Field, Loader, Photo, Sheet, Switch, Wordmark, useSay } from "../shared/ui.jsx";
import { HoursEditor } from "./hours.jsx";
import { CuisinePick } from "./shop-sheets.jsx";

const LiveMap = lazy(() => import("../shared/map.jsx").then(m => ({ default: m.LiveMap })));
const PANSKURA = { lat: 22.3967, lng: 87.7447 };
const START = {
  name: "",
  owner: "",
  phone: "",
  email: "",
  area: "",
  address: "",
  ...PANSKURA,
  placed: false,
  cuisines: [],
  veg: false,
  fssai: "",
  hours: Array.from({ length: 7 }, () => [[660, 1320]])
};

/** The first page a restaurant sees: why to join, how to sign in, and the application. */
export function Join({ onDone }) {
  const [sheet, setSheet] = useState(""),
    [v, setV] = useStored("ag-join", START), // everything but the password, so a half-filled form survives a phone call
    [password, setPassword] = useState(""),
    [step, setStep] = useState(0),
    say = useSay(),
    set = p => setV(x => ({ ...x, ...p }));
  const done = async () => {
    wakeSound();
    await onDone();
  };
  const send = useAction(async () => {
    await api.post("/shop/apply", { ...v, password });
    localStorage.removeItem("ag-join");
    await done();
  });
  const here = useAction(async () => {
    try {
      const p = await locate();
      if (p.moved) say.toast("This demo is set in Panskura, so you've been placed there", { ms: 5000 });
      const n = await api.get(`/geo${query({ lat: p.lat, lng: p.lng })}`).catch(() => ({}));
      set({ ...p, placed: true, area: v.area || n.label || "", address: v.address || n.full || "" });
    } catch (e) {
      say.fail(e);
    }
  });
  const digits = s => s.replace(/\D/g, "").length,
    steps = [
      {
        title: "About you",
        ok:
          v.name.trim().length > 1 &&
          v.owner.trim().length > 1 &&
          digits(v.phone) >= 10 &&
          password.length >= 8,
        body: (
          <>
            <Field
              label="Restaurant name"
              value={v.name}
              onChange={e => set({ name: e.target.value })}
              maxLength={60}
            />
            <Field
              label="Owner's name"
              value={v.owner}
              onChange={e => set({ owner: e.target.value })}
              autoComplete="name"
            />
            <Field
              label="Mobile number"
              type="tel"
              inputMode="numeric"
              value={v.phone}
              onChange={e => set({ phone: e.target.value })}
              autoComplete="tel-national"
              note="You sign in with this"
            />
            <Field
              label="Email"
              type="email"
              value={v.email}
              onChange={e => set({ email: e.target.value })}
              autoComplete="email"
              note="For password resets. Optional."
            />
            <Field
              label="Choose a password"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="new-password"
              note="At least 8 characters"
            />
          </>
        )
      },
      {
        title: "Where you cook",
        ok: v.placed && v.address.trim().length > 4 && v.area.trim().length > 1,
        body: (
          <>
            <Button kind="quiet" icon={LocateFixed} busy={here.busy} onClick={here.run}>
              I'm at the restaurant now
            </Button>
            <Suspense fallback={<Loader />}>
              <LiveMap
                center={{ lat: v.lat, lng: v.lng }}
                zoom={16}
                onPick={p => set({ ...p, placed: true })}
                className="pick-map"
                label="Move the map to put the pin on your door"
              />
            </Suspense>
            <Field
              label="Full address"
              value={v.address}
              onChange={e => set({ address: e.target.value })}
              maxLength={200}
            />
            <Field
              label="Area"
              value={v.area}
              onChange={e => set({ area: e.target.value })}
              maxLength={60}
              placeholder="Station Road"
            />
          </>
        )
      },
      {
        title: "What you serve",
        ok: v.cuisines.length > 0 && digits(v.fssai) === 14 && v.hours.some(d => d.length),
        body: (
          <>
            <CuisinePick value={v.cuisines} onChange={cuisines => set({ cuisines })} />
            <Switch on={v.veg} onChange={veg => set({ veg })} label="Pure veg kitchen" />
            <Field
              label="FSSAI licence or registration number"
              inputMode="numeric"
              value={v.fssai}
              onChange={e => set({ fssai: e.target.value })}
              note="14 digits, from your FSSAI certificate. The law asks for it before you sell food online."
            />
            <div>
              <span className="lab">Opening hours</span>
              <HoursEditor value={v.hours} onChange={hours => set({ hours })} />
            </div>
          </>
        )
      }
    ],
    s = steps[step];
  return (
    <main className="join">
      <header>
        <Photo src="/food/hero-paneer.webp" eager />
        <div>
          <Wordmark height={30} />
          <h1>Your kitchen, on every phone nearby</h1>
          <p>Agamani brings the orders and the riders. You cook.</p>
          <Button onClick={() => setSheet("apply")}>Add your restaurant</Button>
          <Button kind="line" className="ghost" onClick={() => setSheet("sign")}>
            Sign in
          </Button>
        </div>
      </header>
      <ul className="why">
        <li>
          <BellRing size={26} aria-hidden />
          <b>Orders that ring</b>
          <span>Accept with one tap and print a kitchen ticket.</span>
        </li>
        <li>
          <Bike size={26} aria-hidden />
          <b>Riders sent for you</b>
          <span>They arrive as the food is packed.</span>
        </li>
        <li>
          <BadgeIndianRupee size={26} aria-hidden />
          <b>Clear payouts</b>
          <span>See what every order earned, to the rupee.</span>
        </li>
        <li>
          <ChefHat size={26} aria-hidden />
          <b>Your menu, your rules</b>
          <span>Change prices, hours and stock any time.</span>
        </li>
      </ul>
      <Sheet open={sheet === "sign"} onClose={() => setSheet("")} title="Sign in to your restaurant">
        <PartnerSignIn kind="resto" onDone={done} />
      </Sheet>
      <Sheet
        open={sheet === "apply"}
        onClose={() => setSheet("")}
        title={s.title}
        tall
        foot={
          <div className={step ? "pair" : ""}>
            {step > 0 && (
              <Button kind="quiet" onClick={() => setStep(step - 1)}>
                Back
              </Button>
            )}
            <Button
              wide
              disabled={!s.ok}
              busy={send.busy}
              onClick={() => (step < 2 ? setStep(step + 1) : send.run())}
            >
              {step < 2 ? "Continue" : "Send application"}
            </Button>
          </div>
        }
      >
        <ol className="step-dots" aria-label={`Step ${step + 1} of 3`}>
          {steps.map((x, i) => (
            <li key={x.title} className={i <= step ? "on" : ""} />
          ))}
        </ol>
        <div className="form">
          {s.body}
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
