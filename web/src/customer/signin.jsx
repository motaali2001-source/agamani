import { useEffect, useRef, useState } from "react";
import { Mail, Smartphone } from "lucide-react";
import { api } from "../shared/api.js";
import { useAction, useNow } from "../shared/hooks.js";
import { Brand, Button, CodeInput, Field, Sheet } from "../shared/ui.jsx";
import { useStore } from "./store.jsx";
import "./signin.css";
// Sign in with a mobile number or an email and a one-time code, with just an email while codes are switched off, or with
// Google. New people add their name (and number, if they came by email) once. The welcome screen and the panel that opens
// at the cart share the same form.

const invite = () => {
  try {
    return sessionStorage.getItem("ag-ref") || "";
  } catch {
    return "";
  }
};

/** onDone runs once someone is signed in and has a name. */
export function SignInForm({ onDone, hello = "Log in or sign up", text = "", top }) {
  const { boot, refresh } = useStore(),
    ways = boot?.signIn || {},
    unnamed = boot?.user && !boot.user.name,
    [step, setStep] = useState(unnamed ? "name" : "to"),
    [by, setBy] = useState(ways.sms ? "phone" : "email"),
    [to, setTo] = useState(""),
    [sent, setSent] = useState(null),
    [code, setCode] = useState(""),
    [me, setMe] = useState({ name: boot?.user?.hint || "", phone: "" }),
    [again, setAgain] = useState(0),
    now = useNow(),
    box = useRef(null);
  const byPhone = by === "phone",
    direct = !byPhone && ways.direct;
  useEffect(() => {
    if (step !== "to") box.current?.querySelector("[data-autofocus]")?.focus();
  }, [step]);
  /** Both ways in end the same: new people say who they are, everyone else goes back to ordering. */
  const signedIn = async r => {
    const b = await refresh();
    if (r.isNew || !b?.user?.name) setStep("name");
    else onDone?.();
  };
  const enter = useAction(async () =>
    signedIn(await api.post("/auth/email", { kind: "user", to, ref: invite() }))
  );
  const send = useAction(async () => {
    const r = await api.post("/auth/code", { kind: "user", to });
    setSent(r);
    setCode("");
    setAgain(Date.now() + r.wait * 1000);
    setStep("code");
  });
  const check = useAction(async value => {
    const r = await api.post("/auth/check", { kind: "user", to, code: value, ref: invite() }).catch(e => {
      setCode("");
      throw e;
    });
    await signedIn(r);
  });
  const save = useAction(async () => {
    await api.post("/me", { name: me.name, ...(me.phone ? { phone: me.phone } : {}) });
    await refresh();
    onDone?.();
  });
  const first = direct ? enter : send,
    needPhone = boot?.user && !boot.user.phone,
    wait = Math.ceil((again - now) / 1000);
  const short = byPhone ? to.replace(/\D/g, "").length < 10 : to.trim().length < 6;
  const change = way => {
    setBy(way);
    setTo("");
    send.clear();
    enter.clear();
  };
  return (
    <div className="sign-form" ref={box}>
      <div className="sign-top">
        {top}
        <h2>{step === "to" ? hello : step === "code" ? "Enter the code" : "What should we call you?"}</h2>
        {(step !== "to" || text) && (
          <p className="muted">
            {step === "to"
              ? text
              : step === "code"
                ? `Sent to ${sent?.to}`
                : "Your delivery partner will ask for you by this name."}
          </p>
        )}
      </div>
      {step === "to" && (
        <form
          className="form"
          onSubmit={e => {
            e.preventDefault();
            if (short) box.current.querySelector("input").focus();
            else first.run();
          }}
        >
          {byPhone ? (
            <Field label="Mobile number" error={first.error?.message}>
              {p => (
                <span className="dial">
                  <b aria-hidden>+91</b>
                  <input
                    {...p}
                    data-autofocus
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    value={to}
                    onChange={e => setTo(e.target.value)}
                    placeholder="98300 00000"
                  />
                </span>
              )}
            </Field>
          ) : (
            <Field
              data-autofocus
              label="Email address"
              type="email"
              autoComplete="email"
              value={to}
              onChange={e => setTo(e.target.value)}
              placeholder="you@example.com"
              error={first.error?.message}
            />
          )}
          <Button type="submit" wide busy={first.busy}>
            Continue
          </Button>
          {(ways.google || (byPhone ? ways.email : ways.sms)) && (
            <div className="sign-ways">
              <span>or</span>
              {ways.google && (
                <a
                  className="btn btn-line"
                  href={`/api/auth/google?${new URLSearchParams({ to: location.pathname, ref: invite() })}`}
                >
                  Continue with Google
                </a>
              )}
              {byPhone && ways.email && (
                <Button kind="line" icon={Mail} onClick={() => change("email")}>
                  Continue with email
                </Button>
              )}
              {!byPhone && ways.sms && (
                <Button kind="line" icon={Smartphone} onClick={() => change("phone")}>
                  Continue with mobile number
                </Button>
              )}
            </div>
          )}
          {!ways.sms && !ways.email && !ways.google && (
            <p className="error">Sign-in isn't set up on this site yet.</p>
          )}
          <p className="fine">
            By continuing you accept the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.
            {ways.give && invite() ? ` A friend invited you: ${ways.give} credit is waiting.` : ""}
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
    </div>
  );
}

/** The same form in a panel, for guests who get as far as the cart. */
export function SignInSheet() {
  const { asking, endSignIn } = useStore();
  return (
    <Sheet open={asking.sign} onClose={() => endSignIn(false)} className="sign">
      <SignInForm
        onDone={() => endSignIn(true)}
        top={<Brand height={42} />}
        hello="Welcome to Agamani"
        text="Sign in to order and follow your food."
      />
    </Sheet>
  );
}
