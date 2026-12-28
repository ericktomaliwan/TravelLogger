import * as maplibregl from "../maplibre";
import type { Map as MapLibre } from "maplibre-gl";
import { detailLayers, detailSource, satelliteTiles } from "../map-style";
import { headingOn, pixelKm, positionOn } from "../roads";
import { distance, type Point } from "../trip";
import { WIDTH, HEIGHT, SCALE, INTRO, clamp, ease, mix, travel, type Film, type Frame } from "./sequence";
import { nameOpacity, separate } from "./names";
import { marker, label, labelBox, counter, vehicle, caption, recap, credits } from "./art";

function project(map: MapLibre, pos: Point) {
  const lng = pos.lng + 360 * Math.round((map.getCenter().lng - pos.lng) / 360);
  const { x, y } = map.project([lng, pos.lat]);
  // Places behind the globe get a position too. Mapping it back to the ground lands on
  // the near side instead, which tells them apart.
  const { lat, lng: groundLng } = map.unproject([x, y]);
  return { x, y, hidden: !(distance({ lat, lng: groundLng }, pos) < 300) };
}

function drawTrip(ctx: CanvasRenderingContext2D, map: MapLibre, film: Film, f: Frame) {
  const { time, i: active, fraction } = f;
  const { stops, legs, arrival, times } = film;
  const after = time - arrival;
  const first = stops[0];
  const tail = stops.length - 1;
  if (first.country && time < INTRO + 0.45)
    caption(ctx, first.country, ease((time - 0.5) * 3) * (1 - ease((time - INTRO + 0.15) / 0.6)));
  if (time < INTRO - 0.7) return;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  let walker: { x: number; y: number; size: number } | undefined;
  for (let i = 0; i <= active && time >= INTRO; i++) {
    const leg = legs[i];
    const { from, to, path, color } = leg;
    const p0 = project(map, from),
      p1 = project(map, to);
    const span = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const lift = from.mode === "plane" ? Math.min(span * 0.21, 0.32 * HEIGHT) : 0;
    const vertical = span ? Math.abs(p1.y - p0.y) / span : 0;
    function sample(t: number) {
      const p = project(map, path ? positionOn(path, t) : travel(from, to, t));
      const arc = 4 * t * (1 - t);
      return {
        x: p.x + arc * lift * vertical * 0.85 * (i % 2 ? 1 : -1),
        y: p.y - arc * lift * (1 - 0.55 * vertical),
        hidden: p.hidden,
      };
    }
    const end = active === i ? fraction : 1;
    const steps = Math.max(2, Math.ceil(64 * end));
    // Bends smaller than a quarter of a pixel would not show.
    const fine = pixelKm(map.getZoom(), from.lat) / 4;
    const parts = path
      ? [...path.along.filter((t, k) => t < end && path.detail[k] >= fine), end]
      : Array.from({ length: steps + 1 }, (_, k) => (end * k) / steps);
    ctx.beginPath();
    let drawing = false;
    for (const t of parts) {
      const p = sample(t);
      if (!p.hidden && drawing) ctx.lineTo(p.x, p.y);
      else if (!p.hidden) ctx.moveTo(p.x, p.y);
      drawing = !p.hidden;
    }
    if (from.mode === "walking") ctx.setLineDash([0.5, 7]);
    ctx.strokeStyle = "#081f3380";
    ctx.lineWidth = 4.3;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.75;
    ctx.stroke();
    if (from.mode === "walking") ctx.setLineDash([]);
    if (i !== active || after >= 0 || end <= 0) continue;
    const tip = sample(end);
    if (tip.hidden) continue;
    let ahead = tip,
      behind = tip;
    if (path) {
      // Head where the road leads overall. Turning into every bend would look like shaking.
      const heading = headingOn(path, end);
      const { lat, lng } = positionOn(path, end);
      const step = (pixelKm(map.getZoom(), lat) * 20) / 111.32;
      const east = (Math.sin(heading) * step) / Math.cos((lat * Math.PI) / 180);
      ahead = project(map, { lat: lat + Math.cos(heading) * step, lng: lng + east });
    } else behind = sample(Math.max(0, end - 0.012));
    const angle = Math.atan2(ahead.y - behind.y, ahead.x - behind.x) + Math.PI / 2;
    // Vehicles shrink into each stop. Stops too brief for a name would only make them flicker.
    const grow = ease(Math.min(end, 1 - end) * (span < 100 ? 5 : 11));
    const scale = from.mode === "walking" ? 0.82 + 0.24 * clamp(span / 160) : 0.45 + 0.62 * clamp(span / 285);
    const size = scale * mix(1, grow, f.settle);
    if (from.mode === "walking") walker = { x: tip.x, y: tip.y, size };
    vehicle(ctx, from.mode, tip.x, tip.y, angle, size, f.clock.now - f.clock.stops[i]);
  }

  const names = [];
  for (let i = 0; i < stops.length; i++) {
    const next = i === active + 1 && fraction > 0.52;
    const reached = time >= times[i] || !i;
    if (!next && !reached) continue;
    const { x, y, hidden } = project(map, stops[i]);
    if (hidden) continue;
    const color = legs[i - 1]?.color ?? "#42c271";
    marker(ctx, x, y, 1 - ease(Math.abs(time - times[i]) / 0.52), color);
    const show = i ? 1 : ease((time - INTRO + 0.66) / 0.4);
    const final = i === 0 || i === tail ? f.outro : 0;
    // A name waits at the edge of the frame, fading as its place moves further out of view.
    const outside = Math.max(-x, x - WIDTH, -y, y - HEIGHT);
    const edge = 1 - ease((outside + 5) / 85);
    const opacity = Math.max(final, show * nameOpacity(f.clock.now, f.clock.stops, i) * f.names) * edge;
    if (opacity <= 0) continue;
    const place = labelBox(ctx, stops[i], x, y, (0.9 + 0.1 * opacity) * (1 - 0.22 * f.outro));
    // Alternate sides along short walks. Fade a name if the path bends underneath it.
    if (legs[i]?.from.mode === "walking" || legs[i - 1]?.from.mode === "walking") {
      const side = i % 2 ? 1 : -1;
      const shift = side * (place.w / 2 + 21);
      const room = side === 1 ? WIDTH - x : x;
      const beside = ease((room - place.w - 6) / 28);
      place.x = mix(place.x, x + shift, beside);
      place.y = clamp(y - mix(44, 6, beside), 27, HEIGHT - 45);
    }
    let visible = opacity;
    if (walker) {
      const dx = Math.abs(place.x - walker.x) - place.w / 2 - walker.size * 12;
      const dy = Math.abs(place.y - walker.y) - place.h / 2 - walker.size * 20;
      visible *= 1 - ease(walker.size * 3) * (1 - ease((Math.max(dx, dy) + 6) / 13));
    }
    names.push({ ...place, color, opacity: visible });
  }
  let counterOpacity = 1;
  for (const [n, opacity] of separate(names).entries()) {
    const { x, y, color } = names[n];
    if (Math.abs(x - WIDTH / 2) < 140)
      counterOpacity *= 1 - opacity * (1 - ease((Math.abs(y + 6 - HEIGHT * 0.665) - 26) / 20));
    label(ctx, names[n], color, opacity);
  }
  if (time > INTRO && after < 0.78)
    counter(
      ctx,
      f.km,
      film.units,
      counterOpacity * ease((time - INTRO) * 3) * (1 - ease((after + 0.1) / 0.88)),
    );
  if (after > 1.55) recap(ctx, film.stats, ease((after - 1.55) / 0.72));
}

function draw(ctx: CanvasRenderingContext2D, map: MapLibre, film: Film, f: Frame) {
  const w = WIDTH * SCALE,
    h = HEIGHT * SCALE;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#191a1e";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(map.getCanvas(), 0, 0, w, h);
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  // Shade the edges of the frame to keep white labels and the final statistics readable.
  const light = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  light.addColorStop(0, "rgba(4,11,23,0.22)");
  light.addColorStop(0.35, "rgba(4,11,23,0.01)");
  light.addColorStop(0.64, "rgba(4,11,23,0.03)");
  light.addColorStop(1, `rgba(4,11,23,${0.42 + 0.3 * f.outro})`);
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  drawTrip(ctx, map, film, f);
  credits(ctx, f.closing, !!detailSource && f.zoom >= 10);
}

// A private, non-interactive globe is rendered at the same aspect and pixel
// dimensions for preview and encoding. No controls or DOM snapshots enter the video.
export function createRenderer(
  host: HTMLDivElement,
  canvas: HTMLCanvasElement,
  film: Film,
  buffering: (active: boolean) => void,
) {
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Unable to create the video canvas.");
  const start = film.frame(0);
  // Keep a lower-resolution view of the same region underneath the current
  // satellite tiles. Fast zooms can then cross multiple zoom levels without gaps.
  const overview = Math.max(5, Math.floor(film.frame(film.duration).zoom) - 1);
  const map = new maplibregl.Map({
    container: host,
    style: {
      version: 8,
      projection: { type: "globe" },
      sources: {
        osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
        world: {
          type: "raster",
          tiles: [new URL("/earth-2016.jpg", location.href).href],
          tileSize: 512,
          maxzoom: 0,
        },
        overview: { type: "raster", tiles: [satelliteTiles], tileSize: 512, maxzoom: overview },
        earth: { type: "raster", tiles: [satelliteTiles], tileSize: 324, maxzoom: 14 },
        // Request the next zoom level to match the high pixel density of the MP4.
        ...(detailSource ? { detail: { ...detailSource, tileSize: 128 } } : {}),
      },
      layers: [
        {
          id: "world",
          type: "raster",
          source: "world",
          maxzoom: 8.5,
          paint: {
            "raster-saturation": 0.18,
            "raster-brightness-min": 0.025,
            "raster-fade-duration": 0,
          },
        },
        {
          id: "overview",
          type: "raster",
          source: "overview",
          minzoom: Math.min(overview, 8),
          paint: {
            "raster-saturation": 0.18,
            "raster-brightness-min": 0.025,
            "raster-fade-duration": 0,
          },
        },
        {
          id: "earth",
          type: "raster",
          source: "earth",
          minzoom: 4.2,
          paint: {
            "raster-opacity": ["interpolate", ["linear"], ["zoom"], 4.2, 0, 4.85, 1],
            "raster-saturation": 0.18,
            "raster-brightness-min": 0.025,
            "raster-fade-duration": 0,
          },
        },
        // Vector water hides the ocean seams between Sentinel scenes at regional scales.
        {
          id: "coast",
          type: "fill",
          source: "osm",
          "source-layer": "water",
          minzoom: 3.5,
          maxzoom: 11,
          filter: ["!=", ["get", "brunnel"], "tunnel"],
          paint: {
            "fill-color": "#0b3452",
            "fill-opacity": ["interpolate", ["linear"], ["zoom"], 3.5, 0, 5.5, 0.89, 9, 0.89, 11, 0],
          },
        },
        {
          id: "blocks",
          type: "fill-extrusion",
          source: "osm",
          "source-layer": "building",
          minzoom: 13,
          layout: { visibility: detailSource ? "none" : "visible" },
          paint: {
            "fill-extrusion-color": "#bcbab1",
            "fill-extrusion-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0, 13.9, 0.48],
            "fill-extrusion-height": ["min", 95, ["coalesce", ["get", "render_height"], 10]],
            "fill-extrusion-base": 0,
          },
        },
        ...detailLayers,
      ],
      transition: { duration: 0, delay: 0 },
    },
    zoom: start.zoom,
    minZoom: -2,
    center: start.center,
    bearing: start.bearing,
    pitch: 0,
    interactive: false,
    attributionControl: false,
    trackResize: false,
    pixelRatio: SCALE,
    cancelPendingTileRequestsWhileZooming: false,
    maxTileCacheSize: 360,
    fadeDuration: 0,
    canvasContextAttributes: { preserveDrawingBuffer: true, antialias: false },
  });
  const probe = document.createElement("canvas");
  probe.width = 48;
  probe.height = 80;
  const pixels = probe.getContext("2d", { willReadFrequently: true })!;
  function missingImages() {
    pixels.globalCompositeOperation = "copy";
    pixels.drawImage(map.getCanvas(), 0, 0, probe.width, probe.height);
    const data = pixels.getImageData(0, 0, probe.width, probe.height).data;
    // Above regional zoom the Earth fills the frame, so transparency means missing imagery.
    for (let i = 3; i < data.length; i += 4) if (data[i] < 245) return true;
    return false;
  }
  let disposed = false;
  let request = 0;
  let failedTile = false;
  let fatalError = false;
  let detailDenied = false;
  map.on("error", (e) => {
    const source = "sourceId" in e ? e.sourceId : undefined;
    if (source === "detail") {
      const status = (e.error as { status?: number }).status;
      if (!("tile" in e) || status === 401 || status === 403 || status === 429) detailDenied = true;
    } else if (source === "earth" || source === "overview") failedTile = true;
    else if (source !== "osm") fatalError = true;
  });
  const unavailable = "A satellite image failed to load. Check the connection and retry.";
  const check = () => {
    if (disposed) throw new DOMException("Closed", "AbortError");
    if (detailDenied)
      throw new Error("MapTiler is unavailable. Check the video key, allowed origin and quota, or remove the key and restart to use the free map.");
    if (fatalError) throw new Error(unavailable);
  };
  async function settle(signal?: AbortSignal) {
    const start = performance.now();
    while (!map.loaded() || !map.areTilesLoaded()) {
      signal?.throwIfAborted();
      if (performance.now() - start > 25000)
        throw new Error("Satellite images are taking too long. Please retry.");
      await new Promise((resolve) => setTimeout(resolve, 35));
      check();
    }
    check();
  }
  function position(frame: Frame) {
    map.jumpTo({ center: frame.center, zoom: frame.zoom, bearing: frame.bearing, pitch: frame.pitch });
    map.redraw();
  }

  return {
    async ready() {
      await Promise.all([document.fonts.ready, settle()]);
      check();
      map.redraw();
      draw(ctx!, map, film, start);
      // For city routes, warm the starting view and the overview while the globe is on screen.
      if (film.frame(INTRO).zoom > 9) {
        const closest = film.legs.reduce((a, b) => (a.zoom > b.zoom ? a : b));
        const views = [film.duration, INTRO];
        if (closest.zoom > film.frame(INTRO).zoom + 0.5) views.push(closest.start + closest.seconds / 2);
        for (const time of views) {
          position(film.frame(time));
          await settle();
          check();
        }
        position(start);
      }
    },
    async render(f: Frame, wait: boolean, signal?: AbortSignal) {
      check();
      const token = ++request;
      position(f);
      if ((!map.loaded() || !map.areTilesLoaded()) && (wait || (f.zoom > 6.85 && missingImages()))) {
        const timer = setTimeout(() => {
          if (!disposed && token === request && !signal) buffering(true);
        }, 350);
        try {
          await settle(signal);
          if (token !== request) return;
          check();
          map.redraw();
        } finally {
          clearTimeout(timer);
          if (!disposed) buffering(false);
        }
      }
      // A late error can be for an offscreen tile or one covered by the
      // overview. Stop only if the settled camera would show a gap.
      if (failedTile && f.zoom > 6.85 && missingImages()) throw new Error(unavailable);
      draw(ctx!, map, film, f);
    },
    dispose() {
      disposed = true;
      map.remove();
    },
  };
}
export type Renderer = ReturnType<typeof createRenderer>;
