import { km } from "../../../lib/core/util.js";
// Testing the rider app from far away. While Agamani is in preview and the phone is far from town, what the rider
// really does is replayed in town: every metre they actually travel moves them along the road to the kitchen, and then
// to the customer, so the customer's map shows a real ride. Riders in town are never changed, and once Agamani is
// live, nobody is.

/** How far from town a phone has to be for its rides to be replayed there. */
export const awayKm = city => Math.max(50, 3 * (city?.radiusKm || 15));
/** How far from town this phone is when its rides are replayed in town, otherwise 0. */
export function awayFrom(boot, raw) {
  if (!boot?.preview || !boot.city || !raw || !Number.isFinite(raw.lat)) return 0;
  const d = km(raw, boot.city);
  return d > awayKm(boot.city) ? d : 0;
}
const point = ([lng, lat]) => ({ lat, lng });
/** The spot d km along a road ([[lng, lat], ...]), or its end. */
export function along(road, d) {
  for (let i = 1; i < road.length; i++) {
    const a = point(road[i - 1]),
      b = point(road[i]),
      seg = km(a, b);
    if (d <= seg) {
      const t = seg ? d / seg : 1;
      return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
    }
    d -= seg;
  }
  return point(road[road.length - 1]);
}
/** This part of the trip: riding to the kitchen, waiting there, riding to the customer, or at their door. */
export function legOf(trip, at) {
  if (!trip?.rest || !trip.to) return { key: "idle", from: at, to: null };
  const shop = { lat: trip.rest.lat, lng: trip.rest.lng },
    door = { lat: trip.to.lat, lng: trip.to.lng };
  if (trip.stage === "to_shop") return { key: `${trip.id}:shop`, from: at, to: shop };
  if (trip.stage === "at_shop") return { key: `${trip.id}:at-shop`, from: shop, to: shop };
  if (trip.stage === "at_door") return { key: `${trip.id}:at-door`, from: door, to: door };
  return { key: `${trip.id}:door`, from: shop, to: door };
}
const STEP = 0.02, // GPS wanders a few metres while standing still: smaller moves don't count as travel
  JUMP = 2, // a jump this big between two fixes is a GPS glitch, not travel
  ROUGH = 100; // fixes vaguer than this many metres aren't used to measure travel

/**
 * Takes one real fix and returns the spot in town to show and send.
 * s is the replay so far, started as { at: a spot in town }. leg comes from legOf(). s.road, when set, is the road
 * for this leg; until then the leg is a straight line.
 */
export function replay(s, raw, leg) {
  if (leg.key !== s.key) Object.assign(s, { key: leg.key, from: leg.from || s.at, gone: 0, road: null });
  if (raw && (raw.acc == null || raw.acc <= ROUGH)) {
    const step = s.last ? km(s.last, raw) : 0;
    if (!s.last || step >= JUMP) s.last = { lat: raw.lat, lng: raw.lng };
    else if (step >= STEP) {
      s.gone += step;
      s.last = { lat: raw.lat, lng: raw.lng };
    }
  }
  if (!leg.to) return s.at;
  const road = s.road || [
    [s.from.lng, s.from.lat],
    [leg.to.lng, leg.to.lat]
  ];
  s.at = along(road, s.gone);
  return s.at;
}
