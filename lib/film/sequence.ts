import { positionOn, reachOf, roadPaths, steadyOn, type Roads } from "../roads";
import { describeTrip, unwrap, type Point, type Trip, type Units } from "../trip";

export const WIDTH = 432;
export const HEIGHT = 768;
export const SCALE = 2.5;
export const FPS = 30;
export const INTRO = 2.65;
export const OUTRO = 3.15;
const degrees = Math.PI / 180;
export const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(max, n));
export const mix = (a: number, b: number, f: number) => a + (b - a) * f;
export function ease(n: number) {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
}
export function blend(a: Point, b: Point, t: number) {
  return { lng: mix(a.lng, b.lng, t), lat: mix(a.lat, b.lat, t) };
}

// Interpolate long crossings on the globe. Preserve the longitude branch at the date line.
export function travel(a: Point, b: Point, t: number): Point {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const expected = blend(a, b, t);
  if (Math.abs(a.lat - b.lat) + Math.abs(a.lng - b.lng) < 1) return expected;
  const toXYZ = ({ lat, lng }: Point) => {
    const r = Math.cos(lat * degrees);
    return [r * Math.cos(lng * degrees), r * Math.sin(lng * degrees), Math.sin(lat * degrees)];
  };
  const from = toXYZ(a),
    to = toXYZ(b);
  const angle = Math.acos(
    clamp(
      from.reduce((sum, x, i) => sum + x * to[i], 0),
      -1,
      1,
    ),
  );
  if (Math.sin(angle) < 1e-5) return expected;
  const [x, y, z] = from.map((v, i) => v * Math.sin((1 - t) * angle) + to[i] * Math.sin(t * angle));
  const lng = Math.atan2(y, x) / degrees;
  return {
    lng: lng + 360 * Math.round((expected.lng - lng) / 360),
    lat: clamp(Math.atan2(z, Math.hypot(x, y)) / degrees, -85, 85),
  };
}

export function zoomFor(km: number, lat: number) {
  return clamp(Math.log2((40075 * Math.cos(lat * degrees) * WIDTH) / (km * 512)), 1.45, 13.95);
}
const palette = ["#42a0ff", "#34e2ba", "#ffab65", "#c48bff", "#ff7c9b", "#52e0f4", "#99e575"];

// All positions and timings depend only on the trip and the media timestamp.
// The preview can drop frames without changing the exported camera path.
export function sequence(trip: Trip, units: Units, roads: Roads = {}) {
  const stops = unwrap(trip.stops);
  if (stops.length < 2) throw new Error("Add two or more places to preview your trip.");
  const { distances, total, paths } = describeTrip(stops, roadPaths(stops, roads));
  const times = [INTRO];
  const legs = distances.map((km, i) => {
    const from = stops[i],
      to = stops[i + 1];
    // Keep a full stride visible even on a short walk between adjacent stops.
    const base = from.mode === "walking" && km > 0 ? 1.6 : 0.46;
    const seconds = Math.round((base + 0.69 * Math.log10(1 + 1.4 * km)) * FPS) / FPS;
    const start = times[i];
    times.push(start + seconds);
    const color = palette[i % palette.length];
    const path = paths[i];
    const zoom = zoomFor(Math.max(2, (path ? reachOf(path) : km) * 0.86), (from.lat + to.lat) / 2);
    return { from, to, path, km, start, seconds, color, zoom };
  });
  const arrival = times[times.length - 1];
  const duration = Math.round((arrival + OUTRO) * FPS) / FPS;
  const first = stops[0],
    last = stops[stops.length - 1];
  const globeZoom = Math.log2((WIDTH * 0.436 * Math.PI * 2 * Math.cos(first.lat * degrees)) / 512);
  const covered = [...stops, ...paths.flatMap((path) => path?.points ?? [])];
  const lngs = covered.map((p) => p.lng);
  const lats = covered.map((p) => p.lat);
  const mid = {
    lng: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    lat: (Math.min(...lats) + Math.max(...lats)) / 2,
  };
  const across = 111.32 * (Math.max(...lngs) - Math.min(...lngs)) * Math.cos(mid.lat * degrees);
  const down = 111.32 * (Math.max(...lats) - Math.min(...lats));
  const wide = zoomFor(Math.max(3.1, across * 1.51, down * 0.94), mid.lat);
  // Stops in a row at the same spot share one view, set by the legs that arrive and leave.
  const stopZoom = stops.map((_, i) => {
    const a = legs.slice(0, i).findLast((l) => l.km)?.zoom;
    const b = legs.slice(i).find((l) => l.km)?.zoom;
    if (a === undefined) return Math.min(14, (b ?? 14) + 0.65);
    if (b === undefined) return Math.min(14, a + 0.52);
    return Math.min(14, Math.min(a, b) + Math.min(2, Math.abs(a - b) * 0.45 + 0.32));
  });
  function frame(time: number) {
    const i = clamp(
      times.findLastIndex((t) => t <= time),
      0,
      legs.length - 1,
    );
    const leg = legs[i];
    const pct = clamp((time - leg.start) / leg.seconds);
    const fraction = 0.62 * pct + 0.38 * ease(pct);
    const intro = ease((time - 0.16) / (INTRO - 0.38));
    const outro = ease((time - arrival) / 2.45);
    let center: Point, zoom: number, pitch: number, bearing: number;
    // Where the traveller is, even while the camera moves elsewhere.
    let focus: Point = time < INTRO ? first : last;
    if (time < INTRO) {
      center = {
        lat: clamp(first.lat - 4 * (1 - intro) ** 4, -85, 85),
        lng: first.lng - 20 * (1 - intro) ** 5,
      };
      zoom = mix(globeZoom, stopZoom[0], intro);
      pitch = 38 * ease((intro - 0.42) / 0.58);
      bearing = mix(-16, -4, intro);
    } else if (time >= arrival) {
      // Pull out before panning so a close city shot never whips across the globe.
      center = blend(last, mid, outro ** Math.max(1, (stopZoom.at(-1)! - wide) * 0.55));
      zoom = mix(stopZoom.at(-1)!, wide, outro);
      pitch = mix(38, 21, outro);
      bearing = mix(-4, 0, outro);
    } else if (!leg.km) {
      // Hold still. Zooming in on this leg would dive to street level and back in half a second.
      center = focus = leg.from;
      zoom = stopZoom[i];
      pitch = 38;
      bearing = -4;
    } else {
      const { path } = leg;
      const near = pct < 0.5 ? stopZoom[i] : stopZoom[i + 1];
      const open = ease(Math.min(pct, 1 - pct) * 2);
      focus = path ? positionOn(path, ease(pct)) : travel(leg.from, leg.to, ease(pct));
      // Smooth out bends in the camera path while the traveller follows the route.
      center = path ? steadyOn(path, ease(pct), 0.16) : focus;
      zoom = mix(near, leg.zoom, open);
      pitch = 38 + 5 * open;
      bearing = -4 + 5 * Math.sin(Math.PI * pct) ** 2 * (i % 2 ? -1 : 1);
    }
    const km = distances.slice(0, i).reduce((a, b) => a + b, 0) + leg.km * fraction;
    // The time in the video and when it reaches each stop, which differ from film time in a cut.
    const clock = { now: time, stops: times };
    return {
      time,
      clock,
      center,
      focus,
      zoom,
      pitch,
      bearing,
      i,
      fraction,
      km,
      intro,
      outro,
      names: 1,
      settle: 1,
      closing: 0,
    };
  }
  const countryCodes = [...new Set(stops.map((s) => s.country).filter(Boolean))];
  const flights = legs.every((l) => l.from.mode === "plane");
  const places = new Set(stops.map((s) => s.name + "/" + s.lat + "/" + ((s.lng + 540) % 360).toFixed(6)))
    .size;
  const stats = [
    { value: places, label: places === 1 ? "PLACE" : "PLACES" },
    {
      value: legs.length,
      label: flights ? (legs.length === 1 ? "FLIGHT" : "FLIGHTS") : legs.length === 1 ? "LEG" : "LEGS",
    },
    ...(countryCodes.length
      ? [{ value: countryCodes.length, label: countryCodes.length === 1 ? "COUNTRY" : "COUNTRIES" }]
      : []),
    {
      value:
        Math.round(total * (units === "mi" ? 1 / 1.609344 : 1) * (total < 10 ? 10 : 1)) /
        (total < 10 ? 10 : 1),
      label: units.toUpperCase(),
    },
  ];
  return { frame, stops, legs, stats, arrival, units, duration, times, total, distances };
}
export type Film = ReturnType<typeof sequence>;
export type Frame = ReturnType<Film["frame"]>;
