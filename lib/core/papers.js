import { DAY, fromIstDate, fullDay, ist } from "./util.js";
// What someone has to prove before Agamani trusts them with food and money, and what stops a rider from going on duty.
// Pure rules: no database and no network, so the server, the apps and the tests all agree.

/**
 * sides: the pictures one paper needs. number: what to copy from it. expires: whether it runs out.
 * A private company may keep only the last four digits of an Aadhaar number, so a full one is never asked for or stored.
 */
export const PAPERS = {
  face: {
    title: "Your photo",
    text: "Taken now, without a helmet or mask. Customers see it when you carry their order",
    sides: [["face", "Your face"]],
    camera: "user"
  },
  id: {
    title: "Identity proof",
    text: "Shows that you are who you say you are",
    kinds: ["Voter ID", "Passport", "PAN card", "Masked Aadhaar"],
    sides: [
      ["front", "Front"],
      ["back", "Back"]
    ],
    number: "Last four characters of the number",
    short: true
  },
  licence: {
    title: "Driving licence",
    text: "For the kind of vehicle you ride",
    sides: [
      ["front", "Front"],
      ["back", "Back"]
    ],
    number: "Licence number",
    expires: "Valid until"
  },
  rc: {
    title: "Registration certificate (RC)",
    text: "The number has to match your number plate",
    sides: [["front", "RC card or paper"]],
    number: "Vehicle number"
  },
  insurance: {
    title: "Vehicle insurance",
    text: "The current policy, third party or full",
    sides: [["front", "First page of the policy"]],
    expires: "Valid until"
  }
};
/** What a restaurant can send. Its FSSAI number is always needed; a picture of the certificate lets it be checked. */
export const SHOP_PAPERS = {
  fssai: {
    title: "FSSAI certificate",
    text: "The licence or registration for this kitchen",
    sides: [["front", "The certificate"]],
    number: "FSSAI number",
    expires: "Valid until"
  },
  bank: {
    title: "Bank proof",
    text: "A cancelled cheque or the first page of the passbook",
    sides: [["front", "Cheque or passbook"]]
  },
  gst: { title: "GST certificate", text: "Only if you are registered", sides: [["front", "The certificate"]] }
};

export const MOTOR = ["Scooter", "Motorcycle"];
export const needsLicence = vehicle => MOTOR.includes(vehicle);
/** Everyone shows a face and an identity. Motor vehicles add a licence, the RC and insurance. */
export const papersFor = vehicle =>
  needsLicence(vehicle) ? ["face", "id", "licence", "rc", "insurance"] : ["face", "id"];

export const WHY_AGAIN = [
  "The photo is blurry",
  "A corner is cut off",
  "It has expired",
  "The name doesn't match",
  "This is a different paper",
  "The number can't be read"
];
const SOON = 15 * DAY;
/** Where one paper stands: missing, checking, fix, expired or ok. */
export function paperState(row, now) {
  if (!row) return "missing";
  if (row.state === "ok" && row.expires && row.expires < now) return "expired";
  return row.state;
}

/* ---------- the safety test ---------- */
export const SAFETY = [
  {
    ask: "Your phone rings with a new order while you are riding. What do you do?",
    options: ["Read it quickly at low speed", "Stop at the side, then look", "Answer it with one hand"],
    right: 1
  },
  {
    ask: "When do you wear your helmet?",
    options: ["On every ride, strap closed", "Only on the highway", "Only when it rains"],
    right: 0
  },
  {
    ask: "The customer wants the food but won't tell you the delivery PIN. What do you do?",
    options: [
      "Hand it over and guess the PIN",
      "Ask them to open the app and read it, or call support",
      "Leave the food outside"
    ],
    right: 1
  },
  {
    ask: "The bag's seal is broken before you collect it. What do you do?",
    options: ["Carry on, it isn't your fault", "Tape it yourself", "Ask the restaurant to pack it again"],
    right: 2
  },
  {
    ask: "You feel unsafe or have an accident. What comes first?",
    options: [
      "Get to a safe place and call 112, then press SOS",
      "Finish the delivery",
      "Message the customer"
    ],
    right: 0
  }
];
export const passedSafety = answers =>
  Array.isArray(answers) &&
  answers.length === SAFETY.length &&
  SAFETY.every((q, i) => Number(answers[i]) === q.right);

/* ---------- where a rider stands ---------- */
export const ageOn = (born, now) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(born || "")) return 0;
  const [y, m, d] = born.split("-").map(Number),
    [ny, nm, nd] = ist(now).date.split("-").map(Number);
  return ny - y - (nm < m || (nm === m && nd < d) ? 1 : 0);
};
/**
 * The paper that counts for each kind. rows are newest first. While a renewal is being checked, or was sent back,
 * the approved one before it still counts until it runs out.
 */
export function current(rows, now) {
  const out = {};
  for (const kind of new Set(rows.map(r => r.kind))) {
    const mine = rows.filter(r => r.kind === kind && r.state !== "old"),
      last = mine[0],
      good = mine.find(r => paperState(r, now) === "ok");
    if (last) out[kind] = good && good !== last ? { ...good, renewal: last } : last;
  }
  return out;
}
/**
 * Everything a rider has to finish, in order, with where each step stands.
 * sent: nothing is left for the rider to do. passed: everything has been checked and is in date.
 */
export function standing({ rider, papers, settings: s, now }) {
  const d = rider.data || {},
    have = current(papers, now),
    steps = [];
  if (s.verify.papers)
    for (const kind of papersFor(d.vehicle)) {
      const row = have[kind],
        state = paperState(row, now);
      steps.push({
        kind,
        title: PAPERS[kind].title,
        state,
        note: state === "fix" ? row.note : row?.renewal?.state === "fix" ? row.renewal.note : "",
        renewing: row?.renewal?.state === "checking",
        expires: row?.expires || 0,
        soon: state === "ok" && !row.renewal && !!row.expires && row.expires - now < SOON,
        paper: true
      });
    }
  const about = !!d.born && ageOn(d.born, now) >= 18 && !!d.contact && !!d.contactName && !!d.home;
  steps.push({ kind: "about", title: "Your details", state: about ? "ok" : "missing" });
  if (s.verify.safety)
    steps.push({ kind: "safety", title: "Safety test", state: d.safety ? "ok" : "missing" });
  steps.push({
    kind: "pay",
    title: "Where you get paid",
    state: d.upi || d.bank ? "ok" : "missing",
    later: true
  });
  const must = steps.filter(x => !x.later),
    todo = x => ["missing", "fix", "expired"].includes(x.state);
  return {
    steps,
    left: must.filter(todo).length,
    sent: !must.some(todo),
    passed: must.every(x => x.state === "ok"),
    checking: must.filter(x => x.state === "checking").length
  };
}
/**
 * What keeps an approved rider from going on duty right now, or null.
 * Riders approved before papers were asked for get some days to send them; a paper that has run out stops them at once.
 */
export function dutyStop({ rider, stand, settings: s, now, seenToday }) {
  const old = stand.steps.find(x => x.state === "expired");
  if (old)
    return {
      code: "need_papers",
      text: `Your ${old.title.toLowerCase()} ran out on ${fullDay(old.expires)}. Send the new one to go on duty.`
    };
  const grace = rider.data?.graceTill || 0;
  if (!stand.passed && now > grace)
    return {
      code: "need_papers",
      text: stand.sent
        ? "We're still checking your papers. You can start as soon as they're approved."
        : "Finish your papers under Account to go on duty."
    };
  if (s.verify.selfie && !seenToday)
    return { code: "need_selfie", text: "Take today's photo to start your day." };
  return null;
}

/* ---------- the photo before a day's work ---------- */
const POSES = [
  "Hold up two fingers",
  "Give a thumbs up",
  "Show your open palm",
  "Touch your chin",
  "Hold up four fingers",
  "Point to your helmet"
];
/** A different pose each day for each rider, so yesterday's photo can't be used again. */
export function poseFor(id, now) {
  let n = 0;
  for (const c of id + ist(now).date) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return POSES[n % POSES.length];
}

/** A date typed as YYYY-MM-DD, as the last moment of that day in India. 0 when it isn't a date. */
export const endOf = text => (/^\d{4}-\d{2}-\d{2}$/.test(text || "") ? fromIstDate(text) + DAY - 1 : 0);
export const okLicence = v => /^[A-Z]{2}[ -]?\d{2}[A-Z0-9 /-]{7,16}$/.test(v);
export const okPlate = v =>
  /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$|^\d{2}BH\d{4}[A-Z]{1,2}$/.test(v.replace(/[ -]/g, ""));
export const okIfsc = v => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v);
