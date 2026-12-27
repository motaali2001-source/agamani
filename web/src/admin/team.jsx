import { useState } from "react";
import { KeyRound, Plus, Trash2, UserCog } from "lucide-react";
import { AREAS, TEAM } from "../../../lib/core/access.js";
import { inr, when } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import {
  Bones,
  Button,
  Empty,
  Field,
  Row,
  RupeeField,
  Sheet,
  Strip,
  Switch,
  Tag,
  cx,
  useSay
} from "../shared/ui.jsx";
import { PasswordSheet, PersonRow } from "./parts.jsx";
// The people who run Agamani with the owner. Each has their own sign-in and opens only their part of the panel.

const BLANK = { name: "", email: "", role: "support", areas: [], refundMax: 50000, on: true };
export function TeamPage() {
  const { data, put, refresh } = useLoad("/admin/team", () => api.get("/admin/team")),
    [v, setV] = useState(null),
    [pass, setPass] = useState(null),
    say = useSay(),
    own = v?.role === "own";
  const save = useAction(async () => {
    const r = v.id ? await api.post(`/admin/team/${v.id}`, v) : await api.post("/admin/team", v);
    await refresh();
    setV(null);
    if (r.password)
      setPass({ name: r.member.name, phone: r.member.email, password: r.password, kind: "admin" });
    else say.toast("Saved");
  });
  const reset = async () => {
    try {
      const r = await api.post(`/admin/team/${v.id}/password`);
      setPass({ name: r.member.name, phone: r.member.email, password: r.password, kind: "admin" });
      setV(null);
    } catch (e) {
      say.fail(e);
    }
  };
  const remove = async () => {
    if (
      !(await say.confirm({
        title: `Remove ${v.name}?`,
        text: "They're signed out straight away. What they did stays in the record.",
        yes: "Remove",
        danger: true
      }))
    )
      return;
    try {
      put(await api.del(`/admin/team/${v.id}`));
      setV(null);
    } catch (e) {
      say.fail(e);
    }
  };
  return (
    <>
      <div className="tools">
        <p className="muted grow">
          Everyone gets their own sign-in, and opens only their part of this panel.
        </p>
        <Button icon={Plus} onClick={() => setV(BLANK)}>
          Add
        </Button>
      </div>
      <section className="block">
        {!data ? (
          <Bones kind="line" count={3} />
        ) : data.team.length ? (
          data.team.map(m => (
            <PersonRow
              key={m.id}
              name={m.name}
              text={m.email}
              end={<Tag tone={m.on ? "good" : "bad"}>{m.on ? m.title : "Stopped"}</Tag>}
              sub={m.seen ? when(m.seen, Date.now()) : "Hasn't signed in yet"}
              onClick={() => setV({ ...BLANK, ...m })}
            />
          ))
        ) : (
          <Empty
            icon={UserCog}
            title="Only you, so far"
            text="Add someone for support, for checking papers, or for payouts, without sharing your password."
          />
        )}
      </section>
      <Sheet
        open={!!v}
        onClose={() => setV(null)}
        title={v?.id ? v.name : "Add a team member"}
        tall
        foot={
          <Button
            wide
            busy={save.busy}
            disabled={!v || v.name.trim().length < 2 || !v.email.includes("@") || (own && !v.areas.length)}
            onClick={save.run}
          >
            {v?.id ? "Save" : "Add and make a password"}
          </Button>
        }
      >
        {v && (
          <div className="form">
            {save.error && <Strip tone="bad">{save.error.message}</Strip>}
            <Field label="Name" value={v.name} onChange={e => setV({ ...v, name: e.target.value })} />
            <Field
              label="Email"
              type="email"
              value={v.email}
              onChange={e => setV({ ...v, email: e.target.value })}
              disabled={!!v.id}
              note={v.id ? "" : "They sign in with this"}
            />
            <div className="job-pick" role="radiogroup" aria-label="What they do">
              {[
                ...Object.entries(TEAM).map(([k, t]) => [k, t.name, t.text]),
                ["own", "Your own mix", "Choose the parts yourself"]
              ].map(([k, name, text]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={v.role === k}
                  className={cx(v.role === k && "on")}
                  onClick={() => setV({ ...v, role: k, areas: k === "own" ? v.areas : [] })}
                >
                  <b>{name}</b>
                  <span>{text}</span>
                </button>
              ))}
            </div>
            {own &&
              Object.entries(AREAS).map(([k, [name, text]]) => (
                <Switch
                  key={k}
                  on={v.areas.includes(k)}
                  onChange={on => setV({ ...v, areas: on ? [...v.areas, k] : v.areas.filter(x => x !== k) })}
                  label={name}
                  note={text}
                />
              ))}
            <RupeeField
              label="Most money they can give back on one order"
              value={v.refundMax}
              onChange={refundMax => setV({ ...v, refundMax })}
              note={v.refundMax ? `Refunds and credit up to ${inr(v.refundMax)}` : "0 for no limit"}
            />
            {v.id && (
              <div>
                <Switch
                  on={v.on}
                  onChange={on => setV({ ...v, on })}
                  label="Can sign in"
                  note="Switch off when someone is away"
                />
                <Row icon={KeyRound} title="Give a new password" onClick={reset} />
                <Row icon={Trash2} title="Remove" danger onClick={remove} />
              </div>
            )}
          </div>
        )}
      </Sheet>
      <PasswordSheet value={pass} onClose={() => setPass(null)} />
    </>
  );
}
