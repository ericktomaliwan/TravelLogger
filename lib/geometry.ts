import type { Mode } from "./trip";

export type Pixel = { x: number; y: number };

export function curve(start: Pixel, end: Pixel, mode: Mode) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  // Bend flights toward the top of the viewport. Keep ground travel close to a straight line.
  const bend = (dx < 0 ? -1 : 1) * (mode === "plane" ? 0.38 : mode === "boat" ? 0.12 : 0.035);
  const cx = (start.x + end.x) / 2 + dy * bend;
  const cy = (start.y + end.y) / 2 - dx * bend;
  function at(t: number) {
    const u = 1 - t;
    return {
      x: u * u * start.x + 2 * u * t * cx + t * t * end.x,
      y: u * u * start.y + 2 * u * t * cy + t * t * end.y,
      angle:
        (Math.atan2(u * (cy - start.y) + t * (end.y - cy), u * (cx - start.x) + t * (end.x - cx)) * 180) /
          Math.PI +
        90,
    };
  }
  function path(t = 1) {
    const p = at(t);
    return `M${start.x},${start.y} Q${start.x + t * (cx - start.x)},${start.y + t * (cy - start.y)} ${p.x},${p.y}`;
  }
  return { at, path, length: Math.hypot(dx, dy) };
}

// Finds a share of the journey among the shares at which each point is reached.
export function locate(along: number[], t: number) {
  let low = 0,
    high = along.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (along[middle] <= t) low = middle;
    else high = middle;
  }
  const size = along[high] - along[low];
  return { i: low, f: size ? Math.max(0, Math.min(1, (t - along[low]) / size)) : 0 };
}

// A line through many points that works like a curve.
export function trace(points: Pixel[], along: number[]) {
  function at(t: number) {
    const { i, f } = locate(along, t);
    const a = points[i],
      b = points[i + 1];
    return {
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 90,
    };
  }
  function path(t = 1) {
    const gone = t < 1 ? [...points.filter((_, i) => along[i] < t), at(t)] : points;
    return "M" + gone.map((p) => `${p.x},${p.y}`).join("L");
  }
  const length = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0);
  return { at, path, length };
}

type Box = Pixel & { w: number; h: number };

function collides(a: Box, b: Box) {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 5 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 5;
}

// Prefer labels above pins. Change sides near another stop, a vehicle or the map edge.
export function placeLabels(
  points: Pixel[],
  names: string[],
  vehicles: Pixel[],
  paths: Pixel[],
  width: number,
  height: number,
) {
  const compact = width < 650 || height < 470;
  const margin = compact ? 9 : 15;
  const gap = compact ? 12 : 18;
  const bottom = height - (width < 660 ? 100 : 114);
  const used: Box[] = [
    ...points.map((p) => ({ ...p, w: 14, h: 14 })),
    ...vehicles.map((p) => ({ ...p, w: compact ? 19 : 30, h: compact ? 19 : 30 })),
    { x: width - (compact ? 28 : 45), y: bottom - 90, w: compact ? 50 : 64, h: 180 },
    { x: 70, y: compact ? 28 : 50, w: compact ? 110 : 145, h: 50 },
    { x: width - 70, y: compact ? 28 : 50, w: compact ? 110 : 145, h: 50 },
  ];
  return points.map((p, index) => {
    const h = compact ? 28 : 37;
    const w = Math.min(
      compact ? 130 : 200,
      (compact ? 17 : 54) + names[index].length * (compact ? 6.4 : 8.4),
    );
    const dx = gap + w / 2,
      dy = gap + h / 2;
    const options = [
      [0, -dy],
      [-dx, 0],
      [dx, 0],
      [0, dy],
      [-dx / 2, -dy],
      [dx / 2, -dy],
      [-dx / 2, dy],
      [dx / 2, dy],
      [-dx, -dy],
      [dx, -dy],
      [-dx, dy],
      [dx, dy],
    ];
    let fallback: Box | undefined;
    for (const [x, y] of options) {
      const box = { x: p.x + x, y: p.y + y, w, h };
      if (Math.abs(x) < dx) box.x = Math.max(w / 2 + margin, Math.min(box.x, width - w / 2 - margin));
      if (
        box.x < w / 2 + margin ||
        box.x > width - w / 2 - margin ||
        box.y < h / 2 + margin ||
        box.y > bottom - h / 2 ||
        used.some((other) => collides(box, other))
      )
        continue;
      fallback ??= box;
      if (!paths.some((path) => collides(box, { ...path, w: 2, h: 2 }))) {
        fallback = box;
        break;
      }
    }
    if (!fallback || p.x < -8 || p.x > width + 8) return null;
    used.push(fallback);
    return { x: fallback.x - p.x, y: fallback.y - p.y };
  });
}
