import { test } from "node:test";
import assert from "node:assert/strict";
import {
  describeTrip,
  distance,
  duplicateStop,
  formatDistance,
  readCoordinates,
  reverseTrip,
  isTrip,
  isPoint,
  moveStop,
  sample,
  unwrap,
} from "../lib/trip";
import { canSuggest, photonPlaces } from "../lib/geocode";
import { curve } from "../lib/geometry";

test("coordinates use latitude first and reject out-of-map points", () => {
  assert.deepEqual(readCoordinates(" -33.8567, 151.21 "), { lat: -33.8567, lng: 151.21 });
  assert.equal(readCoordinates("12 Main St, Manila"), null);
  assert.equal(isPoint(readCoordinates("14, 200")!), false);
  assert.equal(isPoint({ lat: 90, lng: 0 }), false);
  assert.equal(isPoint({ lat: 0, lng: 0 }), true);
});

test("adjusting the position preserves the selected address", () => {
  const original = sample.stops[0];
  const moved = moveStop(original, { lat: 14.6, lng: 120.99 });
  assert.equal(moved.address, original.address);
  assert.equal(moved.country, original.country);
  assert.notEqual(moved.lat, original.lat);
});

test("geocoder checks coordinates, drops duplicate matches and formats street addresses", () => {
  const row = {
    properties: {
      housenumber: "2",
      street: "Macquarie Street",
      city: "Sydney",
      country: "Australia",
      countrycode: "au",
    },
    geometry: { coordinates: [151.215, -33.857] },
  };
  assert.deepEqual(
    photonPlaces({ features: [row, row, {}, { ...row, geometry: { coordinates: [2, 300] } }] }),
    [
      {
        lng: 151.215,
        lat: -33.857,
        name: "2 Macquarie Street",
        address: "2 Macquarie Street, Sydney, Australia",
        country: "AU",
      },
    ],
  );
  assert.throws(() => photonPlaces({}));
});

test("suggestions wait for enough text and ignore unfinished coordinates", () => {
  for (const text of ["Man", "12 Main St", "東京都"]) assert.equal(canSuggest(text), true, text);
  for (const text of ["", "  Ma ", "-33.85", "14.5995, 120.", "14.5; +120"]) assert.equal(canSuggest(text), false, text);
});

test("distance handles the date line, identical pins and small units", () => {
  const stops = sample.stops.slice(0, 2).map((s, i) => ({ ...s, lat: 0, lng: i ? -179 : 179 }));
  assert.deepEqual(
    unwrap(stops).map((s) => s.lng),
    [179, 181],
  );
  assert.equal(Math.round(distance(stops[0], stops[1])), 222);
  assert.equal(distance(stops[1], stops[1]), 0);
  assert.equal(formatDistance(0.044, "km"), "44 m");
  assert.equal(formatDistance(1.609344, "mi"), "1 mi");
});

test("reversing a trip twice preserves its places and transport modes", () => {
  const reversed = reverseTrip(sample);
  assert.deepEqual(
    reversed.stops.slice(0, -1).map((s) => s.mode),
    sample.stops
      .slice(0, -1)
      .reverse()
      .map((s) => s.mode),
  );
  assert.deepEqual(reverseTrip(reversed), sample);
  assert.ok(isTrip(sample));
  assert.ok(isTrip({ ...sample, stops: sample.stops.map((s) => ({ ...s, mode: "train" })) }));
  assert.ok(!isTrip({ ...sample, stops: [sample.stops[0], sample.stops[0]] }));
  assert.ok(!isTrip({ name: "Invalid", stops: [{}] }));
});

test("a duplicate follows its original and keeps the rest of the route", () => {
  const coron = sample.stops[1];
  const trip = duplicateStop(sample, coron.id);
  assert.deepEqual(
    trip.stops.map((s) => s.name),
    ["Manila", "Coron", "Coron", "El Nido", "Puerto Princesa", "Cebu City", "Siargao"],
  );
  const { id, ...copy } = trip.stops[2];
  assert.deepEqual({ ...copy, id: coron.id }, coron);
  assert.notEqual(id, coron.id);
  assert.ok(isTrip(trip));
  assert.equal(describeTrip(trip.stops).total, describeTrip(sample.stops).total);
  assert.equal(sample.stops.length, 6);
});

test("preview starts and ends at the right place, even for short trips", () => {
  const trip = describeTrip(sample.stops);
  assert.equal(trip.times.length, sample.stops.length);
  assert.equal(trip.duration, trip.times.at(-1));
  assert.equal(describeTrip([]).duration, 0);
  assert.equal(describeTrip(sample.stops.slice(0, 1)).duration, 0);
  const arc = curve({ x: 1, y: 2 }, { x: 101, y: 2 }, "plane");
  assert.equal(arc.at(0).x, 1);
  assert.ok(arc.at(0.5).y < 2);
  assert.equal(arc.at(1).x, 101);
  assert.equal(arc.path(1), arc.path());
});
