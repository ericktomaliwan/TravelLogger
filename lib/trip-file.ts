import { isRoads, roadKeys, type Roads } from "./roads";
import { coordinates, isPoint, modes, type Mode, type Stop, type Trip } from "./trip";

const VERSION = 1;
const MAX_STOPS = 500;
export const MAX_FILE_SIZE = 5_000_000;

export type TripFile = { trip: Trip; roads: Roads };

// The trip as readable JSON. Its road routes are included so they need no new lookups.
export function writeTripFile({ name, stops }: Trip, roads: Roads) {
  const file = {
    app: "TravelLogger",
    version: VERSION,
    trip: {
      name,
      stops: stops.map(({ name, address, country, lat, lng, mode }) => ({
        name,
        address,
        country,
        lat,
        lng,
        mode,
      })),
    },
    ...(Object.keys(roads).length ? { roads } : {}),
  };
  return JSON.stringify(file, null, 2);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && !!value && !Array.isArray(value);
const words = (value: unknown) => (typeof value === "string" ? value.trim() : "");

function readStop(value: unknown, index: number): Stop {
  const stop = isObject(value) ? value : {};
  const name = words(stop.name);
  if (!name) throw new Error(`Place ${index + 1} has no name.`);
  const which = `Place ${index + 1} (${name.slice(0, 40)})`;
  const point = { lat: stop.lat as number, lng: stop.lng as number };
  if (!isPoint(point))
    throw new Error(`${which} needs a lat from -85.05 to 85.05 and a lng from -180 to 180.`);
  const mode = stop.mode ?? "car";
  if (typeof mode !== "string" || !Object.hasOwn(modes, mode))
    throw new Error(`${which} has an unknown mode. Use ${Object.keys(modes).join(", ")}.`);
  const country = words(stop.country).toUpperCase();
  return {
    id: crypto.randomUUID(),
    name,
    address: words(stop.address) || coordinates(point),
    ...(/^[A-Z]{2}$/.test(country) ? { country } : {}),
    ...point,
    mode: mode as Mode,
  };
}

// Reads an exported file, or a trip written by hand with just names and coordinates. Errors
// are worded for the user.
export function readTripFile(text: string): TripFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This file isn’t valid JSON.");
  }
  const file = isObject(data) ? data : {};
  if (typeof file.version === "number" && file.version > VERSION)
    throw new Error("This file comes from a newer version of TravelLogger.");
  const trip = isObject(file.trip) ? file.trip : file;
  if (!Array.isArray(trip.stops) || !trip.stops.length) throw new Error("This file has no places in it.");
  if (trip.stops.length > MAX_STOPS) throw new Error(`A trip can have up to ${MAX_STOPS} places.`);
  const stops = trip.stops.map(readStop);
  // Keep only the routes that this trip uses. Unusable ones are looked up again when needed.
  const roads = isRoads(file.roads) ? file.roads : {};
  const used = new Set(roadKeys(stops));
  return {
    trip: { name: words(trip.name) || "Imported trip", stops },
    roads: Object.fromEntries(Object.entries(roads).filter(([key]) => used.has(key))),
  };
}
