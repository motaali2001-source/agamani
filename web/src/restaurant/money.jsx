import { useState } from "react";
import { Download, Landmark, Wallet } from "lucide-react";
import { count, day, inr } from "../../../lib/core/util.js";
import { api, saveFile } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { Bones, Button, Empty, Failed, Figures, Row, Tag, useSay } from "../shared/ui.jsx";
import { useShop } from "./store.jsx";
import { BankSheet, payTo } from "../shared/bank.jsx";
// What is coming to the restaurant, what has been paid, and what every order earned.

const KIND = { order: "Order", refund: "Refund to customer" };
export function MoneyPage() {
  const { data: d, error, refresh } = useLoad("shop-money", () => api.get("/shop/money")),
    { shop, setShop } = useShop(),
    [bank, setBank] = useState(false),
    say = useSay();
  const file = useAction(() => saveFile("/shop/file/earnings?days=92").catch(say.fail));
  if (!d)
    return (
      <main className="pad">
        {error ? <Failed error={error} retry={refresh} /> : <Bones kind="line" count={5} />}
      </main>
    );
  return (
    <main className="pad">
      <section className="due">
        <small>Coming to you</small>
        <strong>{inr(d.due)}</strong>
        <span>from {count(d.orders, "finished order")}</span>
      </section>
      <section className="block">
        <Row
          icon={Landmark}
          title="Paid into"
          text={payTo(shop) || "Add your bank account or UPI ID so payouts can reach you"}
          onClick={() => setBank(true)}
        />
      </section>
      <Figures
        list={[
          ["Food and packing", inr(d.gross)],
          [`Commission, ${d.commission}%`, inr(d.cut)],
          d.tax > 0 && ["GST on commission", inr(d.tax)],
          d.back > 0 && ["Refunds you covered", inr(d.back), "", "bad"]
        ]}
      />
      {d.payouts.length > 0 && (
        <section className="block">
          <h2>Payouts</h2>
          {d.payouts.map(p => (
            <div key={p.id} className="money-row">
              <span>
                <b>{day(p.at)}</b>
                <small>
                  {p.status === "paid" ? `Paid ${day(p.paid)}, ref ${p.ref}` : "Being sent to you"}
                  {p.count > 0 && `, ${count(p.count, "order")}`}
                </small>
              </span>
              <strong>{inr(p.amount)}</strong>
            </div>
          ))}
        </section>
      )}
      <section className="block">
        <h2>Every order</h2>
        {d.rows.map(r => (
          <div key={r.id} className="money-row">
            <span>
              <b>
                {KIND[r.kind] || r.kind} {r.code}
              </b>
              <small>
                {r.kind === "order"
                  ? `${inr(r.gross)}, less ${inr(r.commission)} commission and GST`
                  : r.note}
              </small>
              {r.test && <Tag>Test</Tag>}
            </span>
            <strong className={r.amount < 0 ? "down" : ""}>{inr(r.amount)}</strong>
          </div>
        ))}
        {!d.rows.length && (
          <Empty icon={Wallet} title="No earnings yet" text="Each delivered order adds a line here." />
        )}
      </section>
      <Button kind="line" wide icon={Download} busy={file.busy} onClick={file.run}>
        Download for your accountant
      </Button>
      <BankSheet
        open={bank}
        onClose={() => setBank(false)}
        value={shop}
        onSave={async body => setShop((await api.post("/shop/bank", body)).shop)}
      />
    </main>
  );
}
