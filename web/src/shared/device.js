import { api, demoHelper, isDemo } from "./api.js";
import { buzz } from "./hooks.js";
// The phone's own abilities: location, notifications, sound, camera photos, staying awake, sharing, and Razorpay's payment window.

/** { lat, lng, acc }. In the demo, `moved` says the person was placed in the demo's town. */
export function locate({ precise = true, timeout = 12000 } = {}) {
  return new Promise((done, fail) => {
    if (!navigator.geolocation) return fail(new Error("This device can't share its location."));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const spot = { lat: coords.latitude, lng: coords.longitude, acc: coords.accuracy };
        done(isDemo() ? demoHelper().inTown(spot) : spot);
      },
      e =>
        fail(
          new Error(
            e.code === 1
              ? "Location is blocked. Allow it in your browser's settings, or search for your area."
              : "Your location couldn't be found. Search for your area instead."
          )
        ),
      { enableHighAccuracy: precise, timeout, maximumAge: 30000 }
    );
  });
}

/** How much of the top the phone keeps for itself, for example beside the camera when the app was opened from the home screen. */
export const safeTop = () =>
  parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--safe-t")) || 0;
/** The colour of the phone's own bar over the app. */
export const topColour = colour => (document.querySelector('meta[name="theme-color"]').content = colour);
/** Takes the opening screen away once there is something to look at behind it. */
export function endSplash() {
  const splash = document.getElementById("splash");
  if (!splash || splash.className) return;
  splash.className = "over";
  setTimeout(() => splash.remove(), 320);
}

/* ---------- notifications ---------- */
const KEY = "ag-push";
export const pushState = () =>
  !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)
    ? "none"
    : Notification.permission === "denied"
      ? "blocked"
      : Notification.permission === "granted" && localStorage.getItem(KEY)
        ? "on"
        : "off";
export async function startWorker() {
  if (!("serviceWorker" in navigator) || import.meta.env.DEV) return null;
  navigator.serviceWorker.addEventListener(
    "message",
    e => e.data?.type === "poke" && window.dispatchEvent(new Event("agamani:poke"))
  );
  return navigator.serviceWorker.register("/sw.js").catch(e => {
    console.warn("worker", e);
    return null;
  });
}
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
/** prefix is "", "/shop", "/ride" or "/admin". Must be called from a tap. */
export async function turnOnPush(prefix, key) {
  if (isDemo()) throw new Error("Notifications start working once Agamani has its own database.");
  if ((await Notification.requestPermission()) !== "granted")
    throw new Error("Notifications are blocked. You can allow them in your browser's settings.");
  const reg = await navigator.serviceWorker.ready,
    old = await reg.pushManager.getSubscription();
  const sub =
    old || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }));
  await api.post(`${prefix}/push`, { sub: sub.toJSON() });
  localStorage.setItem(KEY, "1");
}
export const pushEndpoint = async () => {
  try {
    return (
      (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription())?.endpoint || ""
    );
  } catch {
    return "";
  }
};

/* ---------- sound: made in the browser, so there is nothing to download ---------- */
let audio = null,
  ringing = null;
/** Browsers allow sound only after a tap; call this from the first one. */
export function wakeSound() {
  audio ||= new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state === "suspended") audio.resume();
  return audio;
}
export const soundReady = () => audio?.state === "running";
function note(freq, at, length, loud) {
  const o = audio.createOscillator(),
    g = audio.createGain();
  o.type = "triangle";
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(loud, at + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, at + length);
  o.connect(g).connect(audio.destination);
  o.start(at);
  o.stop(at + length);
}
export function chime(kind = "order") {
  if (!soundReady()) return;
  const t = audio.currentTime + 0.02,
    tune = { order: [659, 784, 988, 784, 1319], ask: [880, 1175, 880, 1175], ping: [988, 1319] }[kind];
  tune.forEach((f, i) => note(f, t + i * 0.16, 0.5, kind === "ping" ? 0.18 : 0.5));
}
/** Rings until told to stop. */
export function ring(kind) {
  if (ringing) return;
  const go = () => {
    chime(kind);
    buzz([250, 120, 250]);
  };
  go();
  ringing = setInterval(go, 2600);
}
export function hush() {
  clearInterval(ringing);
  ringing = null;
}

/* ---------- photos: shrunk on the phone, so uploads stay quick on slow data ---------- */
export async function shrinkPhoto(file, { width = 1280, ratio = 0 } = {}) {
  if (!/^image\//.test(file?.type || "")) throw new Error("Choose a photo.");
  const pic = await createImageBitmap(file).catch(() => {
    throw new Error("That photo couldn't be opened. Try a JPG.");
  });
  let { width: w, height: h } = pic,
    x = 0,
    y = 0;
  if (ratio) {
    if (w / h > ratio) {
      const nw = h * ratio;
      x = (w - nw) / 2;
      w = nw;
    } else {
      const nh = w / ratio;
      y = (h - nh) / 2;
      h = nh;
    }
  }
  const scale = Math.min(1, width / w),
    c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  c.getContext("2d").drawImage(pic, x, y, w, h, 0, 0, c.width, c.height);
  for (const q of [0.82, 0.7, 0.55]) {
    const url = c.toDataURL("image/webp", q),
      out = url.startsWith("data:image/webp") ? url : c.toDataURL("image/jpeg", q);
    if (out.length < 1_300_000) return out;
  }
  throw new Error("That photo is too large.");
}
/** kind: "photo" to keep, or "proof" and "help", which the server clears after 90 days. */
export const uploadPhoto = async (file, { kind = "photo", ...shape } = {}) =>
  (await api.post("/photo", { kind, data: await shrinkPhoto(file, shape) })).url;

/* ---------- small things ---------- */
/** Keeps the screen on while `on()` is true; phones drop the lock whenever the page is hidden, so it is taken again on return. */
export function stayAwake() {
  let lock = null,
    want = true;
  const take = async () => {
    if (want && !document.hidden && navigator.wakeLock)
      try {
        lock = await navigator.wakeLock.request("screen");
      } catch {}
  };
  take();
  document.addEventListener("visibilitychange", take);
  return () => {
    want = false;
    document.removeEventListener("visibilitychange", take);
    lock?.release().catch(() => {});
  };
}
/** "shared", "copied" or "" if the person closed the share menu. */
export async function share({ title, text, url }) {
  if (navigator.share)
    try {
      await navigator.share({ title, text, url });
      return "shared";
    } catch (e) {
      if (e.name === "AbortError") return "";
    }
  await navigator.clipboard.writeText([text, url].filter(Boolean).join(" "));
  return "copied";
}
export const mapsLink = ({ lat, lng }) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=two_wheeler`;

let checkout = null;
/** Opens Razorpay. Resolves to { order, payment, signature }, or null if the person closed it. */
export async function payWith(p) {
  if (isDemo()) return demoHelper().pay(p);
  checkout ||= new Promise((ok, bad) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = ok;
    s.onerror = () => {
      checkout = null;
      s.remove();
      bad(new Error("The payment window couldn't open. Check your connection and try again."));
    };
    document.head.append(s);
  });
  await checkout;
  return new Promise(done => {
    const r = new window.Razorpay({
      key: p.key,
      order_id: p.order,
      amount: p.amount,
      currency: "INR",
      name: p.name,
      image: `${location.origin}/icons/pot-192.png`,
      prefill: p.prefill,
      theme: { color: "#c8102e" },
      retry: { enabled: true },
      handler: x =>
        done({ order: x.razorpay_order_id, payment: x.razorpay_payment_id, signature: x.razorpay_signature }),
      modal: { ondismiss: () => done(null), confirm_close: true }
    });
    r.open();
  });
}
