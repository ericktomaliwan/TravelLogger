import { useState, type FormEvent } from "react";
import { ArrowDownUp, ListChevronsDownUp, MapPin, Plane, Play, Trash2 } from "lucide-react";
import { coordinates, isPoint, type Place, type Stop } from "@/lib/trip";
import { Modal } from "./Controls";
import { PlaceResults, usePlaceSearch, moveInResults } from "./PlaceSearch";

type EditorProps = {
  stop: Stop;
  newPin: boolean;
  close: () => void;
  save: (stop: Stop) => void;
  remove: () => void;
};

const shown = (n: number) => String(+n.toFixed(6));

export function MovePlace({
  stops,
  from,
  move,
  close,
}: {
  stops: Stop[];
  from: number;
  move: (index: number) => void;
  close: () => void;
}) {
  const [position, setPosition] = useState(String(from + 1));
  const to = Number(position) - 1;
  const target = stops[to];
  return (
    <Modal
      title="Move to position"
      description={`“${stops[from].name}” is stop ${from + 1} of ${stops.length}.`}
      close={close}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (target && from !== to) move(to);
        }}
      >
        <div className="move-position">
          <label>
            New position
            <input
              autoFocus
              type="number"
              inputMode="numeric"
              min={1}
              max={stops.length}
              required
              value={position}
              onFocus={(event) => event.target.select()}
              onChange={(event) => setPosition(event.target.value)}
            />
          </label>
          <button type="button" className="secondary" onClick={() => setPosition("1")}>First</button>
          <button type="button" className="secondary" onClick={() => setPosition(String(stops.length))}>Last</button>
        </div>
        <p className="move-hint" aria-live="polite">
          {target && from !== to
            ? `${to < from ? "Before" : "After"} ${target.name}`
            : `Choose a different position from 1 to ${stops.length}.`}
        </p>
        <div className="actions">
          <button type="button" className="secondary" onClick={close}>Cancel</button>
          <button className="primary" disabled={!target || to === from}>Move place</button>
        </div>
      </form>
    </Modal>
  );
}

export function EditPlace({ stop, newPin, close, save, remove }: EditorProps) {
  const [place, setPlace] = useState(stop);
  const [name, setName] = useState(stop.name);
  const [lat, setLat] = useState(shown(stop.lat));
  const [lng, setLng] = useState(shown(stop.lng));
  const [opened, setOpened] = useState(false);
  // Pins without an address are labelled with their coordinates, which have their own fields.
  const search = usePlaceSearch(stop.address === coordinates(stop) ? "" : stop.address);
  const suggesting = opened && !!(search.busy || search.error || search.results);
  const valid = name.trim() && lat && lng && isPoint({ lat: +lat, lng: +lng });

  function pick(match: Place) {
    // Replace a name that came from the last address or pin, and keep one the user wrote.
    const typed = name.trim();
    if (!typed || typed === "Dropped pin" || place.address.startsWith(typed)) setName(match.name);
    setPlace({ ...place, ...match, country: match.country });
    setLat(shown(match.lat));
    setLng(shown(match.lng));
    search.set(match.address);
    setOpened(false);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    const adjusted = lat !== shown(place.lat) || lng !== shown(place.lng);
    const moved = adjusted ? { ...place, lat: +lat, lng: +lng } : place;
    save({ ...moved, name: name.trim(), address: search.query.trim() || coordinates(moved) });
  }

  return (
    <Modal
      title={newPin ? "Add pin" : "Edit place"}
      close={close}
      onEscapeKeyDown={(event) => {
        if (!suggesting) return;
        event.preventDefault();
        setOpened(false);
      }}
    >
      <form onSubmit={submit}>
        <label>
          Place name
          <input
            value={name}
            required
            autoFocus
            onFocus={(e) => e.target.select()}
            maxLength={160}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div
          className="address-field"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setOpened(false);
          }}
          onKeyDown={moveInResults}
        >
          <label>
            Address
            <input
              value={search.query}
              maxLength={240}
              autoComplete="off"
              placeholder="Search for an address"
              onFocus={(e) => e.target.select()}
              onChange={(e) => {
                search.type(e.target.value);
                setOpened(true);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                // Enter searches here. It would otherwise save the dialog.
                e.preventDefault();
                setOpened(true);
                if (suggesting && search.results && !search.busy)
                  e.currentTarget.closest(".address-field")?.querySelector<HTMLElement>(".result")?.focus();
                else search.submit();
              }}
            />
          </label>
          {suggesting && <PlaceResults search={search} onPick={pick} />}
        </div>
        <div className="coordinates">
          <label>
            Latitude
            <input
              required
              type="number"
              step="any"
              min="-85.051129"
              max="85.051129"
              value={lat}
              onChange={(e) => setLat(e.target.value)}
            />
          </label>
          <label>
            Longitude
            <input
              required
              type="number"
              step="any"
              min="-180"
              max="180"
              value={lng}
              onChange={(e) => setLng(e.target.value)}
            />
          </label>
        </div>
        <div className="actions">
          {!newPin && (
            <button
              type="button"
              className="icon-button danger"
              aria-label="Remove place"
              title="Remove place"
              onClick={remove}
            >
              <Trash2 size={18} />
            </button>
          )}
          <button type="button" className="secondary" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={!valid}>
            {newPin ? "Add place" : "Save changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function Help({ close }: { close: () => void }) {
  return (
    <Modal title="Using TravelLogger" close={close}>
      <div className="guide">
        <p>
          <MapPin />
          Start typing an address and choose a match. You can also enter latitude, longitude or drop a pin. Drag
          a map marker to fine-tune its position, or edit a place to change its address.
        </p>
        <p>
          <ListChevronsDownUp />
          Open Jump to and enter a name, address or stop number. The list button beside it switches to compact view.
        </p>
        <p>
          <ArrowDownUp />
          Drag the six dots to reorder places. With a keyboard, press Space on a handle, use the arrow keys
          and press Space again. For a longer move, choose Move to position from a place’s menu.
        </p>
        <p>
          <Plane />
          Use a stop’s vehicle icon to change how you leave it. Walking shows a dotted line. For mapped routes, turn on
          Follow walking paths or Follow roads by car in the Route menu.
        </p>
        <p>
          <Play />
          Play the route or drag the timeline. Choose Preview to watch or download a portrait MP4. Press Esc
          to return.
        </p>
      </div>
      <p>
        Your current trip is saved in this browser. Export it as JSON to keep a copy or move it to another
        browser. Addresses you type are sent to Photon to find matches. Routing sends endpoints to FOSSGIS
        only for enabled modes, rounded to about 10 m for walks and 100 m for drives.
      </p>
      <div className="actions">
        <button className="primary" onClick={close}>
          Got it
        </button>
      </div>
    </Modal>
  );
}
