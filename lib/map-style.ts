import type { StyleSpecification, LayerSpecification, ExpressionSpecification } from "maplibre-gl";
import type { BaseMap } from "./trip";

export const satelliteTiles =
  "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg";

// A browser key for an account with video rights is optional. EOX stays
// underneath to cover the transition and areas still waiting for detail.
const videoKey = process.env.NEXT_PUBLIC_MAPTILER_VIDEO_KEY?.trim();
export const detailSource = videoKey
  ? {
      type: "raster" as const,
      url: `https://api.maptiler.com/tiles/satellite-v2/tiles.json?key=${encodeURIComponent(videoKey)}`,
      tileSize: 256,
    }
  : null;
export const detailLayers: LayerSpecification[] = detailSource
  ? [{
      id: "detail",
      type: "raster",
      source: "detail",
      minzoom: 10,
      paint: {
        "raster-opacity": ["interpolate", ["linear"], ["zoom"], 10, 0, 11, 1],
        "raster-fade-duration": 0,
      },
    }]
  : [];
export const mapNames = { satellite: detailSource ? "Satellite HD" : "Satellite", streets: "Streets", dark: "Dark" };

const name: ExpressionSpecification = ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name"]];
const labelPaint = {
  "text-color": "#e2eef6",
  "text-halo-color": "#101f30",
  "text-halo-width": 1.3,
  "text-halo-blur": 0.8,
};

export function mapStyle(base: BaseMap): StyleSpecification | string {
  if (base === "streets") return "https://tiles.openfreemap.org/styles/liberty";
  const satellite = base === "satellite";
  const layers: LayerSpecification[] = [
    { id: "base", type: "background", paint: { "background-color": "#202e3b" } },
  ];
  if (satellite) {
    layers.push({
      id: "imagery",
      type: "raster",
      source: "imagery",
      paint: {
        "raster-saturation": 0.27,
        "raster-contrast": 0.025,
        "raster-brightness-min": 0.035,
        "raster-fade-duration": 220,
      },
    });
  } else {
    layers.push({
      id: "green",
      type: "fill",
      source: "osm",
      "source-layer": "landcover",
      filter: ["in", ["get", "class"], ["literal", ["wood", "grass"]]],
      paint: { "fill-color": "#1e3934", "fill-opacity": 0.65 },
    });
  }
  layers.push(
    {
      id: "water",
      type: "fill",
      source: "osm",
      "source-layer": "water",
      filter: ["!=", ["get", "brunnel"], "tunnel"],
      paint: { "fill-color": satellite ? "#0b3855" : "#0d1b29", "fill-opacity": satellite ? 0.81 : 1 },
    },
    {
      id: "roads",
      type: "line",
      source: "osm",
      "source-layer": "transportation",
      minzoom: satellite ? 11 : 6,
      filter: [
        "in",
        ["get", "class"],
        ["literal", ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"]],
      ],
      paint: {
        "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.4, 14, 2, 18, 7],
        "line-color": satellite ? "#fffae7" : "#576675",
        "line-opacity": satellite ? 0.43 : 0.72,
      },
    },
    ...(satellite ? detailLayers : []),
    {
      id: "countries",
      type: "symbol",
      source: "osm",
      "source-layer": "place",
      maxzoom: 7,
      filter: ["==", ["get", "class"], "country"],
      layout: {
        "text-field": name,
        "text-font": ["Noto Sans Bold"],
        "text-transform": "uppercase",
        "text-letter-spacing": 0.19,
        "text-size": ["interpolate", ["linear"], ["zoom"], 2, 12, 7, 20],
        "text-padding": 24,
      },
      paint: { ...labelPaint, "text-opacity": 0.72, "text-halo-width": 2 },
    },
    {
      id: "cities",
      type: "symbol",
      source: "osm",
      "source-layer": "place",
      minzoom: 7,
      filter: [
        "step",
        ["zoom"],
        ["all", ["==", ["get", "class"], "city"], ["<=", ["get", "rank"], 4]],
        7,
        ["==", ["get", "class"], "city"],
        10,
        ["in", ["get", "class"], ["literal", ["city", "town", "suburb"]]],
        12,
        ["in", ["get", "class"], ["literal", ["city", "town", "village", "suburb", "neighbourhood"]]],
      ],
      layout: {
        "text-field": name,
        "text-font": ["Noto Sans Regular"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 5, 11, 10, 14, 16, 17],
        "text-padding": 28,
        "symbol-sort-key": ["get", "rank"],
      },
      paint: { ...labelPaint, "text-opacity": 0.84 },
    },
    {
      id: "seas",
      type: "symbol",
      source: "osm",
      "source-layer": "water_name",
      filter: ["in", ["get", "class"], ["literal", ["sea", "ocean"]]],
      layout: {
        "text-field": name,
        "text-font": ["Noto Sans Italic"],
        "text-padding": 34,
        "text-size": 14,
        "text-letter-spacing": 0.08,
      },
      paint: { ...labelPaint, "text-color": "#accce2", "text-opacity": 0.64 },
    },
    {
      id: "streets",
      type: "symbol",
      source: "osm",
      "source-layer": "transportation_name",
      minzoom: 13,
      layout: {
        "text-field": name,
        "text-font": ["Noto Sans Regular"],
        "symbol-placement": "line",
        "text-size": 12,
        "text-padding": 10,
      },
      paint: labelPaint,
    },
  );
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      ...(satellite
        ? { imagery: { type: "raster" as const, tiles: [satelliteTiles], tileSize: 256, maxzoom: 14 } }
        : {}),
      ...(satellite && detailSource ? { detail: detailSource } : {}),
      osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    },
    layers,
  };
}
