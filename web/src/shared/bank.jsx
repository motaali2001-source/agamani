import { useEffect, useState } from "react";
import { useAction } from "./hooks.js";
import { Button, Field, Segmented, Sheet, Strip, useSay } from "./ui.jsx";
// Where a restaurant or a rider gets paid: a bank account or a UPI ID.

/** "Bank account XXXX1234", or the UPI ID, or nothing when neither is set. */
export const payTo = x => (x.bank ? `Bank account ${x.bank.number}` : x.upi || "");
const EMPTY = { name: "", number: "", again: "", ifsc: "" };

/** value: { upi, bank } as the server shows it, with the account number hidden. onSave gets only what changed. */
export function BankSheet({ open, onClose, value, onSave }) {
  const [kind, setKind] = useState("upi"),
    [upi, setUpi] = useState(""),
    [b, setB] = useState(EMPTY),
    say = useSay();
  useEffect(() => {
    if (!open) return;
    setKind(value.bank ? "bank" : "upi");
    setUpi(value.upi || "");
    setB({ ...EMPTY, name: value.bank?.name || "", ifsc: value.bank?.ifsc || "" });
  }, [open]);
  const same = b.number.replace(/\D/g, "") === b.again.replace(/\D/g, "");
  const save = useAction(async () => {
    if (kind === "bank" && !same) throw new Error("The two account numbers aren't the same.");
    await onSave(
      kind === "bank" ? { bank: { name: b.name, number: b.number, ifsc: b.ifsc } } : { upi, bank: null }
    );
    onClose();
    say.toast("Saved. Your next payout goes here.");
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Where you get paid"
      foot={
        <Button
          wide
          busy={save.busy}
          disabled={
            kind === "bank"
              ? b.name.trim().length < 3 || b.number.length < 9 || b.ifsc.length !== 11
              : upi.trim().length < 5
          }
          onClick={save.run}
        >
          Save
        </Button>
      }
    >
      <div className="form">
        <Segmented
          label="Paid by"
          value={kind}
          onChange={k => {
            setKind(k);
            save.clear();
          }}
          options={[
            ["upi", "UPI ID"],
            ["bank", "Bank account"]
          ]}
        />
        {save.error && <Strip tone="bad">{save.error.message}</Strip>}
        {kind === "upi" ? (
          <Field
            label="UPI ID"
            value={upi}
            onChange={e => setUpi(e.target.value.trim())}
            placeholder="name@okbank"
            autoCapitalize="none"
            autoComplete="off"
          />
        ) : (
          <>
            {value.bank && (
              <p className="muted">Now paid into {value.bank.number}. Fill this in to change it.</p>
            )}
            <Field
              label="Name on the account"
              value={b.name}
              onChange={e => setB({ ...b, name: e.target.value })}
              maxLength={60}
              autoComplete="off"
            />
            <Field
              label="Account number"
              inputMode="numeric"
              value={b.number}
              onChange={e => setB({ ...b, number: e.target.value.replace(/\D/g, "") })}
              maxLength={18}
              autoComplete="off"
            />
            <Field
              label="Account number again"
              inputMode="numeric"
              value={b.again}
              onChange={e => setB({ ...b, again: e.target.value.replace(/\D/g, "") })}
              maxLength={18}
              autoComplete="off"
              error={b.again.length >= b.number.length && b.number && !same ? "These don't match" : ""}
            />
            <Field
              label="IFSC"
              value={b.ifsc}
              onChange={e => setB({ ...b, ifsc: e.target.value.toUpperCase().replace(/\W/g, "") })}
              maxLength={11}
              placeholder="SBIN0001234"
              autoCapitalize="characters"
              autoComplete="off"
              note="On your cheque book or passbook"
            />
          </>
        )}
        <p className="note">Agamani never asks for a PIN, an OTP or a card number.</p>
      </div>
    </Sheet>
  );
}
