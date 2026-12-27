import { useEffect, useRef, useState } from "react";
import { LocateFixed, Minus, Plus } from "lucide-react";
import { km } from "../../../lib/core/util.js";
import { calm } from "./hooks.js";
import { glLayer } from "./gl-layer.js";
import { POT, potShape } from "./mark.js";
// The map in every app. Leaflet draws it, with the pins and the road on top, the same way on any phone. The streets are
// OpenFreeMap's free "liberty" style, drawn by MapLibre GL inside Leaflet: the setup Panskura Bazaar uses. Phones that
// can't draw them, or streets that don't arrive in time, get OpenStreetMap's own map pictures in the same map instead.

const STREETS = "https://tiles.openfreemap.org/styles/liberty",
  TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  OSM =
    '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  FREE = `<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> Data from ${OSM}`,
  WAIT_FOR_STREETS = 8000;

let drawable = null;
/** Asked once: every check opens a drawing context, and a phone only allows a few. */
const canDraw = () =>
  (drawable ??= (() => {
    try {
      const c = document.createElement("canvas");
      return !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch {
      return false;
    }
  })());
const pick = (mod, test) => [mod?.default, mod, globalThis.maplibregl].find(x => x && test(x));
let engine = null;
/** Leaflet always, and MapLibre where it can draw. Fetched the first time a screen needs a map. */
const loadEngine = () =>
  (engine ||= Promise.all([import("leaflet"), import("leaflet/dist/leaflet.css")])
    .then(async ([leaflet]) => {
      const L = pick(leaflet, x => typeof x.map === "function");
      let streets = null;
      if (canDraw())
        try {
          const [gl] = await Promise.all([import("maplibre-gl"), import("maplibre-gl/dist/maplibre-gl.css")]);
          const maplibregl = pick(gl, x => typeof x.Map === "function");
          if (maplibregl) streets = glLayer(L, maplibregl);
        } catch (e) {
          console.warn("map", e);
        }
      return { L, streets };
    })
    .catch(e => {
      engine = null;
      throw e;
    }));
/** Starts fetching the map code before a screen needs it, so the map opens without a wait. */
export const warmMap = () => loadEngine().catch(() => null);
/** What the map area shows while the streets arrive. */
export const MapLoading = () => (
  <div className="map-loading" role="status">
    <span className="map-spin" aria-hidden />
    Loading map
  </div>
);

const ICON = {
  shop: '<path d="M3 9 5 4h14l2 5M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/>',
  home: '<path d="m3 11 9-8 9 8M5 9.5V20h5v-6h4v6h5V9.5"/>',
  rider:
    '<circle cx="5.5" cy="17.5" r="2.7"/><circle cx="18.5" cy="17.5" r="2.7"/><path d="M8.2 17.5h7.6c0-3.4 1-5.5 2.7-5.5L16.700 6H14M4 12h6l1.500 3.500M4 9.500h5"/>'
};
/** "pot" is the customer's own food on its way. Text goes in as text, never as HTML, so a name with code in it can't run. */
function pin({ kind, label }) {
  const el = document.createElement("div");
  el.className = `pin ${kind}`;
  el.innerHTML =
    kind === "pot"
      ? `<i><svg class="pot" viewBox="${POT.box}" height="29" aria-hidden="true">${potShape()}</svg></i>`
      : `<i><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[kind] || ICON.home}</svg></i>`;
  const b = document.createElement("b");
  b.textContent = label || "";
  b.hidden = !label;
  el.append(b);
  return el;
}

/** The road between two points. The public routing server is for light use, so each trip asks once; otherwise a straight line. */
const roads = new Map();
/** The road as [[lng, lat], ...], or null when the routing server can't be reached. */
export function roadBetween(from, to) {
  const key = [from.lat, from.lng, to.lat, to.lng].map(n => n.toFixed(3)).join();
  if (!roads.has(key))
    roads.set(
      key,
      fetch(
        `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`,
        { signal: AbortSignal.timeout(6000) }
      )
        .then(r => r.json())
        .then(j => j.routes?.[0]?.geometry?.coordinates || null)
        .catch(() => null)
    );
  return roads.get(key);
}
export function useRoad(from, to) {
  const key = from && to ? [from.lat, from.lng, to.lat, to.lng].map(n => n.toFixed(3)).join() : "";
  const [path, set] = useState(null);
  useEffect(() => {
    if (!key) return void set(null);
    set([
      [from.lng, from.lat],
      [to.lng, to.lat]
    ]);
    let on = true;
    roadBetween(from, to).then(p => on && p && set(p));
    return () => {
      on = false;
    };
  }, [key]);
  return path;
}

/** Room to leave around the pins. On short screens it shrinks, because the map refuses to fit into less than nothing. */
function roomy(pad, box) {
  const p = typeof pad === "number" ? { top: pad, bottom: pad, left: pad, right: pad } : pad,
    spare = box.clientHeight - p.top - p.bottom;
  if (spare >= 90) return p;
  const top = Math.min(p.top, box.clientHeight * 0.2);
  return { ...p, top, bottom: Math.max(0, box.clientHeight - top - 90) };
}
const SELF_MOVE = 1500; // a move the map makes itself settles within this time

/**
 * markers: [{ id, lat, lng, kind: "shop" | "home" | "rider", label }]. route: [[lng, lat], ...].
 * With onPick the map becomes a chooser: a fixed pin in the middle, and onPick({ lat, lng }) after each move.
 * zoomTop: how far from the top the + and - buttons sit, or false for none.
 */
export function LiveMap({
  center,
  zoom = 14,
  markers = [],
  route = null,
  onPick,
  onTap,
  pad = 48,
  className = "",
  follow = true,
  label = "Map",
  zoomTop = 12
}) {
  const box = useRef(null),
    map = useRef(null),
    drawn = useRef(new Map()),
    lines = useRef(null),
    self = useRef(0),
    touched = useRef(false),
    [ready, setReady] = useState(false),
    [mode, setMode] = useState("wait"),
    [moved, setMoved] = useState(false),
    [lost, setLost] = useState(false);
  const pickRef = useRef(onPick),
    tap = useRef(onTap);
  pickRef.current = onPick;
  tap.current = onTap;
  const byHand = () => {
    touched.current = true;
    setMoved(true);
  };
  const itself = () => (self.current = Date.now());

  useEffect(() => {
    let gone = false,
      timer,
      look;
    loadEngine()
      .then(({ L, streets }) => {
        if (gone || !box.current) return;
        const m = L.map(box.current, {
          center: [center.lat, center.lng],
          zoom,
          minZoom: 3,
          maxZoom: 19,
          zoomControl: false,
          zoomSnap: 0.5,
          bounceAtZoomLimits: false,
          keyboard: true
        });
        m.attributionControl.setPrefix(
          '<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>'
        );
        let base = null;
        const pictures = () => {
          if (gone) return;
          clearTimeout(timer);
          if (base) m.removeLayer(base);
          let ok = 0,
            bad = 0;
          base = L.tileLayer(TILES, { maxZoom: 19, attribution: OSM })
            .on("tileload", () => ok++ || setLost(false))
            .on("tileerror", () => ++bad >= 4 && !ok && setLost(true))
            .addTo(m);
          setMode("tiles");
        };
        if (streets)
          try {
            base = streets({ gl: { style: STREETS, fadeDuration: 100 }, attribution: FREE }).addTo(m);
            const gl = base.getMaplibreMap();
            let shown = false;
            gl.once("load", () => {
              shown = true;
              clearTimeout(timer);
              if (!gone) setMode("streets");
            });
            gl.on("error", e => {
              console.warn("map", e?.error?.message || e);
              if (!shown) pictures();
            });
            gl.on("webglcontextlost", pictures); // the phone took the drawing away: show pictures instead
            timer = setTimeout(() => !shown && pictures(), WAIT_FOR_STREETS);
          } catch (e) {
            console.warn("map", e);
            pictures();
          }
        else pictures();

        m.on("dragstart", () => {
          self.current = 0;
          byHand();
        });
        m.on("zoomstart", () => Date.now() - self.current > SELF_MOVE && byHand());
        m.on("moveend", () => {
          const mine = Date.now() - self.current < SELF_MOVE;
          if (pickRef.current && !mine) {
            const c = m.getCenter();
            pickRef.current({ lat: c.lat, lng: c.lng });
          }
        });
        m.on("click", e => {
          if (!pickRef.current) return;
          self.current = 0;
          byHand();
          m.panTo(e.latlng, { animate: !calm() });
        });
        look = new ResizeObserver(() => {
          itself();
          m.invalidateSize({ pan: !!pickRef.current, animate: false });
        });
        look.observe(box.current);
        map.current = Object.assign(m, { L });
        setReady(true);
      })
      .catch(e => {
        console.warn("map", e);
        if (!gone) setMode("off");
      });
    return () => {
      gone = true;
      clearTimeout(timer);
      look?.disconnect();
      for (const d of drawn.current.values()) cancelAnimationFrame(d.frame);
      drawn.current.clear();
      lines.current = null;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // Pins glide to their new place instead of jumping.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const seen = new Set();
    for (const x of markers) {
      if (!Number.isFinite(x.lat)) continue;
      seen.add(x.id);
      const d = drawn.current.get(x.id);
      if (!d) {
        const el = pin(x),
          marker = m.L.marker([x.lat, x.lng], {
            icon: m.L.divIcon({ className: "pin-spot", html: el, iconSize: [0, 0] }),
            keyboard: false,
            interactive: !!onTap,
            zIndexOffset: x.kind === "rider" || x.kind === "pot" ? 600 : x.kind === "home" ? 300 : 0
          }).addTo(m);
        if (onTap) marker.on("click", () => tap.current?.(x.id));
        drawn.current.set(x.id, {
          at: { lat: x.lat, lng: x.lng },
          to: { lat: x.lat, lng: x.lng },
          marker,
          el
        });
      } else {
        if (d.to.lat !== x.lat || d.to.lng !== x.lng) glide(d, x);
        const b = d.el.querySelector("b");
        if (b.textContent !== (x.label || "")) {
          b.textContent = x.label || "";
          b.hidden = !x.label;
        }
      }
    }
    for (const [id, d] of drawn.current)
      if (!seen.has(id)) {
        cancelAnimationFrame(d.frame);
        d.marker.remove();
        drawn.current.delete(id);
      }
  }, [ready, markers]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const at = (route || []).map(([lng, lat]) => [lat, lng]);
    lines.current ||= [
      { color: "#fff", weight: 8 },
      { color: "#1a1d29", weight: 4.5 }
    ].map(o => m.L.polyline([], { ...o, lineCap: "round", lineJoin: "round", interactive: false }).addTo(m));
    for (const l of lines.current) l.setLatLngs(at);
  }, [ready, route]);

  // Keep everything in view until the person moves the map themselves.
  const view = markers.map(x => `${x.id}${x.lat?.toFixed(3)}${x.lng?.toFixed(3)}`).join();
  const showAll = () => {
    const m = map.current;
    if (!m) return;
    const points = [
      ...markers.filter(x => Number.isFinite(x.lat)).map(x => [x.lat, x.lng]),
      ...(route || []).map(([lng, lat]) => [lat, lng])
    ];
    if (!points.length) return;
    const p = roomy(pad, box.current);
    itself();
    if (points.length === 1) m.setView(points[0], Math.max(m.getZoom(), 15), { animate: !calm() });
    else
      m.fitBounds(m.L.latLngBounds(points), {
        paddingTopLeft: [p.left, p.top],
        paddingBottomRight: [p.right, p.bottom],
        maxZoom: 16,
        animate: !calm()
      });
  };
  useEffect(() => {
    if (ready && follow && !touched.current && !onPick && markers.length) showAll();
  }, [ready, view, follow, JSON.stringify(pad)]);
  useEffect(() => {
    const m = map.current;
    if (!onPick || !m || !center) return;
    const c = m.getCenter();
    if (km({ lat: c.lat, lng: c.lng }, center) > 0.004) {
      itself();
      m.setView([center.lat, center.lng], Math.max(m.getZoom(), 16), { animate: !calm() });
    }
  }, [ready, center?.lat, center?.lng]);
  const zoomBy = step => () => {
    byHand();
    if (step > 0) map.current?.zoomIn();
    else map.current?.zoomOut();
  };

  return (
    <div className={`map is-${mode} ${className}`} role="region" aria-label={label}>
      <div ref={box} className="map-box" />
      {mode === "wait" && <MapLoading />}
      {onPick && (
        <div className="map-target" aria-hidden>
          <span />
        </div>
      )}
      {ready && zoomTop !== false && (
        <div className="map-zoom" style={{ top: `calc(${zoomTop}px + var(--safe-t, 0px))` }}>
          <button type="button" aria-label="Zoom in" onClick={zoomBy(1)}>
            <Plus size={20} aria-hidden />
          </button>
          <button type="button" aria-label="Zoom out" onClick={zoomBy(-1)}>
            <Minus size={20} aria-hidden />
          </button>
        </div>
      )}
      {!onPick && moved && markers.length > 0 && (
        <button
          type="button"
          className="map-back"
          onClick={() => {
            touched.current = false;
            setMoved(false);
            showAll();
          }}
          aria-label="Show everything"
        >
          <LocateFixed size={20} />
        </button>
      )}
      {onPick && (mode === "off" || (mode === "tiles" && lost)) && (
        <p className="map-note">Streets couldn&apos;t load. Tap to move the pin, or search for your area.</p>
      )}
    </div>
  );
}
function glide(d, to) {
  cancelAnimationFrame(d.frame);
  const from = { ...d.at },
    far = km(from, to) > 3;
  d.to = { lat: to.lat, lng: to.lng };
  if (far || calm() || document.hidden) {
    d.at = { ...d.to };
    return void d.marker.setLatLng([to.lat, to.lng]);
  }
  const start = performance.now(),
    time = 3600; // a little under the 4 seconds between updates, so a moving rider never stops
  const step = now => {
    const t = Math.min(1, (now - start) / time);
    d.at = { lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t };
    d.marker.setLatLng([d.at.lat, d.at.lng]);
    if (t < 1) d.frame = requestAnimationFrame(step);
  };
  d.frame = requestAnimationFrame(step);
}
