import { useCallback, useEffect, useMemo, useState } from "react";
import { isRoad, roadKeys, walkingPrefix, type Roads } from "@/lib/roads";
import type { Stop } from "@/lib/trip";

const none: Roads = {};

// Only request routes for enabled modes. Both profiles share one queue.
export function useRoads(stops: Stop[], paused: boolean) {
  const [on, setOn] = useState(false);
  const [walking, setWalking] = useState(false);
  const [found, setFound] = useState<Roads>(none);
  const [failed, setFailed] = useState(false);
  const keys = useMemo(() => roadKeys(stops), [stops]);
  const enabled = keys.map((key) => (key?.startsWith(walkingPrefix) ? walking : on));
  const missing = [...new Set(keys.filter((_, i) => enabled[i]))].filter((key) => key && !Object.hasOwn(found, key));
  const next = paused || failed ? undefined : missing[0];

  useEffect(() => {
    if (!next) return;
    const controller = new AbortController();
    // Let quick edits settle before the first request.
    let timer = setTimeout(load, 500);
    async function load() {
      try {
        const response = await fetch("/api/road", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ leg: next }),
          signal: controller.signal,
        });
        if (response.status === 429) {
          timer = setTimeout(load, 1000 * (Number(response.headers.get("Retry-After")) || 2));
          return;
        }
        const { road } = await response.json();
        if (!response.ok || (road !== null && !isRoad(road))) throw new Error("No route");
        setFound((roads) => ({ ...roads, [next!]: road }));
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [next]);

  // Only the routes of the current trip are saved with it.
  const saved = useMemo(
    () => Object.fromEntries(Object.entries(found).filter(([key]) => keys.includes(key))),
    [found, keys],
  );
  const roads = useMemo(() => {
    if (!walking && !on) return none;
    return Object.fromEntries(
      Object.entries(saved).filter(([key]) => (key.startsWith(walkingPrefix) ? walking : on)),
    );
  }, [saved, walking, on]);
  const restore = useCallback((roads: Roads, drive: boolean, walk: boolean) => {
    setFound(roads);
    setOn(drive);
    setWalking(walk);
  }, []);
  const add = useCallback((roads: Roads) => setFound((known) => ({ ...known, ...roads })), []);
  return {
    on,
    walking,
    roads,
    saved,
    left: missing.length,
    failed,
    // Legs that no road connects.
    without: keys.map((key, i) => enabled[i] && !!key && found[key] === null),
    nextWalking: missing[0]?.startsWith(walkingPrefix),
    toggle: () => {
      setOn(!on);
      setFailed(false);
    },
    toggleWalking: () => {
      setWalking(!walking);
      setFailed(false);
    },
    retry: () => setFailed(false),
    restore,
    add,
  };
}
export type RoadState = ReturnType<typeof useRoads>;
