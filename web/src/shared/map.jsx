import { useEffect, useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import { km } from "../../../lib/core/util.js";
import { calm } from "./hooks.js";
// The live map: OpenStreetMap streets drawn by MapLibre. Loaded only when a screen needs it.
// If the streets can't load, the same pins and route are drawn on a plain grid, so tracking still works.

const STREETS = "https://tiles.openfreemap.org/styles/liberty";
let library = null;
const loadLibrary = () =>
  (library ||= Promise.all([
    import("maplibre-gl"),
    import("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"),
    import("maplibre-gl/dist/maplibre-gl.css")
  ]).then(([lib, worker]) => {
    lib.setWorkerUrl(worker.default);
    return lib;
  }));
const canDraw = () => {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
};
/** Starts fetching the map code before a screen needs it, so the map opens without a wait. */
export const warmMap = () => (canDraw() ? loadLibrary().catch(() => null) : null);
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
/** Text goes in as text, never as HTML, so a name with code in it can't run. */
function pin({ kind, label }) {
  const el = document.createElement("div");
  el.className = `pin ${kind}`;
  el.innerHTML = `<i><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[kind] || ICON.home}</svg></i>`;
  if (label) {
    const b = document.createElement("b");
    b.textContent = label;
    el.append(b);
  }
  return el;
}

/** The road between two points. The public routing server is for light use, so each trip asks once; otherwise a straight line. */
const roads = new Map();
export function useRoad(from, to) {
  const key = from && to ? [from.lat, from.lng, to.lat, to.lng].map(n => n.toFixed(3)).join() : "";
  const [path, set] = useState(null);
  useEffect(() => {
    if (!key) return void set(null);
    const straight = [
      [from.lng, from.lat],
      [to.lng, to.lat]
    ];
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
    set(straight);
    let on = true;
    roads.get(key).then(p => on && p && set(p));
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
/**
 * markers: [{ id, lat, lng, kind: "shop" | "home" | "rider", label }]. route: [[lng, lat], ...].
 * With onPick the map becomes a chooser: a fixed pin in the middle, and onPick({ lat, lng }) after each move.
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
  label = "Map"
}) {
  const box = useRef(null),
    map = useRef(null),
    drawn = useRef(new Map()),
    [mode, setMode] = useState("wait"),
    touched = useRef(false);
  const pick = useRef(onPick),
    tap = useRef(onTap);
  pick.current = onPick;
  tap.current = onTap;

  useEffect(() => {
    let gone = false,
      ready = false,
      giveUp;
    if (!canDraw()) return void setMode("plain");
    loadLibrary()
      .then(lib => {
        if (gone || !box.current) return;
        const m = new lib.Map({
          container: box.current,
          style: STREETS,
          center: [center.lng, center.lat],
          zoom,
          attributionControl: { compact: true },
          dragRotate: false,
          pitchWithRotate: false,
          fadeDuration: 100
        });
        m.touchZoomRotate.disableRotation();
        map.current = Object.assign(m, { lib });
        giveUp = setTimeout(() => !m.isStyleLoaded() && !gone && setMode("plain"), 9000);
        m.once("load", () => {
          ready = true;
          clearTimeout(giveUp);
          if (!gone) {
            setMode("streets");
            m.addSource("route", { type: "geojson", data: line(null) });
            m.addLayer({
              id: "route-edge",
              type: "line",
              source: "route",
              layout: { "line-cap": "round", "line-join": "round" },
              paint: { "line-color": "#fff", "line-width": 8 }
            });
            m.addLayer({
              id: "route",
              type: "line",
              source: "route",
              layout: { "line-cap": "round", "line-join": "round" },
              paint: { "line-color": "#0a1128", "line-width": 4.5 }
            });
          }
        });
        m.on("error", e => {
          console.warn("map", e?.error?.message);
          if (!ready && !gone) setMode("plain");
        });
        m.on("dragstart", () => {
          touched.current = true;
        });
        m.on("moveend", e => {
          if (pick.current && (e.originalEvent || touched.current)) {
            const c = m.getCenter();
            pick.current({ lat: c.lat, lng: c.lng });
          }
        });
      })
      .catch(e => {
        console.warn("map", e);
        if (!gone) setMode("plain");
      });
    return () => {
      gone = true;
      clearTimeout(giveUp);
      for (const d of drawn.current.values()) cancelAnimationFrame(d.frame);
      drawn.current.clear();
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // Pins glide to their new place instead of jumping.
  useEffect(() => {
    const m = map.current;
    if (mode !== "streets" || !m) return;
    const seen = new Set();
    for (const x of markers) {
      if (!Number.isFinite(x.lat)) continue;
      seen.add(x.id);
      const d = drawn.current.get(x.id);
      if (!d) {
        const el = pin(x);
        if (onTap) {
          el.style.cursor = "pointer";
          el.addEventListener("click", () => tap.current?.(x.id));
        }
        drawn.current.set(x.id, {
          at: { lat: x.lat, lng: x.lng },
          label: x.label,
          marker: new m.lib.Marker({ element: el, anchor: x.kind === "home" ? "bottom" : "center" })
            .setLngLat([x.lng, x.lat])
            .addTo(m)
        });
      } else if (d.at.lat !== x.lat || d.at.lng !== x.lng) glide(d, x);
    }
    for (const [id, d] of drawn.current)
      if (!seen.has(id)) {
        cancelAnimationFrame(d.frame);
        d.marker.remove();
        drawn.current.delete(id);
      }
  }, [mode, markers]);
  useEffect(() => {
    if (mode === "streets") map.current?.getSource("route")?.setData(line(route));
  }, [mode, route]);

  // Keep everything in view until the person moves the map themselves.
  const view = markers.map(x => `${x.id}${x.lat?.toFixed(3)}${x.lng?.toFixed(3)}`).join();
  const showAll = () => {
    const m = map.current,
      b = new m.lib.LngLatBounds();
    for (const x of markers) if (Number.isFinite(x.lat)) b.extend([x.lng, x.lat]);
    if (!b.isEmpty())
      m.fitBounds(b, { padding: roomy(pad, box.current), maxZoom: 16, duration: calm() ? 0 : 700 });
  };
  useEffect(() => {
    if (mode === "streets" && map.current && follow && !touched.current && !onPick && markers.length)
      showAll();
  }, [mode, view, follow, JSON.stringify(pad)]);
  useEffect(() => {
    if (onPick && map.current && center) {
      const c = map.current.getCenter();
      if (km({ lat: c.lat, lng: c.lng }, center) > 0.004)
        map.current.easeTo({
          center: [center.lng, center.lat],
          zoom: Math.max(map.current.getZoom(), 16),
          duration: calm() ? 0 : 600
        });
    }
  }, [center?.lat, center?.lng, mode]);

  return (
    <div className={`map ${mode} ${className}`} role="region" aria-label={label}>
      <div ref={box} className="map-box" />
      {mode !== "streets" && (
        <PlainMap markers={markers} route={route} center={center} onPick={onPick} pad={pad} />
      )}
      {mode === "wait" && <MapLoading />}
      {mode === "plain" && onPick && (
        <p className="map-note">Streets couldn&apos;t load. Tap to move the pin, or search for your area.</p>
      )}
      {onPick && (
        <div className="map-target" aria-hidden>
          <span />
        </div>
      )}
      {!onPick && touched.current && markers.length > 0 && (
        <button
          type="button"
          className="map-back"
          onClick={() => {
            touched.current = false;
            showAll();
          }}
          aria-label="Show everything"
        >
          <LocateFixed size={20} />
        </button>
      )}
    </div>
  );
}
const line = path => ({
  type: "Feature",
  properties: {},
  geometry: { type: "LineString", coordinates: path || [] }
});
function glide(d, to) {
  cancelAnimationFrame(d.frame);
  const from = { ...d.at },
    far = km(from, to) > 3;
  if (far || calm() || document.hidden) {
    d.at = { lat: to.lat, lng: to.lng };
    return void d.marker.setLngLat([to.lng, to.lat]);
  }
  const start = performance.now(),
    time = 3600;
  const step = now => {
    const t = Math.min(1, (now - start) / time);
    d.at = { lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t };
    d.marker.setLngLat([d.at.lng, d.at.lat]);
    if (t < 1) d.frame = requestAnimationFrame(step);
  };
  d.frame = requestAnimationFrame(step);
}

/** The stand-in: the same pins and route at true scale, without streets. Tapping it still chooses a place. */
function PlainMap({ markers, route, center, onPick, pad }) {
  const inset =
    onPick || typeof pad === "number"
      ? {}
      : { top: Math.max(0, pad.top - 30), bottom: Math.max(0, pad.bottom - 30), left: 20, right: 20 };
  const pts = [
    ...markers.filter(m => Number.isFinite(m.lat)),
    ...(route || []).map(([lng, lat]) => ({ lat, lng })),
    ...(onPick || !markers.length ? [center] : [])
  ];
  const mid = onPick
    ? center
    : {
        lat: (Math.min(...pts.map(p => p.lat)) + Math.max(...pts.map(p => p.lat))) / 2,
        lng: (Math.min(...pts.map(p => p.lng)) + Math.max(...pts.map(p => p.lng))) / 2
      };
  const span = Math.max(
      0.006,
      ...pts.map(p => Math.max(Math.abs(p.lat - mid.lat) * 2.7, Math.abs(p.lng - mid.lng) * 2.7))
    ),
    at = p => ({ x: 50 + ((p.lng - mid.lng) / span) * 100, y: 50 - ((p.lat - mid.lat) / span) * 100 });
  return (
    <div
      className="map-plain"
      style={inset}
      onClick={e => {
        if (!onPick) return;
        const r = e.currentTarget.getBoundingClientRect();
        onPick({
          lat: mid.lat - ((e.clientY - r.top) / r.height - 0.5) * span,
          lng: mid.lng + ((e.clientX - r.left) / r.width - 0.5) * span
        });
      }}
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {route && (
          <polyline
            points={route
              .map(([lng, lat]) => {
                const p = at({ lat, lng });
                return `${p.x},${p.y}`;
              })
              .join(" ")}
          />
        )}
      </svg>
      {markers
        .filter(m => Number.isFinite(m.lat))
        .map(m => {
          const p = at(m);
          return (
            <div key={m.id} className={`pin ${m.kind}`} style={{ left: `${p.x}%`, top: `${p.y}%` }}>
              <i>
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  dangerouslySetInnerHTML={{ __html: ICON[m.kind] || ICON.home }}
                />
              </i>
              {m.label && <b>{m.label}</b>}
            </div>
          );
        })}
    </div>
  );
}
