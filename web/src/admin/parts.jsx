import { useState } from "react";
import { CalendarDays, Download, Phone, TrendingDown, TrendingUp, X } from "lucide-react";
import { clock, day, fromIstDate, inr, ist, when } from "../../../lib/core/util.js";
import { petals } from "../../../lib/core/flow.js";
import { saveFile } from "../shared/api.js";
import { useAction, useNow } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import { NewPassword } from "../restaurant/staff.jsx";
import { Button, Photo, Progress, Sheet, Tag, cx, useSay } from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
// Pieces that several pages of the panel share.

const STATUS = { applied: ["Waiting", "wait"], live: ["Approved", "good"], blocked: ["On hold", "bad"] };
export const Status = ({ is }) => {
  const [text, tone] = STATUS[is] || [is, ""];
  return <Tag tone={tone}>{text}</Tag>;
};
/** A picture, or the first letter of a name when there is none. on: green when they're at work. */
export const Face = ({ name, photo, on, round = true }) =>
  photo ? (
    <span className={cx("face", on && "on", round && "round")}>
      <Photo src={photo} />
    </span>
  ) : (
    <span className={cx("face letter", on && "on", round && "round")}>{(name || "?")[0]}</span>
  );
/** One person or place in a list. */
export const PersonRow = ({ name, photo, icon: Icon, on, round, text, end, sub, onClick, picked }) => (
  <button
    type="button"
    className={cx("person-row", picked && "picked")}
    onClick={onClick}
    aria-pressed={picked}
  >
    {Icon ? (
      <span className="face letter round">
        <Icon size={22} aria-hidden />
      </span>
    ) : (
      <Face name={name} photo={photo} on={on} round={round} />
    )}
    <span>
      <b>{name}</b>
      <small>{text}</small>
    </span>
    <span className="end">
      {end}
      {sub && <small>{sub}</small>}
    </span>
  </button>
);
/** Facts in two columns. list: [label, value]; empty ones say "Not given" unless `skip` is set. */
export const Facts = ({ list, skip = false }) => (
  <dl className="facts">
    {list
      .filter(x => x && (!skip || x[1]))
      .map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className={value ? "" : "none"}>{value || "Not given"}</dd>
        </div>
      ))}
  </dl>
);
export const CallLink = ({ phone, children }) =>
  phone ? (
    <a className="call" href={`tel:${phone}`}>
      <Phone size={16} aria-hidden />
      {children || phone}
    </a>
  ) : null;

/** One order in a list, with how far it is and who has it. about: whose name leads, when the page is about the other one.
 *  dated: false when the day already stands above it. */
export function OrderRow({ o, about = "shop", dated = true }) {
  const now = useNow(20000),
    { openOrder } = useAdmin(),
    live = ["placed", "preparing", "ready", "picked_up"].includes(o.status),
    age = Math.round((now - o.placed) / 60e3),
    late = live && o.promise && now > o.promise,
    to = [about === "shop" && o.to.name, o.to.area?.split(",")[0]].filter(Boolean).join(", ");
  return (
    <button type="button" className="order-row" onClick={() => openOrder(o.id)}>
      <Progress step={petals(o)} />
      <span>
        <b>{about === "customer" ? o.to.name : o.rest.name}</b>
        <small>
          {o.code}
          {o.sample && ", test"}
          {to && `, to ${to}`}
        </small>
      </span>
      <span className="mid">
        <b>{o.text}</b>
        <small>{o.rider?.name || (live && o.status !== "placed" ? "No rider yet" : "")}</small>
      </span>
      <span className={cx("end", late && "late")}>
        <b>{inr(o.total)}</b>
        <small>
          {live ? `${age} min${late ? ", late" : ""}` : dated ? when(o.placed, now) : clock(o.placed)}
        </small>
      </span>
    </button>
  );
}
/** Saves something, shows the answer, and says so. */
export function useSaver(onDone) {
  const say = useSay();
  return useAction(async (job, done = "Saved") => {
    try {
      const r = await job();
      await onDone?.(r);
      if (done) say.toast(done);
      return r || true;
    } catch (e) {
      say.fail(e);
      return undefined;
    }
  });
}
export function useDownload() {
  const say = useSay(),
    job = useAction(path => saveFile(path).catch(say.fail));
  return { busy: job.busy, get: (what, days = 31) => job.run(`/admin/export/${what}?days=${days}`) };
}
/** Saves the whole list as a sheet. On a phone there is only room for the arrow. */
export const SheetButton = ({ file, what, days, size }) => (
  <Button
    kind="line"
    size={size}
    className="to-sheet"
    icon={Download}
    busy={file.busy}
    aria-label="Download as a sheet"
    title="Download as a sheet"
    onClick={() => file.get(what, days)}
  >
    Download
  </Button>
);
/** Chooses one day. It looks like the chips beside it and opens the phone's own calendar. */
export const DayChip = ({ value, onChange, label }) => (
  <span className={cx("chip day-chip", value && "on")}>
    <CalendarDays size={16} aria-hidden />
    <span aria-hidden>{value ? day(fromIstDate(value)) : "Any day"}</span>
    <input
      type="date"
      value={value}
      max={ist(Date.now()).date}
      aria-label={label}
      onChange={e => onChange(e.target.value)}
      onClick={e => {
        try {
          e.currentTarget.showPicker();
        } catch {} // older browsers open it by themselves
      }}
    />
    {value && (
      <button type="button" aria-label="Any day" onClick={() => onChange("")}>
        <X size={15} aria-hidden />
      </button>
    )}
  </span>
);
/** An earlier number beside today's, with an arrow for which way it went. */
export const Trend = ({ now, then, children }) => (
  <span className={cx("trend", now > then ? "up" : now < then && "fell")}>
    {now > then ? <TrendingUp size={16} aria-hidden /> : now < then && <TrendingDown size={16} aria-hidden />}
    {children}
  </span>
);
/** A new password, shown once. Nobody, not even the owner, can look it up again. value: { name, phone, password, kind } */
export const PasswordSheet = ({ value: v, onClose }) => (
  <Sheet
    open={!!v}
    onClose={onClose}
    title="Send this to them"
    foot={
      <Button wide onClick={onClose}>
        Done
      </Button>
    }
  >
    {v && <NewPassword name={v.name} phone={v.phone} password={v.password} where={`/${v.kind}`} />}
  </Sheet>
);

const plain = v =>
  v === true
    ? "yes"
    : v === false
      ? "no"
      : typeof v === "object"
        ? Object.values(v).map(plain).join(", ")
        : v;
/** What was changed here before, and by whom. */
export function History({ list }) {
  const [all, setAll] = useState(false);
  if (!list?.length) return null;
  return (
    <section className="block">
      <h2>What was changed here</h2>
      <ol className="log">
        {(all ? list : list.slice(0, 5)).map(r => (
          <li key={r.id}>
            <time>{when(r.at, Date.now())}</time>
            <span>
              {r.what.replace(/^./, c => c.toUpperCase())}
              <small>
                {r.who}
                {Object.keys(r.data || {}).length > 0 &&
                  `: ${Object.entries(r.data)
                    .filter(([, v]) => v !== "" && v !== null && v !== undefined)
                    .map(([k, v]) => `${k} ${plain(v)}`)
                    .join(", ")
                    .slice(0, 140)}`}
              </small>
            </span>
          </li>
        ))}
      </ol>
      {list.length > 5 && !all && (
        <button type="button" className="link" onClick={() => setAll(true)}>
          Show all {list.length}
        </button>
      )}
    </section>
  );
}
export const DID = {
  placed: "Ordered",
  paid: "Paid",
  release: "Sent to the kitchen",
  accept: "Accepted",
  reject: "Declined",
  delay: "More time asked",
  short: "Dishes taken out",
  ready: "Packed",
  rider: "Rider took it",
  rider_left: "Rider left it",
  at_shop: "Rider at the restaurant",
  pick: "Collected",
  at_door: "Rider at the door",
  deliver: "Delivered",
  cancel: "Cancelled"
};
export const WHO = {
  user: "customer",
  resto: "restaurant",
  rider: "rider",
  admin: "Agamani",
  system: "automatic"
};
export const OrderLog = ({ list }) => (
  <ol className="log">
    {list.map((l, i) => (
      <li key={i}>
        <time>{clock(l.at)}</time>
        <span>
          {DID[l.act] || l.act}, {WHO[l.who] || l.who}
          {l.note && <small>{l.note}</small>}
        </span>
      </li>
    ))}
  </ol>
);
/** Titles are written for the rider ("Your photo"). In the panel they are about somebody else. */
export const theirs = t => t.replace(/^Your /, "Their ").replace("you get", "they get");
export const inside = t => t.replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase());
/** A link inside the panel that looks like text. */
export const Go = ({ to, children }) => {
  const { go } = useRouter(),
    { openOrder } = useAdmin();
  return (
    <button
      type="button"
      className="link"
      onClick={() => {
        openOrder("");
        go(to);
      }}
    >
      {children}
    </button>
  );
};
/** Back to a list, with what the page is about. */
export const PageHead = ({ name, photo, on, round, tags, text, children }) => (
  <section className="block page-head">
    <Face name={name} photo={photo} on={on} round={round} />
    <div>
      <h2>{name}</h2>
      {text && <p>{text}</p>}
      <span className="wrap">{tags}</span>
    </div>
    {children && <div className="page-acts">{children}</div>}
  </section>
);
