import { useState } from "react";
import { BadgeCheck, Store } from "lucide-react";
import { fullDay, when } from "../../../lib/core/util.js";
import { PAPERS, WHY_AGAIN } from "../../../lib/core/papers.js";
import { api } from "../shared/api.js";
import { useLoad } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import { PaperTag, PictureViewer, PrivatePicture } from "../shared/papers.jsx";
import { Bones, Button, Chip, Empty, Field, Lanes, Sheet, Tag } from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import { Facts, PersonRow, theirs, useSaver } from "./parts.jsx";
// Checking papers: who is waiting, and the pictures side by side with what was typed about them.

export function ChecksPage() {
  const { may } = useAdmin(),
    { go } = useRouter(),
    [tab, setTab] = useState(may("riders") ? "riders" : "shops"),
    riders = useLoad(may("riders") ? "admin-waiting" : null, () => api.get("/admin/riders-waiting")),
    shops = useLoad(may("shops") ? "admin-shops" : null, () => api.get("/admin/shops")),
    wait = shops.data?.shops.filter(s => s.papers || (s.status === "applied" && !s.sample)) || [];
  return (
    <>
      <Lanes
        label="Whose papers"
        value={tab}
        onChange={setTab}
        options={[
          may("riders") && ["riders", "Riders", riders.data?.rows.length],
          may("shops") && ["shops", "Restaurants", wait.length]
        ].filter(Boolean)}
      />
      <section className="block list">
        {tab === "riders" ? (
          !riders.data ? (
            <Bones kind="line" count={4} />
          ) : riders.data.rows.length ? (
            riders.data.rows.map(r => (
              <PersonRow
                key={r.id}
                name={r.name}
                photo={r.photo}
                text={r.waiting.map(theirs).join(", ")}
                end={<Tag tone="wait">{r.waiting.length} to check</Tag>}
                sub={when(r.since, Date.now())}
                onClick={() => go(`/riders/${r.id}`)}
              />
            ))
          ) : (
            <Empty
              icon={BadgeCheck}
              title="All riders are checked"
              text="New papers land here, the oldest first."
            />
          )
        ) : !shops.data ? (
          <Bones kind="line" count={4} />
        ) : wait.length ? (
          wait.map(s => (
            <PersonRow
              key={s.id}
              name={s.name}
              photo={s.photo}
              round={false}
              text={[s.area, s.owner].filter(Boolean).join(", ")}
              end={<Tag tone="wait">{s.papers ? "Paper to check" : "Applied"}</Tag>}
              sub={when(s.created, Date.now())}
              onClick={() => go(`/restaurants/${s.id}`)}
            />
          ))
        ) : (
          <Empty icon={Store} title="All restaurants are checked" text="New applications land here." />
        )}
      </section>
    </>
  );
}

/**
 * The papers one rider or restaurant has sent, with their pictures and two answers for each.
 * onAnswer(id, body) saves an answer and returns the whole page again.
 */
export function PapersPanel({ papers, compare, onAnswer }) {
  const [view, setView] = useState(-1),
    [back, setBack] = useState(null), // the paper being sent back
    [note, setNote] = useState(""),
    save = useSaver(),
    order = Object.keys(PAPERS),
    now = papers
      .filter(p => p.state !== "old")
      .map(p => ({ ...p, title: theirs(p.title) }))
      .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.at - a.at), // the face first
    all = now.flatMap(p =>
      p.files.map(f => ({ id: f.id, name: `${p.title}, ${theirs(f.name).toLowerCase()}` }))
    );
  const answer = async (p, body, done) => {
    if (await save.run(() => onAnswer(p.id, body), done)) setBack(null);
  };
  if (!now.length) return null;
  return (
    <section className="block papers-panel">
      <h2>Papers</h2>
      {now.map(p => (
        <article key={p.id} className="paper">
          <header>
            <h3>{p.title}</h3>
            <PaperTag state={p.state} />
          </header>
          {p.files.length > 0 ? (
            <div className="paper-pics">
              {p.files.map(f => (
                <PrivatePicture
                  key={f.id}
                  id={f.id}
                  name={theirs(f.name)}
                  onOpen={() => setView(all.findIndex(x => x.id === f.id))}
                />
              ))}
              {p.kind !== "face" && compare && (
                <PrivatePicture
                  id={compare}
                  name="Their photo"
                  onOpen={() => setView(all.findIndex(x => x.id === compare))}
                />
              )}
            </div>
          ) : (
            <p className="muted">{p.inPerson ? "Seen in person. No picture is kept." : "No pictures."}</p>
          )}
          <Facts
            skip
            list={[
              ["Kind", p.type],
              ["Number", p.number],
              ["Valid until", p.expires ? fullDay(p.expires) : ""],
              ["Sent", when(p.at, Date.now())],
              ["Checked by", p.by && `${p.by}, ${when(p.checked, Date.now())}`],
              ["Sent back because", p.state === "fix" ? p.note : ""]
            ]}
          />
          {p.state === "checking" && (
            <div className="pair">
              <Button
                kind="line"
                onClick={() => {
                  setNote("");
                  setBack(p);
                }}
              >
                Send back
              </Button>
              <Button
                kind="leaf"
                busy={save.busy}
                onClick={() => answer(p, { state: "ok" }, `${p.title} approved`)}
              >
                Approve
              </Button>
            </div>
          )}
          {p.state === "ok" && (
            <button
              type="button"
              className="link"
              onClick={() => {
                setNote("");
                setBack(p);
              }}
            >
              Ask for it again
            </button>
          )}
        </article>
      ))}
      <PictureViewer list={all} at={view} onMove={setView} onClose={() => setView(-1)} />
      <Sheet
        open={!!back}
        onClose={() => setBack(null)}
        title={`Send back: ${back?.title || ""}`}
        foot={
          <Button
            wide
            busy={save.busy}
            disabled={note.trim().length < 4}
            onClick={() => answer(back, { state: "fix", note }, "Sent back with your reason")}
          >
            Send back
          </Button>
        }
      >
        <div className="form">
          <p className="muted">They see your reason, and can send it again straight away.</p>
          <div className="wrap">
            {WHY_AGAIN.map(w => (
              <Chip key={w} on={note === w} onClick={() => setNote(w)}>
                {w}
              </Chip>
            ))}
          </div>
          <Field label="Reason" value={note} onChange={e => setNote(e.target.value)} maxLength={160} />
        </div>
      </Sheet>
    </section>
  );
}
