import { useEffect, useState } from "react";
import {
  BadgeCheck,
  Bike,
  Camera,
  CreditCard,
  FileText,
  IdCard,
  Landmark,
  ShieldCheck,
  UserRound,
  Umbrella
} from "lucide-react";
import { count, day, fullDay } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { BankSheet, payTo } from "../shared/bank.jsx";
import { PaperSheet, PaperTag, paperNote } from "../shared/papers.jsx";
import { Button, Field, Row, Sheet, Strip, Tag, cx, useSay } from "../shared/ui.jsx";
import { useRide } from "./store.jsx";
// Everything a rider has to show before carrying anyone's food and money: papers, details, a safety test, and where to pay them.

const ICON = {
  face: Camera,
  id: IdCard,
  licence: CreditCard,
  rc: FileText,
  insurance: Umbrella,
  about: UserRound,
  safety: ShieldCheck,
  pay: Landmark
};
const ABOUT = {
  about: "Date of birth, home address and someone to call",
  safety: "Five questions. You can try again",
  pay: "Your bank account or UPI ID"
};
function lineOf(s, spec, rider, paper) {
  if (s.state === "fix") return s.note || "Please send it again";
  if (s.state === "expired") return `Ran out on ${fullDay(s.expires)}. Send the new one`;
  if (s.renewing) return "Your new one is being checked";
  if (s.soon) return `Runs out on ${fullDay(s.expires)}. Send the new one now`;
  if (s.state === "checking") return "We're looking at it";
  if (s.state === "ok") {
    if (s.expires) return `Valid until ${fullDay(s.expires)}`;
    if (s.kind === "pay") return payTo(rider);
    if (s.kind === "face") return "Customers see it on their order";
    if (s.kind === "about") return `We call ${rider.contactName} if you need help`;
    return (paper && paperNote(paper)) || (s.paper ? "Seen by our team" : "You passed");
  }
  return spec?.text || ABOUT[s.kind];
}
/** The list itself, with the sheet for whichever step is tapped. */
export function Steps() {
  const { boot, rider, setBoot, setRider } = useRide(),
    [open, setOpen] = useState(""),
    say = useSay(),
    close = () => setOpen(""),
    spec = boot.kinds[open];
  return (
    <>
      {rider.steps.map(s => (
        <Row
          key={s.kind}
          icon={ICON[s.kind] || FileText}
          title={s.title}
          text={lineOf(
            s,
            boot.kinds[s.kind],
            rider,
            boot.papers.find(p => p.kind === s.kind && p.state === "ok")
          )}
          onClick={() => setOpen(s.kind)}
          end={
            s.soon && !s.renewing ? (
              <Tag tone="wait">Renew</Tag>
            ) : s.state === "missing" ? (
              <Tag tone={s.later ? "" : "red"}>{s.later ? "Later is fine" : "To do"}</Tag>
            ) : s.paper ? (
              <PaperTag state={s.state} />
            ) : (
              <Tag tone="good">Done</Tag>
            )
          }
        />
      ))}
      <PaperSheet
        open={!!spec}
        onClose={close}
        as="rider"
        kind={open}
        spec={spec || boot.kinds.face}
        paper={boot.papers.find(p => p.kind === open)}
        onSend={async body => {
          const r = await api.post("/ride/papers", body);
          setBoot(b => ({
            ...b,
            rider: r.rider,
            papers: [r.paper, ...b.papers.filter(p => p.kind !== body.kind || p.state === "ok")]
          }));
          say.toast("Sent. We'll check it soon.");
        }}
      />
      <AboutSheet open={open === "about"} onClose={close} />
      <SafetySheet open={open === "safety"} onClose={close} />
      <BankSheet
        open={open === "pay"}
        onClose={close}
        value={rider}
        onSave={async body => setRider((await api.post("/ride/profile", body)).rider)}
      />
    </>
  );
}
/** The first screen of someone who has just applied. */
export function StartPage() {
  const { rider } = useRide(),
    must = rider.steps.filter(s => !s.later),
    done = must.filter(s => ["ok", "checking"].includes(s.state)).length;
  return (
    <main className="plain start">
      <header className="start-top">
        <h1>
          {rider.sent
            ? "We're checking your papers"
            : done
              ? `${count(rider.left, "step")} to go, ${rider.name.split(" ")[0]}`
              : `Welcome, ${rider.name.split(" ")[0]}`}
        </h1>
        <p>
          {rider.sent
            ? "Usually within a day. You'll get a message here, and then you can go on duty."
            : "Send these from your phone. Each one is checked by a person before you start."}
        </p>
        <i className="start-bar" role="img" aria-label={`${done} of ${must.length} done`}>
          <b style={{ width: `${(done / must.length) * 100}%` }} />
        </i>
      </header>
      {rider.note && <Strip tone="warn">{rider.note}</Strip>}
      <section className="block list">
        <Steps />
      </section>
      <p className="muted private-note">
        <BadgeCheck size={20} aria-hidden />
        Only the team that checks papers can open these pictures. They are deleted if you delete your account.
      </p>
    </main>
  );
}

const FIELDS = ["born", "home", "contactName", "contact"];
export function AboutSheet({ open, onClose }) {
  const { rider, setRider } = useRide(),
    say = useSay(),
    [v, setV] = useState({});
  useEffect(() => {
    if (open) setV(Object.fromEntries(FIELDS.map(f => [f, rider[f] || ""])));
  }, [open]);
  const save = useAction(async () => {
      setRider((await api.post("/ride/profile", v)).rider);
      onClose();
      say.toast("Saved");
    }),
    set = k => e => setV({ ...v, [k]: e.target.value });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Your details"
      tall
      foot={
        <Button wide busy={save.busy} disabled={FIELDS.some(f => !v[f])} onClick={save.run}>
          Save
        </Button>
      }
    >
      <div className="form">
        <Field
          label="Date of birth"
          type="date"
          value={v.born || ""}
          onChange={set("born")}
          note="Riders have to be 18 or older"
        />
        <Field
          as="textarea"
          rows={2}
          label="Home address"
          value={v.home || ""}
          onChange={set("home")}
          maxLength={200}
        />
        <Field
          label="Someone we can call if you need help"
          value={v.contactName || ""}
          onChange={set("contactName")}
          placeholder="Their name"
          maxLength={60}
        />
        <Field
          label="Their mobile number"
          type="tel"
          inputMode="numeric"
          value={v.contact || ""}
          onChange={set("contact")}
          error={save.error?.message}
        />
      </div>
    </Sheet>
  );
}

const RULES = [
  "Wear a helmet on every ride, with the strap closed.",
  "Never touch your phone while moving. Stop at the side first.",
  "Hand food over only for the delivery PIN. If you can't get it, call support.",
  "Never take a bag with a broken seal. Ask the kitchen to pack it again.",
  "In danger or hurt: get to a safe place, call 112, then press SOS."
];
/** Read the rules, then answer. The right answers stay on the server, so a wrong try only says to try again. */
export function SafetySheet({ open, onClose }) {
  const { boot, rider, setRider } = useRide(),
    say = useSay(),
    [at, setAt] = useState(-1), // -1 shows the rules
    [answers, setAnswers] = useState([]),
    q = boot.safety[at],
    last = at === boot.safety.length - 1;
  useEffect(() => {
    if (open) {
      setAt(-1);
      setAnswers([]);
    }
  }, [open]);
  const send = useAction(async () => {
    try {
      setRider((await api.post("/ride/safety", { answers })).rider);
      onClose();
      say.toast("Passed. Ride safe.");
    } catch (e) {
      say.fail(e);
      setAt(-1);
      setAnswers([]);
    }
  });
  const passed = rider.steps.find(s => s.kind === "safety")?.state === "ok";
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={q ? `Question ${at + 1} of ${boot.safety.length}` : "Ride safe"}
      tall
      foot={
        !q ? (
          <Button wide onClick={passed ? onClose : () => setAt(0)}>
            {passed ? "Close" : "Start the test"}
          </Button>
        ) : (
          <div className="pair">
            <Button kind="line" onClick={() => setAt(at - 1)}>
              Back
            </Button>
            <Button
              busy={send.busy}
              disabled={answers[at] === undefined}
              onClick={() => (last ? send.run() : setAt(at + 1))}
            >
              {last ? "Finish" : "Next"}
            </Button>
          </div>
        )
      }
    >
      {q ? (
        <div className="quiz">
          <h3>{q.ask}</h3>
          <div role="radiogroup" aria-label={q.ask}>
            {q.options.map((o, i) => (
              <button
                key={o}
                type="button"
                role="radio"
                aria-checked={answers[at] === i}
                className={cx(answers[at] === i && "on")}
                onClick={() =>
                  setAnswers(a => {
                    const n = [...a];
                    n[at] = i;
                    return n;
                  })
                }
              >
                {o}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <p className="muted">Five rules every rider follows. The test asks about these.</p>
          <ol className="rules">
            {RULES.map((r, i) => (
              <li key={i}>
                <b>{i + 1}</b>
                {r}
              </li>
            ))}
          </ol>
        </>
      )}
    </Sheet>
  );
}

/** For riders who were approved before papers were asked for: what to send, and by when. */
export const PapersDue = ({ onClick }) => {
  const { rider } = useRide();
  return rider.graceTill && rider.left ? (
    <Strip tone="warn" icon={Bike} onClick={onClick}>
      <b>Send your papers by {day(rider.graceTill)}</b> to keep riding. {count(rider.left, "step")} left.
    </Strip>
  ) : null;
};
