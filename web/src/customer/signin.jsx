import { useEffect, useState } from "react";
import { api } from "../shared/api.js";
import { useAction, useNow } from "../shared/hooks.js";
import { Button, CodeInput, Field, Sheet, Wordmark } from "../shared/ui.jsx";
import { useStore } from "./store.jsx";
import "./signin.css";
// Sign in with a one-time code, or with just an email while codes are switched off. New people add their name
// (and number, if they came by email) once.

export function SignInSheet() {
  const { asking, endSignIn, boot, refresh } = useStore(),
    ways = boot?.signIn || {},
    [step, setStep] = useState("to"),
    [to, setTo] = useState(""),
    [sent, setSent] = useState(null),
    [code, setCode] = useState(""),
    [me, setMe] = useState({ name: "", phone: "" }),
    [again, setAgain] = useState(0),
    now = useNow();
  const open = asking.sign,
    byPhone = ways.sms,
    direct = !byPhone && ways.direct;
  useEffect(() => {
    if (open) {
      setStep(boot?.user && !boot.user.name ? "name" : "to");
      setCode("");
      send.clear();
      check.clear();
      enter.clear();
    }
  }, [open]);
  /** Both ways in end the same: new people say who they are, everyone else goes back to ordering. */
  const signedIn = async r => {
    const b = await refresh();
    if (r.isNew || !b?.user?.name) setStep("name");
    else endSignIn(true);
  };
  const enter = useAction(async () =>
    signedIn(await api.post("/auth/email", { kind: "user", to, ref: sessionStorage.getItem("ag-ref") || "" }))
  );
  const first = direct ? enter : null;
  const send = useAction(async () => {
    const r = await api.post("/auth/code", { kind: "user", to });
    setSent(r);
    setCode("");
    setAgain(Date.now() + r.wait * 1000);
    setStep("code");
  });
  const check = useAction(async value => {
    const ref = sessionStorage.getItem("ag-ref") || "",
      r = await api.post("/auth/check", { kind: "user", to, code: value, ref }).catch(e => {
        setCode("");
        throw e;
      });
    await signedIn(r);
  });
  const save = useAction(async () => {
    await api.post("/me", { name: me.name, ...(me.phone ? { phone: me.phone } : {}) });
    await refresh();
    endSignIn(true);
  });
  const needPhone = boot?.user && !boot.user.phone,
    wait = Math.ceil((again - now) / 1000);
  return (
    <Sheet open={open} onClose={() => endSignIn(false)} className="sign">
      <div className="sign-top">
        <Wordmark height={32} />
        <h2>
          {step === "to"
            ? "Welcome to Agamani"
            : step === "code"
              ? "Enter the code"
              : "What should we call you?"}
        </h2>
        <p className="muted">
          {step === "to"
            ? "Sign in to order and follow your food."
            : step === "code"
              ? `Sent to ${sent?.to}`
              : "Your delivery partner will ask for you by this name."}
        </p>
      </div>
      {step === "to" && (
        <form
          className="form"
          onSubmit={e => {
            e.preventDefault();
            (first || send).run();
          }}
        >
          {byPhone ? (
            <Field
              data-autofocus
              label="Mobile number"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={to}
              onChange={e => setTo(e.target.value)}
              placeholder="98300 00000"
              error={send.error?.message}
            />
          ) : (
            <Field
              data-autofocus
              label="Email address"
              type="email"
              autoComplete="email"
              value={to}
              onChange={e => setTo(e.target.value)}
              placeholder="you@example.com"
              error={(first || send).error?.message}
            />
          )}
          <Button type="submit" wide busy={(first || send).busy} disabled={to.trim().length < 6}>
            {direct ? "Continue" : "Send me a code"}
          </Button>
          {!ways.sms && !ways.email && <p className="error">Sign-in isn't set up on this site yet.</p>}
          <p className="fine">
            By continuing you accept the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.
            {ways.give && sessionStorage.getItem("ag-ref")
              ? ` A friend invited you: ${ways.give} credit is waiting.`
              : ""}
          </p>
        </form>
      )}
      {step === "code" && (
        <div className="form">
          <CodeInput
            label="Six-digit code"
            value={code}
            onChange={v => {
              setCode(v);
              check.clear();
            }}
            onDone={check.run}
            error={!!check.error}
          />
          {check.error && (
            <p className="error" role="alert">
              {check.error.message}
            </p>
          )}
          {sent?.code && (
            <p className="strip">
              Test mode. Your code is <b>{sent.code}</b>
            </p>
          )}
          <Button wide busy={check.busy} disabled={code.length < 6} onClick={() => check.run(code)}>
            Continue
          </Button>
          <div className="between">
            <Button kind="text" onClick={() => setStep("to")}>
              Change {byPhone ? "number" : "email"}
            </Button>
            <Button kind="text" disabled={wait > 0} onClick={send.run}>
              {wait > 0 ? `Send again in ${wait}s` : "Send again"}
            </Button>
          </div>
        </div>
      )}
      {step === "name" && (
        <form
          className="form"
          onSubmit={e => {
            e.preventDefault();
            save.run();
          }}
        >
          <Field
            data-autofocus
            label="Your name"
            autoComplete="name"
            value={me.name}
            onChange={e => setMe(m => ({ ...m, name: e.target.value }))}
            maxLength={60}
            error={save.error?.code === "bad_name" ? save.error.message : ""}
          />
          {needPhone && (
            <Field
              label="Mobile number"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={me.phone}
              onChange={e => setMe(m => ({ ...m, phone: e.target.value }))}
              note="So your delivery partner can call you at the door"
              error={save.error && save.error.code !== "bad_name" ? save.error.message : ""}
            />
          )}
          <Button
            type="submit"
            wide
            busy={save.busy}
            disabled={me.name.trim().length < 2 || (needPhone && me.phone.replace(/\D/g, "").length < 10)}
          >
            Start ordering
          </Button>
        </form>
      )}
    </Sheet>
  );
}
