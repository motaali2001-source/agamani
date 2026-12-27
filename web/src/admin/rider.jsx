import { useEffect, useState } from "react";
import {
  BadgeCheck,
  Banknote,
  CirclePause,
  ClipboardCheck,
  KeyRound,
  MessageSquareText,
  Pencil,
  Phone,
  PowerOff,
  TimerReset
} from "lucide-react";
import { papersFor, PAPERS } from "../../../lib/core/papers.js";
import { count, day, inr, when } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useLoad } from "../shared/hooks.js";
import { PaperTag, PictureViewer, PrivatePicture } from "../shared/papers.jsx";
import {
  Bones,
  Button,
  Chip,
  Choices,
  Failed,
  Field,
  Figures,
  Rating,
  RupeeField,
  Sheet,
  Strip,
  Switch,
  Tag,
  Tile,
  useSay
} from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import {
  CallLink,
  Facts,
  History,
  OrderRow,
  PageHead,
  PasswordSheet,
  Status,
  inside,
  theirs,
  useSaver
} from "./parts.jsx";
import { PapersPanel } from "./checks.jsx";
import { NoteSheet } from "./shop.jsx";
// One rider: whether they are who they say they are, how they work, and what they carry.

export function RiderPage({ id }) {
  const ask = `/admin/riders/${id}`,
    { data: d, error, refresh, put } = useLoad(ask, () => api.get(ask)),
    { may } = useAdmin(),
    [sheet, setSheet] = useState(""),
    [pass, setPass] = useState(null),
    say = useSay(),
    save = useSaver(r => {
      setSheet("");
      if (r?.papers) put(r);
      else refresh();
    });
  if (!d) return error ? <Failed error={error} retry={refresh} /> : <Bones kind="line" count={6} />;
  const r = d.rider,
    set = (body, done) => save.run(() => api.post(ask, body), done),
    left = d.stand.steps.filter(x => !x.later && x.state !== "ok"),
    checking = left.filter(x => x.state === "checking").length,
    missing = left.filter(x => x.state !== "checking").map(x => inside(theirs(x.title))),
    face = d.papers.find(p => p.kind === "face" && p.state !== "old")?.files[0]?.id || "";
  const reset = async () => {
    if (!(await say.confirm({ title: `New password for ${r.name}?`, yes: "Make a new one" }))) return;
    save.run(async () => {
      const x = await api.post(`${ask}/password`, {});
      setPass({ name: r.name, ...x, kind: "rider" });
    }, "");
  };
  const hold = async () => {
    if (
      await say.confirm({
        title: `Put ${r.name} on hold?`,
        text: "They're signed out and can't deliver. You can approve them again any time.",
        yes: "Put on hold",
        danger: true
      })
    )
      set({ status: "blocked" }, "On hold");
  };
  return (
    <>
      <PageHead
        name={r.name}
        photo={r.photo}
        on={r.online}
        text={[r.vehicle, r.plate, d.age ? `${d.age} years old` : ""].filter(Boolean).join(", ")}
        tags={
          <>
            <Status is={r.status} />
            {r.online && <Tag tone="good">On duty</Tag>}
            {r.checked && (
              <Tag tone="good" icon={BadgeCheck}>
                Papers checked
              </Tag>
            )}
            <Rating value={r.rating} votes={r.votes || undefined} />
          </>
        }
      />
      {r.status === "applied" && (
        <Strip tone={left.length ? "warn" : "good"}>
          {missing.length
            ? `Still to send: ${missing.join(", ")}.`
            : left.length
              ? "Everything is here. Check each one below, then approve them."
              : "Everything has been checked. They can start as soon as you approve them."}
        </Strip>
      )}
      {r.status === "live" && d.stand.stop?.code === "need_papers" && (
        <Strip tone="bad">{d.stand.stop.text}</Strip>
      )}
      {r.payAt > Date.now() - 2 * 864e5 && (
        <Strip tone="warn">
          Where they get paid was changed on {day(r.payAt)}. Call them to make sure before the next payout.
        </Strip>
      )}
      <div className="tiles white">
        {r.status !== "live" && (
          <Tile
            icon={BadgeCheck}
            disabled={save.busy || (r.status === "applied" && left.length > 0)}
            onClick={() => set({ status: "live" }, `${r.name} can start`)}
          >
            Approve
          </Tile>
        )}
        {left.some(x => x.paper) && (
          <Tile icon={ClipboardCheck} onClick={() => setSheet("seen")}>
            Seen myself
          </Tile>
        )}
        {r.online && (
          <Tile icon={PowerOff} disabled={save.busy} onClick={() => set({ offDuty: true }, "Taken off duty")}>
            Off duty
          </Tile>
        )}
        {r.status === "live" && left.length > 0 && (
          <Tile icon={TimerReset} onClick={() => setSheet("grace")}>
            More days
          </Tile>
        )}
        {r.cash > 0 && may("money") && (
          <Tile icon={Banknote} onClick={() => setSheet("cash")}>
            Take cash
          </Tile>
        )}
        <Tile icon={Pencil} onClick={() => setSheet("edit")}>
          Edit
        </Tile>
        <Tile icon={MessageSquareText} on={!!r.note} onClick={() => setSheet("note")}>
          Note
        </Tile>
        {r.phone && (
          <a className="tile" href={`tel:${r.phone}`}>
            <Phone size={23} aria-hidden />
            <span>Call</span>
          </a>
        )}
        <Tile icon={KeyRound} onClick={reset}>
          Password
        </Tile>
      </div>
      <div className="cols">
        <div>
          <section className="block">
            <h2>{checking ? `${count(checking, "thing")} to check` : "Checks"}</h2>
            {d.stand.steps.map(x => (
              <div key={x.kind} className="kv">
                <span>
                  {theirs(x.title)}
                  {x.note && <small> {x.note}</small>}
                </span>
                {x.paper ? (
                  <PaperTag state={x.state} />
                ) : (
                  <Tag tone={x.state === "ok" ? "good" : ""}>{x.state === "ok" ? "Done" : "Not yet"}</Tag>
                )}
              </div>
            ))}
            {d.stand.graceTill > Date.now() && left.length > 0 && (
              <p className="muted pad-top">
                May ride without them until {when(d.stand.graceTill, Date.now())}.
              </p>
            )}
          </section>
          <PapersPanel
            papers={d.papers}
            compare={face}
            onAnswer={async (pid, body) => put(await api.post(`/admin/rider-papers/${pid}`, body))}
          />
          <DutyPhotos d={d} face={face} put={put} />
        </div>
        <div>
          <Figures
            list={[
              ["Trips, 30 days", d.month.trips, `${r.trips} in all`],
              ["Earned, 30 days", inr(d.month.earned), d.month.tips ? `${inr(d.month.tips)} in tips` : ""],
              ["Offers skipped", d.skipped, "in 7 days", d.skipped > 20 ? "bad" : ""],
              ["Holding", inr(r.cash)],
              ["Due to them", inr(d.due)]
            ]}
          />
          <section className="block">
            <h2>Details</h2>
            <Facts
              list={[
                ["Mobile", r.phone && <CallLink key="p" phone={r.phone} />],
                ["Email", r.email],
                ["Home", r.home],
                [
                  "In an emergency",
                  r.contact && (
                    <CallLink key="c" phone={r.contact}>
                      {r.contactName || r.contact}
                    </CallLink>
                  )
                ],
                ["Licence", r.licence],
                ["Paid into", r.bank ? `${r.bank.name}, ${r.bank.number}, ${r.bank.ifsc}` : r.upi],
                ["Joined", day(r.created)],
                ["Last seen", r.seen ? when(r.seen, Date.now()) : "Never on duty"]
              ]}
            />
          </section>
          <section className="block">
            <h2>Latest trips</h2>
            {d.orders.map(o => (
              <OrderRow key={o.id} o={o} />
            ))}
            {!d.orders.length && <p className="muted">No trips yet.</p>}
          </section>
          <History list={d.history} />
        </div>
      </div>
      {r.status === "live" && (
        <Button kind="line" className="down" icon={CirclePause} onClick={hold}>
          Put this rider on hold
        </Button>
      )}
      <SeenSheet open={sheet === "seen"} onClose={() => setSheet("")} r={r} left={left} save={save} />
      <Sheet open={sheet === "grace"} onClose={() => setSheet("")} title="More days to send papers">
        <p className="muted">They can keep riding until then. A paper that has run out still stops them.</p>
        <Choices
          list={[
            [3, "Three days"],
            [7, "A week"],
            [14, "Two weeks"],
            [0, "None, they stop now", "", true]
          ]}
          onPick={grace => set({ grace }, "Saved")}
        />
      </Sheet>
      <CashSheet open={sheet === "cash"} onClose={() => setSheet("")} r={r} save={save} />
      <EditRider open={sheet === "edit"} onClose={() => setSheet("")} r={r} save={save} set={set} />
      <NoteSheet
        open={sheet === "note"}
        onClose={() => setSheet("")}
        value={r.note}
        name={r.name}
        save={save}
        set={set}
      />
      <PasswordSheet value={pass} onClose={() => setPass(null)} />
    </>
  );
}
/** The photo from each day's start, beside the one that was approved. */
function DutyPhotos({ d, face, put }) {
  const [view, setView] = useState(-1),
    say = useSay(),
    save = useSaver();
  if (!d.duty.length) return null;
  const list = [
      ...(face ? [{ id: face, name: "The approved photo" }] : []),
      ...d.duty.map(p => ({ id: p.file, name: `${when(p.at, Date.now())}. Asked: ${p.pose}` }))
    ].filter(x => x.id),
    shown = list[view],
    row = d.duty.find(p => p.file === shown?.id);
  const wrong = async () => {
    if (
      !(await say.confirm({
        title: "This isn't them?",
        text: `${d.rider.name} is signed out and put on hold until you've sorted it out.`,
        yes: "It isn't them",
        danger: true
      }))
    )
      return;
    if (
      await save.run(
        async () =>
          put(await api.post(`/admin/rider-papers/${row.id}`, { state: "fix", note: "Not the same person" })),
        "Signed out and on hold"
      )
    )
      setView(-1);
  };
  return (
    <section className="block">
      <h2>Before each day's work</h2>
      <p className="muted">A photo with that day's pose. Open one to compare it with the approved photo.</p>
      <div className="duty-strip">
        {list.map((x, i) => (
          <PrivatePicture
            key={x.id}
            id={x.id}
            name={i || !face ? day(d.duty.find(p => p.file === x.id)?.at || Date.now()) : "Approved"}
            onOpen={() => setView(i)}
          />
        ))}
      </div>
      <PictureViewer list={list} at={view} onMove={setView} onClose={() => setView(-1)}>
        {row && row.state !== "fix" ? (
          <Button size="small" kind="danger" busy={save.busy} onClick={wrong}>
            This isn't them
          </Button>
        ) : null}
      </PictureViewer>
    </section>
  );
}
/** For papers someone on the team has held in their own hands. */
function SeenSheet({ open, onClose, r, left, save }) {
  const [kinds, setKinds] = useState([]),
    can = papersFor(r.vehicle).filter(k => left.some(x => x.kind === k));
  useEffect(() => {
    if (open) setKinds([]);
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Which have you seen?"
      foot={
        <Button
          wide
          busy={save.busy}
          disabled={!kinds.length}
          onClick={() => save.run(() => api.post(`/admin/riders/${r.id}/seen`, { kinds }), "Written down")}
        >
          I have checked {count(kinds.length, "paper")}
        </Button>
      }
    >
      <p className="muted">
        Only for papers you held in your own hands. Your name is written down as the person who checked.
      </p>
      {can.map(k => (
        <Switch
          key={k}
          on={kinds.includes(k)}
          onChange={on => setKinds(on ? [...kinds, k] : kinds.filter(x => x !== k))}
          label={theirs(PAPERS[k].title)}
        />
      ))}
    </Sheet>
  );
}
function CashSheet({ open, onClose, r, save }) {
  const [amount, setAmount] = useState(r.cash),
    [note, setNote] = useState("");
  useEffect(() => {
    if (open) setAmount(r.cash);
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`${r.name} is holding ${inr(r.cash)}`}
      foot={
        <Button
          wide
          busy={save.busy}
          disabled={amount < 100 || amount > r.cash}
          onClick={() =>
            save.run(() => api.post(`/admin/riders/${r.id}/cash`, { amount, note }), "Cash recorded")
          }
        >
          Record {inr(amount)} received
        </Button>
      }
    >
      <div className="form">
        <RupeeField label="Cash they gave you" value={amount} onChange={setAmount} />
        <Field label="Note" value={note} onChange={e => setNote(e.target.value)} maxLength={100} />
      </div>
    </Sheet>
  );
}
function EditRider({ open, onClose, r, save, set }) {
  const start = () => ({ name: r.name, phone: r.phone, vehicle: r.vehicle, plate: r.plate }),
    [v, setV] = useState(start),
    changed = Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== r[k]));
  useEffect(() => {
    if (open) setV(start());
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Edit ${r.name}`}
      foot={
        <Button wide busy={save.busy} disabled={!Object.keys(changed).length} onClick={() => set(changed)}>
          Save
        </Button>
      }
    >
      <div className="form">
        <Field label="Full name" value={v.name} onChange={e => setV({ ...v, name: e.target.value })} />
        <Field
          label="Mobile they sign in with"
          type="tel"
          inputMode="numeric"
          value={v.phone}
          onChange={e => setV({ ...v, phone: e.target.value })}
        />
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
        <Field label="Number plate" value={v.plate} onChange={e => setV({ ...v, plate: e.target.value })} />
      </div>
    </Sheet>
  );
}
