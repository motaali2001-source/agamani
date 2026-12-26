import { useState } from "react";
import { Copy, KeyRound, Phone, Plus, Trash2, Users } from "lucide-react";
import { when } from "../../../lib/core/util.js";
import { JOBS } from "../../../lib/core/access.js";
import { api } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { Bones, Button, Empty, Field, Row, Sheet, Strip, Switch, Tag, cx, useSay } from "../shared/ui.jsx";
// People who work here, each with their own sign-in. A kitchen helper never sees money, and nobody shares the owner's password.

const PICK = ["manager", "kitchen"];
const JobPick = ({ value, onChange }) => (
  <div className="job-pick" role="radiogroup" aria-label="What they do">
    {PICK.map(k => (
      <button
        key={k}
        type="button"
        role="radio"
        aria-checked={value === k}
        className={cx(value === k && "on")}
        onClick={() => onChange(k)}
      >
        <b>{JOBS[k].name}</b>
        <span>{JOBS[k].text}</span>
      </button>
    ))}
  </div>
);
/** A password is shown once. The person can change it after signing in. */
export function NewPassword({ name, phone, password, where }) {
  const say = useSay();
  return (
    <div className="new-pass">
      <p>
        {name} can sign in now{where && ` at ${where}`}. This password is shown only once, so send it to them
        before you close this.
      </p>
      <dl>
        <div>
          <dt>Sign in with</dt>
          <dd>{phone}</dd>
        </div>
        <div>
          <dt>Password</dt>
          <dd>{password}</dd>
        </div>
      </dl>
      <Button
        kind="line"
        wide
        icon={Copy}
        onClick={() =>
          navigator.clipboard
            .writeText(`Sign in: ${location.origin}${where || ""}\n${phone}\nPassword: ${password}`)
            .then(
              () => say.toast("Copied"),
              () => say.toast("Couldn't copy. Write it down instead.", { bad: true })
            )
        }
      >
        Copy to send
      </Button>
    </div>
  );
}

export function StaffSheet({ open, onClose }) {
  const { data, put } = useLoad(open ? "shop-staff" : null, () => api.get("/shop/staff")),
    [v, setV] = useState(null), // the person being added or changed
    [done, setDone] = useState(null), // { person, password } to show once
    say = useSay();
  const show = r => {
    put(d => ({
      staff: d.staff.some(p => p.id === r.person.id)
        ? d.staff.map(p => (p.id === r.person.id ? r.person : p))
        : [...d.staff, r.person]
    }));
    return r;
  };
  const save = useAction(async () => {
    const r = show(
      v.id
        ? await api.post(`/shop/staff/${v.id}`, { name: v.name, job: v.job })
        : await api.post("/shop/staff", v)
    );
    setV(null);
    if (r.password) setDone(r);
    else say.toast("Saved");
  });
  const change = async (id, body) => {
    try {
      const r = show(await api.post(`/shop/staff/${id}`, body));
      setV(x => (x ? { ...x, on: r.person.on } : x));
      say.toast(r.person.on ? "They can sign in again" : "Signed out and stopped");
    } catch (e) {
      say.fail(e);
    }
  };
  const reset = async () => {
    try {
      setDone(show(await api.post(`/shop/staff/${v.id}/password`)));
      setV(null);
    } catch (e) {
      say.fail(e);
    }
  };
  const remove = async () => {
    if (
      !(await say.confirm({
        title: `Remove ${v.name}?`,
        text: "They are signed out straight away.",
        yes: "Remove",
        danger: true
      }))
    )
      return;
    try {
      await api.del(`/shop/staff/${v.id}`);
      put(d => ({ staff: d.staff.filter(p => p.id !== v.id) }));
      setV(null);
    } catch (e) {
      say.fail(e);
    }
  };
  const close = () => {
    if (done) return setDone(null);
    if (v) return setV(null);
    return onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={close}
      title={done ? "Send this to them" : v ? (v.id ? v.name : "Add a person") : "Your staff"}
      tall
      foot={
        done ? (
          <Button wide onClick={() => setDone(null)}>
            Done
          </Button>
        ) : v ? (
          <div className="pair">
            <Button kind="line" onClick={() => setV(null)}>
              Back
            </Button>
            <Button
              busy={save.busy}
              disabled={v.name.trim().length < 2 || !v.job || v.phone.replace(/\D/g, "").length < 10}
              onClick={save.run}
            >
              {v.id ? "Save" : "Add"}
            </Button>
          </div>
        ) : (
          <Button wide icon={Plus} onClick={() => setV({ name: "", phone: "", job: "kitchen" })}>
            Add a person
          </Button>
        )
      }
    >
      {done ? (
        <NewPassword
          name={done.person.name}
          phone={done.person.phone}
          password={done.password}
          where="/restaurant"
        />
      ) : v ? (
        <div className="form">
          {save.error && <Strip tone="bad">{save.error.message}</Strip>}
          <Field
            label="Name"
            value={v.name}
            onChange={e => setV({ ...v, name: e.target.value })}
            maxLength={60}
          />
          <Field
            label="Mobile number"
            type="tel"
            inputMode="numeric"
            value={v.phone}
            onChange={e => setV({ ...v, phone: e.target.value })}
            disabled={!!v.id}
            note={v.id ? "" : "They sign in with this number"}
          />
          <JobPick value={v.job} onChange={job => setV({ ...v, job })} />
          {v.id && (
            <>
              <Switch
                on={v.on}
                onChange={on => change(v.id, { on })}
                label="Can sign in"
                note="Switch off when someone leaves for a while"
              />
              <div>
                <Row icon={KeyRound} title="Give a new password" onClick={reset} />
                <Row icon={Phone} title={`Call ${v.name.split(" ")[0]}`} href={`tel:${v.phone}`} />
                <Row icon={Trash2} title="Remove" danger onClick={remove} />
              </div>
            </>
          )}
        </div>
      ) : !data ? (
        <Bones kind="line" count={3} />
      ) : data.staff.length ? (
        data.staff.map(p => (
          <Row
            key={p.id}
            title={p.name}
            text={p.seen ? `Last used ${when(p.seen, Date.now())}` : "Hasn't signed in yet"}
            end={<Tag tone={p.on ? "good" : "bad"}>{p.on ? p.title : "Stopped"}</Tag>}
            onClick={() => setV({ ...p })}
          />
        ))
      ) : (
        <Empty
          icon={Users}
          title="Only you, so far"
          text="Give a cook or manager their own sign-in. They see only their part, and you can stop it any time."
        />
      )}
    </Sheet>
  );
}
