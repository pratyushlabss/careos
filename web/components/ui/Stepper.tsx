import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";

/** Figma Workout (15:394): Less, a large number, More. For values people change with one thumb. */
export function Stepper({ value, onChange, min, max, step = 1, label, show }: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  /** What the number is, under it: "repeats done". */
  label: string;
  show?: (v: number) => ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center justify-between gap-4">
      <Button kind="secondary" disabled={value <= min} aria-label={`Less, ${label}`} onClick={() => onChange(Math.max(min, value - step))}>
        Less
      </Button>
      <p role="status" className="flex flex-col items-center">
        <span className="text-value-lg tabular-nums">{show ? show(value) : value}</span>
        <span className="text-small text-muted">{label}</span>
      </p>
      <Button kind="secondary" disabled={value >= max} aria-label={`More, ${label}`} onClick={() => onChange(Math.min(max, value + step))}>
        More
      </Button>
    </div>
  );
}
