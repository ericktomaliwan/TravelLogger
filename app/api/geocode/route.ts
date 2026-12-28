import { photonPlaces } from "@/lib/geocode";
import type { Place } from "@/lib/trip";

// The public Photon demo is for occasional, user-initiated lookups only.
// Point PHOTON_URL at a private instance for a shared deployment.
const cache = new Map<string, { places: Place[]; expires: number }>();
let nextAllowed = 0;

function message(error: string, status: number) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  if (
    !request.headers.get("content-type")?.startsWith("application/json") ||
    Number(request.headers.get("content-length")) > 4096
  ) {
    return message("Enter a short address or place name.", 400);
  }
  const input = await request.json().catch(() => null);
  const query = typeof input?.query === "string" ? input.query.trim().replace(/\s+/g, " ") : "";
  if (query.length < 2 || query.length > 240) return message("Use 2 to 240 characters.", 400);

  const key = query.toLowerCase();
  const saved = cache.get(key);
  if (saved && saved.expires > Date.now()) return Response.json(saved.places);
  if (Date.now() < nextAllowed) return message("Wait a second and search again.", 429);
  nextAllowed = Date.now() + 1100;
  try {
    const url = new URL(process.env.PHOTON_URL || "https://photon.komoot.io/api/");
    url.searchParams.set("q", query);
    url.searchParams.set("limit", "5");
    url.searchParams.set("lang", "en");
    const response = await fetch(url, {
      headers: { "User-Agent": "TravelLogger/1.0 (personal itinerary editor)" },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("Geocoder unavailable");
    const places = photonPlaces(await response.json());
    if (cache.size >= 100) cache.delete(cache.keys().next().value!);
    cache.set(key, { places, expires: Date.now() + 60 * 60 * 1000 });
    return Response.json(places);
  } catch {
    return message("Address lookup is unavailable. Drop a pin or enter latitude, longitude.", 503);
  }
}
