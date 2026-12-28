import { Check, ChevronDown, Maximize2, Minimize2, Pause, Play, RotateCcw } from "lucide-react";
import { clock, type Itinerary, type Stop } from "@/lib/trip";
import { Menu, Option } from "./Controls";

type Props = {
  stops: Stop[];
  itinerary: Itinerary;
  time: number;
  playing: boolean;
  speed: number;
  preview: boolean;
  onPlay: () => void;
  onSpeed: (speed: number) => void;
  onSeek: (time: number) => void;
  onExpand: () => void;
};

export function Player({
  stops,
  itinerary,
  time,
  playing,
  speed,
  preview,
  onPlay,
  onSpeed,
  onSeek,
  onExpand,
}: Props) {
  const { duration, times } = itinerary;
  const pos = (seconds: number) => (duration ? (seconds / duration) * 100 : 0) + "%";
  const label = playing ? "Pause" : time >= duration && duration ? "Replay" : "Play";
  return (
    <div className="player glass">
      <button className="play" onClick={onPlay} aria-label={label} title={label} disabled={!duration}>
        {playing ? (
          <Pause size={18} fill="currentColor" />
        ) : label === "Replay" ? (
          <RotateCcw size={20} />
        ) : (
          <Play size={18} fill="currentColor" style={{ marginLeft: 2 }} />
        )}
      </button>
      <div className="time">
        <span>{clock(time)}</span> / {clock(duration)}
      </div>
      <div className={`timeline${stops.length > 7 ? " dense" : ""}`}>
        <div className="track">
          <div className="progress" style={{ width: pos(time) }} />
          {stops.map((stop, i) => (
            <div
              className={`tick${time >= times[i] ? " passed" : ""}`}
              key={stop.id}
              style={{ left: pos(times[i]) }}
            >
              <span>{stop.name}</span>
            </div>
          ))}
          <div className="thumb" style={{ left: pos(time) }} />
          <input
            type="range"
            aria-label="Preview timeline"
            min="0"
            max={duration || 1}
            step="0.01"
            value={time}
            aria-valuetext={clock(time)}
            disabled={!duration}
            onChange={(e) => onSeek(Number(e.target.value))}
          />
        </div>
      </div>
      <Menu
        side="top"
        label="Playback speed"
        trigger={
          <button className="speed" aria-label={`Playback speed ${speed}x`}>
            {speed}×<ChevronDown size={13} />
          </button>
        }
      >
        {[0.5, 1, 1.5, 2, 3].map((rate) => (
          <Option key={rate} onClick={() => onSpeed(rate)}>
            {rate}×{speed === rate && <Check className="check" />}
          </Option>
        ))}
      </Menu>
      <button
        className="expand icon-button"
        onClick={onExpand}
        title={preview ? "Exit preview" : "Expand map"}
        aria-label={preview ? "Exit preview" : "Expand map"}
      >
        {preview ? <Minimize2 size={19} /> : <Maximize2 size={19} />}
      </button>
    </div>
  );
}
