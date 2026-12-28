import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDownUp,
  CarFront,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  Copy,
  Ellipsis,
  FileDown,
  FileUp,
  FlagTriangleRight,
  Focus,
  GripVertical,
  ListChevronsDownUp,
  ListChevronsUpDown,
  LoaderCircle,
  MapPlus,
  MapPin,
  PersonWalking,
  Pencil,
  RotateCcw,
  Route,
  Ruler,
  Trash2,
} from "lucide-react";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  type Itinerary,
  type Mode,
  type Place,
  type Trip,
  type Stop,
  type Units,
  clock,
  duplicateStop,
  formatDistance,
  modes,
  reverseTrip,
} from "@/lib/trip";
import { AddressSearch } from "./AddressSearch";
import { Flag, Menu, Option, Vehicle } from "./Controls";
import { MovePlace } from "./Dialogs";
import { JumpToStop } from "./JumpToStop";
import type { RoadState } from "./useRoads";

type Props = {
  ready: boolean;
  trip: Trip;
  itinerary: Itinerary;
  units: Units;
  compact: boolean;
  onCompact: (compact: boolean) => void;
  road: RoadState;
  activeId?: string;
  onUnits: (units: Units) => void;
  onChange: (trip: Trip, fit?: boolean) => void;
  onFocus: (stop: Stop) => void;
  onEdit: (stop: Stop) => void;
  onAdd: (place: Place) => void;
  onDropPin: () => void;
  onNew: () => void;
  onSample: () => void;
  onExport: () => void;
  onImport: () => void;
  onHelp: () => void;
};

type RowProps = Pick<Props, "trip" | "onFocus" | "onEdit" | "onChange"> & {
  index: number;
  distance?: string;
  route?: "road" | "none";
  selected: boolean;
  onMove: (index: number) => void;
};

const pointerOptions = { activationConstraint: { distance: 4 } };
const keyboardOptions = { coordinateGetter: sortableKeyboardCoordinates };

// Playback updates the editor every frame, but only the active stop changes in this list.
const SortableStop = memo(function SortableStop({
  trip,
  index,
  distance,
  route,
  selected,
  onFocus,
  onEdit,
  onMove,
  onChange,
}: RowProps) {
  const stop = trip.stops[index];
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } =
    useSortable({ id: stop.id });
  const mode = modes[stop.mode];
  function changeMode(next: Mode) {
    if (next === stop.mode) return;
    const stops = trip.stops.map((s) => s.id === stop.id ? { ...s, mode: next } : s);
    onChange({ ...trip, stops });
  }
  return (
    <li
      ref={setNodeRef}
      className={`stop${isDragging ? " dragging" : ""}`}
      style={{ transform: CSS.Translate.toString(transform), transition, "--leg": mode.color } as CSSProperties}
    >
      <div className={`stop-row${selected ? " selected" : ""}`}>
        <button
          className="grip"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          title="Drag to reorder"
          aria-label={`Reorder ${stop.name}`}
        >
          <GripVertical size={16} strokeWidth={2.2} />
        </button>
        <button
          type="button"
          className="stop-info"
          aria-current={selected ? "step" : undefined}
          title={stop.address.includes(stop.name) ? stop.address : `${stop.name} · ${stop.address}`}
          onPointerDown={(event) => {
            if (event.pointerType === "mouse") listeners?.onPointerDown(event);
          }}
          onClick={() => onFocus(stop)}
        >
          <span className="stop-index">{index + 1}</span>
          <Flag country={stop.country} />
          <span className="stop-name">{stop.name}</span>
        </button>
        <Menu
          label={stop.name}
          trigger={
            <button className="icon-button more" aria-label={`Options for ${stop.name}`}>
              <Ellipsis size={19} />
            </button>
          }
        >
          <Option onClick={() => onEdit(stop)}>
            <Pencil />
            Edit place
          </Option>
          <Option onClick={() => onChange(duplicateStop(trip, stop.id), false)}>
            <Copy />
            Duplicate place
          </Option>
          {trip.stops.length > 1 && (
            <Option onClick={() => onMove(index)}>
              <ArrowDownUp />
              Move to position
            </Option>
          )}
          <Option onClick={() => onFocus(stop)}>
            <Focus />
            Show on map
          </Option>
          <div className="divider" />
          <Option danger onClick={() => onChange({ ...trip, stops: trip.stops.filter((s) => s.id !== stop.id) })}>
            <Trash2 />
            Remove place
          </Option>
        </Menu>
        {distance !== undefined ? (
          <div className="leg">
            <Menu
              align="start"
              label={`Travel from ${stop.name}`}
              trigger={
                <button
                  className="mode"
                  aria-label={`Transport from ${stop.name}, ${mode.label}`}
                  title={mode.label}
                >
                  <Vehicle mode={stop.mode} size={16} />
                  <span>{mode.label}</span>
                  <ChevronDown size={13} />
                </button>
              }
            >
              {(Object.keys(modes) as Mode[]).map((key) => (
                <Option key={key} onClick={() => changeMode(key)}>
                  <Vehicle mode={key} />
                  {modes[key].label}
                  {key === stop.mode && <Check className="check" />}
                </Option>
              ))}
            </Menu>
            <span
              className="leg-distance"
              title={route !== "road" ? "Straight-line distance" : stop.mode === "walking" ? "Walking distance" : "Distance by road"}
            >
              {distance}
              {route === "none" && <small>{stop.mode === "walking" ? " · no path" : " · no road"}</small>}
            </span>
          </div>
        ) : index > 0 && (
          <div className="leg route-end">
            <FlagTriangleRight size={15} />
            End of route
          </div>
        )}
      </div>
    </li>
  );
});

export function Sidebar({
  ready,
  trip,
  itinerary,
  units,
  compact,
  onCompact,
  road,
  activeId,
  onUnits,
  onChange,
  onFocus,
  onEdit,
  onAdd,
  onDropPin,
  onNew,
  onSample,
  onExport,
  onImport,
  onHelp,
}: Props) {
  const { stops } = trip;
  const sensors = useSensors(useSensor(PointerSensor, pointerOptions), useSensor(KeyboardSensor, keyboardOptions));
  const list = useRef<HTMLOListElement>(null);
  const distances = useMemo(() => itinerary.distances.map((km) => formatDistance(km, units)), [itinerary, units]);
  const previous = useRef<Stop[] | null>(null);
  const [moving, setMoving] = useState<number | null>(null);
  const anchor = useRef<{ row: Element; block: ScrollLogicalPosition } | null>(null);

  function toggleCompact() {
    const items = list.current;
    if (items) {
      const { top, bottom } = items.getBoundingClientRect();
      const selected = items.querySelector(".selected");
      const bounds = selected?.getBoundingClientRect();
      if (selected && bounds && bounds.bottom > top && bounds.top < bottom) {
        anchor.current = { row: selected, block: "nearest" };
      } else {
        const first = Array.from(items.children).find((row) => row.getBoundingClientRect().bottom > top);
        if (first) anchor.current = { row: first, block: "start" };
      }
    }
    onCompact(!compact);
  }

  useLayoutEffect(() => {
    if (!anchor.current) return;
    const { row, block } = anchor.current;
    row.scrollIntoView({ block });
    anchor.current = null;
  }, [compact, stops]);

  function moveTo(to: number) {
    if (moving === null) return;
    const row = list.current?.children[moving];
    if (row) anchor.current = { row, block: "center" };
    onChange({ ...trip, stops: arrayMove(stops, moving, to) }, false);
    setMoving(null);
  }

  function jump(index: number) {
    const row = list.current?.children[index];
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    row.querySelector<HTMLButtonElement>(".stop-info")?.focus({ preventScroll: true });
    onFocus(stops[index]);
  }

  useEffect(() => {
    if (activeId) list.current?.querySelector(".selected")?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  useEffect(() => {
    if (!ready) return;
    const known = new Set(previous.current?.map((s) => s.id));
    if (!stops.some((stop) => known.has(stop.id))) {
      list.current?.scrollTo({ top: 0 });
    } else if (stops.length > known.size) {
      const added = stops.findIndex((stop) => !known.has(stop.id));
      list.current?.children[added]?.scrollIntoView({ block: "nearest" });
    }
    previous.current = stops;
  }, [ready, stops]);

  function drop({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = stops.findIndex((s) => s.id === active.id);
    const to = stops.findIndex((s) => s.id === over.id);
    onChange({ ...trip, stops: arrayMove(stops, from, to) });
  }

  return (
    <aside className="sidebar" aria-label="Route editor">
      <div className="sidebar-header">
        <div className="route-heading">
          <h1>Route</h1>
          <span className="count">
            {stops.length} {stops.length === 1 ? "place" : "places"}
          </span>
          {stops.length > 1 && (
            <>
              <JumpToStop stops={stops} onJump={jump} />
              <button
                className="icon-button density"
                title={compact ? "Show travel details" : "Compact view"}
                aria-label="Compact view"
                aria-pressed={compact}
                onClick={toggleCompact}
              >
                {compact ? <ListChevronsUpDown size={19} /> : <ListChevronsDownUp size={19} />}
              </button>
            </>
          )}
          <Menu
            label="Route options"
            trigger={
              <button className="icon-button" aria-label="Route options" title="Route options">
                <Ellipsis size={22} />
              </button>
            }
          >
            <Option onClick={onNew}>
              <MapPlus />
              New trip
            </Option>
            {stops.length > 1 && (
              <Option onClick={() => onChange(reverseTrip(trip))}>
                <ArrowDownUp />
                Reverse route
              </Option>
            )}
            <Option onClick={() => onUnits(units === "km" ? "mi" : "km")}>
              <Ruler />
              Use {units === "km" ? "miles" : "kilometers"}
            </Option>
            <Option onClick={road.toggle}>
              <CarFront />
              Follow roads by car
              {road.on && <Check className="check" />}
            </Option>
            <Option onClick={road.toggleWalking}>
              <PersonWalking />
              Follow walking paths
              {road.walking && <Check className="check" />}
            </Option>
            <Option onClick={onSample}>
              <RotateCcw />
              Load sample trip
            </Option>
            <div className="divider" />
            {stops.length > 0 && (
              <Option onClick={onExport}>
                <FileDown />
                Export as JSON
              </Option>
            )}
            <Option onClick={onImport}>
              <FileUp />
              Import from JSON
            </Option>
            <div className="divider" />
            <Option onClick={onHelp}>
              <CircleHelp />
              How to use
            </Option>
          </Menu>
        </div>
        <AddressSearch onAdd={onAdd} onDropPin={onDropPin} />
      </div>
      {!stops.length ? (
        <div className="empty">
          <span>
            <MapPin size={29} />
          </span>
          <h2>Add your first stop</h2>
          <p>Search for an address above or place a pin directly on the map.</p>
          <button className="secondary" onClick={onDropPin}>
            Drop a pin
          </button>
        </div>
      ) : (
        <DndContext
          id="route"
          collisionDetection={closestCenter}
          sensors={sensors}
          onDragEnd={drop}
          modifiers={[restrictToVerticalAxis]}
        >
          <SortableContext items={stops} strategy={verticalListSortingStrategy}>
            <ol className={compact ? "stops compact" : "stops"} ref={list}>
              {stops.map((stop, index) => (
                <SortableStop
                  key={stop.id}
                  trip={trip}
                  index={index}
                  selected={activeId === stop.id}
                  onFocus={onFocus}
                  onEdit={onEdit}
                  onMove={setMoving}
                  distance={distances[index]}
                  route={itinerary.paths[index] ? "road" : road.without[index] ? "none" : undefined}
                  onChange={onChange}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}
      {moving !== null && (
        <MovePlace stops={stops} from={moving} move={moveTo} close={() => setMoving(null)} />
      )}
      {road.left > 0 && (
        <div className="road-status" role="status">
          {road.failed ? (
            <>
              {road.nextWalking ? "Couldn’t load walking paths." : "Couldn’t load road routes."}
              <button onClick={road.retry}>Retry</button>
            </>
          ) : (
            <>
              <LoaderCircle className="spin" size={14} />
              Finding {road.nextWalking ? "walking paths" : "road routes"}, {road.left} left
            </>
          )}
        </div>
      )}
      <div className="summary">
        <div title={itinerary.paths.some(Boolean) ? "Total distance" : "Total straight-line distance"}>
          <Route size={17} /> {formatDistance(itinerary.total, units)}
        </div>
        <span aria-hidden="true" />
        <div title="Preview duration">
          <Clock3 size={16} />
          {clock(itinerary.duration)}
        </div>
        <button className="icon-button" title="How to use" aria-label="How to use" onClick={onHelp}>
          <CircleHelp size={18} />
        </button>
      </div>
    </aside>
  );
}
