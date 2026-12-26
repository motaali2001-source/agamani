import { useRef } from "react";
import { Camera, X } from "lucide-react";
import { useAction } from "./hooks.js";
import { uploadPhoto } from "./device.js";
import { IconButton, Photo, useSay } from "./ui.jsx";
// Taking or picking a photo. It is shrunk on the phone and uploaded before `onDone` gets its address.

/** Render `input` anywhere and call `choose()` from a tap. capture: "environment" or "user" opens the camera on phones. */
export function usePhoto(onDone, { capture, ...shape } = {}) {
  const ref = useRef(null),
    say = useSay();
  const upload = useAction(async file => {
    try {
      await onDone(await uploadPhoto(file, shape));
    } catch (e) {
      say.fail(e);
    }
  });
  const picked = e => {
    const file = e.target.files[0];
    e.target.value = ""; // so the same photo can be picked again
    if (file) upload.run(file);
  };
  return {
    busy: upload.busy,
    choose: () => ref.current.click(),
    input: <input ref={ref} type="file" accept="image/*" capture={capture} hidden onChange={picked} />
  };
}
/** A wide photo that opens the picker when tapped: dish photos and restaurant covers. */
export function PhotoPick({ value, onChange, add, change = "Change photo", ...shape }) {
  const photo = usePhoto(onChange, shape);
  return (
    <>
      <button type="button" className="photo-pick" onClick={photo.choose}>
        <Photo src={value} />
        <span>
          <Camera size={19} aria-hidden />
          {photo.busy ? "Uploading" : value ? change : add}
        </span>
      </button>
      {photo.input}
    </>
  );
}
/** A small optional photo beside a message. */
export function PhotoClip({ value, onChange, label = "Add a photo", ...shape }) {
  const photo = usePhoto(onChange, shape);
  return (
    <div className="photo-clip">
      {value ? (
        <>
          <Photo src={value} alt="Your photo" />
          <IconButton icon={X} size={18} label="Remove the photo" onClick={() => onChange("")} />
        </>
      ) : (
        <button type="button" onClick={photo.choose} disabled={photo.busy}>
          <Camera size={20} aria-hidden />
          {photo.busy ? "Uploading" : label}
        </button>
      )}
      {photo.input}
    </div>
  );
}
