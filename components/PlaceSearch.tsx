import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { canSuggest } from "@/lib/geocode";
import type { Place } from "@/lib/trip";
import { Flag } from "./Controls";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Looks up places after a pause in typing, or at once when the user presses Enter.
export function usePlaceSearch(initial = "") {
  const [query, setQuery] = useState(initial);
  const [results, setResults] = useState<Place[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const sent = useRef(false);

  useEffect(() => () => request.current?.abort(), []);

  async function run(text: string, delay: number) {
    request.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    sent.current = false;
    setBusy(true);
    setError("");
    try {
      await wait(delay);
      for (let attempt = 0; !signal.aborted; attempt++) {
        sent.current = true;
        const response = await fetch("/api/geocode", {
          method: "POST",
          body: JSON.stringify({ query: text }),
          headers: { "Content-Type": "application/json" },
          signal,
        });
        // The server spaces out lookups, so wait for the next slot before showing an error.
        if (response.status === 429 && attempt < 3) {
          await wait(600);
          continue;
        }
        const data = await response.json();
        if (signal.aborted) return;
        if (response.ok) setResults(data);
        else fail(data.error);
        return;
      }
    } catch {
      if (!signal.aborted) fail("Couldn’t reach search. Check your connection and try again.");
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  function fail(message: string) {
    sent.current = false;
    setResults(null);
    setError(message);
  }

  // Replace the text without searching for it.
  function set(value: string) {
    request.current?.abort();
    sent.current = false;
    setQuery(value);
    setResults(null);
    setError("");
    setBusy(false);
  }

  function type(value: string) {
    if (!canSuggest(value)) return set(value);
    // Keep the last matches on screen until the new ones arrive.
    setQuery(value);
    void run(value, 450);
  }

  function submit() {
    if (query.trim() && !sent.current) void run(query, 0);
  }

  return { query, results, error, busy, set, type, submit, fail };
}

export type PlaceSearch = ReturnType<typeof usePlaceSearch>;

// Move between the input and its matches with the arrow keys.
export function moveInResults(event: KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
  const items = [
    ...event.currentTarget.querySelectorAll<HTMLElement>("input"),
    ...event.currentTarget.querySelectorAll<HTMLElement>(".results button"),
  ];
  const index = items.indexOf(event.target as HTMLElement);
  items[(index + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
  event.preventDefault();
}

export function PlaceResults({
  search,
  hint,
  adds = false,
  onPick,
  children,
}: {
  search: PlaceSearch;
  hint?: string;
  adds?: boolean;
  onPick: (place: Place) => void;
  children?: ReactNode;
}) {
  const { query, results, error, busy } = search;
  return (
    <div
      className="results"
      aria-live="polite"
      aria-busy={busy}
      onMouseDown={(event) => event.preventDefault()}
    >
      {error ? (
        <p>{error}</p>
      ) : results?.length ? (
        results.map((place, i) => (
          <button type="button" key={i} className="result" onClick={() => onPick(place)}>
            <Flag country={place.country} />
            <span>
              <strong>{place.name}</strong>
              <small>{place.address}</small>
            </span>
            {adds && <Plus size={17} />}
          </button>
        ))
      ) : busy ? (
        <p>Finding places…</p>
      ) : results ? (
        <p>No matches. Add the city and country, or try a nearby landmark.</p>
      ) : (
        hint && <p>{hint}</p>
      )}
      {children}
      {(results || query.trim()) && (
        <small className="provider">
          Address search by{" "}
          <a href="https://photon.komoot.io/" target="_blank" rel="noreferrer">
            Photon
          </a>{" "}
          · ©{" "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            OpenStreetMap contributors
          </a>
        </small>
      )}
    </div>
  );
}
