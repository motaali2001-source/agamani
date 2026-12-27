import { MIN, km } from "../../../lib/core/util.js";
import { takeOrder } from "../../../lib/app/tick.js";
import { sha256 } from "../../../lib/core/crypto.js";
import { madeAt, restState } from "../../../lib/core/hours.js";
import { COOKIE, loadSettings } from "../../../lib/app/base.js";
import { DEMO_TOKENS, ROBOT_CUSTOMER, ROBOT_RIDERS } from "./people.js";
// In the demo, whoever isn't being played by a person is played by a robot. They tap the same buttons people do.
// Everything runs much faster than real life so an order can be followed from start to finish in about two minutes.

const PACE = { accept: 7e3, cook: 20e3, find: 4e3, toShop: 20e3, toDoor: 36e3, door: 10e3 };
const roads = new Map();
/** Streets to follow, so the scooter doesn't fly over houses. A straight line if the route can't be fetched. */
function road(from, to) {
  const key = [from.lat, from.lng, to.lat, to.lng].map(n => n.toFixed(3)).join();
  if (!roads.has(key))
    roads.set(
      key,
      fetch(
        `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`,
        { signal: AbortSignal.timeout(4000) }
      )
        .then(r => r.json())
        .then(j => j.routes[0].geometry.coordinates.map(([lng, lat]) => ({ lat, lng })))
        .catch(() => [from, to])
    );
  return roads.get(key);
}
function along(path, part) {
  const legs = path.slice(1).map((p, i) => km(path[i], p)),
    all = legs.reduce((a, b) => a + b, 0) || 1;
  let left = Math.min(1, Math.max(0, part)) * all;
  for (let i = 0; i < legs.length; i++) {
    if (left <= legs[i]) {
      const t = legs[i] ? left / legs[i] : 1;
      return {
        lat: path[i].lat + (path[i + 1].lat - path[i].lat) * t,
        lng: path[i].lng + (path[i + 1].lng - path[i].lng) * t
      };
    }
    left -= legs[i];
  }
  return path.at(-1);
}

export function robots({ run, request }) {
  const trips = new Map();
  let mine = { lat: 22.3992, lng: 87.7435 };
  let on = localStorage.getItem("ag-robots") !== "off",
    busy = false;
  const tokens = Object.fromEntries(ROBOT_RIDERS.map(id => [id, `demo-robot-${id}`])),
    as = id => ({ kind: "rider", token: tokens[id] });
  const human = who => Date.now() - Number(localStorage.getItem(`ag-hands-${who}`) || 0) < 45e3;

  async function step(db) {
    const now = Date.now(),
      live = await db.all(
        "orders",
        { status: ["placed", "preparing", "ready", "picked_up"], sample: true },
        { order: "created" }
      ),
      me = await db.get("riders", "d_me");
    for (const o of live) {
      const kitchen = !human("resto");
      if (kitchen && o.status === "placed" && now - o.placed_at > PACE.accept)
        await kitchenDo(db, o, "accept", { prep: 8 });
      else if (kitchen && o.status === "preparing" && now - o.accepted_at > PACE.cook)
        await kitchenDo(db, o, "ready");
      if (
        !o.did &&
        ["preparing", "ready"].includes(o.status) &&
        now - o.accepted_at > PACE.find &&
        !(me.online && now - me.seen < MIN)
      )
        await findRobot(db, o);
      else if (ROBOT_RIDERS.includes(o.did)) await drive(db, o, now);
    }
  }
  async function kitchenDo(db, o, act, body) {
    const token = `demo-kitchen-${o.rid}`,
      id = await sha256(token);
    if (!(await db.get("sessions", id)))
      await db.add("sessions", {
        id,
        kind: "resto",
        who: o.rid,
        created: Date.now(),
        expires: Date.now() + 1e12,
        label: "robot"
      });
    await request("POST", `/shop/orders/${o.id}/${act}`, body, { kind: "resto", token });
  }
  async function findRobot(db, o) {
    const now = Date.now(),
      shop = await db.get("restaurants", o.rid),
      busyIds = (
        await db.all("orders", { did: ROBOT_RIDERS, status: ["preparing", "ready", "picked_up"] })
      ).map(x => x.did);
    const r = (await db.all("riders", { id: ROBOT_RIDERS }))
      .filter(x => !busyIds.includes(x.id))
      .sort((a, b) => km(a, shop) - km(b, shop))[0];
    if (!r) return;
    const id = await sha256(tokens[r.id]);
    if (!(await db.get("sessions", id)))
      await db.add("sessions", {
        id,
        kind: "rider",
        who: r.id,
        created: now,
        expires: now + 1e12,
        label: "robot"
      });
    const from =
      km(r, shop) < 0.35 ? { lat: shop.lat + 0.006, lng: shop.lng - 0.005 } : { lat: r.lat, lng: r.lng };
    await db.set("riders", r.id, { ...from, seen: now });
    const c = { db, now, io: {}, s: await loadSettings(db, now), after: () => {} };
    await takeOrder(c, r.id, o.id, { byAdmin: true }).catch(() => {});
  }
  async function drive(db, o, now) {
    let t = trips.get(o.id);
    const shop = await db.get("restaurants", o.rid),
      door = { lat: o.lat, lng: o.lng },
      me = await db.get("riders", o.did);
    if (!t || t.stage !== o.stage)
      trips.set(o.id, (t = { stage: o.stage, at: now, from: { lat: me.lat, lng: me.lng } }));
    const spot = p => db.set("riders", o.did, { lat: p.lat, lng: p.lng, seen: now });
    if (o.stage === "to_shop") {
      const part = (now - t.at) / PACE.toShop;
      await spot(along(await road(t.from, shop), part));
      if (part >= 1) await request("POST", `/ride/orders/${o.id}/at-shop`, { sure: true }, as(o.did));
    } else if (o.stage === "at_shop") {
      await spot(shop);
      if (o.status === "ready" && now - t.at > 3000)
        await request("POST", `/ride/orders/${o.id}/pick`, { code: o.data.pickup }, as(o.did));
    } else if (o.stage === "to_door") {
      const part = (now - t.at) / PACE.toDoor;
      await spot(along(await road(shop, door), part));
      if (part >= 1) await request("POST", `/ride/orders/${o.id}/at-door`, { sure: true }, as(o.did));
    } else if (o.stage === "at_door") {
      await spot(door);
      if (now - t.at > PACE.door)
        await request(
          "POST",
          `/ride/orders/${o.id}/deliver`,
          { pin: o.data.pin, cash: true, photo: "/food/steel-thali.webp" },
          as(o.did)
        );
    }
  }
  /** A practice customer orders. mine: from the kitchen the restaurant app is showing; otherwise from any that is open. */
  async function sendOrder(mine) {
    return run(async db => {
      const rid = mine ? (await db.get("sessions", await sha256(DEMO_TOKENS[COOKIE.resto])))?.who : "";
      const shops = await db.all("restaurants", { status: "live", sample: true }),
        open = shops.filter(s => restState(s, Date.now()).open),
        any = open.length ? open : shops,
        shop = shops.find(s => s.id === rid) || any[Math.floor(Math.random() * any.length)],
        menu = (await db.all("items", { rid: shop.id, active: true })).filter(
          i => !(i.data.groups || []).some(g => g.min) && madeAt(i, Date.now())
        ),
        lines = menu
          .sort(() => Math.random() - 0.5)
          .slice(0, 2)
          .map(i => ({ id: i.id, qty: 1 + Math.floor(Math.random() * 2) })),
        who = { kind: "user", token: ROBOT_CUSTOMER.token };
      const cart = {
          rid: shop.id,
          lines,
          spot: { lat: 22.4021, lng: 87.7441 },
          address: "a_robot",
          pay: "cod",
          key: `robot-${Date.now()}`
        },
        q = await request("POST", "/quote", cart, who);
      const r = await request("POST", "/orders", { ...cart, expect: q.data.bill?.total }, who);
      if (r.status !== 200) throw new Error(r.data.error);
      window.dispatchEvent(new Event("agamani:poke"));
      return r.data;
    });
  }
  /** Plays the rider's phone: rolls towards wherever they should go next, and orders something when there's nothing to do. */
  function driveMe(goal, onSpot) {
    let at = { ...mine },
      path = null,
      key = "",
      began = 0,
      quiet = Date.now();
    const timer = setInterval(async () => {
      if (document.hidden) return;
      const to = goal(),
        now = Date.now();
      if (!to) {
        if (on && now - quiet > 9000) {
          quiet = now + 30e3;
          sendOrder().catch(() => {});
        }
        return void onSpot(at);
      }
      quiet = now;
      const next = `${to.lat},${to.lng}`;
      if (next !== key) {
        key = next;
        began = now;
        path = await road(at, { lat: to.lat, lng: to.lng });
      }
      at = along(path, (now - began) / 16e3);
      mine = at;
      onSpot(at);
    }, 1500);
    return () => clearInterval(timer);
  }
  setInterval(async () => {
    if (!on || busy || document.hidden) return;
    busy = true;
    try {
      await run(step);
    } catch (e) {
      console.warn("robot", e);
    }
    busy = false;
  }, 1500);
  return {
    sendOrder,
    driveMe,
    mySpot: () => mine,
    isOn: () => on,
    set: v => {
      on = v;
      localStorage.setItem("ag-robots", v ? "on" : "off");
    }
  };
}
