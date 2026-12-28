import { type Place, isPoint } from "./trip";

type PhotonFeature = {
  geometry?: { coordinates?: number[] };
  properties?: Record<string, string>;
};

// Suggest once there is enough to match. Digits and separators alone are unfinished coordinates.
export function canSuggest(text: string) {
  return text.trim().length >= 3 && !/^[\d\s.,;+-]+$/.test(text);
}

export function photonPlaces(data: { features?: PhotonFeature[] }) {
  if (!Array.isArray(data.features)) throw new Error("Invalid geocoder response");
  const places: Place[] = [];
  for (const feature of data.features) {
    const [lng, lat] = feature.geometry?.coordinates ?? [];
    const point = { lat, lng };
    if (!isPoint(point) || !feature.properties) continue;
    const { name, housenumber, street, district, city, state, postcode, country, countrycode } =
      feature.properties;
    const road = [housenumber, street].filter(Boolean).join(" ");
    const title = name || road || city || district || state || country;
    if (!title) continue;
    const address = [
      ...new Set([title, road, district, city, state, postcode, country].filter(Boolean)),
    ].join(", ");
    if (places.some((p) => p.address === address && Math.abs(lat - p.lat) + Math.abs(lng - p.lng) < 0.001))
      continue;
    places.push({
      ...point,
      name: title,
      address,
      country: /^[a-z]{2}$/i.test(countrycode) ? countrycode.toUpperCase() : undefined,
    });
  }
  return places;
}
