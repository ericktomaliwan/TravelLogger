import { INTRO, clamp, ease, mix, zoomFor, type Film, type Frame } from "./sequence";

export const LENGTHS = [5, 10, 20, 30];
export const MIN_LENGTH = 3;
export const MAX_LENGTH = 180;

// A cut plays the film over a given number of seconds of video.
export type Cut = { duration: number; frame: (seconds: number) => Frame };

// The closing credit appears with the end card, and early enough to read in a short video.
function closing(seconds: number, duration: number, arrival: number) {
  return ease((seconds - Math.min(arrival, duration - 2.3)) / 0.3);
}

export function atSpeed(film: Film, speed: number): Cut {
  const duration = film.duration / speed;
  const stops = film.times.map((t) => t / speed);
  return {
    duration,
    frame: (seconds) => ({
      ...film.frame(seconds * speed),
      clock: { now: seconds, stops },
      closing: closing(seconds, duration, film.arrival / speed),
    }),
  };
}

const HOLD = 0.85;

// Fit the whole film into an exact length. The legs take most of any speed-up, so the
// opening and the end card stay readable.
export function fit(film: Film, duration: number): Cut {
  const rate = film.duration / duration;
  if (rate <= 1) return { ...atSpeed(film, rate), duration };
  const pullOut = film.duration - film.arrival - HOLD;
  const hold = Math.min(HOLD, duration * 0.15);
  const ends = clamp(duration * 0.25, (INTRO + pullOut) / rate, INTRO + pullOut) / (INTRO + pullOut);
  // Matching points on the video and film timelines.
  const video = [0, INTRO * ends, duration - hold - pullOut * ends, duration - hold, duration];
  const source = [0, INTRO, film.arrival, film.duration - HOLD, film.duration];
  function at(seconds: number) {
    const i = clamp(
      video.findLastIndex((t) => t <= seconds),
      0,
      video.length - 2,
    );
    return mix(source[i], source[i + 1], clamp((seconds - video[i]) / (video[i + 1] - video[i])));
  }

  // Following every short leg would shake the camera. The less time each leg gets, the more
  // the camera averages its path over the surrounding moments and widens to keep them in view.
  const perLeg = (video[2] - video[1]) / film.legs.length;
  const steady = clamp((rate - 1) * 2) * (1 - ease((perLeg - 0.35) / 0.75));
  // Names overlap in time, so they stay readable on legs too brief for the vehicle to settle.
  const settle = ease((perLeg - 0.25) / 0.25);
  const names = ease((perLeg - 0.12) / 0.08);
  const stops = film.times.map((t) =>
    mix(video[1], video[2], (t - INTRO) / (film.arrival - INTRO)),
  );
  function frame(seconds: number): Frame {
    const shot = {
      ...film.frame(at(seconds)),
      clock: { now: seconds, stops },
      names,
      settle,
      closing: closing(seconds, duration, video[2]),
    };
    if (!steady) return shot;
    const reach = Math.max(0, Math.min(0.75 * steady, seconds, duration - seconds));
    const near = Array.from({ length: 25 }, (_, i) => {
      const offset = (i - 12) / 12;
      return { ...film.frame(at(seconds + offset * reach)), weight: 1.04 - Math.abs(offset) };
    });
    const weight = near.reduce((sum, f) => sum + f.weight, 0);
    const mean = (value: (f: Frame) => number) =>
      near.reduce((sum, f) => sum + value(f) * f.weight, 0) / weight;
    const center = { lat: mean((f) => f.center.lat), lng: mean((f) => f.center.lng) };
    // Weighting the distances lets places enter and leave the view without a jolt.
    const spread = (value: (f: Frame) => number) => 222.64 * mean((f) => value(f) ** 4) ** 0.25;
    const across = spread((f) => f.focus.lng - center.lng) * Math.cos((center.lat * Math.PI) / 180);
    const down = spread((f) => f.focus.lat - center.lat);
    const km = Math.max(across * 1.6, down, 1);
    const zoom = Math.min(
      mean((f) => f.zoom),
      zoomFor(km, center.lat),
    );
    // Tilting a whole globe pushes it down the frame, so look straight at it when zoomed out.
    const level = steady * (1 - ease((zoom - 1.5) / 3));
    return {
      ...shot,
      center,
      zoom,
      pitch: mean((f) => f.pitch) * (1 - 0.7 * level),
      bearing: mean((f) => f.bearing),
    };
  }
  return { duration, frame };
}
