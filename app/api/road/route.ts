import { compactRoad, readRoadKey, walkingPrefix, type Road } from "@/lib/roads";

// FOSSGIS runs this server for everyone. Its terms allow an average of 10 requests a minute.
// Both shared profiles count towards the same limit.
const drivingServer = "https://routing.openstreetmap.de/routed-car/route/v1/driving/";
const walkingServer = "https://routing.openstreetmap.de/routed-foot/route/v1/foot/";
const cache = new Map<string, { road: Road | null; expires: number }>();
let recent: number[] = [];

function message(error: string, status: number, headers?: HeadersInit) {
  return Response.json({ error }, { status, headers });
}

function wait() {
  const now = Date.now();
  recent = recent.filter((time) => time > now - 60000);
  const spaced = (recent.at(-1) ?? 0) + 1100 - now;
  return Math.max(0, spaced, recent.length >= 10 ? recent[0] + 60000 - now : 0);
}

type Reply = {
  code?: string;
  routes?: { distance?: number; geometry?: string }[];
  waypoints?: { distance?: number }[];
};

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return message("Send the leg as JSON.", 400);
  const text = await request.text();
  let key: string | undefined;
  try {
    key = text.length > 200 ? undefined : readRoadKey(JSON.parse(text)?.leg);
  } catch {}
  if (!key) return message("Send the start and end of a leg.", 400);

  const saved = cache.get(key);
  if (saved && saved.expires > Date.now()) return Response.json({ road: saved.road });
  const walking = key.startsWith(walkingPrefix);
  const coordinates = walking ? key.slice(walkingPrefix.length) : key;
  const own = walking ? process.env.WALKING_ROUTING_URL : process.env.ROUTING_URL;
  const shared = walking ? walkingServer : drivingServer;
  if (!own) {
    const pause = wait();
    if (pause) return message("Wait before the next route.", 429, { "Retry-After": String(Math.ceil(pause / 1000)) });
    recent.push(Date.now());
  }
  try {
    const url = `${(own || shared).replace(/\/?$/, "/")}${coordinates}?overview=full&geometries=polyline`;
    const response = await fetch(url, {
      headers: { "User-Agent": "personal-itinerary-editor/1.0" },
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    const reply: Reply = await response.json();
    const none = reply.code === "NoRoute" || reply.code === "NoSegment";
    const route = reply.routes?.[0];
    if (!none && (reply.code !== "Ok" || !route?.geometry || typeof route.distance !== "number"))
      throw new Error("Routing unavailable");
    // A place far from any road gets the nearest one, which can be on another island.
    const remote = reply.waypoints?.some((w) => (w.distance ?? 0) > (walking ? 100 : 5000));
    const road =
      none || remote || !route?.distance ? null : compactRoad(route.distance / 1000, route.geometry!);
    if (cache.size >= 200) cache.delete(cache.keys().next().value!);
    cache.set(key, { road, expires: Date.now() + 60 * 60 * 1000 });
    return Response.json({ road });
  } catch {
    return message("Routes are unavailable.", 503);
  }
}
