import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Download,
  LoaderCircle,
  Pause,
  Play,
  RotateCcw,
  Timer,
  X,
} from "lucide-react";
import type { Roads } from "@/lib/roads";
import { mapNames } from "@/lib/map-style";
import { clock, fileName, type Trip, type Units } from "@/lib/trip";
import { HEIGHT, WIDTH, SCALE, sequence } from "@/lib/film/sequence";
import { LENGTHS, MAX_LENGTH, MIN_LENGTH, atSpeed, fit } from "@/lib/film/fit";
import { createRenderer, type Renderer } from "@/lib/film/render";
import { exportMp4 } from "@/lib/film/encode";
import { Menu, Option } from "./Controls";

type Props = { trip: Trip; units: Units; roads: Roads; close: () => void };
type State = "loading" | "playing" | "paused" | "exporting" | "error";

function LengthMenu({
  length,
  full,
  onLength,
}: {
  length: number | null;
  full: number;
  onLength: (length: number | null) => void;
}) {
  const [open, setOpen] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onLength(Number(new FormData(event.currentTarget).get("seconds")));
    setOpen(false);
  }
  const label = length ? `${length}s` : "Full trip";
  return (
    <Menu
      label="Video length"
      open={open}
      onOpenChange={setOpen}
      trigger={
        <button className="secondary length" aria-label={`Video length, ${label}`}>
          <Timer size={16} />
          {label}
          <ChevronDown size={14} />
        </button>
      }
    >
      <Option onClick={() => onLength(null)}>
        Full trip
        <small>{clock(full)}</small>
        {!length && <Check className="check" />}
      </Option>
      {LENGTHS.map((n) => (
        <Option key={n} onClick={() => onLength(n)}>
          {n} seconds{n === length && <Check className="check" />}
        </Option>
      ))}
      <div className="divider" />
      <form className="custom-length" onSubmit={submit}>
        <label>
          Custom
          <input
            name="seconds"
            type="number"
            inputMode="numeric"
            required
            min={MIN_LENGTH}
            max={MAX_LENGTH}
            step={1}
            placeholder="15"
            defaultValue={length && !LENGTHS.includes(length) ? length : ""}
            aria-label={`Custom length in seconds, ${MIN_LENGTH} to ${MAX_LENGTH}`}
          />
          sec
        </label>
        <button className="secondary">Set</button>
      </form>
    </Menu>
  );
}

export default function FilmPreview({ trip, units, roads, close }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<Renderer | null>(null);
  const abort = useRef<AbortController | null>(null);
  const film = useMemo(() => sequence(trip, units, roads), [trip, units, roads]);
  const [status, setStatus] = useState<State>("loading");
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [length, setLength] = useState<number | null>(null);
  const cut = useMemo(() => (length ? fit(film, length) : atSpeed(film, speed)), [film, length, speed]);
  const [buffering, setBuffering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [download, setDownload] = useState("");
  const name = `${fileName(trip.name)}${length ? `-${length}s` : ""}-1080x1920.mp4`;
  const loading = status === "loading";
  const playing = status === "playing";
  const exporting = status === "exporting";
  const failed = status === "error";

  function fail(err: unknown) {
    if ((err as Error)?.name === "AbortError") return;
    setError(err instanceof Error ? err.message : "Couldn’t prepare this video.");
    setStatus("error");
  }

  useEffect(() => {
    let disposed = false;
    let scene: Renderer;
    try {
      scene = createRenderer(host.current!, canvas.current!, film, setBuffering);
      renderer.current = scene;
      scene
        .ready()
        .then(() => {
          if (!disposed) setStatus("playing");
        })
        .catch((err) => {
          if (!disposed) fail(err);
        });
    } catch (err) {
      queueMicrotask(() => fail(err));
    }
    return () => {
      disposed = true;
      abort.current?.abort();
      scene?.dispose();
      renderer.current = null;
    };
  }, [film, attempt]);

  useEffect(
    () => () => {
      if (download) URL.revokeObjectURL(download);
    },
    [download],
  );

  const position = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let before = performance.now();
    let animation = 0;
    let stopped = false;
    async function tick(now: number) {
      if (stopped || !renderer.current) return;
      const next = Math.min(
        cut.duration,
        position.current + Math.min(0.115, Math.max(0, now - before) / 1000),
      );
      before = now;
      try {
        await renderer.current.render(cut.frame(next), false);
        if (stopped) return;
        if (performance.now() - before > 125) before = performance.now();
        position.current = next;
        setTime(next);
        if (next >= cut.duration) {
          setStatus("paused");
          await renderer.current.render(cut.frame(next), true);
        } else animation = requestAnimationFrame(tick);
      } catch (err) {
        if (!stopped) fail(err);
      }
    }
    animation = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      cancelAnimationFrame(animation);
    };
  }, [playing, cut]);

  function seek(value: number) {
    setStatus("paused");
    setTime(value);
    position.current = value;
    renderer.current?.render(cut.frame(value), true).catch(fail);
  }
  function changeSpeed(value: number) {
    // Stay at the same moment of the trip.
    position.current *= speed / value;
    setTime(position.current);
    setDownload("");
    setSpeed(value);
  }
  function changeLength(value: number | null) {
    position.current = 0;
    setTime(0);
    setDownload("");
    setSpeed(1);
    setLength(value);
    if (!loading && !failed) setStatus("playing");
  }
  function play() {
    if (playing) {
      setStatus("paused");
      return;
    }
    if (position.current >= cut.duration) position.current = 0;
    setStatus("playing");
  }
  async function save() {
    if (!canvas.current || !renderer.current || exporting) return;
    setStatus("exporting");
    setProgress(0);
    const controller = new AbortController();
    abort.current = controller;
    try {
      const blob = await exportMp4(
        canvas.current,
        renderer.current,
        cut,
        controller.signal,
        setProgress,
      );
      controller.signal.throwIfAborted();
      const url = URL.createObjectURL(blob);
      setDownload(url);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      position.current = cut.duration;
      setTime(cut.duration);
      setStatus("paused");
    } catch (err) {
      if (controller.signal.aborted && renderer.current) seek(position.current);
      else fail(err);
    } finally {
      abort.current = null;
    }
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Content className="cinema" aria-describedby={undefined}>
          <div className="film-header">
            <Dialog.Close className="back-edit">
              <ArrowLeft size={18} />
              <span>Back to editor</span>
            </Dialog.Close>
            <Dialog.Title>{trip.name}</Dialog.Title>
            {exporting ? (
              <button className="secondary" onClick={() => abort.current?.abort()}>
                <X size={16} />
                Cancel export
              </button>
            ) : (
              <div className="film-export">
                <LengthMenu length={length} full={film.duration} onLength={changeLength} />
                {download ? (
                  <a className="primary download" download={name} href={download}>
                    <Download size={17} />
                    Save MP4 again
                  </a>
                ) : (
                  <button disabled={failed || loading} className="primary" onClick={save}>
                    <Download size={17} />
                    Download MP4
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="film-area">
            <div
              ref={host}
              className="film-source"
              style={{ width: WIDTH, height: HEIGHT }}
              aria-hidden="true"
            />
            <div className="film-screen">
              <canvas
                ref={canvas}
                width={WIDTH * SCALE}
                height={HEIGHT * SCALE}
                aria-label="Vertical route video"
              />
              {loading && (
                <div className="film-message" role="status">
                  <LoaderCircle className="spin" />
                  Loading satellite view…
                </div>
              )}
              {buffering && !failed && !exporting && (
                <span className="film-buffer" role="status">
                  <LoaderCircle className="spin" size={14} />
                  Loading map…
                </span>
              )}
              {failed && (
                <div className="film-message" role="alert">
                  {error}
                  <button
                    className="secondary"
                    onClick={() => {
                      position.current = 0;
                      setTime(0);
                      setStatus("loading");
                      setAttempt((a) => a + 1);
                    }}
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="film-footer">
            {exporting ? (
              <div className="encode-status" role="status">
                <LoaderCircle className="spin" size={19} />
                Rendering MP4
                <progress value={progress} max="1" />
                {Math.floor(progress * 100)}%
              </div>
            ) : (
              <div className="film-controls">
                <button
                  className="play"
                  aria-label={playing ? "Pause video" : "Play video"}
                  onClick={play}
                  disabled={loading || failed}
                >
                  {playing ? (
                    <Pause size={17} fill="currentColor" />
                  ) : time >= cut.duration ? (
                    <RotateCcw size={18} />
                  ) : (
                    <Play size={17} fill="currentColor" />
                  )}
                </button>
                <div className="time">
                  <span>{clock(time)}</span> / {clock(cut.duration)}
                </div>
                <input
                  type="range"
                  min={0}
                  max={cut.duration}
                  step={0.001}
                  value={time}
                  aria-label="Video position"
                  onChange={(e) => seek(Number(e.target.value))}
                  disabled={failed || loading}
                />
                {!length && (
                  <Menu
                    trigger={
                      <button className="speed" aria-label="Video speed">
                        {speed}×<ChevronDown size={14} />
                      </button>
                    }
                    label="Video speed"
                    side="top"
                  >
                    {[0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => (
                      <Option key={n} onClick={() => changeSpeed(n)}>
                        {n}×{n === speed && <Check className="check" />}
                      </Option>
                    ))}
                  </Menu>
                )}
              </div>
            )}
            <span>{download && !exporting ? "MP4 ready · " : ""}{mapNames.satellite} · 1080 × 1920 · 30 fps</span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
