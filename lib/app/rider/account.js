import { DAY, HOUR, Refuse, clean, ist } from "../../core/util.js";
import { checkPass, hashPass, newId } from "../../core/crypto.js";
import { PAPERS, SAFETY, ageOn, needsLicence, okPlate, papersFor, passedSafety } from "../../core/papers.js";
import {
  audit,
  closeSession,
  dropPhotos,
  freeEmail,
  hideBank,
  limit,
  openSession,
  readBank,
  readUpi,
  tell,
  wantName,
  wantPassword,
  wantPhone
} from "../base.js";
import { newsFor } from "../news.js";
import { LIVE_NOW } from "../orders.js";
import { forgetPapers, paperView, riderStanding, sendPaper, startGrace } from "../papers.js";
import { poseFor } from "../../core/papers.js";
import { ride } from "./access.js";
// Joining, proving who you are, and the rider's own details.

export const VEHICLES = ["Bicycle", "Electric scooter", "Scooter", "Motorcycle"];
export const riderView = (c, r, stand = null) => ({
  id: r.id,
  name: r.name,
  phone: r.phone || "",
  email: r.email || "",
  status: r.status,
  online: r.online,
  break: !!r.data.break,
  cash: r.cash,
  cashLimit: c.s.rider.cashLimit,
  trips: r.trips,
  rating: r.votes ? Math.round((r.stars / r.votes) * 10) / 10 : 0,
  votes: r.votes,
  since: r.created,
  vehicle: r.data.vehicle || "",
  plate: r.data.plate || "",
  licence: r.data.licence || "",
  upi: r.data.upi || "",
  bank: hideBank(r.data.bank) || null,
  photo: r.data.photo || "",
  born: r.data.born || "",
  home: r.data.home || "",
  contact: r.data.contact || "",
  contactName: r.data.contactName || "",
  note: r.data.reviewNote || "",
  checked: !!r.data.checkedAt,
  ...(stand
    ? {
        steps: stand.steps,
        left: stand.left,
        sent: stand.sent,
        passed: stand.passed,
        stop: stand.stop,
        graceTill: !stand.passed && r.data.graceTill > c.now ? r.data.graceTill : 0
      }
    : {})
});
export const withStanding = async (c, r) => riderView(c, r, await riderStanding(c, r));

/** The details a rider types. Only what was sent is returned. */
function profile(c, b, now = {}) {
  const out = {};
  if (b.vehicle !== undefined) {
    if (!VEHICLES.includes(b.vehicle)) throw new Refuse("Choose your vehicle.");
    out.vehicle = b.vehicle;
  }
  if (b.plate !== undefined) {
    out.plate = clean(b.plate, 14).toUpperCase();
    if (out.plate && !okPlate(out.plate))
      throw new Refuse("That number plate doesn't look right. It looks like WB 33 A 1234.", 400, "bad_plate");
  }
  if (b.contact !== undefined) out.contact = b.contact ? wantPhone(b.contact) : "";
  if (b.contactName !== undefined)
    out.contactName = b.contactName ? wantName(b.contactName, "their name") : "";
  if (b.home !== undefined) out.home = clean(b.home, 200);
  if (b.born !== undefined) {
    const age = ageOn(b.born, c.now);
    if (age < 18) throw new Refuse("Riders have to be 18 or older.", 400, "too_young");
    if (age > 75) throw new Refuse("Check the year you were born.");
    out.born = b.born;
  }
  if (b.upi !== undefined) out.upi = readUpi(b.upi);
  if (b.bank !== undefined) out.bank = readBank(b.bank);
  if (out.contact && out.contact === now.phone)
    throw new Refuse("Give someone else's number, so we can reach them if you need help.");
  return out;
}

async function apply(c) {
  const b = c.body;
  await limit(c, `ride-apply:${c.ip}`, 6, DAY);
  const name = wantName(b.name),
    phone = wantPhone(b.phone),
    pass = wantPassword(b.password),
    data = profile(c, { vehicle: b.vehicle, plate: b.plate }, { phone });
  if (!b.agree) throw new Refuse("Agree to the checks first.", 400, "no_agree");
  if (needsLicence(data.vehicle) && !data.plate)
    throw new Refuse("Add your number plate.", 400, "need_licence");
  if (await c.db.one("riders", { phone }))
    throw new Refuse("This number already has a rider account. Sign in instead.", 409, "taken");
  const row = await c.db.add("riders", {
    id: newId(),
    name,
    phone,
    email: b.email ? await freeEmail(c, "riders", b.email) : null,
    pass: await hashPass(pass),
    status: "applied",
    created: c.now,
    data: { ...data, agreed: c.now }
  });
  await openSession(c, "rider", row.id);
  await tell(c, "admin", "admin", {
    title: "New rider application",
    body: `${name}, ${data.vehicle}`,
    url: `/admin/riders/${row.id}`
  });
  return { ok: true };
}
async function boot(c) {
  const stand = await riderStanding(c, c.rider);
  c.rider = await startGrace(c, c.rider, stand);
  return {
    now: c.now,
    rider: await withStanding(c, c.rider),
    papers: stand.papers.filter(p => p.state !== "old").map(p => paperView(p, "rider", c.now)),
    kinds: PAPERS,
    safety: SAFETY.map(({ ask, options }) => ({ ask, options })), // the answers stay on the server
    pose: poseFor(c.rider.id, c.now),
    push: await c.io.pushKey(),
    news: await newsFor(c, "rider"),
    brand: c.s.brand,
    city: c.s.city,
    preview: c.s.preview,
    verify: c.s.verify,
    vehicles: VEHICLES,
    pay: c.s.rider,
    speed: c.s.speed
  };
}

/* ---------- proving who you are ---------- */
async function paper(c) {
  const r = c.rider,
    kind = String(c.body.kind);
  if (!papersFor(r.data.vehicle).includes(kind))
    throw new Refuse("That paper isn't needed for your vehicle.");
  const row = await sendPaper(c, "rider", r),
    add = kind === "rc" ? { plate: row.number } : kind === "licence" ? { licence: row.number } : null;
  if (add) c.rider = await c.db.set("riders", r.id, { data: { ...r.data, ...add } });
  return { paper: paperView(row, "rider", c.now), rider: await withStanding(c, c.rider) };
}
async function safety(c) {
  await limit(
    c,
    `safety:${c.rider.id}`,
    20,
    DAY,
    "Too many tries today. Read the safety page and try again tomorrow."
  );
  if (!passedSafety(c.body.answers))
    throw new Refuse("Not every answer was right. Read each question again and retry.", 400, "not_passed");
  c.rider = await c.db.set("riders", c.rider.id, { data: { ...c.rider.data, safety: c.now } });
  return { rider: await withStanding(c, c.rider) };
}

/* ---------- details ---------- */
async function saveProfile(c) {
  const b = c.body,
    r = c.rider,
    data = { ...r.data, ...profile(c, b, r) },
    patch = { data };
  if (b.name !== undefined && b.name !== r.name) {
    if (r.status === "live") throw new Refuse("Ask support to change the name on an approved account.", 409);
    patch.name = wantName(b.name);
  }
  if (b.email) patch.email = await freeEmail(c, "riders", b.email, r.id);
  const paid = x => x.upi || x.bank?.number || "";
  if (paid(data) !== paid(r.data)) {
    data.payAt = c.now;
    await audit(c, "rider payout account changed", r.id, {
      from: String(paid(r.data)).slice(-4),
      to: String(paid(data)).slice(-4)
    });
    await tell(c, "rider", r.id, {
      title: "Your payout account was changed",
      body: "If this wasn't you, call support now."
    });
  }
  if (data.vehicle !== r.data.vehicle && r.status === "live") {
    await audit(c, "rider changed vehicle", r.id, { from: r.data.vehicle, to: data.vehicle });
    data.checkedAt = 0;
    data.graceTill = 0; // a new vehicle's papers are checked before the next day's work
  }
  if (b.password !== undefined) {
    await limit(c, `newpass:${r.id}`, 8, HOUR);
    if (!(await checkPass(String(b.old || ""), r.pass)))
      throw new Refuse("The current password isn't right.", 400, "bad_login");
    patch.pass = await hashPass(wantPassword(b.password));
  }
  c.rider = await c.db.set("riders", r.id, patch);
  return { rider: await withStanding(c, c.rider) };
}
async function leave(c) {
  const r = c.rider;
  if (await c.db.count("orders", { did: r.id, status: LIVE_NOW }))
    throw new Refuse("Finish your delivery first.", 409);
  if (r.cash > 0)
    throw new Refuse("Deposit the cash you're holding first, then delete the account.", 409, "cash");
  await c.db.set("riders", r.id, {
    status: "left",
    online: false,
    name: "Former rider",
    phone: null,
    email: null,
    pass: "",
    lat: null,
    lng: null,
    data: {}
  });
  for (const table of ["sessions", "pushes", "tickets"]) await c.db.del(table, { kind: "rider", who: r.id });
  await forgetPapers(c, "rider", r.id);
  await dropPhotos(c, [r.data.photo]);
  await closeSession(c, "rider");
  await audit(c, "rider deleted their account", r.id, { day: ist(c.now).date });
  return { ok: true };
}
export const accountRoutes = {
  "POST /ride/apply": apply,
  "GET /ride/boot": ride(boot),
  "POST /ride/papers": ride(paper),
  "POST /ride/safety": ride(safety),
  "POST /ride/profile": ride(saveProfile),
  "DELETE /ride/me": ride(leave)
};
