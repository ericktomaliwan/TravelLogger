import type { Map as MapLibre } from "maplibre-gl";
import { useState, type PointerEvent } from "react";
import { type Itinerary, type Mode, type Point, type Stop, modes, unwrap } from "@/lib/trip";
import { curve, placeLabels, trace, type Pixel } from "@/lib/geometry";
import { pixelKm, type RoadPath } from "@/lib/roads";
import { walkingPose } from "@/lib/walking";
import { Flag } from "./Controls";

type Props = {
  map: MapLibre;
  stops: Stop[];
  itinerary: Itinerary;
  time: number;
  preview: boolean;
  dropping: boolean;
  activeId?: string;
  onMove: (stop: Stop, point: Point) => void;
  onEdit: (stop: Stop) => void;
};

function TransportShape({ mode, angle, time }: { mode: Mode; angle: number; time: number }) {
  if (mode === "walking") {
    const { head, body, back, front } = walkingPose(time);
    const left = Math.sin((angle * Math.PI) / 180) < -0.01;
    return (
      <svg viewBox="-22 -22 44 44" fill="none" stroke="currentColor" strokeWidth="4.4"
        strokeLinecap="round" strokeLinejoin="round" style={{ transform: left ? "scaleX(-1)" : undefined }}>
        <path d={back.arm + back.leg} stroke="#c6d7e8" />
        <circle cx="3" cy={head} r="4" stroke="none" fill="currentColor" />
        <path d={body} strokeWidth="6.4" />
        <path d={front.arm + front.leg} />
      </svg>
    );
  }
  if (mode === "plane")
    return (
      <svg viewBox="0 0 40 40" fill="currentColor" style={{ transform: `rotate(${angle}deg)` }}>
        <path d="M17.6 6c.2-2.8 1.2-5 2.4-5s2.2 2.2 2.4 5l.5 8.3 15 9.4v3.4L23 22.6l-.6 10.3 5.1 3.4v2.3L20 37l-7.5 1.6v-2.3l5.1-3.4-.6-10.3-14.9 4.5v-3.4l15-9.4Z" />
      </svg>
    );
  if (mode === "car")
    return (
      <svg viewBox="0 0 36 36" fill="currentColor">
        <path
          fillRule="evenodd"
          d="M9.7 5h16.6c1.5 0 2.6 1 3 2.3l2.3 7.2 1.7 1.9c.5.6.7 1 .7 2V29a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-1H8v1a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V18.4c0-1 .2-1.4.7-2l1.7-1.9 2.3-7.2A3.2 3.2 0 0 1 9.7 5Zm.4 3.3L8 15h20l-2.1-6.7H10.1ZM11 21.4a2.3 2.3 0 1 0-4.6 0 2.3 2.3 0 1 0 4.6 0Zm18.6 0a2.3 2.3 0 1 0-4.6 0 2.3 2.3 0 1 0 4.6 0Z"
        />
      </svg>
    );
  if (mode === "train")
    return (
      <svg viewBox="0 0 36 36" fill="currentColor">
        <path
          fillRule="evenodd"
          d="M12 2h12a6 6 0 0 1 6 6v14.5a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5V8a6 6 0 0 1 6-6Zm-1.2 7.2v6.6h14.4V9.2H10.8Zm3.4 12a2.2 2.2 0 1 0-4.4 0 2.2 2.2 0 1 0 4.4 0Zm12 0a2.2 2.2 0 1 0-4.4 0 2.2 2.2 0 1 0 4.4 0Z"
        />
        <path d="M10.5 29h4L11 34.5H6.5Zm15 0h-4l3.5 5.5h4.5Z" />
      </svg>
    );
  return (
    <svg viewBox="0 0 36 36" fill="currentColor">
      <path d="M14 3h8v4h6a1 1 0 0 1 1 1v7l-4-1.4V11H11v2.6L7 15V8a1 1 0 0 1 1-1h6V3Zm3 10.5v14c-3 1.6-5.4-1.1-7.7-1.1l-2.6.6L2 19l15-5.5Zm2 0L34 19l-4.7 8-2.6-.6c-2.3 0-4.7 2.7-7.7 1.1v-14Z" />
      <path d="M2 31c2 1.3 5-2 8-1s4.7 2.5 8 1c3.3 1.5 5 0 8-1s6 2.3 8 1v2.8c-3.6 1-5.3-2-8-1-2.4.9-4.9 2-8 1-3.1 1-5.6-.1-8-1-2.7-1-4.4 2-8 1Z" />
    </svg>
  );
}

type Drag = {
  index: number;
  start: Pixel;
  current: Pixel;
  origin: Pixel;
  moved: boolean;
};

export function MapOverlay({
  map,
  stops,
  itinerary,
  time,
  preview,
  activeId,
  dropping,
  onMove,
  onEdit,
}: Props) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const unwrapped = unwrap(stops);
  const centerLng = map.getCenter().lng;
  const mid = unwrapped.length
    ? (Math.min(...unwrapped.map((s) => s.lng)) + Math.max(...unwrapped.map((s) => s.lng))) / 2
    : 0;
  const offset = Math.round((centerLng - mid) / 360) * 360;
  const points = unwrapped.map((s, i) =>
    drag?.index === i ? drag.current : map.project([s.lng + offset, s.lat]),
  );
  const playback = time > 0 || preview;
  function road(path: RoadPath) {
    // Bends smaller than half a pixel would not show.
    const fine = pixelKm(map.getZoom(), path.points[0].lat) / 2;
    const shown = path.points.map((_, i) => i).filter((i) => path.detail[i] >= fine);
    return trace(
      shown.map((i) => map.project([path.points[i].lng + offset, path.points[i].lat])),
      shown.map((i) => path.along[i]),
    );
  }
  const legs = points.slice(1).map((end, i) => {
    const mode = stops[i].mode;
    const path = itinerary.paths[i];
    const held = drag?.moved && (drag.index === i || drag.index === i + 1);
    const arc = path && !held ? road(path) : curve(points[i], end, mode);
    const progress = Math.max(
      0,
      Math.min(1, (time - itinerary.times[i]) / (itinerary.times[i + 1] - itinerary.times[i])),
    );
    const pos = arc.at(playback ? progress : 0.5);
    return { arc, mode, progress, pos, visible: playback ? progress > 0 && progress < 1 : arc.length > 42 };
  });
  const obstacles = legs.filter((l) => l.arc.length > 42).map((l) => l.arc.at(0.5));
  const samples = legs.flatMap((l) => [0.08, 0.18, 0.3, 0.7, 0.82, 0.92].map((t) => l.arc.at(t)));
  const labels = placeLabels(
    points,
    stops.map((s) => s.name),
    obstacles,
    samples,
    width,
    height,
  );

  function startDrag(event: PointerEvent<HTMLButtonElement>, index: number) {
    if (!event.isPrimary || event.button !== 0 || dropping || preview) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY };
    setDrag({ index, start, origin: points[index], current: points[index], moved: false });
  }
  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    if (!drag || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const dx = event.clientX - drag.start.x,
      dy = event.clientY - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    setDrag({
      ...drag,
      moved: true,
      current: {
        x: Math.max(0, Math.min(width, drag.origin.x + dx)),
        y: Math.max(0, Math.min(height, drag.origin.y + dy)),
      },
    });
  }
  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    if (!drag || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    setDrag(null);
    const stop = stops[drag.index];
    if (!drag.moved) return onEdit(stop);
    const ll = map.unproject([drag.current.x, drag.current.y]).wrap();
    onMove(stop, { lat: ll.lat, lng: ll.lng });
  }

  return (
    <div className={`overlay${dropping || preview ? " locked" : ""}`}>
      <svg className="paths" width="100%" height="100%" aria-hidden="true">
        {legs.map(({ arc, progress, mode }, i) => (
          <g
            key={stops[i].id}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={mode === "boat" ? "7 8" : mode === "walking" ? "0.5 9" : undefined}
          >
            <path d={arc.path()} stroke="#080f1d" strokeWidth={7} opacity={playback ? 0.12 : 0.37} />
            <path d={arc.path()} stroke={modes[mode].color} strokeWidth={4} opacity={playback ? 0.3 : 1} />
            {playback && progress > 0 && (
              <path d={arc.path(progress)} stroke={modes[mode].color} strokeWidth={4} />
            )}
          </g>
        ))}
      </svg>
      {legs.map(
        ({ mode, pos, visible }, i) =>
          visible && (
            <div
              className={`vehicle ${mode}${playback ? " moving" : ""}`}
              aria-hidden="true"
              style={{ left: pos.x, top: pos.y }}
              key={stops[i].id}
            >
              <TransportShape mode={mode} angle={pos.angle} time={playback ? time - itinerary.times[i] : 0} />
            </div>
          ),
      )}
      {stops.map((stop, index) => {
        const { x, y } = points[index];
        const label = labels[index];
        const current = playback
          ? time >= itinerary.times[index] &&
            (index === stops.length - 1 || time < itinerary.times[index + 1])
          : stop.id === activeId;
        return (
          <button
            key={stop.id}
            type="button"
            tabIndex={dropping || preview ? -1 : 0}
            className={`pin${current ? " active" : ""}${drag?.index === index ? " grabbed" : ""}`}
            style={{ left: x, top: y }}
            aria-label={`Edit ${stop.name} on map`}
            title={`${stop.name} · Drag to move or click to edit`}
            onPointerDown={(e) => startDrag(e, index)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={() => setDrag(null)}
            onClick={(e) => {
              if (e.detail === 0) onEdit(stop);
            }}
          >
            <span className="point" />
            <span
              className={`pin-label${label ? "" : " hidden-label"}`}
              style={{ marginLeft: label?.x ?? 0, marginTop: label?.y ?? -36 }}
            >
              {stop.country && <Flag country={stop.country} />}
              <span>{stop.name}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
