import { setWorkerUrl } from "maplibre-gl";

// MapLibre 6 can't find its worker file inside a bundle, so point it at the emitted asset.
setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());

export * from "maplibre-gl";
