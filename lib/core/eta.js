import { MIN, km, roadKm } from "./util.js";
export const travelMin = (road, speed = 18, slow = false) =>
  Math.max(2, Math.ceil((road / (speed * (slow ? 0.75 : 1))) * 60));
const HANDOVER = 4; // minutes lost at the counter and at the door

/** The promise shown before ordering: a five-minute range. */
export function promise({ prep, road, speed, slow }) {
  const mid = Math.max(8, prep) + travelMin(road, speed, slow) + HANDOVER,
    lo = Math.floor(mid / 5) * 5;
  return { lo, hi: lo + 5, mid, text: `${lo}–${lo + 5} min` };
}
export const prepOf = (rest, now) =>
  (rest.data?.prep || 20) + (rest.data?.busyUntil > now ? rest.data.busyExtra || 10 : 0);

/** Best current guess of the arrival time for a live order. rider: { lat, lng } or null. */
export function liveEta(o, rest, rider, s, now) {
  const slow = s.surge.on,
    door = { lat: o.lat, lng: o.lng },
    shop = { lat: rest.lat, lng: rest.lng };
  const leg = travelMin(roadKm(shop, door), s.speed, slow) * MIN;
  if (o.status === "delivered") return o.done_at;
  if (o.status === "cancelled") return 0;
  if (o.status === "scheduled") return o.sched_at;
  if (o.status === "picked_up") {
    if (o.stage === "at_door") return now + MIN;
    const left = rider
      ? travelMin(km(rider, door) * 1.3, s.speed, slow) * MIN
      : Math.max(2 * MIN, o.picked_at + leg - now);
    return now + left + MIN;
  }
  const cooked =
    o.status === "ready"
      ? now
      : o.status === "preparing"
        ? Math.max(now + MIN, o.accepted_at + o.prep_min * MIN)
        : now + prepOf(rest, now) * MIN;
  const reach =
    rider && o.stage !== "at_shop" ? now + travelMin(km(rider, shop) * 1.3, s.speed, slow) * MIN : now;
  const eta = Math.max(cooked, reach) + 2 * MIN + leg + 2 * MIN;
  return o.sched_at ? Math.max(eta, o.sched_at) : eta;
}
