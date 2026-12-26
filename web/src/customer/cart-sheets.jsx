import { useEffect, useMemo, useRef, useState } from "react";
import { BadgePercent, Banknote, CreditCard } from "lucide-react";
import { inr, ist, when } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { Button, Chip, Empty, Field, RupeeField, Sheet, cx } from "../shared/ui.jsx";
import { offerParts } from "./cards.jsx";
// The panels that open from the cart: when, which offer, how to pay, a note, a tip, and a phone number.

/** A panel's own copy of a value, fresh every time it opens. */
function useDraft(open, value) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (open) setDraft(value);
  }, [open]);
  return [draft, setDraft];
}

export function TimeSheet({ open, onClose, q, value, onChange }) {
  const days = useMemo(() => {
    const byDate = new Map();
    for (const t of q?.slots || []) {
      const d = ist(t).date;
      byDate.set(d, [...(byDate.get(d) || []), t]);
    }
    return [...byDate.values()];
  }, [q?.slots]);
  return (
    <Sheet open={open} onClose={onClose} title="When would you like it?">
      <button
        type="button"
        className={cx("pick-row", !value && "on")}
        disabled={!q?.open}
        onClick={() => onChange(0)}
      >
        <b>As soon as possible</b>
        <small>{q?.open ? `Arrives in ${q.promise.text}` : q?.closed}</small>
      </button>
      {days.map(list => (
        <div key={list[0]}>
          <h3 className="sub">{when(list[0], Date.now()).split(",")[0]}</h3>
          <div className="wrap">
            {list.map(t => (
              <Chip key={t} on={value === t} onClick={() => onChange(t)}>
                {when(t, Date.now()).split(", ").at(-1)}
              </Chip>
            ))}
          </div>
        </div>
      ))}
      {!days.length && <p className="muted">No later times are open right now.</p>}
    </Sheet>
  );
}

export function CouponSheet({ open, onClose, offers, onUse, why, on, code }) {
  const [text, setText] = useState(""),
    asked = useRef("");
  useEffect(() => {
    if (open && on && asked.current === on) onClose(); // it worked
  }, [on]);
  const use = c => {
    asked.current = c.toUpperCase();
    onUse(c.toUpperCase());
    if (on === c.toUpperCase()) onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Offers" tall>
      <form
        className="code-form"
        onSubmit={e => {
          e.preventDefault();
          if (text.trim()) use(text.trim());
        }}
      >
        <input
          value={text}
          onChange={e => setText(e.target.value.toUpperCase())}
          placeholder="Have a code?"
          aria-label="Offer code"
          maxLength={24}
          autoCapitalize="characters"
        />
        <Button type="submit" size="small" disabled={text.trim().length < 3}>
          Apply
        </Button>
      </form>
      {code && why && (
        <p className="error" role="alert">
          {why}
        </p>
      )}
      {offers.map(o => {
        const [off, terms] = offerParts(o.text);
        return (
          <article key={o.code} className={cx("voucher", o.why && "off")}>
            <div>
              <b>{off}</b>
              <span>
                {terms || o.title}
                {o.mine ? ", from this restaurant" : ""}
              </span>
              <code>{o.code}</code>
              <small className={o.why ? "" : "good"}>{o.why || `You save ${inr(o.off)}`}</small>
            </div>
            <Button
              kind={on === o.code ? "quiet" : "line"}
              size="small"
              disabled={!!o.why}
              onClick={() => use(o.code)}
            >
              {on === o.code ? "Applied" : "Apply"}
            </Button>
          </article>
        );
      })}
      {!offers.length && (
        <Empty icon={BadgePercent} title="No offers right now" text="New ones show up here." />
      )}
    </Sheet>
  );
}

export function PaySheet({ open, onClose, q, value, onChange }) {
  const online = q?.pay.online
    ? "Paid safely through Razorpay. Refunds go back the same way."
    : q?.pay.test
      ? "Sample restaurants take test orders only."
      : "Not available right now.";
  const cash = q?.pay.cod
    ? "Keep change ready if you can."
    : q
      ? `For orders up to ${inr(q.pay.codMax)}.`
      : "";
  const ways = [
    ["online", CreditCard, "UPI, card, wallet or net banking", online, q?.pay.online],
    ["cod", Banknote, "Cash on delivery", cash, q?.pay.cod]
  ];
  return (
    <Sheet open={open} onClose={onClose} title="How would you like to pay?">
      {ways.map(([way, Icon, title, note, can]) => (
        <button
          type="button"
          key={way}
          className={cx("pick-row", value === way && "on")}
          disabled={!can}
          onClick={() => onChange(way)}
        >
          <b>
            <Icon size={20} aria-hidden />
            {title}
          </b>
          <small>{note}</small>
        </button>
      ))}
      <p className="fine">Agamani never asks for your card number, PIN or OTP on a call.</p>
    </Sheet>
  );
}

export function NoteSheet({ open, onClose, value, onSave }) {
  const [text, setText] = useDraft(open, value);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Note for the restaurant"
      foot={
        <Button wide onClick={() => onSave(text.trim())}>
          Save note
        </Button>
      }
    >
      <Field
        as="textarea"
        data-autofocus
        label="What should they know?"
        value={text}
        onChange={e => setText(e.target.value)}
        maxLength={200}
        rows={3}
        placeholder="Less spicy, please"
        note="Allergies: call the restaurant as well. A note alone isn't enough."
      />
    </Sheet>
  );
}

const MOST_TIP = 50000;
export function TipSheet({ open, onClose, value, onSave }) {
  const [tip, setTip] = useDraft(open, value),
    sure = Math.min(MOST_TIP, tip || 0);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Choose a tip"
      foot={
        <Button wide onClick={() => onSave(sure)}>
          {sure ? `Tip ${inr(sure)}` : "No tip"}
        </Button>
      }
    >
      <RupeeField label="Amount" value={tip} onChange={setTip} note={`Up to ${inr(MOST_TIP)}`} />
    </Sheet>
  );
}

/** Food for someone else: the delivery partner calls and hands it to them. */
export function OtherSheet({ open, onClose, value, onSave }) {
  const [v, setV] = useDraft(open, value || { name: "", phone: "" }),
    ok = v.name.trim().length > 1 && /^[6-9]\d{9}$/.test(v.phone.replace(/\D/g, "").slice(-10));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Who is it for?"
      foot={
        <div className={value ? "pair" : ""}>
          {value && (
            <Button kind="line" onClick={() => onSave(null)}>
              It's for me
            </Button>
          )}
          <Button
            wide
            disabled={!ok}
            onClick={() => onSave({ name: v.name.trim(), phone: v.phone.replace(/\D/g, "").slice(-10) })}
          >
            Save
          </Button>
        </div>
      }
    >
      <div className="form">
        <Field
          data-autofocus
          label="Their name"
          value={v.name}
          onChange={e => setV({ ...v, name: e.target.value })}
          maxLength={60}
          autoComplete="off"
        />
        <Field
          label="Their mobile number"
          type="tel"
          inputMode="numeric"
          value={v.phone}
          onChange={e => setV({ ...v, phone: e.target.value })}
          autoComplete="off"
          note="The delivery partner calls them. You can send them the PIN from your order."
        />
      </div>
    </Sheet>
  );
}

export function PhoneSheet({ open, onClose, onDone }) {
  const [phone, setPhone] = useState(""),
    save = useAction(async () => {
      await api.post("/me", { phone });
      onDone();
    });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Your mobile number"
      foot={
        <Button wide busy={save.busy} disabled={phone.replace(/\D/g, "").length < 10} onClick={save.run}>
          Save and continue
        </Button>
      }
    >
      <Field
        data-autofocus
        label="Mobile number"
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        value={phone}
        onChange={e => setPhone(e.target.value)}
        note="Your delivery partner calls this number if they can't find you."
        error={save.error?.message}
      />
    </Sheet>
  );
}
