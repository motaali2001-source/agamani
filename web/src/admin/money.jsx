import { useEffect, useState } from "react";
import { Download, WalletCards } from "lucide-react";
import { count, day, inr, sum, when } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import {
  Bones,
  Button,
  Empty,
  Field,
  Figures,
  Lanes,
  RupeeField,
  Sheet,
  Strip,
  Switch,
  Tag,
  useSay
} from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import { CallLink, Facts, useDownload } from "./parts.jsx";
// Paying restaurants and riders, the cash riders carry, and refunds.

const TABS = [
  ["resto", "Restaurants"],
  ["rider", "Riders"],
  ["cash", "Cash with riders"],
  ["refunds", "Refunds"]
];
export function MoneyPage() {
  const [tab, setTab] = useState("resto"),
    file = useDownload();
  return (
    <>
      <div className="between">
        <Lanes label="What" value={tab} onChange={setTab} options={TABS} />
        <Button
          size="small"
          kind="line"
          icon={Download}
          busy={file.busy}
          onClick={() => file.get("payouts", 92)}
        >
          Sheet
        </Button>
      </div>
      {tab === "cash" ? <Cash /> : tab === "refunds" ? <Refunds /> : <Payouts key={tab} party={tab} />}
    </>
  );
}
const account = d => (d.bank ? `${d.bank.name}, ${d.bank.number}, ${d.bank.ifsc}` : d.upi);
const toSend = (d, keep) => d.amount - (keep ? Math.min(d.cash, Math.max(0, d.amount)) : 0);
function Payouts({ party }) {
  const ask = `/admin/money?party=${party}`,
    { data, put } = useLoad(ask, () => api.get(ask)),
    [make, setMake] = useState(null),
    [all, setAll] = useState(false),
    [least, setLeast] = useState(10000),
    [keep, setKeep] = useState(true),
    [pay, setPay] = useState(null),
    [ref, setRef] = useState(""),
    say = useSay();
  useEffect(() => setRef(""), [pay?.id]);
  const act = useAction(async (path, body, done) => {
    try {
      put(await api.post(path, body));
      setMake(null);
      setPay(null);
      setAll(false);
      say.toast(done);
    } catch (e) {
      say.fail(e);
    }
  });
  if (!data) return <Bones kind="line" count={5} />;
  const ready = data.payouts.filter(p => p.status === "ready"),
    paid = data.payouts.filter(p => p.status !== "ready"),
    owed = data.due.filter(d => d.amount > 0),
    over = owed.filter(d => d.amount >= least);
  return (
    <>
      <Figures
        list={[
          [
            "Due now",
            inr(sum(owed, d => d.amount)),
            count(owed.length, party === "resto" ? "restaurant" : "rider")
          ],
          ["Ready to send", inr(sum(ready, p => p.amount)), count(ready.length, "payout")],
          [
            "Paid lately",
            inr(
              sum(
                paid.filter(p => p.paid > Date.now() - 30 * 864e5),
                p => p.amount
              )
            ),
            "in 30 days"
          ]
        ]}
      />
      {ready.length > 0 && (
        <section className="block">
          <h2>Send these now</h2>
          <p className="muted">Pay from your own bank or UPI app, then type the reference number.</p>
          {ready.map(p => (
            <div key={p.id} className="pay-row">
              <span>
                <b>{p.name}</b>
                <small>{account(p) || "No account yet. Call them."}</small>
                {p.fresh > 0 && <Tag tone="bad">Account changed {when(p.fresh, Date.now())}</Tag>}
              </span>
              <strong>{inr(p.amount)}</strong>
              <Button size="small" onClick={() => setPay(p)}>
                Pay
              </Button>
            </div>
          ))}
        </section>
      )}
      <section className="block">
        <header>
          <h2>Due</h2>
          {owed.length > 1 && (
            <Button size="small" kind="line" onClick={() => setAll(true)}>
              Pay everyone
            </Button>
          )}
        </header>
        {data.due.map(d => (
          <div key={d.who} className="pay-row">
            <span>
              <b>{d.name}</b>
              <small>
                {party === "resto" ? count(d.count, "order") : count(d.count, "entry", "entries")} since{" "}
                {day(d.since)}
                {d.cash > 0 && `, holding ${inr(d.cash)}`}
              </small>
              {!account(d) && <Tag tone="wait">No account yet</Tag>}
            </span>
            <strong className={d.amount < 0 ? "down" : ""}>{inr(d.amount)}</strong>
            <Button size="small" kind="line" disabled={d.amount <= 0} onClick={() => setMake(d)}>
              Payout
            </Button>
          </div>
        ))}
        {!data.due.length && (
          <Empty
            icon={WalletCards}
            title="Nothing is due"
            text="Delivered orders add up here until you pay them out."
          />
        )}
      </section>
      {paid.length > 0 && (
        <section className="block">
          <h2>Paid</h2>
          {paid.map(p => (
            <div key={p.id} className="pay-row">
              <span>
                <b>{p.name}</b>
                <small>
                  {day(p.paid || p.at)}, {count(p.count, "entry", "entries")}
                  {p.held > 0 && `, ${inr(p.held)} cash kept by them`}
                  {p.ref && `, ref ${p.ref}`}
                </small>
              </span>
              <strong>{inr(p.amount)}</strong>
              <Tag tone="good">Paid</Tag>
            </div>
          ))}
        </section>
      )}
      <Sheet
        open={!!make}
        onClose={() => setMake(null)}
        title={`Payout for ${make?.name}`}
        foot={
          <Button
            wide
            busy={act.busy}
            onClick={() =>
              act.run("/admin/payouts", { party, who: make.who, keepCash: keep }, "Payout ready to send")
            }
          >
            Make payout
          </Button>
        }
      >
        {make && (
          <>
            <Facts
              list={[
                ["Earned", inr(make.amount)],
                make.cash > 0 && keep && ["Cash they keep", `-${inr(Math.min(make.cash, make.amount))}`],
                ["To send", inr(toSend(make, keep))]
              ]}
            />
            {make.cash > 0 && (
              <Switch
                on={keep}
                onChange={setKeep}
                label="Take off the cash they're holding"
                note={`They're holding ${inr(make.cash)} from customers`}
              />
            )}
          </>
        )}
      </Sheet>
      <Sheet
        open={all}
        onClose={() => setAll(false)}
        title="Payouts for everyone"
        foot={
          <Button
            wide
            busy={act.busy}
            disabled={!over.length}
            onClick={() =>
              act.run("/admin/payouts-all", { party, least }, `${count(over.length, "payout")} ready to send`)
            }
          >
            Make {count(over.length, "payout")}
          </Button>
        }
      >
        <div className="form">
          <RupeeField
            label="Everyone who is owed at least"
            value={least}
            onChange={setLeast}
            note={
              over.length
                ? `${inr(sum(over, d => toSend(d, true)))} in all${party === "rider" ? ", after the cash they hold" : ""}`
                : "Nobody is owed that much"
            }
          />
          {over.some(d => !account(d)) && (
            <Strip tone="warn">
              {over.filter(d => !account(d)).length === 1
                ? `${over.find(d => !account(d)).name} hasn't added an account yet.`
                : `${over.filter(d => !account(d)).length} of them haven't added an account yet.`}{" "}
              Call before you send.
            </Strip>
          )}
        </div>
      </Sheet>
      <Sheet
        open={!!pay}
        onClose={() => setPay(null)}
        title={`Pay ${pay?.name}`}
        foot={
          <div className="pair">
            <Button
              kind="line"
              onClick={() => act.run(`/admin/payouts/${pay.id}`, { undo: true }, "Payout undone")}
            >
              Undo payout
            </Button>
            <Button
              busy={act.busy}
              disabled={ref.trim().length < 4}
              onClick={() => act.run(`/admin/payouts/${pay.id}`, { ref }, "Marked as paid")}
            >
              Mark as paid
            </Button>
          </div>
        }
      >
        {pay && (
          <div className="form">
            {pay.fresh > 0 && (
              <Strip tone="bad">
                This account was changed {when(pay.fresh, Date.now())}. Call them on their usual number before
                you send anything.
              </Strip>
            )}
            <Facts
              list={[
                ["Amount", inr(pay.amount)],
                ...(pay.bank
                  ? [
                      ["Name", pay.bank.name],
                      ["Account number", pay.bank.number],
                      ["IFSC", pay.bank.ifsc]
                    ]
                  : [["UPI ID", pay.upi]]),
                ["Mobile", <CallLink key="p" phone={pay.phone} />]
              ]}
            />
            <p className="muted">
              Send it from your own bank or UPI app, then type the reference number here.
            </p>
            <Field label="Reference number" value={ref} onChange={e => setRef(e.target.value)} />
          </div>
        )}
      </Sheet>
    </>
  );
}
const MOVE = { deposit: "Handed in", kept: "Taken off their payout", undone: "Payout undone" };
function Cash() {
  const { data: d } = useLoad("/admin/cash", () => api.get("/admin/cash")),
    { may } = useAdmin(),
    { go } = useRouter();
  if (!d) return <Bones kind="line" count={5} />;
  return (
    <>
      <Figures
        list={[
          ["Held by riders", inr(d.total)],
          ["Limit for each", inr(d.limit)],
          ["Over the limit", d.riders.filter(r => r.over).length, "", d.riders.some(r => r.over) ? "bad" : ""]
        ]}
      />
      <section className="block">
        <h2>Who has it</h2>
        {d.riders.map(r => (
          <div key={r.id} className="pay-row">
            <span>
              <b>{r.name}</b>
              <CallLink phone={r.phone} />
            </span>
            <strong className={r.over ? "down" : ""}>{inr(r.cash)}</strong>
            {may("riders") && (
              <Button size="small" kind="line" onClick={() => go(`/riders/${r.id}`)}>
                Open
              </Button>
            )}
          </div>
        ))}
        {!d.riders.length && <p className="muted">No rider is holding cash.</p>}
      </section>
      {d.rows.length > 0 && (
        <section className="block">
          <h2>Handed in</h2>
          {d.rows.map(r => (
            <div key={r.id} className="kv">
              <span>
                {r.name}
                <small>
                  {" "}
                  {[MOVE[r.kind] || r.kind, r.note, when(r.at, Date.now())].filter(Boolean).join(", ")}
                </small>
              </span>
              <b>{inr(Math.abs(r.amount))}</b>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
const REFUND = { done: ["Sent", "good"], failed: ["Failed", "bad"], asked: ["On its way", "wait"] };
function Refunds() {
  const { data: d } = useLoad("/admin/refunds", () => api.get("/admin/refunds")),
    { openOrder, may } = useAdmin();
  if (!d) return <Bones kind="line" count={5} />;
  return (
    <section className="block">
      <h2>Money sent back to customers</h2>
      {d.rows.map(r => (
        <div key={r.id} className="pay-row">
          <span>
            <b>{r.code}</b>
            <small>{[r.reason, r.note, when(r.at, Date.now())].filter(Boolean).join(". ")}</small>
          </span>
          <strong>{inr(r.amount)}</strong>
          <Tag tone={(REFUND[r.status] || REFUND.asked)[1]}>{(REFUND[r.status] || REFUND.asked)[0]}</Tag>
          {r.oid && may("orders") && (
            <Button size="small" kind="line" onClick={() => openOrder(r.oid)}>
              Open
            </Button>
          )}
        </div>
      ))}
      {!d.rows.length && (
        <Empty
          title="No refunds yet"
          text="Money sent back to a card or UPI is listed here, and whether it arrived."
        />
      )}
    </section>
  );
}
