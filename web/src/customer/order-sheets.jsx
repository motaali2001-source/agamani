import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { clock } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { Button, Chip, IconButton, Photo, Sheet, StarPicker, useSay } from "../shared/ui.jsx";
import { talkWith } from "./track.jsx";
// The panels that open from an order: cancelling, talking to the restaurant or the rider, and rating.

const WHY = [
  "Ordered by mistake",
  "Changed my mind",
  "It's taking too long",
  "Wrong address",
  "Forgot to use an offer"
];
export function CancelSheet({ open, onClose, onCancel, busy, paid }) {
  const [why, setWhy] = useState("");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Cancel this order?"
      foot={
        <div className="pair">
          <Button kind="quiet" onClick={onClose}>
            Keep it
          </Button>
          <Button kind="danger" busy={busy} disabled={!why} onClick={() => onCancel(why)}>
            Cancel order
          </Button>
        </div>
      }
    >
      <div className="wrap">
        {WHY.map(w => (
          <Chip key={w} on={why === w} onClick={() => setWhy(w)}>
            {w}
          </Chip>
        ))}
      </div>
      <p className="muted cancel-fine">
        {paid ? "The full amount goes back to the way you paid." : "Nothing will be charged."}
      </p>
    </Sheet>
  );
}

const QUICK = {
  rider: [
    "I'm at the gate",
    "Please come to the back entrance",
    "Call when you arrive",
    "Leave it with the guard"
  ],
  resto: [
    "Less spicy, please",
    "Please pack the gravy separately",
    "How long will it take?",
    "No onion or garlic"
  ]
};
/** who: "rider" or "resto" */
export function ChatSheet({ open, who, onClose, o, onSent }) {
  const kept = useRef(who); // stays on the same person while the panel slides away
  if (open) kept.current = who;
  const to = kept.current || "rider",
    talk = talkWith(o, to),
    [text, setText] = useState(""),
    say = useSay(),
    end = useRef(null),
    send = useAction(async t => {
      try {
        onSent((await api.post(`/orders/${o.id}/message`, { text: t, to })).message);
        setText("");
      } catch (e) {
        say.fail(e);
      }
    });
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [open, talk.length]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={(to === "resto" ? o.rest.name : o.rider?.name) || "Messages"}
      foot={
        <form
          className="chat-form"
          onSubmit={e => {
            e.preventDefault();
            if (text.trim()) send.run(text);
          }}
        >
          <input
            data-autofocus
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Type a message"
            aria-label="Message"
            maxLength={300}
          />
          <IconButton icon={Send} label="Send" type="submit" disabled={send.busy || !text.trim()} />
        </form>
      }
    >
      <div className="chat">
        {talk.map(m => (
          <p key={m.id} className={m.from === "user" ? "me" : ""}>
            {m.text}
            <small>
              {m.from === "admin" && "Agamani, "}
              {clock(m.at)}
            </small>
          </p>
        ))}
        <i ref={end} />
      </div>
      <div className="wrap">
        {QUICK[to].map(q => (
          <Chip key={q} onClick={() => send.run(q)}>
            {q}
          </Chip>
        ))}
      </div>
    </Sheet>
  );
}

const GOOD = ["Tasty", "Hot and fresh", "Good portion", "Well packed", "Great value"],
  POOR = ["Cold", "Too oily", "Small portion", "Spilled", "Not as described"],
  WORDS = ["", "Bad", "Could be better", "It was fine", "Good", "Loved it"];
/** start: a rating already tapped on the screen behind, or 0. */
export function RateSheet({ open, onClose, o, start = 0, onDone }) {
  const [food, setFood] = useState(start),
    [ride, setRide] = useState(0),
    [tags, setTags] = useState([]),
    [body, setBody] = useState(""),
    say = useSay();
  useEffect(() => {
    if (open && start) setFood(start);
  }, [open, start]);
  const flip = t => setTags(all => (all.includes(t) ? all.filter(x => x !== t) : [...all, t]));
  const save = useAction(async () => {
    try {
      await api.post(`/orders/${o.id}/rate`, { food, ride, tags, body });
      say.toast("Thank you. Your rating helps the restaurant and the delivery partner.");
      onDone();
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`How was ${o.rest.name}?`}
      foot={
        <Button wide busy={save.busy} disabled={!food} onClick={save.run}>
          Send rating
        </Button>
      }
    >
      <div className="rate">
        <div className="rate-photos">
          {[...new Set([...o.lines.map(l => l.photo), o.rest.photo].filter(Boolean))].slice(0, 3).map(p => (
            <Photo key={p} src={p} />
          ))}
        </div>
        <StarPicker
          label="Food"
          value={food}
          onChange={v => {
            setFood(v);
            setTags([]);
          }}
        />
        <p className="rate-word">{WORDS[food] || "Tap a star"}</p>
        {food > 0 && (
          <>
            <div className="wrap">
              {(food >= 4 ? GOOD : POOR).map(t => (
                <Chip key={t} on={tags.includes(t)} onClick={() => flip(t)}>
                  {t}
                </Chip>
              ))}
            </div>
            <textarea
              rows={3}
              maxLength={500}
              value={body}
              onChange={e => setBody(e.target.value)}
              placeholder="Anything to add? The restaurant reads every word."
              aria-label="Your review"
            />
          </>
        )}
        {o.rider && (
          <div className="rate-rider">
            <h3>And {o.rider.name}, who brought it?</h3>
            <StarPicker label="Delivery partner" value={ride} onChange={setRide} />
          </div>
        )}
      </div>
    </Sheet>
  );
}
