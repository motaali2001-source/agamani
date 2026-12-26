import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Camera as CameraIcon, Check, ChevronLeft, ChevronRight, RotateCw, X } from "lucide-react";
import { day, fullDay, ist } from "../../../lib/core/util.js";
import { api } from "./api.js";
import { useAction } from "./hooks.js";
import { useBackCloses } from "./layers.js";
import { Camera } from "./camera.jsx";
import { Button, Chip, Field, IconButton, Sheet, Spinner, Strip, Tag, cx } from "./ui.jsx";
import "./papers.css";
// Papers that prove something: a rider's identity and licence, a restaurant's food licence. Their pictures are private.
// They are uploaded to the vault, and shown only to their owner and to the team member who checks them.

export const PAPER_STATE = {
  missing: ["Not sent", ""],
  checking: ["Being checked", "wait"],
  fix: ["Send again", "bad"],
  expired: ["Ran out", "bad"],
  ok: ["Approved", "good"]
};
export const PaperTag = ({ state }) => {
  const [text, tone] = PAPER_STATE[state] || PAPER_STATE.missing;
  return <Tag tone={tone}>{text}</Tag>;
};

/** A picture from the vault. It is asked for with the person's own sign-in, and never kept on the phone. */
export function PrivatePicture({ id, name, onOpen, turn = 0 }) {
  const [src, setSrc] = useState(""),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    setSrc("");
    setFailed(false);
    api.get(`/vault/${id}`).then(
      r => on && setSrc(r.data),
      () => on && setFailed(true)
    );
    return () => {
      on = false;
    };
  }, [id]);
  const inside = src ? (
    <img src={src} alt={name} style={turn ? { transform: `rotate(${turn}deg)` } : undefined} />
  ) : failed ? (
    <small>This picture couldn't be opened</small>
  ) : (
    <Spinner />
  );
  return onOpen ? (
    <button type="button" className="private" onClick={onOpen} aria-label={`Open: ${name}`}>
      {inside}
      <span>{name}</span>
    </button>
  ) : (
    <div className="private">{inside}</div>
  );
}
/** Pictures at full size, one at a time, to read them properly. list: [{ id, name }] */
export function PictureViewer({ list, at, onMove, onClose, children }) {
  const open = at >= 0 && !!list[at],
    [turn, setTurn] = useState(0),
    [near, setNear] = useState(false);
  useBackCloses(open, onClose);
  useEffect(() => {
    setTurn(0);
    setNear(false);
  }, [at]);
  useEffect(() => {
    if (!open) return undefined;
    const keys = e => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && at < list.length - 1) onMove(at + 1);
      if (e.key === "ArrowLeft" && at > 0) onMove(at - 1);
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, [open, at, list.length]);
  if (!open) return null;
  return createPortal(
    <div className="viewer" role="dialog" aria-modal="true" aria-label={list[at].name}>
      <header>
        <h2>{list[at].name}</h2>
        <IconButton icon={RotateCw} label="Turn the picture" onClick={() => setTurn(t => (t + 90) % 360)} />
        <IconButton icon={X} label="Close" onClick={onClose} />
      </header>
      <div className={cx("viewer-pic", near && "near")} onClick={() => setNear(!near)}>
        <PrivatePicture id={list[at].id} name={list[at].name} turn={turn} />
      </div>
      <footer>
        <IconButton
          icon={ChevronLeft}
          label="The picture before"
          disabled={!at}
          onClick={() => onMove(at - 1)}
        />
        {children || (
          <span>
            {at + 1} of {list.length}
          </span>
        )}
        <IconButton
          icon={ChevronRight}
          label="The next picture"
          disabled={at === list.length - 1}
          onClick={() => onMove(at + 1)}
        />
      </footer>
    </div>,
    document.body
  );
}

const dateText = t => (t ? ist(t).date : "");
/** The form for one paper. spec comes from core/papers.js. onSend gets { kind, files, number, expires, type }. */
export function PaperSheet({ open, onClose, as, kind, spec, paper, onSend }) {
  const [files, setFiles] = useState({}), // side: { id, data }
    [v, setV] = useState({ number: "", expires: "", type: "" }),
    [cam, setCam] = useState(null);
  useEffect(() => {
    if (!open) return;
    setFiles({});
    const again = paper?.state === "fix";
    setV({
      number: again || !spec.expires ? paper?.number || "" : "",
      expires: again ? dateText(paper.expires) : "",
      type: paper?.type || ""
    });
  }, [open, kind]);
  const send = useAction(async () => {
    await onSend({ kind, files: Object.fromEntries(Object.entries(files).map(([k, f]) => [k, f.id])), ...v });
    onClose();
  });
  if (!spec) return null;
  const ready =
    spec.sides.every(([side]) => files[side]) &&
    (!spec.number || v.number.replace(/\W/g, "").length >= (spec.short ? 4 : 6)) &&
    (!spec.expires || v.expires) &&
    (!spec.kinds || v.type);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={spec.title}
      tall={spec.sides.length > 1}
      foot={
        <Button wide busy={send.busy} disabled={!ready} onClick={send.run}>
          Send to be checked
        </Button>
      }
    >
      <div className="form">
        <p className="muted">{spec.text}</p>
        {paper?.state === "fix" && paper.note && <Strip tone="bad">{paper.note}</Strip>}
        {spec.kinds && (
          <div>
            <span className="lab">Which one will you send?</span>
            <div className="wrap">
              {spec.kinds.map(k => (
                <Chip key={k} on={v.type === k} onClick={() => setV({ ...v, type: k })}>
                  {k}
                </Chip>
              ))}
            </div>
            {v.type === "Masked Aadhaar" && (
              <p className="note pad-top">
                Download the masked one from the UIDAI site. It shows only the last four digits. Never send a
                full Aadhaar number.
              </p>
            )}
          </div>
        )}
        <div className={cx("sides", spec.sides.length === 1 && "one", spec.camera === "user" && "upright")}>
          {spec.sides.map(([side, name]) => (
            <button
              key={side}
              type="button"
              className={cx("side", files[side] && "has")}
              onClick={() => setCam({ side, name })}
            >
              {files[side] ? (
                <>
                  <img src={files[side].data} alt={name} />
                  <span>
                    <Check size={17} aria-hidden />
                    {name}, take again
                  </span>
                </>
              ) : (
                <>
                  <CameraIcon size={28} aria-hidden />
                  <b>{name}</b>
                </>
              )}
            </button>
          ))}
        </div>
        {spec.number && (
          <Field
            label={spec.number}
            value={v.number}
            onChange={e =>
              setV({
                ...v,
                number: spec.short
                  ? e.target.value.replace(/\W/g, "").slice(-4).toUpperCase()
                  : e.target.value.toUpperCase()
              })
            }
            maxLength={spec.short ? 8 : 30}
            autoCapitalize="characters"
            autoComplete="off"
          />
        )}
        {spec.expires && (
          <Field
            label={spec.expires}
            type="date"
            min={ist(Date.now()).date}
            value={v.expires}
            onChange={e => setV({ ...v, expires: e.target.value })}
          />
        )}
        {send.error && (
          <p className="error" role="alert">
            {send.error.message}
          </p>
        )}
        <p className="note">Only the team that checks papers can see this. It is never shown to customers.</p>
      </div>
      <Camera
        open={!!cam}
        shape={spec.camera === "user" ? "face" : "card"}
        title={cam?.name || ""}
        hint={
          spec.camera === "user"
            ? "Put your whole face in the oval, in good light"
            : "Fill the frame. All four corners and every word should be clear"
        }
        onClose={() => setCam(null)}
        onTake={async data => {
          const { id } = await api.post("/vault", { as, data });
          setFiles(f => ({ ...f, [cam.side]: { id, data } }));
          setCam(null);
        }}
      />
    </Sheet>
  );
}
/** "Valid until 14 March 2027", or how it was checked. */
export const paperNote = p =>
  !p
    ? ""
    : p.state === "fix"
      ? p.note
      : p.expires
        ? `${p.state === "expired" ? "Ran out" : "Valid until"} ${fullDay(p.expires)}`
        : p.state === "checking"
          ? `Sent ${day(p.at)}`
          : [p.type, p.number && (p.number.length > 4 ? p.number : `ending ${p.number}`)]
              .filter(Boolean)
              .join(", ");
