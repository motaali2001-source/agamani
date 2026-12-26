import { Refuse } from "../core/util.js";
import { newId } from "../core/crypto.js";
// Reading a picture someone sent, before anything is done with it, and keeping one that everyone may see.

const KINDS = [
  ["image/jpeg", b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/png", b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  [
    "image/webp",
    b => String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP"
  ]
];
/** Reads a data: URL and checks the bytes really are the picture type they claim to be. */
export function readPhoto(v) {
  const m = /^data:image\/[a-z]+;base64,([A-Za-z0-9+/=]+)$/.exec(String(v || ""));
  if (!m || m[1].length > 2_000_000)
    throw new Refuse(m ? "That photo is too large." : "Choose a photo.", 400, "bad_photo");
  const head = Uint8Array.from(atob(m[1].slice(0, 32)), x => x.charCodeAt(0)),
    type = KINDS.find(([, ok]) => ok(head))?.[0];
  if (!type) throw new Refuse("Use a JPG, PNG or WebP photo.", 400, "bad_photo");
  return { type, base64: m[1] };
}
/** Keeps a picture for everyone to see and returns its address: in Vercel Blob when that is connected, otherwise here. */
export async function keepPublic(c, photo, kind, who) {
  const url = await c.io.photos.save({ ...photo, kind });
  if (url) return url;
  const id = newId(20);
  await c.db.add("photos", { id, kind, who, type: photo.type, body: photo.base64, created: c.now });
  return `/api/photo/${id}`;
}
