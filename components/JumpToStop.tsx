import * as Popover from "@radix-ui/react-popover";
import { ChevronDown, Search } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import type { Stop } from "@/lib/trip";
import { Flag } from "./Controls";

type Props = { stops: Stop[]; onJump: (index: number) => void };

// Keep the search local to this popover. The route stays in order, including repeat visits.
function StopSearch({ stops, onJump }: Props) {
  const [query, setQuery] = useState("");
  const results = useRef<HTMLDivElement>(null);
  const text = query.trim().toLowerCase();
  const number = /^#?\d+$/.test(text) ? Number(text.replace("#", "")) : null;
  const matches = stops.map((stop, index) => ({ stop, index })).filter(({ stop, index }) =>
    number !== null
      ? index + 1 === number
      : stop.name.toLowerCase().includes(text) || stop.address.toLowerCase().includes(text),
  );

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      event.currentTarget.querySelector("button")?.click();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>("input, button")];
    const index = items.indexOf(event.target as HTMLElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    items[(index + step + items.length) % items.length].focus();
  }

  return (
    <div className="stop-search" onKeyDown={navigate}>
      <label>
        <Search size={16} />
        <input
          aria-label="Find a stop"
          placeholder="Name, address or stop number"
          autoComplete="off"
          value={query}
          onChange={(event) => {
            results.current?.scrollTo({ top: 0 });
            setQuery(event.target.value);
          }}
        />
      </label>
      <div className="stop-matches" ref={results}>
        {matches.length === 0 && <p role="status">No matching stops</p>}
        {matches.map(({ stop, index }) => (
          <Popover.Close asChild key={stop.id}>
            <button onClick={() => onJump(index)}>
              <span className="match-index">{index + 1}</span>
              <Flag country={stop.country} />
              <span>
                <strong>{stop.name}</strong>
                {stop.address && stop.address !== stop.name && <small>{stop.address}</small>}
              </span>
            </button>
          </Popover.Close>
        ))}
      </div>
    </div>
  );
}

export function JumpToStop({ stops, onJump }: Props) {
  const destination = useRef<number | null>(null);
  return (
    <Popover.Root>
      <Popover.Trigger className="jump-trigger" aria-label="Jump to stop">
        Jump to <ChevronDown size={14} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="popover jump-popover"
          aria-label="Jump to stop"
          sideOffset={7}
          collisionPadding={12}
          onCloseAutoFocus={(event) => {
            // Selecting a match moves keyboard focus to the row. Escape still goes back to the trigger.
            if (destination.current === null) return;
            event.preventDefault();
            onJump(destination.current);
            destination.current = null;
          }}
        >
          <StopSearch stops={stops} onJump={(index) => { destination.current = index; }} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
