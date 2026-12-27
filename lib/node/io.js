import nodemailer from "nodemailer";
import * as webpush from "web-push";
import { google } from "./google.js";
import { razorpay } from "./razorpay.js";
// The outside world: email, SMS, notifications, photo storage, maps and payments. Each part switches itself on when its keys are present.

const trim = v => String(v || "").trim();
/** The site's public address without https://. Vercel fills in the project's own domain. */
const siteHost = env => trim(env.SITE_HOST || env.VERCEL_PROJECT_PRODUCTION_URL);
const MINUTES = 10;

function mail(env) {
  const user = trim(env.SMTP_USER),
    pass = trim(env.SMTP_PASS || env.SMTP_PASSWORD),
    port = Number(env.SMTP_PORT || 465),
    from = trim(env.MAIL_FROM) || `Agamani <${user}>`;
  let line = null;
  const send = m =>
    (line ||= nodemailer.createTransport({
      host: trim(env.SMTP_HOST) || "smtp.hostinger.com",
      port,
      secure: port === 465,
      auth: { user, pass }
    })).sendMail({ from, ...m });
  return {
    ready: !!(user && pass),
    sendCode: (to, code) =>
      send({
        to,
        subject: `${code} is your Agamani code`,
        text: `Your Agamani sign-in code is ${code}. It works for ${MINUTES} minutes.\n\nIf you didn't ask for it, you can ignore this email.`,
        html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:440px;margin:0 auto;padding:28px;color:#1b1b1f"><img src="https://${siteHost(env) || "agamani.in"}/icons/agamani.png" width="202" height="40" alt="Agamani" style="display:block;margin:0 0 26px;font-size:24px;font-weight:700;color:#c8102e"><p style="font-size:16px;margin:0 0 12px">Your sign-in code</p><div style="font-size:34px;font-weight:700;letter-spacing:8px;background:#f3f3f6;border-radius:14px;padding:16px;text-align:center">${code}</div><p style="font-size:14px;color:#55565e">It works for ${MINUTES} minutes. If you didn't ask for it, you can ignore this email.</p></div>`
      })
  };
}
function sms(env) {
  const two = trim(env.TWOFACTOR_API_KEY),
    msg = trim(env.MSG91_AUTH_KEY),
    template = trim(env.MSG91_TEMPLATE_ID || env.TWOFACTOR_TEMPLATE);
  const check = async r => {
    if (!r.ok) throw new Error(`SMS service answered ${r.status}`);
    const j = await r.json().catch(() => ({}));
    if (/error/i.test(j.Status || j.type || "")) throw new Error(j.Details || j.message || "SMS not sent");
  };
  return {
    ready: !!(two || (msg && template)),
    sendCode: async (phone, code) =>
      two
        ? check(
            await fetch(
              `https://2factor.in/API/V1/${encodeURIComponent(two)}/SMS/${phone}/${code}${template ? "/" + encodeURIComponent(template) : ""}`,
              { signal: AbortSignal.timeout(9000) }
            )
          )
        : check(
            await fetch(
              `https://control.msg91.com/api/v5/otp?${new URLSearchParams({ otp: code, mobile: "91" + phone, template_id: template, otp_expiry: String(MINUTES), otp_length: "6" })}`,
              { method: "POST", headers: { authkey: msg }, signal: AbortSignal.timeout(9000) }
            )
          )
  };
}

/* ---------- notifications: keys are made once and kept in the database ---------- */
function notifications(db, env) {
  let ready = null;
  const keys = () =>
    (ready ||= (async () => {
      const own =
        trim(env.VAPID_PUBLIC_KEY) && trim(env.VAPID_PRIVATE_KEY)
          ? { publicKey: trim(env.VAPID_PUBLIC_KEY), privateKey: trim(env.VAPID_PRIVATE_KEY) }
          : null;
      if (own) return own;
      const row =
        (await db.get("settings", "push")) ||
        (await db.addOnce("settings", { id: "push", data: webpush.generateVAPIDKeys() })) ||
        (await db.get("settings", "push"));
      return row.data;
    })().catch(e => {
      ready = null;
      throw e;
    }));
  return {
    pushKey: async () => (await keys()).publicKey,
    async push(sub, msg) {
      const k = await keys();
      try {
        await webpush.sendNotification(sub, JSON.stringify(msg), {
          vapidDetails: {
            subject: trim(env.SMTP_USER)
              ? `mailto:${trim(env.SMTP_USER)}`
              : `https://${siteHost(env) || "agamani.in"}`,
            publicKey: k.publicKey,
            privateKey: k.privateKey
          },
          TTL: msg.ring ? 180 : 3600,
          urgency: msg.ring ? "high" : "normal",
          timeout: 5000
        });
        return "sent";
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) return "gone";
        console.error("push", e.statusCode || e.message);
        return "failed";
      }
    }
  };
}

/* ---------- photos: Vercel Blob when it is connected; otherwise the caller keeps them in the database ---------- */
function photos(env) {
  const connected = !!(env.BLOB_READ_WRITE_TOKEN || env.BLOB_STORE_ID),
    folder = kind => `agamani/${kind}/`;
  return {
    async drop(urls) {
      if (connected && urls.length) await (await import("@vercel/blob")).del(urls);
    },
    /** Clears photos of these kinds taken before a time, a page at a time. */
    async clear(kinds, before) {
      if (!connected) return;
      const { list, del } = await import("@vercel/blob");
      for (const kind of kinds)
        for (let cursor, more = true; more;) {
          const page = await list({ prefix: folder(kind), cursor }),
            old = page.blobs.filter(b => b.uploadedAt.getTime() < before).map(b => b.url);
          if (old.length) await del(old);
          cursor = page.cursor;
          more = page.hasMore;
        }
    },
    async save({ type, base64, kind }) {
      if (!connected) return "";
      const { put } = await import("@vercel/blob");
      const blob = await put(`${folder(kind)}${type.split("/")[1]}`, Buffer.from(base64, "base64"), {
        access: "public",
        contentType: type,
        addRandomSuffix: true,
        cacheControlMaxAge: 31536000
      });
      return blob.url;
    }
  };
}

/* ---------- maps: OpenStreetMap names and places ---------- */
// Typing goes to Photon, which is made for search-as-you-type and matches half-typed words.
// Nominatim's rules don't allow typing searches, so it only names the spot under a dropped pin.
const KEEP_FINDS = 6 * 3600e3,
  MOST_FINDS = 500;
function geo(env) {
  const headers = {
      "User-Agent": `Agamani/1.0 (https://${siteHost(env) || "agamani.in"})`,
      "Accept-Language": "en"
    },
    base = trim(env.GEOCODER_URL) || "https://nominatim.openstreetmap.org",
    typing = trim(env.PLACE_SEARCH_URL) || "https://photon.komoot.io";
  const get = async (url, ms = 7000) => {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(ms) });
    if (!r.ok) throw new Error(`map search ${r.status}`);
    return r.json();
  };
  const short = (a = {}, name = "") => {
    const road = [a.house_number, a.road || a.pedestrian].filter(Boolean).join(" "),
      near = a.neighbourhood || a.suburb || a.hamlet || a.village || a.quarter || "",
      town = a.town || a.city || a.municipality || a.county || "";
    return {
      label: name || road || near || town,
      area: [...new Set([name && road, near, town].filter(Boolean))].join(", ")
    };
  };
  /** One Photon place as a row: its name, the area around it, the rest of the address, and the spot. */
  const row = ({ properties: p = {}, geometry }) => {
    const [lng, lat] = geometry?.coordinates || [],
      road = [p.housenumber, p.street].filter(Boolean).join(" "),
      near = p.locality || p.district || "",
      town = p.city || p.county || "",
      label = p.name || road || near || town,
      join = (...parts) => [...new Set(parts.filter(x => x && x !== label))].join(", ");
    return {
      label,
      area: join(p.name && road, near, town),
      full: join(p.name && road, near, town, p.state, p.postcode),
      lat: Number(lat),
      lng: Number(lng)
    };
  };
  const places = j =>
    (j.features || [])
      .filter(f => f.properties?.countrycode === "IN" && !["state", "country"].includes(f.properties.type))
      .map(row)
      .filter(x => x.label && Number.isFinite(x.lat) && Number.isFinite(x.lng));
  /** Places around the city first; anywhere in India only when nothing nearby matches. */
  const search = async (q, city) => {
    const box = [city.lng - 0.3, city.lat - 0.3, city.lng + 0.3, city.lat + 0.3].map(n => n.toFixed(4)),
      path = `${typing}/api/?q=${encodeURIComponent(q)}&lat=${city.lat}&lon=${city.lng}&zoom=12&location_bias_scale=0.1&limit=10&lang=en`;
    let list = places(await get(`${path}&bbox=${box.join(",")}`, 4000));
    if (!list.length) list = places(await get(path, 4000));
    const seen = new Set();
    return list
      .filter(x => {
        const k = `${x.label}|${x.area}`.toLowerCase();
        return !seen.has(k) && seen.add(k);
      })
      .slice(0, 8);
  };
  // Answers kept for a few hours, so letters typed again (or by the next person) come back at once.
  const finds = new Map();
  let lastAsked = 0;
  return {
    find(q, city) {
      const key = `${city.lat},${city.lng}|${q.trim().toLowerCase().replace(/\s+/g, " ")}`,
        had = finds.get(key);
      if (had && Date.now() - had.at < KEEP_FINDS) return had.list;
      lastAsked = Date.now();
      const now = { at: lastAsked, list: search(q, city) };
      finds.set(key, now);
      now.list.catch(() => finds.get(key) === now && finds.delete(key));
      if (finds.size > MOST_FINDS) finds.delete(finds.keys().next().value);
      return now.list;
    },
    /** Opens the line to the search service when someone starts typing, so their first letters come back fast. */
    async warm(city) {
      if (Date.now() - lastAsked < 30e3) return;
      lastAsked = Date.now();
      await get(`${typing}/api/?q=${encodeURIComponent(city.name || "India")}&limit=1&lang=en`, 3000).catch(
        () => {}
      );
    },
    async name({ lat, lng }) {
      const x = await get(
        `${base}/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}`
      );
      return { ...short(x.address, x.name), full: x.display_name || "" };
    }
  };
}

export const nodeIo = (db, env = process.env) => ({
  mail: mail(env),
  sms: sms(env),
  google: google(env),
  photos: photos(env),
  geo: geo(env),
  rzp: razorpay(env),
  ...notifications(db, env)
});
export const nodeEnv = (env = process.env) => ({
  adminPassword: trim(env.ADMIN_PASSWORD),
  showCodes: env.OTP_TEST_MODE === "1",
  site: siteHost(env),
  demo: false
});
