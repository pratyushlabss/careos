"use client";

import { useId, useRef } from "react";

/**
 * Figma Choice (14:240), Selected = Off | On. "Pick one. Use a radio group in code."
 * Off: ground bg, 1 px muted border, ink Small text. On: primary bg and border, ground text.
 * Radius 12, padding 12, 48 px tall (Figma 46, raised to the 48 px target).
 * Hover: tint (off) or primary-deep (on). Pressed: lavender + inner shadow. Disabled: line bg, muted text.
 * Arrow keys move and select; only the selected option is in the tab order.
 */
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
  fill = true,
  disabled,
  labelHidden = false,
  className = "",
}: {
  /** The question, e.g. "How did you sleep?". Shown above unless labelHidden. */
  label: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
  /** Equal-width options across the row, as in the check-in screens. */
  fill?: boolean;
  disabled?: boolean;
  labelHidden?: boolean;
  className?: string;
}) {
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = options.findIndex((o) => o.value === value);
  const focusable = selected >= 0 ? selected : 0;

  const move = (i: number) => {
    const n = (i + options.length) % options.length;
    onChange(options[n].value);
    refs.current[n]?.focus();
  };

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <span id={`${id}-label`} className={labelHidden ? "sr-only" : "text-body font-semibold"}>
        {label}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        aria-disabled={disabled || undefined}
        className={fill ? "grid gap-2" : "flex flex-wrap gap-2"}
        style={fill ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` } : undefined}
      >
        {options.map((o, i) => {
          const on = i === selected;
          return (
            <button
              key={o.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={i === focusable ? 0 : -1}
              disabled={disabled}
              onClick={() => onChange(o.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                  e.preventDefault();
                  move(i + 1);
                } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                  e.preventDefault();
                  move(i - 1);
                } else if (e.key === "Home") {
                  e.preventDefault();
                  move(0);
                } else if (e.key === "End") {
                  e.preventDefault();
                  move(options.length - 1);
                }
              }}
              className={`min-h-12 rounded-card border px-3 text-small transition-colors duration-150 active:inset-shadow-pressed disabled:cursor-not-allowed disabled:border-line disabled:bg-line disabled:text-muted ${
                on
                  ? "border-primary bg-primary text-ground hover:border-primary-deep hover:bg-primary-deep"
                  : "border-muted bg-ground text-ink hover:bg-tint active:bg-lavender"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
