import { useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, LoaderCircle, MapPinPlus, Plus, Search, X } from "lucide-react";
import { coordinates, isPoint, readCoordinates, type Place } from "@/lib/trip";
import { PlaceResults, moveInResults, usePlaceSearch } from "./PlaceSearch";

type Props = {
  onAdd: (place: Place) => void;
  onDropPin: () => void;
};

export function AddressSearch({ onAdd, onDropPin }: Props) {
  const search = usePlaceSearch();
  const { query, busy } = search;
  const [opened, setOpened] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  function add(place: Place) {
    search.set("");
    setOpened(false);
    input.current?.blur();
    onAdd(place);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOpened(true);
    input.current?.focus();
    const point = readCoordinates(query);
    if (!point) {
      if (search.results && !busy) event.currentTarget.querySelector<HTMLElement>(".result")?.focus();
      else search.submit();
    } else if (isPoint(point)) {
      add({ ...point, name: "Dropped pin", address: coordinates(point) });
    } else {
      search.fail("Use latitude from −85.05 to 85.05 and longitude from −180 to 180.");
    }
  }

  return (
    <form
      className="address-search"
      role="search"
      onSubmit={submit}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpened(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setOpened(false);
          input.current?.blur();
        }
        moveInResults(e);
      }}
    >
      <div className="address-bar">
        <Search aria-hidden size={18} />
        <input
          ref={input}
          value={query}
          maxLength={240}
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Add an address or place"
          aria-label="Add an address or place"
          onChange={(e) => {
            search.type(e.target.value);
            setOpened(true);
          }}
          onFocus={() => setOpened(true)}
          onClick={() => setOpened(true)}
        />
        {query && (
          <button
            type="button"
            className="icon-button clear-query"
            aria-label="Clear address"
            onClick={() => {
              search.set("");
              input.current?.focus();
            }}
          >
            <X size={16} />
          </button>
        )}
        <button
          type="submit"
          className="search-submit"
          aria-label="Search for a place"
          title="Search for a place"
        >
          {busy ? <LoaderCircle size={17} className="spin" /> : <Plus size={20} strokeWidth={2.3} />}
        </button>
      </div>
      {opened && (
        <PlaceResults
          search={search}
          adds
          onPick={add}
          hint="Start typing an address, or enter coordinates (latitude, longitude) and press Enter."
        >
          <button
            type="button"
            className="pin-option"
            onClick={() => {
              setOpened(false);
              input.current?.blur();
              onDropPin();
            }}
          >
            <MapPinPlus size={17} />
            Drop a pin on the map
            <ArrowUpRight size={16} />
          </button>
        </PlaceResults>
      )}
    </form>
  );
}
