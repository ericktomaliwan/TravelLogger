import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeLine, roadKey } from "../lib/roads";
import { fileName, isTrip, sample } from "../lib/trip";
import { readTripFile, writeTripFile } from "../lib/trip-file";

const [, , elNido, puerto] = sample.stops;
const key = roadKey(elNido, puerto)!;
const roads = { [key]: { km: 267, line: encodeLine([elNido, puerto]) } };
const plain = (trip: typeof sample) => ({ ...trip, stops: trip.stops.map((s) => ({ ...s, id: "" })) });

test("an exported trip comes back the same, with its road routes", () => {
  const file = readTripFile(writeTripFile(sample, roads));
  assert.deepEqual(plain(file.trip), plain(sample));
  assert.deepEqual(file.roads, roads);
  assert.ok(isTrip(file.trip));
  assert.ok(!writeTripFile(sample, {}).includes("roads"));
  const twice = { ...sample, stops: [sample.stops[0], { ...sample.stops[0], id: "again" }] };
  assert.ok(isTrip(readTripFile(writeTripFile(twice, {})).trip));
});

test("a walking trip retains its mode and only its pedestrian path", () => {
  const trip = { name: "Walk", stops: [{ ...elNido, mode: "walking" as const }, puerto] };
  const walk = roadKey(elNido, puerto, "walking")!;
  const file = readTripFile(writeTripFile(trip, { ...roads, [walk]: roads[key] }));
  assert.equal(file.trip.stops[0].mode, "walking");
  assert.deepEqual(Object.keys(file.roads), [walk]);
  assert.ok(isTrip(file.trip));
});

test("a trip written by hand needs only names and coordinates", () => {
  const { trip, roads: none } = readTripFile(
    '{"stops":[{"name":" Tokyo ","lat":35.68,"lng":139.69,"country":"jp","extra":1},{"name":"Pin","lat":0,"lng":0,"country":"Japan","mode":"train"}]}',
  );
  assert.equal(trip.name, "Imported trip");
  assert.deepEqual(plain(trip).stops, [
    { id: "", name: "Tokyo", address: "35.68000, 139.69000", country: "JP", lat: 35.68, lng: 139.69, mode: "car" },
    { id: "", name: "Pin", address: "0.00000, 0.00000", lat: 0, lng: 0, mode: "train" },
  ]);
  assert.deepEqual(none, {});
  assert.ok(isTrip(trip));
});

test("unusable files are refused with a reason", () => {
  const stops = (...list: object[]) => JSON.stringify({ stops: list });
  const good = { name: "Manila", lat: 14.6, lng: 121 };
  for (const [text, reason] of [
    ["", /valid JSON/],
    ["{", /valid JSON/],
    ["null", /no places/],
    ["[]", /no places/],
    ["{}", /no places/],
    [stops(), /no places/],
    ['{"trip":{"stops":"x"}}', /no places/],
    [JSON.stringify({ version: 2, trip: sample }), /newer version/],
    [stops(good, { lat: 1, lng: 1 }), /^Place 2 has no name/],
    [stops({ ...good, lat: 91 }), /^Place 1 \(Manila\) needs a lat/],
    [stops({ ...good, lng: "121" }), /needs a lat/],
    [stops({ ...good, mode: "bike" }), /unknown mode. Use plane, boat, car, train, walking/],
    [stops({ ...good, mode: "toString" }), /unknown mode/],
    [stops(...Array(501).fill(good)), /up to 500/],
  ] as const)
    assert.throws(() => readTripFile(text), { message: reason }, text.slice(0, 60));
});

test("road routes that do not fit the trip are dropped", () => {
  const file = JSON.parse(writeTripFile(sample, { ...roads, "1,2;3,4": null }));
  assert.deepEqual(Object.keys(readTripFile(JSON.stringify(file)).roads), [key]);
  file.roads[key].km = -1;
  assert.deepEqual(readTripFile(JSON.stringify(file)).roads, {});
});

test("file names keep letters and digits of any language", () => {
  assert.equal(fileName("Japan & Korea 2026!"), "Japan-Korea-2026");
  assert.equal(fileName("../東京 旅行"), "東京-旅行");
  assert.equal(fileName("!!!"), "Trip");
});
