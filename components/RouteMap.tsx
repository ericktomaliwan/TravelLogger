import * as maplibregl from "@/lib/maplibre";
import type { Map as MapLibre } from "maplibre-gl";
import { useEffect, useEffectEvent, useReducer, useRef, useState } from "react";
import { Check, ChevronDown, Layers, Maximize, Minus, Plus, MapPinPlus, X } from "lucide-react";
import { type BaseMap, type Itinerary, type Point, type Stop, unwrap } from "@/lib/trip";
import { detailSource, mapNames, mapStyle } from "@/lib/map-style";
import { Menu, Option } from "./Controls";
import { MapOverlay } from "./MapOverlay";

type Props = {
  stops: Stop[];
  itinerary: Itinerary;
  time: number;
  preview: boolean;
  dropping: boolean;
  activeId?: string;
  camera: { focus?: Stop };
  base: BaseMap;
  onBase: (base: BaseMap) => void;
  onDrop: (ll: Point) => void;
  onToggleDrop: () => void;
  onMove: (stop: Stop, ll: Point) => void;
  onEdit: (stop: Stop) => void;
};

function fitRoute(map: MapLibre, stops: Stop[], { paths }: Itinerary, animate = true) {
  const duration = animate ? 540 : 0;
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  const bounds = new maplibregl.LngLatBounds();
  for (const p of [...unwrap(stops), ...paths.flatMap((path) => path?.points ?? [])])
    bounds.extend([p.lng, p.lat]);
  if (bounds.isEmpty()) {
    map.easeTo({ zoom: 1, center: [18, 14], bearing: 0, pitch: 0, duration });
    return;
  }
  const compact = w < 650 || h < 470;
  const x = compact ? Math.min(w * 0.17, 80) : Math.min(w * 0.14, 170);
  const top = compact ? Math.min(h * 0.22, 96) : Math.min(h * 0.16, 145);
  const bottom = compact ? Math.min(h * 0.33, 147) : Math.min(Math.max(157, h * 0.24), 212);
  map.fitBounds(bounds, {
    maxZoom: 14,
    padding: { left: x, right: x, top, bottom },
    duration,
    linear: true,
    bearing: 0,
    pitch: 0,
  });
}

function Credits({ base, roads }: { base: BaseMap; roads: boolean }) {
  return (
    <div className="map-credits">
      {base === "satellite" && detailSource && (
        <a href="https://www.maptiler.com/copyright/" target="_blank" rel="noreferrer">
          © MapTiler ·{" "}
        </a>
      )}
      {base === "satellite" && (
        <>
          <a href="https://cloudless.eox.at" target="_blank" rel="noreferrer">
            EOxCloudless
          </a>{" "}
          by{" "}
          <a href="https://eox.at" target="_blank" rel="noreferrer">
            EOX IT Services GmbH
          </a>{" "}
          <span>(Contains modified Copernicus Sentinel data 2016 &amp; 2017)</span> ·{" "}
        </>
      )}
      <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">
        OpenFreeMap
      </a>{" "}
      ©{" "}
      <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">
        OpenMapTiles
      </a>{" "}
      ©{" "}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
        OpenStreetMap
      </a>
      {roads && (
        <span className="road-credits">
          {" "}
          · Routes by{" "}
          <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noreferrer">
            FOSSGIS
          </a>{" "}
          ·{" "}
          <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">
            Report a map error
          </a>
        </span>
      )}
    </div>
  );
}

export default function RouteMap({ camera, onToggleDrop, onBase, base, onDrop, ...props }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [failed, setFailed] = useState(false);
  const [detailFailed, setDetailFailed] = useState(false);
  const [, redraw] = useReducer((n) => n + 1, 0);
  const renderedBase = useRef(base);
  const { stops, itinerary, dropping, preview } = props;
  const handleClick = useEffectEvent((ll: maplibregl.LngLat) => {
    if (dropping) {
      const { lat, lng } = ll.wrap();
      onDrop({ lat, lng });
    }
  });
  const fit = useEffectEvent((m: MapLibre, animate: boolean) => fitRoute(m, stops, itinerary, animate));
  const handleResize = useEffectEvent((m: MapLibre) => {
    m.resize();
    if (!dropping) fitRoute(m, stops, itinerary, false);
  });
  const initStyle = useEffectEvent(() => mapStyle(base));
  const showCamera = useEffectEvent((m: MapLibre) => {
    if (camera.focus) {
      const { lng, lat } = camera.focus;
      m.easeTo({ center: [lng, lat], zoom: Math.max(m.getZoom(), 12), duration: 620 });
    } else fitRoute(m, stops, itinerary);
  });

  useEffect(() => {
    let instance: MapLibre;
    try {
      instance = new maplibregl.Map({
        container: container.current!,
        style: initStyle(),
        center: [121.5, 12],
        zoom: 5,
        attributionControl: false,
        maplibreLogo: false,
        maxZoom: 19,
        maxPitch: 55,
        renderWorldCopies: true,
        trackResize: false,
        fadeDuration: 80,
      });
    } catch {
      queueMicrotask(() => setUnavailable(true));
      return;
    }

    fit(instance, false);
    instance.on("click", (e) => handleClick(e.lngLat));
    instance.on("move", redraw);
    instance.on("resize", redraw);
    instance.on("error", (e) => {
      if ("sourceId" in e && e.sourceId === "detail") setDetailFailed(true);
      if (!("sourceId" in e) || e.sourceId === "imagery") setFailed(true);
    });
    instance.on("sourcedata", (e) => {
      if (e.sourceId === "imagery" && e.isSourceLoaded && e.sourceDataType === "content") setFailed(false);
    });
    const observer = new ResizeObserver(() => handleResize(instance));
    observer.observe(container.current!);
    const ready = requestAnimationFrame(() => setMap(instance));
    return () => {
      cancelAnimationFrame(ready);
      observer.disconnect();
      instance.remove();
    };
  }, []);

  useEffect(() => {
    if (!map) return;
    if (base !== renderedBase.current) {
      renderedBase.current = base;
      map.setStyle(mapStyle(base));
    }
  }, [map, base]);

  useEffect(() => {
    if (map) showCamera(map);
  }, [map, camera]);

  return (
    <>
      <div ref={container} className={`basemap${dropping ? " dropping" : ""}`} />
      {unavailable && (
        <div className="map-error">This browser couldn’t start the map. Enable WebGL and reload.</div>
      )}
      {map && <MapOverlay map={map} {...props} />}
      {!preview && (
        <>
          <div className="map-top">
            <Menu
              label="Map style"
              align="start"
              trigger={
                <button className="map-button glass" aria-label={`Map style, ${mapNames[base]}`}>
                  <Layers size={18} />
                  {mapNames[base]}
                  <ChevronDown size={14} />
                </button>
              }
            >
              {(Object.keys(mapNames) as BaseMap[]).map((style) => (
                <Option
                  key={style}
                  onClick={() => {
                    setFailed(false);
                    setDetailFailed(false);
                    onBase(style);
                  }}
                >
                  {mapNames[style]}
                  {base === style && <Check className="check" />}
                </Option>
              ))}
            </Menu>
            <button className={`map-button glass${dropping ? " on" : ""}`} onClick={onToggleDrop}>
              {dropping ? (
                <>
                  <X size={18} />
                  Cancel
                </>
              ) : (
                <>
                  <MapPinPlus size={18} />
                  Drop pin
                </>
              )}
            </button>
          </div>
          {dropping && (
            <div className="pin-hint glass" role="status">
              Click the map to place a pin
            </div>
          )}
          <div className="map-tools">
            <button
              className="glass"
              aria-label="Reset north and tilt"
              title="Reset north and tilt"
              onClick={() => map?.resetNorthPitch()}
            >
              <svg
                viewBox="0 0 24 24"
                width="24"
                height="24"
                style={{ transform: `rotate(${-(map?.getBearing() ?? 0)}deg)` }}
                aria-hidden="true"
              >
                <path d="M12 1 6 13l6-2.5 6 2.5Z" fill="#ff5964" />
                <path d="M12 23 6 13l6-2.5 6 2.5Z" fill="white" />
              </svg>
            </button>
            <div className="zoom-tools glass">
              <button aria-label="Zoom in" title="Zoom in" onClick={() => map?.zoomIn()}>
                <Plus size={21} />
              </button>
              <button aria-label="Zoom out" title="Zoom out" onClick={() => map?.zoomOut()}>
                <Minus size={21} />
              </button>
            </div>
            <button
              className="glass"
              aria-label="Fit route"
              title="Fit route"
              onClick={() => map && fitRoute(map, stops, itinerary)}
            >
              <Maximize size={18} />
            </button>
          </div>
        </>
      )}
      {detailFailed && base === "satellite" && !failed && (
        <button className="tile-warning glass" onClick={() => setDetailFailed(false)}>
          Some MapTiler imagery is unavailable. Showing the base map where needed. <X size={14} />
        </button>
      )}
      {failed && (
        <button
          className="tile-warning glass"
          onClick={() => {
            onBase(base === "satellite" ? "streets" : "satellite");
            setFailed(false);
          }}
        >
          Some tiles didn’t load. Switch map
        </button>
      )}
      <Credits base={base} roads={itinerary.paths.some(Boolean)} />
    </>
  );
}
