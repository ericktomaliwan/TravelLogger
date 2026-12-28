import { test } from "node:test";
import assert from "node:assert/strict";
import { atSpeed, fit } from "../lib/film/fit";
import { nameOpacity, separate } from "../lib/film/names";
import { FPS, INTRO, OUTRO, WIDTH, sequence, travel } from "../lib/film/sequence";
import { duplicateStop, sample } from "../lib/trip";

test("globe, travel and recap shots use the same timestamps at every playback speed", () => {
  const film = sequence(sample, "km");
  assert.equal(film.frame(0).intro, 0);
  assert.equal(film.frame(INTRO).intro, 1);
  assert.ok(Math.abs(film.arrival + OUTRO - film.duration) < 1e-8);
  assert.ok(Math.abs(film.duration * FPS - Math.round(film.duration * FPS)) < 1e-8);
  assert.equal(film.frame(film.duration).outro, 1);
  assert.equal(film.frame(film.duration).km, film.total);
  for (const leg of film.legs) {
    const departure = film.frame(leg.start);
    assert.equal(departure.fraction, 0);
    assert.equal(departure.center.lat, leg.from.lat);
    assert.equal(departure.center.lng, leg.from.lng);
    assert.ok(Math.abs(film.frame(leg.start + leg.seconds / 2).fraction - 0.5) < 1e-8);
  }
});

test("interpolation takes the short crossing near the date line", () => {
  const middle = travel({ lng: 179, lat: 22 }, { lng: 181, lat: 22 }, 0.5);
  assert.ok(Math.abs(middle.lng - 180) < 1e-6);
  assert.ok(middle.lat >= 22);
});

test("a city walk with a repeat visit counts each place once and keeps a stable zoom", () => {
  const base = { ...sample.stops[0], lat: -33.867, lng: 151.208, country: "AU" };
  const stops = Array.from({ length: 15 }, (_, i) => ({
    ...base,
    id: String(i),
    name: "Shop " + i,
    lat: base.lat + i * 0.001,
  }));
  stops[14] = { ...base, id: "14", name: stops[0].name };
  const film = sequence({ name: "Sydney", stops }, "km");
  assert.deepEqual(film.stats.slice(0, 3), [
    { value: 14, label: "PLACES" },
    { value: 14, label: "FLIGHTS" },
    { value: 1, label: "COUNTRY" },
  ]);
  for (let i = 0; i < film.duration * FPS; i++) {
    const f = film.frame(i / FPS);
    assert.ok(f.zoom <= 14);
    assert.ok(Number.isFinite(f.center.lat + f.center.lng));
  }
});

test("a duplicated stop holds the camera instead of diving to street level", () => {
  const steepest = (trip: typeof sample) => {
    const film = sequence(trip, "km");
    let most = 0;
    for (let i = Math.ceil(INTRO * FPS) + 1; i < film.arrival * FPS; i++)
      most = Math.max(most, Math.abs(film.frame(i / FPS).zoom - film.frame((i - 1) / FPS).zoom));
    return most;
  };
  for (const { id, name } of sample.stops) {
    const change = steepest(duplicateStop(sample, id));
    assert.ok(change < steepest(sample) * 2, `${name} zooms ${change} in one frame`);
  }
  // A trip that never leaves its first place still plays.
  const still = sequence({ ...sample, stops: duplicateStop(sample, "manila").stops.slice(0, 2) }, "km");
  for (let i = 0; i < still.duration * FPS; i++) {
    const { center, zoom } = still.frame(i / FPS);
    assert.ok(Number.isFinite(center.lat + center.lng + zoom));
  }
});

const tour = {
  name: "World",
  stops: Array.from({ length: 30 }, (_, i) => ({
    ...sample.stops[0],
    id: String(i),
    name: "Stop " + i,
    lat: 45 * Math.sin(i * 1.7),
    lng: ((i * 12 + 180) % 360) - 180,
  })),
};

test("a fitted video plays the whole film forward in exactly the chosen length", () => {
  for (const trip of [sample, tour]) {
    const film = sequence(trip, "km");
    for (const seconds of [3, 5, 10, 20, 30, 180]) {
      const cut = fit(film, seconds);
      assert.equal(cut.duration, seconds);
      assert.equal(cut.frame(0).time, 0);
      assert.ok(Math.abs(cut.frame(seconds).time - film.duration) < 1e-6);
      assert.equal(cut.frame(seconds).outro, 1);
      assert.equal(cut.frame(seconds).km, film.total);
      let last = -1;
      for (let i = 0; i < seconds * FPS; i++) {
        const { time } = cut.frame(i / FPS);
        assert.ok(time > last, `${seconds}s video moves forward at frame ${i}`);
        last = time;
      }
    }
  }
});

test("a short video of a long trip keeps a steady camera and a readable end card", () => {
  const film = sequence(tour, "km");
  function measure(seconds: number, frame: (t: number) => ReturnType<typeof film.frame>) {
    let jump = 0,
      card = 0;
    for (let i = 1; i < seconds * FPS; i++) {
      const a = frame((i - 1) / FPS),
        b = frame(i / FPS);
      const pixels = (512 * 2 ** b.zoom) / 360 / WIDTH;
      jump = Math.max(jump, Math.hypot(b.center.lng - a.center.lng, b.center.lat - a.center.lat) * pixels);
      if (b.time - film.arrival > 2.27) card += 1 / FPS;
    }
    return { jump, card };
  }
  for (const seconds of [5, 10, 20]) {
    const plain = measure(seconds, atSpeed(film, film.duration / seconds).frame);
    const fitted = measure(seconds, fit(film, seconds).frame);
    assert.ok(fitted.jump < 0.15 && fitted.jump < plain.jump / 2, `${seconds}s jump ${fitted.jump}`);
    assert.ok(fitted.card > 0.65, `${seconds}s end card ${fitted.card}`);
  }
});

test("the closing credit stays readable at every length and speed", () => {
  const film = sequence(sample, "km");
  const cuts = [3, 5, 10, 30].map((seconds) => fit(film, seconds));
  for (const cut of [...cuts, atSpeed(film, 1), atSpeed(film, 2)]) {
    assert.equal(cut.frame(0).closing, 0);
    assert.equal(cut.frame(cut.duration - 2).closing, 1);
    assert.equal(cut.frame(cut.duration).closing, 1);
  }
});

test("place names stay up long enough to read at every length and speed", () => {
  const film = sequence(sample, "km");
  function readable(cut: ReturnType<typeof atSpeed>, i: number) {
    let frames = 0;
    for (let n = 0; n < cut.duration * FPS; n++) {
      const { clock, names } = cut.frame(n / FPS);
      if (nameOpacity(clock.now, clock.stops, i) * names > 0.7) frames++;
    }
    return frames / FPS;
  }
  const cuts = [atSpeed(film, 1), atSpeed(film, 2), ...[5, 10, 30].map((seconds) => fit(film, seconds))];
  for (const cut of cuts)
    for (let i = 1; i < film.stops.length; i++)
      assert.ok(readable(cut, i) > 1.4, `${cut.duration}s video, stop ${i}: ${readable(cut, i)}s`);
});

test("each name follows the moment its stop is reached in the video", () => {
  const film = sequence(sample, "km");
  for (const cut of [atSpeed(film, 2), fit(film, 5), fit(film, 10), fit(film, 40)]) {
    const { stops } = cut.frame(0).clock;
    for (const [i, seconds] of stops.entries()) {
      assert.ok(Math.abs(cut.frame(seconds).time - film.times[i]) < 1e-6);
      assert.equal(nameOpacity(seconds, stops, i), 1);
    }
  }
});

test("an older name gives way where it would touch a newer one", () => {
  const name = { x: 100, y: 100, w: 120, h: 34, opacity: 1 };
  assert.deepEqual(separate([name, { ...name, y: 120 }]), [0, 1]);
  assert.deepEqual(separate([name, { ...name, y: 180 }]), [1, 1]);
  assert.deepEqual(separate([name, { ...name, opacity: 0 }]), [1, 0]);
  // The first does not come back while the second is itself hidden by the third.
  assert.deepEqual(separate([name, { ...name, x: 180 }, { ...name, x: 260 }]), [0, 0, 1]);
});

test("slowing a short trip down leaves its camera path alone", () => {
  const film = sequence(sample, "km");
  const cut = fit(film, film.duration * 2);
  for (const t of [0, 3, 8, 14]) {
    const { center, zoom } = film.frame(t);
    assert.deepEqual(cut.frame(t * 2).center, center);
    assert.equal(cut.frame(t * 2).zoom, zoom);
  }
});
