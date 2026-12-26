import { useEffect, useState } from "react";
import { Phone } from "lucide-react";
import { when } from "../../../lib/core/util.js";
import { api } from "./api.js";
import { useAction, useLoad, useNow } from "./hooks.js";
import { pushEndpoint } from "./device.js";
import { Button, Chip, CodeInput, Empty, Field, Photo, Row, Sheet, cx, useSay } from "./ui.jsx";
// Pieces the restaurant and rider apps share: signing in, forgotten passwords, and talking to support.

/** kind is "resto" or "rider". Signs in with a password, or with a one-time code when the password is forgotten. */
export function PartnerSignIn({ kind, onDone }) {
  const [mode, setMode] = useState("password"),
    [to, setTo] = useState(""),
    [pass, setPass] = useState(""),
    [code, setCode] = useState(""),
    [sent, setSent] = useState(null),
    [again, setAgain] = useState(0),
    now = useNow();
  const enter = useAction(async () => {
    await api.post("/auth/password", { kind, phone: to, password: pass });
    await onDone();
  });
  const ask = useAction(async () => {
    const r = await api.post("/auth/code", { kind, to });
    setSent(r);
    setAgain(Date.now() + r.wait * 1000);
  });
  const reset = useAction(async () => {
    await api.post("/auth/reset", { kind, to, code, password: pass });
    await onDone();
  });
  const wait = Math.ceil((again - now) / 1000),
    swap = m => {
      setMode(m);
      setSent(null);
      setPass("");
      setCode("");
      enter.clear();
      ask.clear();
      reset.clear();
    };
  if (mode === "password")
    return (
      <form
        className="form"
        onSubmit={e => {
          e.preventDefault();
          enter.run();
        }}
      >
        <Field
          label="Mobile number"
          type="tel"
          inputMode="numeric"
          autoComplete="username"
          value={to}
          onChange={e => setTo(e.target.value)}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          value={pass}
          onChange={e => setPass(e.target.value)}
          error={enter.error?.message}
        />
        <Button type="submit" wide busy={enter.busy} disabled={to.replace(/\D/g, "").length < 10 || !pass}>
          Sign in
        </Button>
        <Button kind="text" onClick={() => swap("reset")}>
          Forgot your password?
        </Button>
      </form>
    );
  return (
    <form
      className="form"
      onSubmit={e => {
        e.preventDefault();
        sent ? reset.run() : ask.run();
      }}
    >
      <Field
        label="Mobile number or email you joined with"
        value={to}
        onChange={e => setTo(e.target.value)}
        disabled={!!sent}
        error={ask.error?.message}
      />
      {sent && (
        <>
          <p className="muted">
            If {sent.to} has an account, a code is on its way.
            {sent.code && (
              <>
                {" "}
                Test mode code: <b>{sent.code}</b>
              </>
            )}
          </p>
          <CodeInput label="Six-digit code" value={code} onChange={setCode} error={!!reset.error} />
          <Field
            label="New password"
            type="password"
            autoComplete="new-password"
            value={pass}
            onChange={e => setPass(e.target.value)}
            note="At least 8 characters"
            error={reset.error?.message}
          />
        </>
      )}
      <Button
        type="submit"
        wide
        busy={ask.busy || reset.busy}
        disabled={sent ? code.length < 6 || pass.length < 8 : to.trim().length < 6}
      >
        {sent ? "Set new password" : "Send me a code"}
      </Button>
      {sent && (
        <Button kind="text" disabled={wait > 0} onClick={ask.run}>
          {wait > 0 ? `Send again in ${wait}s` : "Send again"}
        </Button>
      )}
      <Button kind="text" onClick={() => swap("password")}>
        Back to sign in
      </Button>
    </form>
  );
}
export async function signOut(kind) {
  await api.post("/auth/out", { kind, push: await pushEndpoint() }).catch(() => {});
  localStorage.removeItem("ag-push");
  location.reload();
}

/** Messages to and from Agamani support, for restaurants and riders. */
export function PartnerHelp({ prefix, topics, brand }) {
  const { data, refresh } = useLoad(`tickets${prefix}`, () => api.get(`${prefix}/tickets`)),
    [topic, setTopic] = useState(""),
    [text, setText] = useState(""),
    [open, setOpen] = useState(null),
    say = useSay();
  const send = useAction(async () => {
    try {
      await api.post(`${prefix}/tickets`, { topic, text });
      setText("");
      setTopic("");
      refresh();
      say.toast("Sent. We'll reply here.");
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <div className="partner-help">
      {brand.supportPhone && (
        <a className="btn btn-night btn-wide" href={`tel:${brand.supportPhone}`}>
          <Phone size={19} aria-hidden />
          Call support
        </a>
      )}
      <h2 className="sub">What do you need?</h2>
      <div className="wrap">
        {topics.map(t => (
          <Chip key={t} on={topic === t} onClick={() => setTopic(t)}>
            {t}
          </Chip>
        ))}
      </div>
      {topic && (
        <div className="form">
          <Field
            as="textarea"
            label="Tell us more"
            value={text}
            onChange={e => setText(e.target.value)}
            rows={4}
            maxLength={1000}
          />
          <Button wide busy={send.busy} disabled={text.trim().length < 5} onClick={send.run}>
            Send
          </Button>
        </div>
      )}
      {data?.tickets.length > 0 ? (
        <>
          <h2 className="sub">Your messages</h2>
          {data.tickets.map(t => (
            <Row
              key={t.id}
              title={t.topic}
              text={t.talk.at(-1)?.text}
              end={{ answered: "Replied", closed: "Closed" }[t.status] || "Open"}
              onClick={() => setOpen(t)}
            />
          ))}
        </>
      ) : (
        data && <Empty title="No messages yet" text="Replies from support show up here." />
      )}
      <TicketSheet
        prefix={prefix}
        value={open}
        onClose={() => setOpen(null)}
        onChange={t => {
          setOpen(t);
          refresh();
        }}
      />
    </div>
  );
}
/** Messages in order. mine: "them" for the person asking, "us" for support. */
export const Talk = ({ list, mine }) => (
  <div className="chat">
    {list.map((m, i) => (
      <div key={i} className={cx("bubble", m.by === mine && "me")}>
        {m.photo && (
          <a href={m.photo} target="_blank" rel="noopener noreferrer">
            <Photo src={m.photo} alt="Photo sent with this message" />
          </a>
        )}
        {m.text}
        <small>{when(m.at, Date.now())}</small>
      </div>
    ))}
  </div>
);
/** One conversation with support. */
export function TicketSheet({ prefix, value: t, onClose, onChange }) {
  const [text, setText] = useState(""),
    say = useSay();
  useEffect(() => setText(""), [t?.id]);
  const send = useAction(async () => {
    try {
      onChange((await api.post(`${prefix}/tickets/${t.id}`, { text })).ticket);
      setText("");
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <Sheet
      open={!!t}
      onClose={onClose}
      title={t?.topic}
      foot={
        <form
          className="chat-form"
          onSubmit={e => {
            e.preventDefault();
            send.run();
          }}
        >
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Write a reply"
            aria-label="Reply"
            maxLength={1000}
          />
          <Button type="submit" size="small" busy={send.busy} disabled={!text.trim()}>
            Send
          </Button>
        </form>
      }
    >
      {t && <Talk list={t.talk} mine="them" />}
    </Sheet>
  );
}
