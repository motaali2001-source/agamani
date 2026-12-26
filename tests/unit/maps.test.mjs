import { test } from "node:test";
import assert from "node:assert/strict";
import { nodeIo } from "../../lib/node/io.js";

const city = { name: "Panskura", lat: 22.3967, lng: 87.7447 };
const place = (name, props = {}, at = [87.74, 22.39]) => ({
  geometry: { coordinates: at },
  properties: { countrycode: "IN", type: "house", name, ...props }
});
/** Answers each search with the next list, and notes what was asked. */
function fakeSearch(...answers) {
  const asked = [],
    real = globalThis.fetch;
  globalThis.fetch = async url => {
    asked.push(new URL(url));
    const next = answers.length > 1 ? answers.shift() : answers[0];
    if (next instanceof Error) throw next;
    return new Response(JSON.stringify({ features: next }), {
      headers: { "Content-Type": "application/json" }
    });
  };
  return { asked, done: () => (globalThis.fetch = real) };
}

test("typed searches come back as places near the city, with their area", async t => {
  const s = fakeSearch([
    place("Panskura Central Bus Stand", {
      street: "Radhamani-Panskura Road",
      city: "Panskura",
      state: "West Bengal",
      postcode: "721139"
    }),
    place("West Bengal", { type: "state" }),
    place("Across the border", { countrycode: "BD" }),
    place("Panskura", { type: "city", county: "Panskura", state: "West Bengal" })
  ]);
  t.after(s.done);
  const found = await nodeIo(null, {}).geo.find("panskura sta", city);
  assert.deepEqual(
    found.map(p => [p.label, p.area, p.full]),
    [
      [
        "Panskura Central Bus Stand",
        "Radhamani-Panskura Road, Panskura",
        "Radhamani-Panskura Road, Panskura, West Bengal, 721139"
      ],
      ["Panskura", "", "West Bengal"]
    ]
  );
  assert.equal(s.asked[0].host, "photon.komoot.io");
  assert.equal(s.asked[0].searchParams.get("q"), "panskura sta");
  assert.ok(s.asked[0].searchParams.get("bbox"), "nearby first");
});

test("anywhere in India only when nothing near the city matches", async t => {
  const s = fakeSearch([], [place("Kolkata", { type: "city" }, [88.36, 22.57])]);
  t.after(s.done);
  const found = await nodeIo(null, {}).geo.find("kolkata", city);
  assert.deepEqual(
    found.map(p => p.label),
    ["Kolkata"]
  );
  assert.equal(s.asked.length, 2);
  assert.equal(s.asked[1].searchParams.get("bbox"), null);
});

test("the same letters typed again are answered without asking again", async t => {
  const s = fakeSearch([place("Mecheda Station")]);
  t.after(s.done);
  const geo = nodeIo(null, {}).geo;
  await geo.find("mecheda", city);
  await geo.find("  Mecheda ", city);
  assert.equal(s.asked.length, 1);
  await geo.warm(city);
  assert.equal(s.asked.length, 1, "no need to get ready right after a search");
});

test("a search that fails is asked again next time", async t => {
  const s = fakeSearch(new Error("down"), [place("Tamluk Hospital")]);
  t.after(s.done);
  const geo = nodeIo(null, {}).geo;
  await assert.rejects(geo.find("tamluk", city));
  assert.deepEqual(
    (await geo.find("tamluk", city)).map(p => p.label),
    ["Tamluk Hospital"]
  );
});
