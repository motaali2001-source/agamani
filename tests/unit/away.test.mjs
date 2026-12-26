import { test } from "node:test";
import assert from "node:assert/strict";
import { km } from "../../lib/core/util.js";
import { along, awayFrom, legOf, replay } from "../../web/src/rider/away.js";

const city = { name: "Panskura", lat: 22.3967, lng: 87.7447, radiusKm: 15 },
  boot = { preview: true, city },
  mumbai = { lat: 19.0915, lng: 72.8408, acc: 12 },
  shop = { lat: 22.3825, lng: 87.7329 },
  door = { lat: 22.4009, lng: 87.7386 },
  trip = stage => ({
    id: "o1",
    stage,
    rest: { ...shop, name: "Roshni Dhaba" },
    to: { ...door, name: "Rina" }
  });
/** A fix `metres` north of a spot. */
const north = (p, metres) => ({ ...p, lat: p.lat + metres / 111195 });

test("only a phone far from town, while still in preview, is replayed", () => {
  assert.ok(awayFrom(boot, mumbai) > 1500);
  assert.equal(awayFrom(boot, { ...shop, acc: 10 }), 0, "a rider in town is left alone");
  assert.equal(awayFrom({ ...boot, preview: false }, mumbai), 0, "nothing is replayed once Agamani is live");
  assert.equal(awayFrom(boot, null), 0);
});

test("a spot along a road is measured along the road", () => {
  const road = [
    [87.74, 22.39],
    [87.74, 22.4],
    [87.75, 22.4]
  ];
  const first = km({ lat: 22.39, lng: 87.74 }, { lat: 22.4, lng: 87.74 });
  assert.deepEqual(along(road, 0), { lat: 22.39, lng: 87.74 });
  assert.ok(Math.abs(along(road, first / 2).lat - 22.395) < 1e-9);
  assert.deepEqual(along(road, first), { lat: 22.4, lng: 87.74 });
  assert.deepEqual(along(road, 99), { lat: 22.4, lng: 87.75 }, "past the end it stays at the end");
});

test("the parts of a trip: to the kitchen, at it, to the door, at the door", () => {
  const here = { lat: 22.39, lng: 87.74 };
  assert.equal(legOf(null, here).to, null);
  assert.deepEqual(legOf(trip("to_shop"), here), { key: "o1:shop", from: here, to: shop });
  assert.deepEqual(legOf(trip("at_shop"), here), { key: "o1:at-shop", from: shop, to: shop });
  assert.deepEqual(legOf(trip("to_door"), here), { key: "o1:door", from: shop, to: door });
  assert.deepEqual(legOf(trip("at_door"), here), { key: "o1:at-door", from: door, to: door });
});

test("real travel far away moves the rider the same distance along the road in town", () => {
  const s = { at: { lat: city.lat, lng: city.lng } },
    leg = legOf(trip("to_door"), s.at);
  assert.deepEqual(replay(s, mumbai, leg), shop, "the ride to the door starts at the kitchen");
  let p = mumbai;
  for (let i = 0; i < 10; i++) replay(s, (p = north(p, 50)), leg); // 500 m walked in Mumbai
  const total = km(shop, door);
  assert.ok(Math.abs(km(shop, s.at) - 0.5) < 0.01, "500 m along the way");
  assert.ok(km(s.at, door) < total, "and closer to the customer");
  for (let i = 0; i < 200; i++) replay(s, (p = north(p, 50)), leg);
  assert.deepEqual(s.at, door, "a long enough ride arrives, and stays");
});

test("standing still, GPS wobble, glitches and vague fixes don't move the rider", () => {
  const s = { at: { lat: city.lat, lng: city.lng } },
    leg = legOf(trip("to_door"), s.at);
  replay(s, mumbai, leg);
  replay(s, north(mumbai, 8), leg); // wobble
  replay(s, north(mumbai, 4), leg);
  assert.deepEqual(s.at, shop);
  replay(s, north(mumbai, 5000), leg); // a 5 km jump in one fix is a glitch
  assert.deepEqual(s.at, shop);
  replay(s, { ...north(mumbai, 5300), acc: 900 }, leg); // too vague to measure with
  assert.deepEqual(s.at, shop);
  replay(s, north(mumbai, 5100), leg); // 100 m on from the last good fix
  assert.ok(Math.abs(km(shop, s.at) - 0.1) < 0.005);
});

test("each new step starts its own part, and a road replaces the straight line", () => {
  const s = { at: { lat: city.lat, lng: city.lng } };
  replay(s, mumbai, legOf(trip("to_shop"), s.at));
  replay(s, north(mumbai, 300), legOf(trip("to_shop"), s.at));
  assert.ok(km(s.at, shop) < km(city, shop), "heading to the kitchen");
  assert.deepEqual(replay(s, north(mumbai, 300), legOf(trip("at_shop"), s.at)), shop, "at the kitchen");
  const leg = legOf(trip("to_door"), s.at);
  replay(s, north(mumbai, 300), leg);
  s.road = [
    [shop.lng, shop.lat],
    [shop.lng, door.lat],
    [door.lng, door.lat]
  ];
  replay(s, north(mumbai, 500), leg);
  assert.ok(Math.abs(s.at.lng - shop.lng) < 1e-9, "200 m up the first stretch of the road");
  assert.deepEqual(replay(s, north(mumbai, 500), legOf(trip("at_door"), s.at)), door, "at the door");
});
