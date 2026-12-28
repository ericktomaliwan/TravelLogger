import * as Popover from "@radix-ui/react-popover";
import * as Dialog from "@radix-ui/react-dialog";
import { CarFront, MapPin, PersonWalking, Plane, Ship, TrainFront, X } from "lucide-react";
import { useRef, type ReactElement, type ReactNode } from "react";
import { modes, type Mode } from "@/lib/trip";

export function Logo() {
  return (
    <svg aria-hidden="true" width="38" height="38" viewBox="0 0 40 40" fill="none">
      <path
        d="M4 15 35 3a1.4 1.4 0 0 1 1.8 1.7l-9.3 30.5c-.4 1.1-1.8 1.3-2.5.4L18 24 30.3 9.5 14 21.4 4.1 17.6c-1.3-.4-1.4-2.1-.1-2.6Z"
        fill="#3694ff"
      />
      <path d="m14 21.4 16.3-11.9L18 24l-4.6 6.3Z" fill="#1667ed" />
      <path d="m4 32 4.5-4.5M2 25l2-2m6 14 3-3" stroke="#459eff" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function Flag({ country }: { country?: string }) {
  if (!country) return <MapPin size={18} color="#67adff" />;
  return (
    <span aria-hidden="true" className="flag">
      {String.fromCodePoint(...Array.from(country, (c) => c.charCodeAt(0) + 127397))}
    </span>
  );
}

export function Vehicle({ mode, size = 18 }: { mode: Mode; size?: number }) {
  const Icon = { plane: Plane, boat: Ship, car: CarFront, train: TrainFront, walking: PersonWalking }[mode];
  return (
    <Icon
      size={size}
      color={modes[mode].color}
      fill={mode === "plane" ? "currentColor" : "none"}
      style={{ color: modes[mode].color }}
      strokeWidth={2.1}
      aria-hidden="true"
    />
  );
}

export function Menu({
  trigger,
  label,
  children,
  align = "end",
  side = "bottom",
  open,
  onOpenChange,
}: {
  trigger: ReactElement;
  label: string;
  children: ReactNode;
  align?: "start" | "end" | "center";
  side?: "top" | "bottom";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const outside = useRef(false);
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild ref={button}>
        {trigger}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="popover"
          side={side}
          align={align}
          sideOffset={7}
          collisionPadding={12}
          aria-label={label}
          onInteractOutside={(event) => {
            outside.current = !button.current?.contains(event.target as Node);
          }}
          onCloseAutoFocus={(event) => {
            // Return focus as Radix does, but without its scroll. That would stop the stop list
            // on its way to a new stop. This runs late, so leave a menu that is open again alone.
            event.preventDefault();
            const reopened = button.current?.dataset.state === "open";
            if (!outside.current && !reopened) button.current?.focus({ preventScroll: true });
            outside.current = false;
          }}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function Option({
  onClick,
  danger = false,
  children,
}: {
  onClick: () => void;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <Popover.Close asChild>
      <button className={danger ? "option danger" : "option"} onClick={onClick}>
        {children}
      </button>
    </Popover.Close>
  );
}

export function Modal({
  title,
  description,
  close,
  onEscapeKeyDown,
  children,
}: {
  title: string;
  description?: string;
  close: () => void;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="backdrop" />
        <Dialog.Content
          className="modal"
          onEscapeKeyDown={onEscapeKeyDown}
          {...(!description ? { "aria-describedby": undefined } : {})}
        >
          <div className="modal-header">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close aria-label="Close" className="icon-button">
              <X size={20} />
            </Dialog.Close>
          </div>
          {description && <Dialog.Description>{description}</Dialog.Description>}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
