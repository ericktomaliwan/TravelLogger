"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Pencil, Play, Redo2, Undo2, X } from "lucide-react";
import {
  coordinates,
  describeTrip,
  fileName,
  isTrip,
  moveStop,
  sample,
  type BaseMap,
  type Place,
  type Point,
  type Stop,
  type Trip,
  type Units,
} from "@/lib/trip";
import { isRoads, roadPaths, walkingPrefix } from "@/lib/roads";
import { MAX_FILE_SIZE, readTripFile, writeTripFile, type TripFile } from "@/lib/trip-file";
import { Logo, Modal } from "./Controls";
import { EditPlace, Help } from "./Dialogs";
import { Sidebar } from "./Sidebar";
import { Player } from "./Player";
import { useRoads } from "./useRoads";

const FilmPreview = dynamic(() => import("./FilmPreview"), { ssr: false });
const RouteMap = dynamic(() => import("./RouteMap"), { ssr: false });
const storage = "travel-logger-v1";
const compactPreference = "travel-logger-compact";
type Dialog =
  | "film"
  | "new"
  | "sample"
  | "help"
  | { stop: Stop; newPin: boolean }
  | { file: TripFile }
  | { problem: string };
type History = { past: Trip[]; present: Trip; future: Trip[] };

function Title({ name, rename }: { name: string; rename: (value: string) => void }) {
  const [editing, setEditing] = useState(false);
  const cancelled = useRef(false);
  if (editing)
    return (
      <input
        className="name-field"
        aria-label="Trip name"
        defaultValue={name}
        autoFocus
        maxLength={60}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            cancelled.current = true;
            e.currentTarget.blur();
          }
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const value = e.target.value.trim();
          if (!cancelled.current && value && value !== name) rename(value);
          setEditing(false);
        }}
      />
    );
  return (
    <button
      className="trip-name"
      title="Rename trip"
      onClick={() => {
        cancelled.current = false;
        setEditing(true);
      }}
    >
      <span>{name}</span>
      <Pencil size={14} />
    </button>
  );
}

export function Editor() {
  const [{ past, present: trip, future }, setHistory] = useState<History>({
    past: [],
    present: sample,
    future: [],
  });
  const [base, setBase] = useState<BaseMap>("satellite");
  const [units, setUnits] = useState<Units>("km");
  const [compact, setCompact] = useState(false);
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState(true);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [dropping, setDropping] = useState(false);
  const [preview, setPreview] = useState(false);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [camera, setCamera] = useState<{ focus?: Stop }>({});
  const picker = useRef<HTMLInputElement>(null);
  const { stops } = trip;
  // A video keeps the routes it opened with.
  const road = useRoads(stops, !ready || dialog === "film");
  const { on: followRoads, walking: followWalking, roads, saved: savedRoads, restore: restoreRoads } = road;
  const itinerary = useMemo(() => describeTrip(stops, roadPaths(stops, roads)), [stops, roads]);
  const { duration } = itinerary;

  useEffect(() => {
    queueMicrotask(() => {
      try {
        setCompact(localStorage.getItem(compactPreference) === "true");
        const data = JSON.parse(localStorage.getItem(storage) || "null");
        if (isTrip(data?.trip)) {
          setHistory({ past: [], present: data.trip, future: [] });
          if (["satellite", "streets", "dark"].includes(data.base)) setBase(data.base);
          if (data.units === "mi") setUnits("mi");
          restoreRoads(isRoads(data.roads) ? data.roads : {}, data.followRoads === true, data.followWalking === true);
        }
      } catch {
        setSaved(false);
      }
      setReady(true);
    });
  }, [restoreRoads]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(storage, JSON.stringify({ trip, base, units, followRoads, followWalking, roads: savedRoads }));
      queueMicrotask(() => setSaved(true));
    } catch {
      queueMicrotask(() => setSaved(false));
    }
  }, [trip, base, units, followRoads, followWalking, savedRoads, ready]);

  // A view change in an older tab should never write that tab’s trip over a newer one.
  function changeCompact(value: boolean) {
    setCompact(value);
    try {
      localStorage.setItem(compactPreference, String(value));
    } catch {
      setSaved(false);
    }
  }

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let id: number;
    const tick = (now: number) => {
      const delta = ((now - last) / 1000) * speed;
      last = now;
      setTime((t) => Math.min(duration, t + delta));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, duration, speed]);
  if (playing && time >= duration) setPlaying(false);

  const reset = useCallback((fit = true) => {
    setPlaying(false);
    setTime(0);
    setDropping(false);
    if (fit) setCamera({});
  }, []);
  const change = useCallback((next: Trip, fit = true) => {
    setHistory({ past: [...past.slice(-49), trip], present: next, future: [] });
    reset(fit);
    setDialog(null);
  }, [past, trip, reset]);
  function undo() {
    if (!past.length) return;
    setHistory({ past: past.slice(0, -1), present: past[past.length - 1], future: [trip, ...future] });
    reset();
  }
  function redo() {
    if (!future.length) return;
    setHistory({ past: [...past, trip], present: future[0], future: future.slice(1) });
    reset();
  }
  function move(stop: Stop, point: Point) {
    const updated = moveStop(stop, point);
    change({ ...trip, stops: stops.map((s) => (s.id === stop.id ? updated : s)) }, false);
  }
  function add(place: Place) {
    const stop: Stop = { ...place, id: crypto.randomUUID(), mode: "car" };
    change({ ...trip, stops: [...stops, stop] });
  }
  function exportTrip() {
    const url = URL.createObjectURL(
      new Blob([writeTripFile(trip, savedRoads)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileName(trip.name)}.json`;
    a.click();
    // The download has to start before its data goes away.
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  async function openFile(input: HTMLInputElement) {
    const chosen = input.files?.[0];
    // Lets the same file be chosen again.
    input.value = "";
    if (!chosen) return;
    try {
      if (chosen.size > MAX_FILE_SIZE) throw new Error("This file is too large to be a trip.");
      const file = readTripFile(await chosen.text());
      if (stops.length) setDialog({ file });
      else importTrip(file);
    } catch (err) {
      setDialog({ problem: err instanceof Error ? err.message : "The file couldn’t be read." });
    }
  }
  function importTrip(file: TripFile) {
    road.add(file.roads);
    change(file.trip);
  }
  function enablePin() {
    reset(false);
    setDropping(!dropping);
  }
  const focus = useCallback((stop: Stop) => {
    reset(false);
    setCamera({ focus: stop });
  }, [reset]);
  const edit = useCallback((stop: Stop, newPin = false) => {
    setPlaying(false);
    setDropping(false);
    setDialog({ stop, newPin });
  }, []);
  function play() {
    if (!duration) return;
    setDropping(false);
    if (time >= duration) setTime(0);
    if (!playing && (time === 0 || time >= duration)) setCamera({});
    setPlaying(!playing);
  }
  function togglePreview() {
    if (preview) reset();
    setPreview(!preview);
    setDropping(false);
  }

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (
        dialog ||
        target.closest("input:not([type=range]),textarea,[contenteditable=true],[role=dialog]") ||
        event.defaultPrevented
      )
        return;
      if (event.key === "Escape") {
        if (preview) togglePreview();
        else reset(false);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && !preview) {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (event.code === "Space" && !target.closest("button, a")) {
        event.preventDefault();
        play();
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });

  const close = () => setDialog(null);
  const current = time > 0 ? stops[itinerary.times.findLastIndex((t) => t <= time)]?.id : camera.focus?.id;
  return (
    <main className={`editor${preview ? " preview" : ""}${dropping ? " placing" : ""}`}>
      <header className="topbar">
        <div className="brand">
          <Logo />
          <span>TravelLogger</span>
        </div>
        <div className="bar-line" />
        <Title name={trip.name} rename={(name) => change({ ...trip, name }, false)} />
        <div className="header-actions">
          <span className="saved" title={saved ? "Saved in this browser" : "Local storage is unavailable"}>
            {saved && <Check size={15} />}
            {saved ? "Saved" : "Not saved"}
          </span>
          <div className="bar-line" />
          <button
            className="icon-button"
            aria-label="Undo"
            title="Undo"
            disabled={!past.length}
            onClick={undo}
          >
            <Undo2 size={19} />
          </button>
          <button
            className="icon-button"
            aria-label="Redo"
            title="Redo"
            disabled={!future.length}
            onClick={redo}
          >
            <Redo2 size={19} />
          </button>
          <button
            className="primary preview-button"
            onClick={() => {
              reset(false);
              setDialog("film");
            }}
            disabled={!duration}
          >
            <Play size={15} fill="currentColor" />
            Preview
          </button>
        </div>
      </header>
      <Sidebar
        ready={ready}
        trip={trip}
        itinerary={itinerary}
        activeId={current}
        units={units}
        compact={compact}
        onCompact={changeCompact}
        road={road}
        onUnits={setUnits}
        onChange={change}
        onAdd={add}
        onEdit={edit}
        onFocus={focus}
        onDropPin={enablePin}
        onHelp={() => setDialog("help")}
        onNew={() => setDialog("new")}
        onSample={() => setDialog("sample")}
        onExport={exportTrip}
        onImport={() => picker.current?.click()}
      />
      <input
        ref={picker}
        type="file"
        hidden
        accept=".json,application/json"
        aria-label="Trip file"
        onChange={(e) => openFile(e.currentTarget)}
      />
      <section className="stage" aria-label="Trip map">
        {ready && (
          <RouteMap
            stops={stops}
            camera={camera}
            itinerary={itinerary}
            time={time}
            activeId={current}
            dropping={dropping}
            preview={preview}
            base={base}
            onBase={setBase}
            onToggleDrop={enablePin}
            onDrop={(ll) =>
              edit(
                {
                  ...ll,
                  name: "Dropped pin",
                  address: coordinates(ll),
                  id: crypto.randomUUID(),
                  mode: "car",
                },
                true,
              )
            }
            onMove={move}
            onEdit={edit}
          />
        )}
        {preview && (
          <div className="preview-heading">
            <h1 className="glass">{trip.name}</h1>
            <button className="glass map-button" onClick={() => togglePreview()}>
              <X size={18} />
              Close
            </button>
          </div>
        )}
        <Player
          stops={stops}
          itinerary={itinerary}
          time={time}
          playing={playing}
          speed={speed}
          preview={preview}
          onExpand={() => togglePreview()}
          onPlay={play}
          onSpeed={setSpeed}
          onSeek={(n) => {
            setPlaying(false);
            setTime(n);
          }}
        />
      </section>
      {dialog === "film" && <FilmPreview trip={trip} units={units} roads={roads} close={close} />}
      {dialog === "help" && <Help close={close} />}
      {(dialog === "new" || dialog === "sample") && (
        <Modal
          title={dialog === "new" ? "Start a new trip?" : "Load the sample trip?"}
          description="This replaces your current trip. You can undo this change until you reload the page."
          close={close}
        >
          <div className="actions">
            <button className="secondary" onClick={close}>
              Cancel
            </button>
            <button
              className="primary"
              onClick={() => change(dialog === "new" ? { name: "Untitled trip", stops: [] } : sample)}
            >
              {dialog === "new" ? "New trip" : "Load sample"}
            </button>
          </div>
        </Modal>
      )}
      {dialog && typeof dialog === "object" && "problem" in dialog && (
        <Modal title="Couldn’t import this file" description={dialog.problem} close={close}>
          <div className="actions">
            <button className="secondary" onClick={close}>
              Cancel
            </button>
            <button
              className="primary"
              onClick={() => {
                close();
                picker.current?.click();
              }}
            >
              Choose another file
            </button>
          </div>
        </Modal>
      )}
      {dialog && typeof dialog === "object" && "file" in dialog && (
        <Modal
          title={`Import “${dialog.file.trip.name}”?`}
          description={`It has ${dialog.file.trip.stops.length} ${
            dialog.file.trip.stops.length === 1 ? "place" : "places"
          } and replaces your current trip. You can undo this change until you reload the page.${
            Object.entries(dialog.file.roads).some(([key, value]) => value &&
              (key.startsWith(walkingPrefix) ? !followWalking : !followRoads))
              ? " Turn on the matching routing options in the Route menu to see saved paths."
              : ""
          }`}
          close={close}
        >
          <div className="actions">
            <button className="secondary" onClick={close}>
              Cancel
            </button>
            <button className="primary" onClick={() => importTrip(dialog.file)}>
              Import
            </button>
          </div>
        </Modal>
      )}
      {dialog && typeof dialog === "object" && "stop" in dialog && (
        <EditPlace
          stop={dialog.stop}
          newPin={dialog.newPin}
          close={close}
          remove={() => change({ ...trip, stops: stops.filter((s) => s.id !== dialog.stop.id) })}
          save={(stop) =>
            change({
              ...trip,
              stops: dialog.newPin ? [...stops, stop] : stops.map((s) => (s.id === stop.id ? stop : s)),
            })
          }
        />
      )}
    </main>
  );
}
