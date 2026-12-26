import { useEffect, useRef, useState } from "react";
import { Camera as CameraIcon, RefreshCw, SwitchCamera, X } from "lucide-react";
import { isDemo } from "./api.js";
import { shrinkPhoto } from "./device.js";
import { buzz } from "./hooks.js";
import { useBackCloses } from "./layers.js";
import { createPortal } from "react-dom";
import { Button, IconButton, cx, useSay } from "./ui.jsx";
import "./camera.css";
// Takes a picture inside the app, with a shape to line up against, so papers come out whole and faces come out clear.
// Where the browser gives no camera, the phone's own camera app is opened instead.

/** Practice pictures for the demo, drawn here so nobody has to photograph a real paper to try the app. */
function practice(shape, title) {
  const c = document.createElement("canvas"),
    x = c.getContext("2d");
  c.width = shape === "face" ? 600 : 900;
  c.height = shape === "face" ? 800 : 570;
  x.fillStyle = shape === "face" ? "#cfd8e6" : "#e9eef7";
  x.fillRect(0, 0, c.width, c.height);
  if (shape === "face") {
    x.fillStyle = "#8d6a55";
    x.beginPath();
    x.ellipse(300, 340, 130, 170, 0, 0, 7);
    x.fill();
    x.fillStyle = "#c8102e";
    x.beginPath();
    x.ellipse(300, 780, 260, 230, 0, 0, 7);
    x.fill();
    x.fillStyle = "#33241c";
    x.beginPath();
    x.ellipse(300, 215, 138, 90, 0, Math.PI, 0);
    x.fill();
  } else {
    x.fillStyle = "#c3cde0";
    x.fillRect(50, 150, 200, 260);
    x.fillStyle = "#8b98b3";
    for (let i = 0; i < 5; i++) x.fillRect(300, 170 + i * 52, 520 - i * 70, 20);
  }
  x.fillStyle = "#1b1b1f";
  x.font = "700 34px sans-serif";
  x.fillText("PRACTICE", 40, 62);
  x.font = "500 26px sans-serif";
  x.fillText(title, 40, 100);
  return c.toDataURL("image/jpeg", 0.8);
}
async function grab(video, shape) {
  const w = video.videoWidth,
    h = video.videoHeight,
    c = document.createElement("canvas"),
    x = c.getContext("2d");
  if (!w) throw new Error("The camera isn't ready yet. Try again.");
  // A face is cut to an upright frame. A paper keeps everything the camera saw.
  const cw = shape === "face" ? Math.min(w, (h * 3) / 4) : w,
    ch = shape === "face" ? Math.min(h, (cw * 4) / 3) : h,
    scale = Math.min(1, (shape === "face" ? 900 : 1500) / Math.max(cw, ch));
  c.width = Math.round(cw * scale);
  c.height = Math.round(ch * scale);
  x.drawImage(video, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, c.width, c.height);
  for (const q of [0.86, 0.74, 0.6]) {
    const out = c.toDataURL("image/jpeg", q);
    if (out.length < 1_300_000) return out;
  }
  throw new Error("That photo is too large.");
}

/**
 * shape: "face" (an oval, front camera) or "card" (a frame, back camera).
 * onTake gets a data: address and may be async; the camera stays open until it finishes.
 */
export function Camera({ open, shape = "card", title, hint, onClose, onTake }) {
  const video = useRef(null),
    file = useRef(null),
    stream = useRef(null),
    [facing, setFacing] = useState(shape === "face" ? "user" : "environment"),
    [state, setState] = useState("starting"), // starting, live, none
    [taken, setTaken] = useState(""),
    [busy, setBusy] = useState(false),
    say = useSay();
  useBackCloses(open, onClose);
  useEffect(() => {
    if (open) setFacing(shape === "face" ? "user" : "environment");
  }, [open, shape]);
  useEffect(() => {
    if (!open || taken) return undefined;
    let on = true;
    setState("starting");
    const stop = () => {
      stream.current?.getTracks().forEach(t => t.stop());
      stream.current = null;
    };
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } }
        });
        if (!on) return s.getTracks().forEach(t => t.stop());
        stream.current = s;
        video.current.srcObject = s;
        await video.current.play().catch(() => {});
        setState("live");
      } catch (e) {
        console.warn("camera", e?.name);
        if (on) setState("none");
      }
      return undefined;
    })();
    return () => {
      on = false;
      stop();
    };
  }, [open, facing, taken]);
  useEffect(() => {
    if (!open) return undefined;
    setTaken("");
    setBusy(false);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, [open]);
  if (!open) return null;
  const take = async () => {
    try {
      const pic = await grab(video.current, shape);
      buzz(30);
      setTaken(pic);
    } catch (e) {
      say.fail(e);
    }
  };
  const picked = async e => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      setTaken(await shrinkPhoto(f, { width: shape === "face" ? 900 : 1500 }));
    } catch (err) {
      say.fail(err);
    }
  };
  const use = async () => {
    setBusy(true);
    try {
      await onTake(taken);
    } catch (e) {
      say.fail(e);
      setBusy(false);
    }
  };
  return createPortal(
    <div className="cam" role="dialog" aria-modal="true" aria-label={title}>
      <header>
        <IconButton icon={X} label="Close the camera" onClick={onClose} />
        <h2>{title}</h2>
        {state === "live" && !taken ? (
          <IconButton
            icon={SwitchCamera}
            label="Use the other camera"
            onClick={() => setFacing(f => (f === "user" ? "environment" : "user"))}
          />
        ) : (
          <i />
        )}
      </header>
      <div className={cx("cam-view", shape)}>
        {taken ? (
          <img src={taken} alt="The photo you took" />
        ) : state === "none" ? (
          <div className="cam-none">
            <CameraIcon size={40} aria-hidden />
            <b>The camera didn't open</b>
            <p>Allow the camera for this site in your browser, or use your phone's camera app.</p>
          </div>
        ) : (
          <>
            <video ref={video} playsInline muted autoPlay className={facing === "user" ? "mirror" : ""} />
            <span className="cam-frame" aria-hidden />
          </>
        )}
      </div>
      <p className="cam-hint">
        {!taken ? hint : shape === "face" ? "Is your face clear?" : "Is every word clear and easy to read?"}
      </p>
      <footer>
        {taken ? (
          <div className="pair">
            <Button kind="quiet" icon={RefreshCw} disabled={busy} onClick={() => setTaken("")}>
              Take again
            </Button>
            <Button busy={busy} onClick={use}>
              Use this photo
            </Button>
          </div>
        ) : state === "none" ? (
          <>
            <Button wide icon={CameraIcon} onClick={() => file.current.click()}>
              Open the camera app
            </Button>
            {isDemo() && (
              <Button wide kind="quiet" onClick={() => setTaken(practice(shape, title))}>
                Use a practice photo
              </Button>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              className="shutter"
              aria-label="Take the photo"
              disabled={state !== "live"}
              onClick={take}
            />
            {isDemo() && (
              <button type="button" className="link" onClick={() => setTaken(practice(shape, title))}>
                Use a practice photo
              </button>
            )}
          </>
        )}
        <input
          ref={file}
          type="file"
          accept="image/*"
          capture={shape === "face" ? "user" : "environment"}
          hidden
          onChange={picked}
        />
      </footer>
    </div>,
    document.body
  );
}
