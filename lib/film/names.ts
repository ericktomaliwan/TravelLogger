import { clamp, ease } from "./sequence";

// Seconds of video a name stays up after its stop is reached.
const LINGER = 1.5;
const FADE = 0.35;

// How visible the name of stop i is. Everything is in seconds of video, so names stay
// readable however much the trip is sped up.
export function nameOpacity(now: number, stops: number[], i: number) {
  const arrive = stops[i];
  const before = i ? arrive - stops[i - 1] : 0;
  const after = i < stops.length - 1 ? stops[i + 1] - arrive : Infinity;
  // It comes in halfway through the approach, when the place itself comes into view.
  const show = i ? ease((now - arrive + before * 0.48) / clamp(before * 0.3, 0.2, FADE)) : 1;
  if (after === Infinity) return show;
  // On long legs it stays until the place leaves the view. On very short ones it goes
  // sooner, so that only the last few names are up together.
  const linger = Math.min(Math.max(LINGER, after * 0.45), after * 3.5);
  return show * (1 - ease((now - arrive - linger) / clamp(linger * 0.3, 0.2, FADE)));
}

export type Name = { x: number; y: number; w: number; h: number; opacity: number };

// Where two names would touch, the older one gives way to the newer. Names are in the
// order of the trip. A newer name counts even while it gives way itself, so an older one
// does not come back when that happens.
export function separate(names: Name[]) {
  return names.map((a, i) =>
    names.slice(i + 1).reduce((opacity, b) => {
      const across = Math.abs(a.x - b.x) - (a.w + b.w) / 2;
      const down = Math.abs(a.y - b.y) - (a.h + b.h) / 2;
      // Names mostly sweep past each other sideways, so that takes a longer fade. Stacked
      // names can sit close together.
      const touch = Math.min(ease((28 - across) / 25), ease((10 - down) / 9));
      return opacity * (1 - touch * clamp(b.opacity * 1.6));
    }, a.opacity),
  );
}
