import type { RoadPath } from "./roads";

export const modes = {
  plane: { label: "Plane", color: "#409aff" },
  boat: { label: "Boat", color: "#27d4bc" },
  car: { label: "Car", color: "#ffa658" },
  train: { label: "Train", color: "#bd93ff" },
  walking: { label: "Walking", color: "#ff7c9b" },
} as const;

export type Mode = keyof typeof modes;
export type Point = { lat: number; lng: number };
export type Place = Point & { name: string; address: string; country?: string };
// A stop owns the mode for the leg leaving it.
export type Stop = Place & { id: string; mode: Mode };
export type Trip = { name: string; stops: Stop[] };
export type Units = "km" | "mi";
export type BaseMap = "satellite" | "streets" | "dark";

export const sample: Trip = {
  name: "Philippines Trip",
  stops: [
    {
      id: "manila",
      name: "Manila",
      address: "Manila, Metro Manila, Philippines",
      country: "PH",
      lat: 14.5995,
      lng: 120.9842,
      mode: "plane",
    },
    {
      id: "coron",
      name: "Coron",
      address: "Coron, Palawan, Philippines",
      country: "PH",
      lat: 11.9986,
      lng: 120.2043,
      mode: "boat",
    },
    {
      id: "el-nido",
      name: "El Nido",
      address: "El Nido, Palawan, Philippines",
      country: "PH",
      lat: 11.179,
      lng: 119.389,
      mode: "car",
    },
    {
      id: "puerto",
      name: "Puerto Princesa",
      address: "Puerto Princesa, Palawan, Philippines",
      country: "PH",
      lat: 9.7494,
      lng: 118.7384,
      mode: "plane",
    },
    {
      id: "cebu",
      name: "Cebu City",
      address: "Cebu City, Cebu, Philippines",
      country: "PH",
      lat: 10.3157,
      lng: 123.8854,
      mode: "boat",
    },
    {
      id: "siargao",
      name: "Siargao",
      address: "Siargao Island, Surigao del Norte, Philippines",
      country: "PH",
      lat: 9.8482,
      lng: 126.0458,
      mode: "car",
    },
  ],
};

export function isPoint(point: Partial<Point>): point is Point {
  return (
    typeof point.lat === "number" &&
    Math.abs(point.lat) <= 85.051129 &&
    typeof point.lng === "number" &&
    Math.abs(point.lng) <= 180
  );
}

export function isTrip(value: unknown): value is Trip {
  if (typeof value !== "object" || !value) return false;
  const { name, stops } = value as Partial<Trip>;
  if (typeof name !== "string" || !name.trim() || !Array.isArray(stops)) return false;
  return (
    stops.every(
      (s) =>
        s &&
        typeof s.id === "string" &&
        !!s.id &&
        typeof s.name === "string" &&
        !!s.name.trim() &&
        typeof s.address === "string" &&
        (s.country === undefined || /^[A-Z]{2}$/.test(s.country)) &&
        Object.hasOwn(modes, s.mode) &&
        isPoint(s),
    ) && new Set(stops.map((s) => s.id)).size === stops.length
  );
}

export function coordinates(point: Point) {
  return `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
}

// Fine-tuning a geocoded marker keeps the address that the user selected.
export function moveStop(stop: Stop, point: Point): Stop {
  const address = stop.address === coordinates(stop) ? coordinates(point) : stop.address;
  return { ...stop, ...point, address };
}

export function readCoordinates(text: string): Point | null {
  const match = text.trim().match(/^([+-]?\d{1,3}(?:\.\d+)?)\s*[,;]\s*([+-]?\d{1,3}(?:\.\d+)?)$/);
  return match ? { lat: Number(match[1]), lng: Number(match[2]) } : null;
}

// Keep adjacent stops in the same visible world when crossing the antimeridian.
export function unwrap(stops: Stop[]) {
  let previous = stops[0]?.lng ?? 0;
  return stops.map((stop) => {
    const lng = stop.lng + 360 * Math.round((previous - stop.lng) / 360);
    previous = lng;
    return { ...stop, lng };
  });
}

const rad = Math.PI / 180;

export function distance(a: Point, b: Point) {
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(km: number, unit: Units) {
  const n = unit === "mi" ? km / 1.609344 : km;
  if (n > 0 && n < 1) {
    return unit === "mi" ? `${Math.round(n * 5280)} ft` : `${Math.round(n * 1000)} m`;
  }
  return `${n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 1 : 0 })} ${unit}`;
}

// Legs with a road path use its distance. The others are measured in a straight line.
export function describeTrip(stops: Stop[], paths: (RoadPath | undefined)[] = []) {
  const distances = stops.slice(1).map((stop, index) => paths[index]?.km ?? distance(stops[index], stop));
  const times = [0];
  let total = 0;
  // Give short hops enough screen time while keeping long flights watchable.
  for (const d of distances) {
    total += d;
    times.push(times[times.length - 1] + Math.min(7, Math.round(2 + Math.sqrt(d) / 9)));
  }
  return { distances, total, times, paths, duration: times[times.length - 1] };
}

export type Itinerary = ReturnType<typeof describeTrip>;

export function clock(time: number) {
  const seconds = Math.floor(time);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// The copy follows the original and leaves by the same transport, so the next leg is unchanged.
export function duplicateStop(trip: Trip, id: string): Trip {
  return {
    ...trip,
    stops: trip.stops.flatMap((s) => (s.id === id ? [s, { ...s, id: crypto.randomUUID() }] : [s])),
  };
}

// The trip name as the start of a file name.
export function fileName(name: string) {
  return name.replace(/[^\p{L}\d]+/gu, "-").replace(/^-|-$/g, "") || "Trip";
}

export function reverseTrip(trip: Trip): Trip {
  const reversed = [...trip.stops].reverse();
  return {
    ...trip,
    stops: reversed.map((stop, i) => ({
      ...stop,
      mode: reversed[(i + 1) % reversed.length].mode,
    })),
  };
}
