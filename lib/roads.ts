import { locate } from "./geometry";
import { distance, isPoint, unwrap, type Point, type Stop } from "./trip";

// Saved driving and walking routes store distance and an encoded polyline.
export type Road = { km: number; line: string };
// Routes by the key of their leg. null means that no road connects the two places.
export type Roads = Record<string, Road | null>;
// A route joined to its two stops. along is the share of the journey made at each point, and
// detail is how far, in km, the line would shift without that point.
export type RoadPath = { km: number; points: Point[]; along: number[]; detail: number[] };

const MAX_POINTS = 2000;
const FINEST = 0.004;
const degrees = Math.PI / 180;
const KM = 111.32;

// Keep existing driving keys intact. Walks need a finer grid to distinguish
// nearby entrances, and a separate key so a walk never reuses a car route.
export const walkingPrefix = "walking:";
export function roadKey(from: Point, to: Point, mode: "car" | "walking" = "car") {
  const digits = mode === "walking" ? 4 : 3;
  const [a, b] = [from, to].map(({ lat, lng }) => {
    const wrapped = ((((lng + 180) % 360) + 360) % 360) - 180;
    return `${Number(wrapped.toFixed(digits))},${Number(lat.toFixed(digits))}`;
  });
  return a === b ? undefined : `${mode === "walking" ? walkingPrefix : ""}${a};${b}`;
}

// Reads a key from a request. Rounding again keeps exact positions out whatever was sent.
export function readRoadKey(text: unknown) {
  if (typeof text !== "string" || text.length > 60) return undefined;
  const walking = text.startsWith(walkingPrefix);
  const coords = walking ? text.slice(walkingPrefix.length) : text;
  const ends = coords.split(";").map((end) => {
    const [lng, lat, ...rest] = end.split(",").map((n) => (n.trim() ? Number(n) : NaN));
    return rest.length ? {} : { lat, lng };
  });
  const [from, to] = ends;
  return ends.length === 2 && isPoint(from) && isPoint(to)
    ? roadKey(from, to, walking ? "walking" : "car")
    : undefined;
}

export function roadKeys(stops: Stop[]) {
  return stops.slice(1).map((to, i) => {
    const { mode } = stops[i];
    return mode === "car" || mode === "walking" ? roadKey(stops[i], to, mode) : undefined;
  });
}

export function isRoad(value: unknown): value is Road {
  const { km, line } = (value ?? {}) as Partial<Road>;
  return typeof km === "number" && Number.isFinite(km) && km > 0 && typeof line === "string" && !!line;
}

export function isRoads(value: unknown): value is Roads {
  return (
    typeof value === "object" &&
    !!value &&
    !Array.isArray(value) &&
    Object.values(value).every((road) => road === null || isRoad(road))
  );
}

export function decodeLine(line: string): Point[] {
  const points: Point[] = [];
  let i = 0,
    lat = 0,
    lng = 0;
  const next = () => {
    let bits = 0,
      shift = 0,
      byte: number;
    do {
      byte = line.charCodeAt(i++) - 63;
      bits |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    return bits & 1 ? ~(bits >> 1) : bits >> 1;
  };
  while (i < line.length) {
    lat += next();
    lng += next();
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

export function encodeLine(points: Point[]) {
  let line = "",
    lat = 0,
    lng = 0;
  const add = (step: number) => {
    let bits = step < 0 ? ~(step << 1) : step << 1;
    while (bits >= 32) {
      line += String.fromCharCode((32 | (bits & 31)) + 63);
      bits >>= 5;
    }
    line += String.fromCharCode(bits + 63);
  };
  for (const p of points) {
    const y = Math.round(p.lat * 1e5),
      x = Math.round(p.lng * 1e5);
    add(y - lat);
    add(x - lng);
    lat = y;
    lng = x;
  }
  return line;
}

// The nearest place to p on the line from a to b, and how far away it is in km.
function nearest(p: Point, a: Point, b: Point) {
  const wide = Math.cos(a.lat * degrees);
  const x = (b.lng - a.lng) * wide,
    y = b.lat - a.lat;
  const px = (p.lng - a.lng) * wide,
    py = p.lat - a.lat;
  const size = x * x + y * y;
  const t = size ? Math.max(0, Math.min(1, (px * x + py * y) / size)) : 0;
  return {
    km: KM * Math.hypot(px - t * x, py - t * y),
    point: { lat: a.lat + t * y, lng: a.lng + t * (b.lng - a.lng) },
  };
}

// Douglas-Peucker for every tolerance at once. Keeping only the points whose detail is above a
// tolerance moves the line by no more than that tolerance.
function detailOf(points: Point[]) {
  const detail = points.map(() => 0);
  detail[0] = detail[points.length - 1] = Infinity;
  const spans = [[0, points.length - 1, Infinity]];
  while (spans.length) {
    const [start, end, limit] = spans.pop()!;
    let far = 0,
      at = 0;
    for (let i = start + 1; i < end; i++) {
      const { km } = nearest(points[i], points[start], points[end]);
      if (km > far) {
        far = km;
        at = i;
      }
    }
    if (!far) continue;
    detail[at] = Math.min(far, limit);
    spans.push([start, at, detail[at]], [at, end, detail[at]]);
  }
  return detail;
}

// Routing services return thousands of points. Keep what shows when zoomed in, so that the
// routes of a whole trip fit in the browser's storage.
export function compactRoad(km: number, line: string): Road {
  const points = decodeLine(line);
  const detail = detailOf(points);
  const limit = [...detail].sort((a, b) => b - a)[MAX_POINTS - 1] ?? 0;
  return { km, line: encodeLine(points.filter((_, i) => detail[i] >= Math.max(FINEST, limit))) };
}

const lengthOf = (points: Point[]) =>
  points.slice(1).reduce((sum, p, i) => sum + distance(points[i], p), 0);

// The route starts near the rounded position, which can be a little past the pin or short of
// it. Start at the closest place to the pin instead, so the line never doubles back.
function startAt(pin: Point, points: Point[]) {
  let best = { km: distance(pin, points[0]), point: points[0] },
    from = 1;
  for (let i = 1, gone = 0; i < points.length && gone < 0.3; i++) {
    const close = nearest(pin, points[i - 1], points[i]);
    if (close.km < best.km) {
      best = close;
      from = i;
    }
    gone += distance(points[i - 1], points[i]);
  }
  return [best.point, ...points.slice(from)];
}

function joinRoad(from: Point, to: Point, road: Road): RoadPath | undefined {
  const line = decodeLine(road.line);
  if (line.length < 2 || !line.every(isPoint)) return undefined;
  let lng = from.lng;
  const route = line.map((p) => ({ lat: p.lat, lng: (lng = p.lng + 360 * Math.round((lng - p.lng) / 360)) }));
  const joined = startAt(to, startAt(from, route).reverse()).reverse();
  const end = to.lng + 360 * Math.round((lng - to.lng) / 360);
  const points = [{ lat: from.lat, lng: from.lng }, ...joined, { lat: to.lat, lng: end }];
  let gone = 0;
  const reached = points.map((p, i) => (gone += i ? distance(points[i - 1], p) : 0));
  if (!gone) return undefined;
  return {
    km: road.km + gone - lengthOf(route),
    points,
    along: reached.map((km) => km / gone),
    detail: detailOf(points),
  };
}

// The road path of each leg that has one. Longitudes match those of unwrap(stops).
export function roadPaths(stops: Stop[], roads: Roads) {
  const ends = unwrap(stops);
  return roadKeys(stops).map((key, i) => {
    const road = key && Object.hasOwn(roads, key) ? roads[key] : null;
    return road ? joinRoad(ends[i], ends[i + 1], road) : undefined;
  });
}

export function positionOn(path: RoadPath, t: number): Point {
  const { i, f } = locate(path.along, t);
  const a = path.points[i],
    b = path.points[i + 1];
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
}

// The position averaged over the road just before and after it. It cuts through the bends, but
// still starts and ends exactly at the stops.
export function steadyOn(path: RoadPath, t: number, reach: number): Point {
  const wide = Math.min(reach, t, 1 - t);
  if (wide <= 0) return positionOn(path, t);
  let lat = 0,
    lng = 0,
    sum = 0;
  for (let n = -16; n <= 16; n++) {
    const weight = 17 - Math.abs(n);
    const p = positionOn(path, t + (n / 16) * wide);
    lat += p.lat * weight;
    lng += p.lng * weight;
    sum += weight;
  }
  return { lat: lat / sum, lng: lng / sum };
}

// Which way the road leads around t, clockwise from north in radians. Averaging the angle spreads
// a sharp turn over several frames of video, even a full U-turn.
export function headingOn(path: RoadPath, t: number) {
  let angle = 0,
    sum = 0,
    weights = 0;
  for (let n = -12; n <= 12; n++) {
    const at = t + n * 0.01;
    const a = steadyOn(path, Math.max(0, Math.min(0.98, at - 0.01)), 0.04),
      b = steadyOn(path, Math.max(0.02, Math.min(1, at + 0.01)), 0.04);
    const east = (b.lng - a.lng) * Math.cos(a.lat * degrees),
      north = b.lat - a.lat;
    const turn = Math.atan2(east, north) - angle;
    angle += n > -12 ? turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI)) : turn;
    const weight = 13 - Math.abs(n);
    sum += angle * weight;
    weights += weight;
  }
  return sum / weights;
}

// The size of a map pixel in km.
export function pixelKm(zoom: number, lat: number) {
  return (78.2715 * Math.cos(lat * degrees)) / 2 ** zoom;
}

// How much ground the road covers from corner to corner. On a direct road it is the distance.
export function reachOf({ points }: RoadPath) {
  const lats = points.map((p) => p.lat),
    lngs = points.map((p) => p.lng);
  return distance(
    { lat: Math.min(...lats), lng: Math.min(...lngs) },
    { lat: Math.max(...lats), lng: Math.max(...lngs) },
  );
}
