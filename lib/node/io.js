import nodemailer from "nodemailer";
import * as webpush from "web-push";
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
        html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:440px;margin:0 auto;padding:28px;color:#0b1330"><p style="font-size:24px;font-weight:700;margin:0 0 20px">Agamani</p><p style="font-size:15px;margin:0 0 12px">Your sign-in code</p><div style="font-size:34px;font-weight:700;letter-spacing:8px;background:#eef2f9;border-radius:12px;padding:16px;text-align:center">${code}</div><p style="font-size:13px;color:#55607a">It works for ${MINUTES} minutes. If you didn't ask for it, you can ignore this email.</p></div>`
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
function geo(env) {
  const headers = {
      "User-Agent": `Agamani/1.0 (https://${siteHost(env) || "agamani.in"})`,
      "Accept-Language": "en"
    },
    base = trim(env.GEOCODER_URL) || "https://nominatim.openstreetmap.org";
  const get = async path => {
    const r = await fetch(base + path, { headers, signal: AbortSignal.timeout(7000) });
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
  return {
    async find(q, city) {
      const box = `&viewbox=${city.lng - 0.3},${city.lat + 0.3},${city.lng + 0.3},${city.lat - 0.3}`,
        path = `/search?format=jsonv2&addressdetails=1&limit=8&countrycodes=in&q=${encodeURIComponent(q)}${box}`;
      let list = await get(`${path}&bounded=1`);
      if (!list.length) list = await get(path);
      return list
        .map(x => ({
          ...short(x.address, x.name),
          full: x.display_name || "",
          lat: Number(x.lat),
          lng: Number(x.lon)
        }))
        .filter(x => Number.isFinite(x.lat));
    },
    async name({ lat, lng }) {
      const x = await get(
        `/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}`
      );
      return { ...short(x.address, x.name), full: x.display_name || "" };
    }
  };
}

export const nodeIo = (db, env = process.env) => ({
  mail: mail(env),
  sms: sms(env),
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
