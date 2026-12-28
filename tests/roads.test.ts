import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { POST } from "../app/api/road/route";
import { FPS, INTRO, WIDTH, sequence } from "../lib/film/sequence";
import { trace } from "../lib/geometry";
import {
  compactRoad,
  decodeLine,
  encodeLine,
  headingOn,
  isRoads,
  positionOn,
  readRoadKey,
  roadKey,
  roadKeys,
  roadPaths,
  steadyOn,
} from "../lib/roads";
import { describeTrip, distance, sample, type Point } from "../lib/trip";

const [, , elNido, puerto] = sample.stops;
const key = roadKey(elNido, puerto)!;
// A road with wide curves and many small bends between two places.
function winding(from: Point, to: Point, count = 4000): Point[] {
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    const sway = 0.12 * Math.sin(t * 9) * Math.sin(Math.PI * t) + 0.002 * Math.sin(t * 700);
    return { lat: from.lat + (to.lat - from.lat) * t - sway, lng: from.lng + (to.lng - from.lng) * t + sway };
  });
}
const road = compactRoad(267, encodeLine(winding(elNido, puerto)));

test("encoded lines use the standard polyline format", () => {
  const points = [
    { lat: 38.5, lng: -120.2 },
    { lat: 40.7, lng: -120.95 },
    { lat: 43.252, lng: -126.453 },
  ];
  assert.equal(encodeLine(points), "_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  assert.deepEqual(decodeLine("_p~iF~ps|U_ulLnnqC_mqNvxq`@"), points);
});

test("car lookups use rounded positions", () => {
  assert.deepEqual(roadKeys(sample.stops), [undefined, undefined, "119.389,11.179;118.738,9.749", undefined, undefined]);
  assert.equal(roadKey({ lat: 0, lng: 181 }, { lat: -0.0001, lng: 10 }), "-179,0;10,0");
  assert.equal(roadKey(elNido, { ...elNido, lat: elNido.lat + 0.0001 }), undefined);
  assert.equal(readRoadKey("151.2093123,-33.8688197;151.1,-33.9"), "151.209,-33.869;151.1,-33.9");
  for (const text of [null, "", "1,2", "1,2;3", "1,2;3,4;5,6", "1,2;3,95", "1,2,3;4,5", ",;,", "a,b;c,d", "1,2;../x,4"])
    assert.equal(readRoadKey(text), undefined, String(text));
});

test("walks use a finer grid and never reuse the driving route for the same stops", () => {
  const first = { ...elNido, lat: -33.8676123, lng: 151.21121, mode: "walking" as const };
  const last = { ...puerto, lat: -33.8694, lng: 151.20785 };
  const walk = roadKey(first, last, "walking")!;
  const car = roadKey(first, last)!;
  assert.equal(walk, "walking:151.2112,-33.8676;151.2079,-33.8694");
  assert.equal(readRoadKey(walk), walk);
  assert.equal(readRoadKey("walking:1,2;3,999"), undefined);
  assert.equal(readRoadKey("walking:1,2;3,4/../bad"), undefined);
  assert.deepEqual(roadKeys([first, last]), [walk]);
  const detour = { km: 0.56, line: encodeLine([first, { ...first, lng: last.lng }, last]) };
  const trip = { name: "Sydney", stops: [first, last] };
  const film = sequence(trip, "km", { [car]: road, [walk]: detour });
  assert.ok(Math.abs(film.total - detour.km) < 0.001);
  assert.ok(film.legs[0].path && film.legs[0].seconds >= 1.6);
  assert.ok(!sequence(trip, "km", { [car]: road }).legs[0].path);
  assert.ok(!roadPaths([{ ...first, mode: "car" }, last], { [walk]: detour })[0]);
});

test("a saved route is much smaller and stays close to the road", () => {
  const full = winding(elNido, puerto);
  const kept = decodeLine(road.line);
  assert.ok(kept.length <= 2000 && kept.length > 100, `${kept.length} points`);
  let worst = 0;
  for (const p of full.filter((_, i) => i % 40 === 0)) {
    let near = Infinity;
    for (let i = 1; i < kept.length; i++)
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        const [a, b] = [kept[i - 1], kept[i]];
        near = Math.min(near, distance(p, { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t }));
      }
    worst = Math.max(worst, near);
  }
  assert.ok(worst < 0.1, `${worst} km off`);
  assert.ok(isRoads({ [key]: road, "1,2;3,4": null }));
  for (const bad of [null, [], { a: 1 }, { a: { km: -1, line: "a" } }, { a: { km: 5 } }]) assert.equal(isRoads(bad), false);
});

test("a road joins both pins, sets the distance and is ignored when the leg changes", () => {
  const paths = roadPaths(sample.stops, { [key]: road });
  assert.deepEqual(
    paths.map((p) => !!p),
    [false, false, true, false, false],
  );
  const path = paths[2]!;
  assert.deepEqual(path.points[0], { lat: elNido.lat, lng: elNido.lng });
  assert.deepEqual(path.points.at(-1), { lat: puerto.lat, lng: puerto.lng });
  assert.ok(Math.abs(path.km - 267) < 0.5);
  const straight = describeTrip(sample.stops);
  const byRoad = describeTrip(sample.stops, paths);
  assert.ok(Math.abs(byRoad.total - straight.total - (path.km - straight.distances[2])) < 1e-6);
  const changed = (stop: object) => sample.stops.map((s, i) => (i === 2 ? { ...s, ...stop } : s));
  assert.ok(!roadPaths(changed({ mode: "train" }), { [key]: road })[2]);
  assert.ok(!roadPaths(changed({ lat: 11.2 }), { [key]: road })[2]);
  assert.ok(!roadPaths(sample.stops, { [key]: null })[2]);
  assert.ok(!roadPaths(sample.stops, { [key]: { km: 5, line: "~~~" } })[2]);
});

test("a route that begins past the pin does not double back", () => {
  const from = { ...elNido, lat: 0, lng: 0.0004 },
    to = { ...puerto, lat: 0, lng: 0.0996 };
  const line = encodeLine([0, 0.03, 0.06, 0.1].map((lng) => ({ lat: 0.0002, lng })));
  const [path] = roadPaths([from, to], { [roadKey(from, to)!]: { km: 11.1, line } });
  const lngs = path!.points.map((p) => p.lng);
  assert.deepEqual(lngs, [...lngs].sort((a, b) => a - b));
});

test("a road across the date line stays in one piece", () => {
  const from = { ...elNido, lat: -16.8, lng: 179.9 },
    to = { ...puerto, lat: -16.8, lng: -179.9 };
  const line = encodeLine([179.9, 179.97, -179.96, -179.9].map((lng) => ({ lat: -16.8, lng })));
  const [path] = roadPaths([from, to], { [roadKey(from, to)!]: { km: 21.3, line } });
  assert.ok(Math.abs(path!.points.at(-1)!.lng - 180.1) < 1e-9);
  assert.ok(Math.abs(positionOn(path!, 0.5).lng - 180) < 0.01);
});

test("the video camera follows a winding road smoothly and keeps the car in view", () => {
  const film = sequence(sample, "km", { [key]: road });
  const plain = sequence(sample, "km");
  const leg = film.legs[2];
  assert.ok(film.total > plain.total + 90);
  assert.equal(film.frame(film.duration).km, film.total);
  assert.equal(leg.start, plain.legs[2].start);
  const first = film.frame(leg.start);
  assert.deepEqual([first.center.lat, first.center.lng], [elNido.lat, elNido.lng]);
  const pixels = (a: Point, b: Point, zoom: number) =>
    (Math.hypot(a.lng - b.lng, a.lat - b.lat) * 512 * 2 ** zoom) / 360 / WIDTH;
  const step = (f: typeof film, i: number) => {
    const [a, b] = [f.frame((i - 1) / FPS), f.frame(i / FPS)];
    return pixels(a.center, b.center, b.zoom);
  };
  let jump = 0,
    away = 0,
    usual = 0;
  for (let i = Math.ceil(INTRO * FPS) + 1; i < plain.arrival * FPS; i++) usual = Math.max(usual, step(plain, i));
  for (let i = Math.ceil(leg.start * FPS) + 1; i < (leg.start + leg.seconds) * FPS; i++) {
    const f = film.frame(i / FPS);
    jump = Math.max(jump, step(film, i));
    away = Math.max(away, pixels(positionOn(leg.path!, f.fraction), f.center, f.zoom));
  }
  assert.ok(jump < usual * 2, `moves ${jump} of the width in a frame, usually ${usual}`);
  assert.ok(away < 0.4, `car is ${away} of the width from the middle`);
});

test("the car turns through a hairpin over several frames", () => {
  const from = { ...elNido, lat: 10, lng: 120 },
    to = { ...puerto, lat: 10.002, lng: 120 };
  const line = encodeLine([[10, 120], [10, 120.05], [10.002, 120.05], [10.002, 120]].map(([lat, lng]) => ({ lat, lng })));
  const film = sequence({ name: "Hairpin", stops: [from, to] }, "km", { [roadKey(from, to)!]: { km: 11.2, line } });
  const [leg] = film.legs;
  let last: number | undefined,
    most = 0;
  for (let i = Math.ceil(leg.start * FPS); i < (leg.start + leg.seconds) * FPS; i++) {
    const angle = headingOn(leg.path!, film.frame(i / FPS).fraction);
    if (last !== undefined) most = Math.max(most, Math.abs(Math.atan2(Math.sin(angle - last), Math.cos(angle - last))));
    last = angle;
  }
  assert.ok(most < 1, `turns ${most} radians in a frame`);
  assert.ok(Math.sin(headingOn(leg.path!, 0)) > 0.99 && Math.sin(headingOn(leg.path!, 1)) < -0.99);
});

test("a traced line passes through its points and ends part way", () => {
  const line = trace([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 30 }], [0, 0.25, 1]);
  assert.equal(line.length, 40);
  assert.deepEqual([line.at(0.625).x, line.at(0.625).y], [10, 15]);
  assert.equal(line.path(0.625), "M0,0L10,0L10,15");
  assert.equal(line.path(1), "M0,0L10,0L10,30");
  const path = roadPaths(sample.stops, { [key]: road })[2]!;
  assert.deepEqual(steadyOn(path, 0, 0.1), positionOn(path, 0));
  assert.deepEqual(steadyOn(path, 1, 0.1), positionOn(path, 1));
});

const real = globalThis.fetch;
let asked: string[] = [];
function answer(reply: object, status = 200) {
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    return Response.json(reply, { status });
  }) as typeof fetch;
}
const ask = (leg: unknown, type = "application/json") =>
  POST(new Request("http://localhost/api/road", { method: "POST", headers: { "Content-Type": type }, body: JSON.stringify({ leg }) }));
const found = (off = 10) => ({
  code: "Ok",
  routes: [{ distance: 12000, geometry: encodeLine(winding(elNido, puerto, 50)) }],
  waypoints: [{ distance: off }, { distance: 3 }],
});

beforeEach(() => {
  asked = [];
  process.env.ROUTING_URL = "http://127.0.0.1:5000/route/v1/driving";
});

test("the road service gets rounded positions once and unusable routes are left out", async () => {
  try {
    answer(found());
    const { road: first } = await (await ask("119.3890123,11.1790456;118.7,9.7")).json();
    assert.equal(first.km, 12);
    assert.deepEqual(asked, [
      "http://127.0.0.1:5000/route/v1/driving/119.389,11.179;118.7,9.7?overview=full&geometries=polyline",
    ]);
    await ask("119.389,11.179;118.7,9.7");
    assert.equal(asked.length, 1);
    answer({ code: "NoRoute" }, 400);
    assert.deepEqual(await (await ask("151.2,-33.8;139.7,35.7")).json(), { road: null });
    answer(found(80000));
    assert.deepEqual(await (await ask("1,1;2,2")).json(), { road: null });
    answer({ message: "Busy" }, 502);
    assert.equal((await ask("3,3;4,4")).status, 503);
    asked = [];
    for (const response of [await ask("nowhere"), await ask({ from: 1 }), await ask("5,5;6,6", "text/plain")])
      assert.equal(response.status, 400);
    assert.equal(asked.length, 0);
  } finally {
    globalThis.fetch = real;
  }
});

test("the walking server receives only rounded coordinates and has its own cache", async () => {
  const prev = process.env.WALKING_ROUTING_URL;
  process.env.WALKING_ROUTING_URL = "http://127.0.0.1:5001/route/v1/foot/";
  try {
    answer(found());
    await ask("walking:11.123456,12;13,14");
    await ask("walking:11.1235,12;13,14");
    await ask("11.1235,12;13,14");
    assert.equal(asked.length, 2);
    assert.ok(asked[0].startsWith("http://127.0.0.1:5001/route/v1/foot/11.1235,12;13,14?"));
    assert.ok(asked[1].includes("/route/v1/driving/"));
    answer(found(500));
    assert.deepEqual(await (await ask("walking:1,1;2,2")).json(), { road: null });
  } finally {
    if (prev === undefined) delete process.env.WALKING_ROUTING_URL;
    else process.env.WALKING_ROUTING_URL = prev;
    globalThis.fetch = real;
  }
});

test("the shared road server gets at most ten requests a minute", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  delete process.env.ROUTING_URL;
  try {
    answer(found());
    let sent = 0;
    for (let i = 0; i < 40; i++) {
      const response = await ask(`${20 + i},1;${20 + i},2`);
      if (response.status === 200) sent++;
      else assert.ok(Number(response.headers.get("Retry-After")) >= 1);
      t.mock.timers.tick(1100);
    }
    assert.equal(sent, 10);
    assert.ok(asked[0].startsWith("https://routing.openstreetmap.de/routed-car/route/v1/driving/20,1;20,2?"));
    t.mock.timers.tick(30000);
    assert.equal((await ask("80,1;80,2")).status, 200);
    assert.equal((await ask("81,1;81,2")).status, 429);
  } finally {
    globalThis.fetch = real;
  }
});
