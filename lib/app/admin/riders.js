import { DAY, Refuse, clean, dayStart, inr, sum, toInt } from "../../core/util.js";
import { hashPass, newId, newPassword } from "../../core/crypto.js";
import { PAPERS, ageOn, papersFor } from "../../core/papers.js";
import { audit, need, readUpi, tell, wantName, wantPhone } from "../base.js";
import { LIVE_NOW, withPeople } from "../orders.js";
import { answerPaper, markChecked, paperView, riderStanding, seenInPerson } from "../papers.js";
import { VEHICLES } from "../rider/account.js";
import { admin, historyOf } from "./access.js";
import { liveRow } from "./overview.js";
import { newPass } from "./people.js";
// Riders: checking who they are, approving them, and looking after the ones at work.

const riderRow = r => ({
  id: r.id,
  name: r.name,
  phone: r.phone || "",
  email: r.email || "",
  status: r.status,
  online: r.online,
  seen: r.seen,
  cash: r.cash,
  trips: r.trips,
  rating: r.votes ? Math.round((r.stars / r.votes) * 10) / 10 : 0,
  votes: r.votes,
  vehicle: r.data.vehicle || "",
  plate: r.data.plate || "",
  licence: r.data.licence || "",
  upi: r.data.upi || "",
  bank: r.data.bank || null,
  payAt: r.data.payAt || 0,
  contact: r.data.contact || "",
  contactName: r.data.contactName || "",
  home: r.data.home || "",
  born: r.data.born || "",
  photo: r.data.photo || "",
  note: r.data.reviewNote || "",
  checked: !!r.data.checkedAt,
  created: r.created,
  lat: r.lat,
  lng: r.lng
});
async function riders(c) {
  const [rows, papers] = await Promise.all([
      c.db.all("riders", { status: { not: "left" } }, { order: "created desc", limit: 500 }),
      c.db.all("papers", { party: "rider", kind: { not: "duty" } }, { order: "created desc", limit: 5000 })
    ]),
    of = new Map();
  for (const p of papers) if (p.state === "checking") of.set(p.who, (of.get(p.who) || 0) + 1);
  return {
    riders: rows
      .map(r => ({ ...riderRow(r), papers: of.get(r.id) || 0 }))
      .sort(
        (a, b) =>
          !!b.papers - !!a.papers ||
          (b.status === "applied") - (a.status === "applied") ||
          b.online - a.online ||
          b.created - a.created
      )
  };
}
/** One rider's whole page: papers with their pictures, photos before each day's work, trips, money and history. */
async function riderPage(c) {
  const r = need(await c.db.get("riders", c.params.id), "That rider"),
    from = dayStart(c.now) - 29 * DAY;
  const [stand, duty, recent, month, skipped, due, log] = await Promise.all([
    riderStanding(c, r),
    c.db.all("papers", { party: "rider", who: r.id, kind: "duty" }, { order: "created desc", limit: 14 }),
    c.db.all("orders", { did: r.id }, { order: "created desc", limit: 15 }),
    c.db.all("ledger", { party: "rider", who: r.id, created: { gte: from } }, { limit: 5000 }),
    c.db.count("asks", { did: r.id, state: ["declined", "expired"], created: { gt: c.now - 7 * DAY } }),
    c.db.sum("ledger", "amount", { party: "rider", who: r.id, batch: null }),
    historyOf(c, r.id)
  ]);
  const { papers, stop, ...rest } = stand;
  return {
    rider: riderRow(r),
    age: ageOn(r.data.born, c.now),
    stand: { ...rest, stop: r.status === "live" ? stop : null, graceTill: r.data.graceTill || 0 },
    safetyAt: r.data.safety || 0,
    papers: papers.map(p => paperView(p, "rider", c.now)),
    duty: duty.map(p => ({
      id: p.id,
      at: p.created,
      pose: p.data.pose || "",
      state: p.state,
      note: p.note,
      file: p.data.files?.face || ""
    })),
    orders: (await withPeople(c, recent)).map(x => liveRow(c, x)),
    live: recent.filter(o => LIVE_NOW.includes(o.status)).length,
    month: {
      trips: month.filter(l => l.kind === "trip").length,
      earned: sum(month, l => l.amount),
      tips: sum(
        month.filter(l => l.kind === "tip"),
        l => l.amount
      )
    },
    skipped,
    due,
    history: log
  };
}
/** Riders whose papers are waiting, oldest first, so nobody is forgotten. */
async function queue(c) {
  const papers = await c.db.all(
      "papers",
      { party: "rider", state: "checking", kind: { not: "duty" } },
      { order: "created", limit: 300 }
    ),
    ids = [...new Set(papers.map(p => p.who))],
    rows = ids.length ? await c.db.all("riders", { id: ids }) : [];
  return {
    rows: ids
      .map(id => rows.find(r => r.id === id))
      .filter(Boolean)
      .map(r => {
        const mine = papers.filter(p => p.who === r.id);
        return {
          ...riderRow(r),
          waiting: mine.map(p => PAPERS[p.kind]?.title || p.kind),
          since: mine[0].created
        };
      })
  };
}
async function addRider(c) {
  const b = c.body,
    name = wantName(b.name, "the rider's name"),
    phone = wantPhone(b.phone),
    vehicle = VEHICLES.includes(b.vehicle) ? b.vehicle : "Motorcycle",
    pass = newPassword();
  if (await c.db.one("riders", { phone }))
    throw new Refuse("That number already has a rider account.", 409, "taken");
  const seen = !!b.checked; // their papers were looked at in person
  const r = await c.db.add("riders", {
    id: newId(),
    name,
    phone,
    pass: await hashPass(pass),
    status: seen ? "live" : "applied",
    created: c.now,
    data: {
      vehicle,
      plate: clean(b.plate, 14).toUpperCase(),
      licence: clean(b.licence, 20).toUpperCase(),
      ...(seen ? { checkedAt: c.now, graceTill: c.now + 7 * DAY } : {}) // a week to fill in the rest themselves
    }
  });
  if (seen) await seenInPerson(c, "rider", r.id, papersFor(vehicle), c.admin.name);
  await audit(c, "rider added", r.id, { name, checked: seen });
  return { rider: riderRow(r), password: pass };
}
async function saveRider(c) {
  const r = need(await c.db.get("riders", c.params.id), "That rider"),
    b = c.body,
    patch = { data: { ...r.data } };
  if (b.status !== undefined) {
    if (!["applied", "live", "blocked"].includes(b.status)) throw new Refuse("Unknown status.");
    if (b.status === "live" && r.status === "applied") {
      const stand = await riderStanding(c, r),
        open = stand.steps.filter(x => !x.later && x.state !== "ok");
      if (open.length)
        throw new Refuse(
          `Not everything is checked yet: ${open.map(x => x.title.toLowerCase()).join(", ")}.`,
          409,
          "not_ready"
        );
    }
    patch.status = b.status;
    if (b.status === "live" && r.status !== "live")
      await tell(c, "rider", r.id, {
        title: "You're approved",
        body: "Go on duty to start delivering.",
        ring: true
      });
    if (b.status === "blocked") {
      patch.online = false;
      await c.db.del("sessions", { kind: "rider", who: r.id });
    }
  }
  if (b.note !== undefined) {
    patch.data.reviewNote = clean(b.note, 300);
    if (patch.data.reviewNote && patch.data.reviewNote !== r.data.reviewNote)
      await tell(c, "rider", r.id, { title: "A note from Agamani", body: patch.data.reviewNote });
  }
  if (b.name !== undefined) patch.name = wantName(b.name, "the rider's name");
  if (b.phone !== undefined) patch.phone = wantPhone(b.phone);
  if (b.upi !== undefined) patch.data.upi = readUpi(b.upi);
  if (b.vehicle !== undefined && VEHICLES.includes(b.vehicle)) patch.data.vehicle = b.vehicle;
  if (b.plate !== undefined) patch.data.plate = clean(b.plate, 14).toUpperCase();
  if (b.grace !== undefined) patch.data.graceTill = c.now + toInt(b.grace, 0, 0, 30) * DAY;
  if (b.offDuty) {
    if (await c.db.count("orders", { did: r.id, status: LIVE_NOW }))
      throw new Refuse("They're carrying an order. Move it to another rider first.", 409);
    patch.online = false;
    await tell(c, "rider", r.id, {
      title: "You've been taken off duty",
      body: "Call support if you have a question."
    });
  }
  await c.db.set("riders", r.id, patch);
  await audit(c, "rider changed", r.id, { ...b });
  await markChecked(c, "rider", r.id);
  return riderPage(c);
}
/** state "ok" approves, "fix" sends it back with a reason, "seen" says it was checked in person without a picture. */
async function answer(c) {
  const { state, note } = c.body,
    row = need(await c.db.get("papers", c.params.id), "That paper");
  if (row.party !== "rider") throw new Refuse("That paper wasn't found.", 404, "not_found");
  await answerPaper(c, row.id, { state, note, by: c.admin.name });
  await audit(c, `paper ${state === "ok" ? "approved" : "sent back"}: ${row.kind}`, row.who, { note });
  if (row.kind === "duty" && state === "fix") {
    // The person in the photo isn't the rider: nobody rides on this account until it's sorted out.
    await c.db.set("riders", row.who, { online: false, status: "blocked" });
    await c.db.del("sessions", { kind: "rider", who: row.who });
  }
  await markChecked(c, "rider", row.who);
  c.params = { id: row.who };
  return riderPage(c);
}
async function inPerson(c) {
  const r = need(await c.db.get("riders", c.params.id), "That rider"),
    kinds = papersFor(r.data.vehicle).filter(k => (c.body.kinds || []).includes(k));
  if (!kinds.length) throw new Refuse("Choose what you have seen.");
  await seenInPerson(c, "rider", r.id, kinds, c.admin.name);
  await audit(c, `papers seen in person: ${kinds.join(", ")}`, r.id);
  await markChecked(c, "rider", r.id);
  return riderPage(c);
}
/** Records cash the rider handed over. */
async function takeCash(c) {
  const amount = toInt(c.body.amount),
    id = c.params.id;
  if (amount < 100) throw new Refuse("Enter the amount received.");
  const r = await c.db.tx(async t => {
    const row = await t.inc("riders", id, { cash: -amount }, { cash: { gte: amount } });
    if (!row) throw new Refuse("That's more than this rider is holding.", 409);
    await t.add("ledger", {
      id: newId(16),
      party: "cash",
      who: id,
      kind: "deposit",
      amount: -amount,
      created: c.now,
      data: { note: clean(c.body.note, 100) }
    });
    return row;
  });
  await tell(c, "rider", id, {
    title: `${inr(amount)} deposit received`,
    body: `You're now holding ${inr(r.cash)}.`
  });
  await audit(c, "cash received from rider", id, { amount });
  return { rider: riderRow(r) };
}

export const riderRoutes = {
  "GET /admin/riders": admin("riders", riders),
  "POST /admin/riders": admin("riders", addRider),
  "GET /admin/riders-waiting": admin("riders", queue),
  "GET /admin/riders/:id": admin("riders", riderPage),
  "POST /admin/riders/:id": admin("riders", saveRider),
  "POST /admin/riders/:id/password": admin("riders", newPass("riders", "rider")),
  "POST /admin/riders/:id/cash": admin("money", takeCash),
  "POST /admin/riders/:id/seen": admin("riders", inPerson),
  "POST /admin/rider-papers/:id": admin("riders", answer)
};
