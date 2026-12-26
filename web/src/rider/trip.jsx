import { useEffect, useState } from "react";
import {
  Banknote,
  Camera,
  CheckCheck,
  DoorOpen,
  MessageCircle,
  Navigation,
  Package,
  Phone,
  QrCode,
  Send
} from "lucide-react";
import { clock, inr } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useNow } from "../shared/hooks.js";
import { mapsLink } from "../shared/device.js";
import { usePhoto } from "../shared/photo.jsx";
import {
  Button,
  Chip,
  Choices,
  CodeInput,
  IconButton,
  Lanes,
  Photo,
  Progress,
  Sheet,
  Slide,
  Spinner,
  Strip,
  cx,
  useSay
} from "../shared/ui.jsx";
import { useRide } from "./store.jsx";
// A delivery, one step at a time: the kitchen, the pickup code, the road, and the customer's PIN.

export function Trip({ t, onDone }) {
  const { step } = useRide(),
    say = useSay(),
    [code, setCode] = useState(""),
    [sheet, setSheet] = useState(""),
    [cash, setCash] = useState(false),
    [photo, setPhoto] = useState(""),
    [wrong, setWrong] = useState(""),
    snap = usePhoto(setPhoto, { capture: "environment", width: 1000, kind: "proof" }),
    now = useNow(5000);
  /** Being marked as arrived from far away asks once more before it goes through. */
  const arrive = useAction(async what => {
    try {
      await step(t.id, what);
    } catch (e) {
      if (e.code !== "far") {
        say.fail(e);
        return false;
      }
      if (
        !(await say.confirm({
          title: "Are you there?",
          text: e.message,
          yes: "Yes, I'm here",
          no: "Not yet"
        }))
      )
        return false;
      try {
        await step(t.id, what, { sure: true });
      } catch (x) {
        say.fail(x);
        return false;
      }
    }
  });
  const collect = useAction(async v => {
    setWrong("");
    try {
      await step(t.id, "pick", { code: v });
      say.toast(`Now take it to ${t.to.name}`);
    } catch (e) {
      setCode("");
      setWrong(e.message);
    }
  });
  const finish = useAction(async () => {
    setWrong("");
    try {
      await step(t.id, "deliver", { pin: code, cash: cash || !t.cash, photo });
      onDone({ pay: t.pay_est, cash: t.cash, name: t.to.name });
    } catch (e) {
      setCode("");
      setWrong(e.message);
      return false;
    }
  });
  const shop = ["to_shop", "at_shop"].includes(t.stage),
    place = shop ? t.rest : t.to,
    unread = t.messages.filter(m => m.from !== "rider").length,
    wait = Math.ceil((t.readyBy - now) / 60e3);
  return (
    <div className="trip">
      <div className="trip-steps">
        <Progress step={{ to_shop: 2, at_shop: 3, to_door: 4, at_door: 5 }[t.stage]} />
        <span>
          <small>
            {
              {
                to_shop: "Go to the restaurant",
                at_shop: "Collect the order",
                to_door: "Take it to the customer",
                at_door: "Hand it over"
              }[t.stage]
            }
          </small>
          <h1>{place.name}</h1>
        </span>
      </div>
      {t.stage !== "at_shop" && t.stage !== "at_door" && (
        <>
          <p className="trip-where">
            {shop ? t.rest.address : [t.to.line, t.to.landmark, t.to.area].filter(Boolean).join(", ")}
          </p>
          {!shop && t.to.note && <Strip tone="warn">{t.to.note}</Strip>}
        </>
      )}
      {shop && t.rest.note && (
        <Strip tone="sky">
          <b>From the kitchen:</b> {t.rest.note}
        </Strip>
      )}
      <div className="trip-acts">
        <a className="btn btn-night" href={mapsLink(place)} target="_blank" rel="noopener noreferrer">
          <Navigation size={19} aria-hidden />
          Navigate
        </a>
        {place.phone && (
          <a className="btn btn-line" href={`tel:${place.phone}`} aria-label={`Call ${place.name}`}>
            <Phone size={20} aria-hidden />
          </a>
        )}
        <Button kind="line" onClick={() => setSheet("chat")} aria-label="Messages">
          <MessageCircle size={20} aria-hidden />
          {unread > 0 ? unread : ""}
        </Button>
      </div>
      {t.stage === "to_shop" && (
        <>
          <p className="trip-info">
            <Package size={18} aria-hidden />
            {t.isReady
              ? "The food is packed"
              : wait > 0
                ? `Ready in about ${wait} min`
                : "Should be ready now"}
          </p>
          <Slide onDone={() => arrive.run("at-shop")} busy={arrive.busy}>
            I'm at the restaurant
          </Slide>
        </>
      )}
      {t.stage === "at_shop" && (
        <>
          <p className={cx("trip-info", t.isReady && "go")}>
            <Package size={18} aria-hidden />
            {t.isReady
              ? "Packed. Check it and take it."
              : wait > 0
                ? `Ready in about ${wait} min`
                : "Any moment now"}
          </p>
          <ul className="check">
            {t.lines.map((l, i) => (
              <li key={i}>
                <b>{l.qty}</b>
                {l.name}
                {l.size && `, ${l.size}`}
              </li>
            ))}
          </ul>
          <div className="trip-code">
            <p>
              <b>Order {t.code}</b>Ask for the 4-digit code on the ticket
            </p>
            <CodeInput
              length={4}
              label="Pickup code"
              value={code}
              onChange={v => {
                setCode(v);
                setWrong("");
              }}
              onDone={collect.run}
              error={!!wrong}
            />
          </div>
          {wrong && (
            <p className="error" role="alert">
              {wrong}
            </p>
          )}
        </>
      )}
      {t.stage === "to_door" && (
        <>
          {t.cash > 0 && (
            <p className="trip-cash">
              <Banknote size={22} aria-hidden />
              <span>
                Collect<b>{inr(t.cash)}</b>
              </span>
            </p>
          )}
          {t.leave && (
            <p className="trip-info">
              <DoorOpen size={18} aria-hidden />
              Already paid. Leave it at the door.
            </p>
          )}
          <Slide onDone={() => arrive.run("at-door")} busy={arrive.busy}>
            I'm at the door
          </Slide>
        </>
      )}
      {t.stage === "at_door" && (
        <>
          <p className="trip-where">{[t.to.line, t.to.landmark].filter(Boolean).join(", ")}</p>
          {t.cash > 0 && (
            <div className={cx("cash-box", cash && "ok")}>
              <button type="button" onClick={() => setCash(!cash)} aria-pressed={cash}>
                <Banknote size={24} aria-hidden />
                <span>
                  {cash ? "Cash collected" : "Collect cash"}
                  <b>{inr(t.cash)}</b>
                </span>
                {cash && <CheckCheck size={24} aria-hidden />}
              </button>
              {t.qr && (
                <Button kind="text" size="small" icon={QrCode} onClick={() => setSheet("qr")}>
                  They'd rather pay by UPI
                </Button>
              )}
            </div>
          )}
          {t.qrPaid && <p className="trip-info go">Paid by UPI</p>}
          {t.needProof ? (
            <div className="proof-box">
              {photo && <Photo src={photo} />}
              <Button
                kind={photo ? "line" : "night"}
                wide
                icon={Camera}
                busy={snap.busy}
                onClick={snap.choose}
              >
                {photo ? "Take it again" : "Photo of the food at the door"}
              </Button>
              {snap.input}
            </div>
          ) : (
            <div className="trip-code">
              <p>
                <b>Delivery PIN</b>Ask {t.to.name.split(" ")[0]} for the PIN in their app
              </p>
              <CodeInput
                length={4}
                label="Delivery PIN"
                value={code}
                onChange={v => {
                  setCode(v);
                  setWrong("");
                }}
                error={!!wrong}
              />
            </div>
          )}
          {wrong && (
            <p className="error" role="alert">
              {wrong}
            </p>
          )}
          <Slide
            tone="leaf"
            onDone={finish.run}
            busy={finish.busy}
            disabled={(t.needProof ? !photo : code.length < 4) || (t.cash > 0 && !cash)}
          >
            Delivered
          </Slide>
        </>
      )}
      <Button kind="text" size="small" className="trip-help" onClick={() => setSheet("problem")}>
        Something's wrong
      </Button>
      <ChatSheet open={sheet === "chat"} onClose={() => setSheet("")} t={t} />
      <QrSheet open={sheet === "qr"} onClose={() => setSheet("")} t={t} />
      <ProblemSheet open={sheet === "problem"} onClose={() => setSheet("")} t={t} />
    </div>
  );
}
const SAY = {
  user: ["I'm on the way", "I'm outside", "Please share your exact location", "Please come to the gate"],
  resto: ["I'm on my way to you", "I'm outside", "Is the order ready?", "The code doesn't work"]
};
/** The kitchen until the food is collected, the customer after that; either can be chosen. */
function ChatSheet({ open, onClose, t }) {
  const [text, setText] = useState(""),
    [to, setTo] = useState("user"),
    say = useSay(),
    { look } = useRide(),
    send = useAction(async m => {
      try {
        await api.post(`/ride/orders/${t.id}/message`, { text: m, to });
        setText("");
        look();
      } catch (e) {
        say.fail(e);
      }
    });
  useEffect(() => {
    if (open)
      setTo(
        t.messages.filter(m => m.from !== "rider").at(-1)?.from === "resto" || t.status !== "picked_up"
          ? "resto"
          : "user"
      );
  }, [open]);
  const talk = t.messages.filter(m => m.from === to || m.to === to || m.from === "admin");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Messages"
      foot={
        <form
          className="chat-form"
          onSubmit={e => {
            e.preventDefault();
            if (text.trim()) send.run(text);
          }}
        >
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={to === "user" ? "Message the customer" : "Message the restaurant"}
            aria-label="Message"
            maxLength={300}
          />
          <IconButton icon={Send} label="Send" type="submit" disabled={!text.trim() || send.busy} />
        </form>
      }
    >
      <Lanes
        label="Who to write to"
        value={to}
        onChange={setTo}
        options={[
          ["user", t.to.name.split(" ")[0]],
          ["resto", t.rest.name]
        ]}
      />
      <div className="chat pad-top">
        {talk.map(m => (
          <p key={m.id} className={m.from === "rider" ? "me" : ""}>
            {m.text}
            <small>
              {m.from === "admin" ? "Agamani, " : ""}
              {clock(m.at)}
            </small>
          </p>
        ))}
      </div>
      <div className="wrap">
        {SAY[to].map(m => (
          <Chip key={m} disabled={send.busy} onClick={() => send.run(m)}>
            {m}
          </Chip>
        ))}
      </div>
    </Sheet>
  );
}
/** A one-time UPI code for the exact amount. It confirms by itself, so nobody has to trust a screenshot. */
function QrSheet({ open, onClose, t }) {
  const { look } = useRide(),
    [qr, setQr] = useState(null),
    [err, setErr] = useState(""),
    say = useSay();
  useEffect(() => {
    if (!open) return undefined;
    let on = true,
      timer;
    const check = async () => {
      if (!on) return;
      const r = await api.get(`/ride/orders/${t.id}/qr`).catch(() => null);
      if (r?.paid && on) {
        say.toast(`${inr(t.cash)} received`);
        look();
        onClose();
        return;
      }
      timer = setTimeout(check, 3000);
    };
    setErr("");
    setQr(null);
    api
      .post(`/ride/orders/${t.id}/qr`)
      .then(r => {
        if (on) {
          setQr(r.qr);
          timer = setTimeout(check, 4000);
        }
      })
      .catch(e => on && setErr(e.message));
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title={`UPI for ${inr(t.cash)}`}>
      <div className="qr">
        {err ? (
          <p className="error">{err}</p>
        ) : qr ? (
          <>
            <img src={qr.image} alt={`UPI QR for ${inr(qr.amount)}`} />
            <p>Ask them to scan it with any UPI app. This closes by itself when the money arrives.</p>
          </>
        ) : (
          <Spinner size={40} />
        )}
      </div>
    </Sheet>
  );
}
const BEFORE = [
    "Vehicle broke down",
    "Too far for me",
    "Restaurant is closed",
    "Restaurant is taking too long",
    "I'm not well"
  ],
  AFTER = ["Customer isn't answering", "Wrong address", "Food spilled", "Customer refused the order"];
function ProblemSheet({ open, onClose, t }) {
  const { boot, look } = useRide(),
    say = useSay(),
    early = t.status !== "picked_up";
  const act = useAction(async why => {
    try {
      if (early) {
        await api.post(`/ride/orders/${t.id}/drop`, { reason: why });
        say.toast("Another rider will be found");
      } else {
        await api.post("/ride/tickets", { topic: why, text: `${why}. Order ${t.code}.`, oid: t.id });
        say.toast("Support has been told and will call you");
      }
      onClose();
      look();
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <Sheet open={open} onClose={onClose} title="What's wrong?">
      <p className="muted">
        {early
          ? "This gives the order to another rider."
          : "You have the food, so support will help you finish. Stay near the customer."}
      </p>
      <Choices list={(early ? BEFORE : AFTER).map(w => [w, w])} onPick={act.run} />
      {boot.brand.supportPhone && (
        <a className="btn btn-night btn-wide" href={`tel:${boot.brand.supportPhone}`}>
          <Phone size={19} aria-hidden />
          Call support
        </a>
      )}
    </Sheet>
  );
}
