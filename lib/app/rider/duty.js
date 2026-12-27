import { MIN, Refuse, dayStart, sum, toInt } from "../../core/util.js";
import { newId } from "../../core/crypto.js";
import { audit, need, tell, wantSpot } from "../base.js";
import { LIVE_NOW, tripView, withPeople } from "../orders.js";
import { dutyPhoto, riderStanding, startGrace } from "../papers.js";
import { backFromSilence, openOrders, takeOrder, tick } from "../tick.js";
import { ride } from "./access.js";
import { withStanding } from "./account.js";
import { trip } from "./trip.js";
// Starting and ending work, and the offers in between.

/** Going on duty is where the papers and the day's photo are enforced. */
async function setOnline(c) {
  const on = !!c.body.on;
  await backFromSilence(c);
  let r = c.rider;
  if (r.status !== "live")
    throw new Refuse(
      r.status === "applied"
        ? "You can start once your application is approved."
        : "This account is on hold. Contact support.",
      409
    );
  if (on && !r.online) {
    r = await startGrace(c, r, await riderStanding(c, r));
    const { stop } = await riderStanding(c, r);
    if (stop) throw new Refuse(stop.text, 409, stop.code);
  }
  if (!on && (await c.db.count("orders", { did: r.id, status: LIVE_NOW })))
    throw new Refuse("Finish your delivery before going off duty.", 409);
  const spot = on ? wantSpot(c.body) : {};
  if (!on) await c.db.set("asks", { did: r.id, state: "sent" }, { state: "expired" });
  c.rider = await c.db.set("riders", r.id, {
    online: on,
    seen: c.now,
    ...(on && !r.online ? { idle: c.now } : {}),
    data: { ...r.data, break: 0, ...(on && !r.online ? { onAt: c.now } : {}) },
    ...spot
  });
  return { rider: await withStanding(c, c.rider) };
}
/** A break: no new offers, while whatever is being carried is finished as usual. */
async function setBreak(c) {
  const mins = toInt(c.body.minutes, 0, 0, 60);
  if (mins) await c.db.set("asks", { did: c.rider.id, state: "sent" }, { state: "expired" });
  c.rider = await c.db.set("riders", c.rider.id, {
    idle: c.now,
    data: { ...c.rider.data, break: mins ? c.now + mins * MIN : 0 }
  });
  return { rider: await withStanding(c, c.rider) };
}
async function ping(c) {
  const spot = wantSpot(c.body),
    blurry = Number(c.body.acc) > 400;
  await backFromSilence(c);
  await c.db.set("riders", c.rider.id, { seen: c.now, ...(blurry ? {} : spot) });
  return { ok: true };
}
async function live(c) {
  await backFromSilence(c);
  if (c.rider.online)
    c.rider = await c.db.set("riders", c.rider.id, {
      seen: c.now,
      ...(c.rider.data.break && c.rider.data.break <= c.now
        ? { idle: c.now, data: { ...c.rider.data, break: 0 } } // the break is over
        : {})
    });
  await tick(c);
  const r = c.rider,
    start = dayStart(c.now);
  const [trips, asks, today, open] = await Promise.all([
    c.db.all("orders", { did: r.id, status: LIVE_NOW }, { order: "accepted_at" }),
    c.db.all("asks", { did: r.id, state: "sent", expires: { gt: c.now } }),
    c.db.all("ledger", { party: "rider", who: r.id, created: { gte: start } }),
    r.online && !r.data.break ? openOrders(c, r) : []
  ]);
  const people = await withPeople(c, trips, { messages: true }),
    offered = asks.length ? await withPeople(c, await c.db.all("orders", { id: asks.map(a => a.oid) })) : [];
  return {
    now: c.now,
    online: r.online,
    break: r.data.break || 0,
    onAt: r.online ? r.data.onAt || 0 : 0,
    cash: r.cash,
    trips: people.map(x => tripView(c, x.o, x)),
    asks: asks
      .map(a => ({ a, x: offered.find(x => x.o.id === a.oid) }))
      .filter(y => y.x && !y.x.o.did)
      .map(({ a, x }) => ({
        id: a.id,
        pay: a.pay,
        away: a.away,
        expires: a.expires,
        ...jobView(c, x.o, x.rest)
      })),
    open: open
      .filter(({ o }) => !asks.some(a => a.oid === o.id))
      .map(({ o, shop, away }) => ({
        away,
        pay: tripView(c, o, { rest: shop }).pay_est,
        ...jobView(c, o, shop)
      })),
    today: {
      trips: today.filter(l => l.kind === "trip").length,
      earned: sum(today, l => l.amount),
      tips: sum(
        today.filter(l => l.kind === "tip"),
        l => l.amount
      )
    }
  };
}
/** What a rider sees before accepting: where from, roughly where to, how far, how paid. No customer details yet. */
const jobView = (c, o, shop) => ({
  oid: o.id,
  code: o.code,
  rest: {
    name: o.data.rest.name,
    address: shop?.data?.address || o.data.rest.area,
    lat: shop?.lat,
    lng: shop?.lng
  },
  to: { area: o.data.addr.area, lat: Math.round(o.lat * 400) / 400, lng: Math.round(o.lng * 400) / 400 },
  km: o.data.road,
  count: sum(o.data.lines, l => l.qty),
  cash: o.pay === "cod" ? o.total : 0,
  tip: o.data.bill.tip,
  readyBy: o.accepted_at + o.prep_min * MIN,
  sample: o.sample
});
async function takeAsk(c) {
  const a = need(await c.db.get("asks", c.params.id), "That offer");
  if (a.did !== c.rider.id) throw new Refuse("That offer wasn't found.", 404);
  if (a.state !== "sent" || a.expires < c.now - 3000)
    throw new Refuse(
      a.state === "gone" ? "Another rider has taken this order." : "This offer has ended.",
      409,
      "taken"
    );
  return trip(c, await takeOrder(c, c.rider.id, a.oid));
}
async function skipAsk(c) {
  await c.db.set("asks", { id: c.params.id, did: c.rider.id, state: "sent" }, { state: "declined" });
  c.after(() => tick(c));
  return { ok: true };
}
async function takeOpen(c) {
  if (!c.rider.online) throw new Refuse("Go on duty first.", 409);
  if (!(await openOrders(c, c.rider)).some(x => x.o.id === c.params.id))
    throw new Refuse("This order isn't available any more.", 409, "taken");
  return trip(c, await takeOrder(c, c.rider.id, c.params.id));
}

async function sos(c) {
  const r = c.rider,
    spot = r.lat == null ? "location unknown" : `https://maps.google.com/?q=${r.lat},${r.lng}`;
  const live = await c.db.one("orders", { did: r.id, status: LIVE_NOW });
  await c.db.add("tickets", {
    id: newId(),
    kind: "rider",
    who: r.id,
    oid: live?.id || null,
    topic: "SOS",
    status: "open",
    created: c.now,
    updated: c.now,
    data: {
      name: r.name,
      code: live?.code || "",
      talk: [{ by: "them", text: `Emergency. ${r.name}, ${r.phone}. ${spot}`, at: c.now }]
    }
  });
  await tell(c, "admin", "admin", {
    title: `SOS from ${r.name}`,
    body: `${r.phone}. ${spot}`,
    ring: true,
    tag: "sos",
    url: `/admin/riders/${r.id}`
  });
  await audit(c, "rider SOS", r.id, { spot });
  return { ok: true, call: "112", support: c.s.brand.supportPhone };
}

export const dutyRoutes = {
  "GET /ride/live": ride(live),
  "POST /ride/online": ride(setOnline),
  "POST /ride/break": ride(setBreak),
  "POST /ride/duty-photo": ride(async c => {
    await dutyPhoto(c, c.rider);
    return { rider: await withStanding(c, c.rider) };
  }),
  "POST /ride/spot": ride(ping),
  "POST /ride/asks/:id/take": ride(takeAsk),
  "POST /ride/asks/:id/skip": ride(skipAsk),
  "POST /ride/orders/:id/take": ride(takeOpen),
  "POST /ride/sos": ride(sos)
};
