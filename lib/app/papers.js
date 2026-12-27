import { DAY, Refuse, clean, dayStart, fullDay, ist } from "../core/util.js";
import { newId } from "../core/crypto.js";
import {
  PAPERS,
  SHOP_PAPERS,
  current,
  dutyStop,
  endOf,
  okLicence,
  okPlate,
  paperState,
  poseFor,
  standing
} from "../core/papers.js";
import { dropPhotos, limit, need, tell, whoIs } from "./base.js";
import { keepPublic, readPhoto } from "./pictures.js";
// Papers people send to be checked. Their pictures live in the vault: never public, never kept by a browser,
// and shown only to the person who sent them and to the team members who check them.

const KINDS = { rider: PAPERS, resto: SHOP_PAPERS };
const TABLE = { rider: "riders", resto: "restaurants" };

/* ---------- pictures ---------- */
async function owner(c, party) {
  const me = party === "resto" ? await whoIs(c, "resto") : await whoIs(c, "rider");
  if (!me) throw new Refuse("Please sign in first.", 401, "sign_in");
  if (me.as && !["owner", "manager"].includes(me.as.job))
    throw new Refuse("Ask the owner to send this.", 403, "not_allowed");
  return me;
}
/** A picture for a paper that is still being filled in. Ones that are never sent are cleared after a day. */
async function keepPicture(c) {
  const party = c.body.as === "resto" ? "resto" : "rider",
    me = await owner(c, party);
  await limit(c, `vault:${me.id}`, 60, DAY, "Too many photos today. Try again tomorrow.");
  const photo = readPhoto(c.body.data),
    id = newId(24);
  await c.db.add("vault", {
    id,
    party,
    who: me.id,
    kind: "loose",
    type: photo.type,
    body: photo.base64,
    created: c.now
  });
  return { id };
}
const AREA = { rider: "riders", resto: "shops" };
async function showPicture(c) {
  const row = need(await c.db.get("vault", c.params.id), "That picture"),
    admin = await whoIs(c, "admin");
  const mayCheck = admin?.areas.includes(AREA[row.party]),
    mine = !mayCheck && (await whoIs(c, row.party))?.id === row.who;
  if (!mayCheck && !mine) throw new Refuse("That picture wasn't found.", 404, "not_found");
  return { data: `data:${row.type};base64,${row.body}` };
}

/* ---------- papers ---------- */
export const paperView = (r, party, now) => {
  const kind = KINDS[party][r.kind];
  return {
    id: r.id,
    kind: r.kind,
    title: kind?.title || r.kind,
    state: paperState(r, now),
    number: r.number,
    type: r.data.type || "",
    expires: r.expires,
    note: r.note,
    at: r.created,
    checked: r.checked,
    by: r.by,
    inPerson: !!r.data.inPerson,
    files: Object.entries(r.data.files || {}).map(([side, id]) => ({
      id,
      side,
      name: kind?.sides.find(([k]) => k === side)?.[1] || side
    }))
  };
};
export const papersOf = (c, party, who) =>
  c.db.all("papers", { party, who, kind: { not: "duty" } }, { order: "created desc", limit: 60 });

/** Checks what was typed beside the pictures. Returns the number and date to keep. */
function readFields(c, party, kind, b) {
  const rule = KINDS[party][kind];
  let number = clean(b.number, 30).toUpperCase();
  if (rule.short) {
    number = number.replace(/[^A-Z0-9]/g, "").slice(-4); // never more than the last four, whatever was typed
    if (number.length < 4) throw new Refuse("Enter the last four characters of the number.");
  } else if (rule.number && number.length < 6) throw new Refuse(`Enter the ${rule.number.toLowerCase()}.`);
  if (kind === "licence" && !okLicence(number))
    throw new Refuse(
      "That licence number doesn't look right. It starts with two letters, like WB33 2020 0012345."
    );
  if (kind === "rc" && !okPlate(number))
    throw new Refuse("That vehicle number doesn't look right. It looks like WB 33 A 1234.");
  if (kind === "fssai") {
    number = number.replace(/\D/g, "");
    if (number.length !== 14) throw new Refuse("Enter the 14-digit FSSAI number.");
  }
  let expires = 0;
  if (rule.expires) {
    expires = endOf(b.expires);
    if (!expires) throw new Refuse(`Enter the date it is valid until.`);
    if (expires < c.now)
      throw new Refuse(`This ${rule.title.toLowerCase()} has run out. Send the new one.`, 409);
    if (expires > c.now + 45 * 366 * DAY) throw new Refuse("Check the year in that date.");
  }
  const type = rule.kinds ? rule.kinds.find(k => k === b.type) : "";
  if (rule.kinds && !type) throw new Refuse("Choose which paper this is.");
  return { number, expires, type: type || "" };
}
/** Sends one paper to be checked. It replaces an earlier one that was still waiting or was sent back. */
export async function sendPaper(c, party, me) {
  const kind = String(c.body.kind || ""),
    rule = KINDS[party][kind];
  if (!rule) throw new Refuse("Unknown paper.");
  const fields = readFields(c, party, kind, c.body),
    files = {};
  for (const [side, name] of rule.sides) {
    const id = String(c.body.files?.[side] || ""),
      row = id && (await c.db.get("vault", id));
    if (!row || row.party !== party || row.who !== me.id || row.kind !== "loose")
      throw new Refuse(`Add a photo: ${name.toLowerCase()}.`, 400, "need_photo");
    files[side] = id;
  }
  const before = (await papersOf(c, party, me.id)).filter(r => r.kind === kind && r.state !== "old");
  const row = await c.db.tx(async t => {
    for (const r of before)
      if (r.state !== "ok") {
        await t.set("papers", r.id, { state: "old", data: { ...r.data, files: {} } });
        await dropPictures(t, r);
      }
    await t.set("vault", { id: Object.values(files) }, { kind });
    return t.add("papers", {
      id: newId(),
      party,
      who: me.id,
      kind,
      state: "checking",
      number: fields.number,
      expires: fields.expires,
      created: c.now,
      data: { files, ...(fields.type ? { type: fields.type } : {}) }
    });
  });
  await tell(c, "admin", "admin", {
    title: party === "rider" ? "A rider's paper to check" : "A restaurant's paper to check",
    body: `${me.name}: ${rule.title}`,
    url: party === "rider" ? `/admin/riders/${me.id}` : `/admin/restaurants/${me.id}`,
    tag: `papers-${me.id}`
  });
  return row;
}
const dropPictures = async (t, r) => {
  const ids = Object.values(r.data.files || {});
  if (ids.length) await t.del("vault", { id: ids });
};
/** The answer from whoever checked it. Approving one retires the paper it replaces. */
export async function answerPaper(c, id, { state, note, by }) {
  const row = need(await c.db.get("papers", id), "That paper");
  if (!["ok", "fix"].includes(state)) throw new Refuse("Unknown answer.");
  if (row.state === "old") throw new Refuse("A newer one has been sent. Check that instead.", 409, "changed");
  if (state === "fix" && clean(note, 160).length < 4)
    throw new Refuse("Say what is wrong, so they can fix it.");
  if (state === "ok" && row.expires && row.expires < c.now)
    throw new Refuse("This paper has already run out.", 409, "expired");
  const rule = KINDS[row.party][row.kind];
  await c.db.tx(async t => {
    await t.set("papers", id, { state, note: state === "fix" ? clean(note, 160) : "", by, checked: c.now });
    if (state !== "ok") return;
    for (const r of await t.all("papers", { party: row.party, who: row.who, kind: row.kind }))
      if (r.id !== id && r.state !== "old") {
        await t.set("papers", r.id, { state: "old", data: { ...r.data, files: {} } });
        await dropPictures(t, r);
      }
  });
  if (state === "ok" && row.party === "rider" && row.kind === "face") await showFace(c, row);
  if (row.kind !== "duty")
    await tell(c, row.party, row.who, {
      title: state === "ok" ? `${rule.title} approved` : `${rule.title}: please send it again`,
      body: state === "ok" ? "" : clean(note, 160),
      ring: state === "fix"
    });
  return { ...row, state };
}
/** A rider's checked photo becomes the one customers see, so whoever comes to the door can be compared with it. */
async function showFace(c, row) {
  const pic = await c.db.get("vault", String(row.data.files?.face || "")),
    rider = pic && (await c.db.get("riders", row.who));
  if (!rider) return;
  const url = await keepPublic(c, { type: pic.type, base64: pic.body }, "photo", rider.id);
  await c.db.set("riders", rider.id, { data: { ...rider.data, photo: url } });
  await dropPhotos(c, [rider.data.photo]);
}
/** Papers someone on the team has held in their own hands. No picture is kept, but it is written down who did it. */
export async function seenInPerson(c, party, who, kinds, by) {
  const have = current(await papersOf(c, party, who), c.now);
  for (const kind of kinds)
    if (KINDS[party][kind] && have[kind]?.state !== "ok")
      await c.db.add("papers", {
        id: newId(),
        party,
        who,
        kind,
        state: "ok",
        by,
        created: c.now,
        checked: c.now,
        data: { files: {}, inPerson: true }
      });
}
/** Says, two weeks before and again three days before, that a paper is about to run out. Runs once a day. */
export async function warnPapers(c) {
  const rows = await c.db.all(
    "papers",
    { state: "ok", expires: { gt: c.now, lt: c.now + 14 * DAY } },
    { order: "expires", limit: 200 }
  );
  for (const r of rows) {
    const rule = KINDS[r.party]?.[r.kind],
      turn = r.expires - c.now < 3 * DAY ? 2 : 1;
    if (!rule || r.data.warned >= turn) continue;
    await c.db.set("papers", r.id, { data: { ...r.data, warned: turn } });
    const renewal = { party: r.party, who: r.who, kind: r.kind, state: "checking" };
    if (await c.db.count("papers", renewal)) continue; // the new one is already here
    await tell(c, r.party, r.who, {
      title: `${rule.title}: runs out on ${fullDay(r.expires)}`,
      body: "Send a photo of the new one before then, so your work doesn't stop.",
      url: r.party === "rider" ? "/rider/account" : "/restaurant/shop",
      tag: `paper-${r.kind}`
    });
  }
}
/** Everything that was ever sent goes when an account does. */
export async function forgetPapers(c, party, who) {
  await c.db.del("papers", { party, who });
  await c.db.del("vault", { party, who });
}

/* ---------- riders: where they stand, and the photo before a day's work ---------- */
export const seenToday = (c, id) =>
  c.db.one(
    "papers",
    { party: "rider", who: id, kind: "duty", created: { gte: dayStart(c.now) } },
    { order: "created desc" }
  );
export async function riderStanding(c, rider) {
  const papers = await papersOf(c, "rider", rider.id),
    stand = standing({ rider, papers, settings: c.s, now: c.now }),
    today = await seenToday(c, rider.id);
  return {
    ...stand,
    papers,
    stop: dutyStop({ rider, stand, settings: c.s, now: c.now, seenToday: !!today && today.state !== "fix" })
  };
}
export async function dutyPhoto(c, rider) {
  await limit(c, `duty:${rider.id}`, 12, DAY);
  const photo = readPhoto(c.body.data),
    file = newId(24);
  await c.db.add("vault", {
    id: file,
    party: "rider",
    who: rider.id,
    kind: "duty",
    type: photo.type,
    body: photo.base64,
    created: c.now
  });
  await c.db.add("papers", {
    id: newId(),
    party: "rider",
    who: rider.id,
    kind: "duty",
    state: "checking",
    created: c.now,
    data: { files: { face: file }, pose: poseFor(rider.id, c.now), day: ist(c.now).date }
  });
  return { ok: true };
}
/** Approved riders whose papers were never asked for get a few days, counted from the first time they come back. */
export async function startGrace(c, rider, stand) {
  if (rider.status !== "live" || stand.passed || rider.data.graceTill !== undefined) return rider;
  const never = !stand.papers.length;
  return c.db.set("riders", rider.id, {
    data: { ...rider.data, graceTill: never ? c.now + c.s.verify.grace * DAY : 0 }
  });
}
/** Whether a rider's papers have all been checked is kept on the rider, for the badge customers see. */
export async function markChecked(c, party, id) {
  if (party !== "rider") return;
  const rider = await c.db.get(TABLE[party], id);
  if (!rider) return;
  const stand = await riderStanding(c, rider),
    on = c.s.verify.papers && stand.steps.every(x => !x.paper || x.state === "ok");
  if (!!rider.data.checkedAt !== on)
    await c.db.set("riders", id, { data: { ...rider.data, checkedAt: on ? c.now : 0 } });
}

export const paperRoutes = { "POST /vault": keepPicture, "GET /vault/:id": showPicture };
