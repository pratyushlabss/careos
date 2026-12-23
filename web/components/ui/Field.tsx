import { useId, type ComponentProps, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/**
 * Figma Field (2:339): label (Small, ink) above, input (padding 12, radius 12, 1 px muted border, Body),
 * help (Small, muted) below. States:
 *   hover       border ink
 *   focus       global 3 px primary outline, 2 px gap, border primary
 *   needs fix   2 px warn border, help in warn with the triangle icon (says what to do)
 *   error       2 px bad border, help in bad with the octagon icon, aria-invalid
 *   disabled    line background, muted text; the help line says why
 */
const INPUT =
  "w-full min-h-12 rounded-card bg-ground px-3 py-3 text-body text-ink placeholder:text-muted " +
  "transition-colors duration-150 ease-out " +
  "disabled:cursor-not-allowed disabled:border-line disabled:bg-line disabled:text-muted";

type Tone = { needsFix?: boolean; error?: boolean };

function border({ needsFix, error }: Tone) {
  if (error) return "border-2 border-bad focus-visible:border-bad";
  if (needsFix) return "border-2 border-warn focus-visible:border-warn";
  return "border border-muted hover:border-ink focus-visible:border-primary";
}

function Help({ id, help, needsFix, error }: { id: string; help?: ReactNode } & Tone) {
  if (!help) return null;
  const tone = error ? "text-bad" : needsFix ? "text-warn" : "text-muted";
  return (
    <p id={id} className={`flex items-start gap-1 text-small ${tone}`}>
      {error ? <Icon name="out-of-range" size={16} className="mt-0.5" /> : needsFix ? <Icon name="alert" size={16} className="mt-0.5" /> : null}
      <span>{help}</span>
    </p>
  );
}

type FieldProps = { label: ReactNode; help?: ReactNode; needsFix?: boolean; error?: boolean };

export function Field({ label, help, needsFix, error, className = "", ...input }: FieldProps & ComponentProps<"input">) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-small text-ink">
        {label}
      </label>
      <input
        id={id}
        className={`${INPUT} ${border({ needsFix, error })}`}
        aria-invalid={needsFix || error || undefined}
        aria-describedby={help ? `${id}-help` : undefined}
        {...input}
      />
      <Help id={`${id}-help`} help={help} needsFix={needsFix} error={error} />
    </div>
  );
}

export function SelectField({ label, help, needsFix, error, className = "", children, ...select }: FieldProps & ComponentProps<"select">) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-small text-ink">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          className={`${INPUT} ${border({ needsFix, error })} appearance-none pr-10`}
          aria-invalid={needsFix || error || undefined}
          aria-describedby={help ? `${id}-help` : undefined}
          {...select}
        >
          {children}
        </select>
        <svg className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <Help id={`${id}-help`} help={help} needsFix={needsFix} error={error} />
    </div>
  );
}

export function TextArea({ label, help, needsFix, error, className = "", ...rest }: FieldProps & ComponentProps<"textarea">) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-small text-ink">
        {label}
      </label>
      <textarea
        id={id}
        className={`${INPUT} ${border({ needsFix, error })} min-h-24 resize-y`}
        aria-invalid={needsFix || error || undefined}
        aria-describedby={help ? `${id}-help` : undefined}
        {...rest}
      />
      <Help id={`${id}-help`} help={help} needsFix={needsFix} error={error} />
    </div>
  );
}

/**
 * Checkbox box, shared by Checkbox and TaskRow. Figma: 24 px (Share 4:467) or 28 px (Task row 14:206),
 * radius 6, unchecked 1.5 px muted border on ground, checked primary fill with a ground tick.
 * Hover: tint fill (unchecked) or primary-deep (checked). Disabled: line fill and border.
 */
export function TickBox({ size = 24, className = "", ...rest }: { size?: 24 | 28 } & Omit<ComponentProps<"input">, "type" | "size">) {
  return (
    <span className={`relative grid shrink-0 place-items-center ${size === 28 ? "size-7" : "size-6"} ${className}`}>
      <input
        type="checkbox"
        className={`peer cursor-pointer appearance-none rounded-label border-[1.5px] border-muted bg-ground transition-colors duration-150 ${
          size === 28 ? "size-7" : "size-6"
        } hover:border-primary hover:bg-tint checked:border-primary checked:bg-primary checked:hover:border-primary-deep checked:hover:bg-primary-deep disabled:cursor-not-allowed disabled:border-line disabled:bg-line`}
        {...rest}
      />
      <svg
        className="pointer-events-none absolute size-5 text-ground opacity-0 transition-opacity duration-150 peer-checked:opacity-100 peer-disabled:text-muted"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.67"
        aria-hidden
      >
        <path d="M4 10.5L8 14L16 6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/** Figma Share checkbox: 24 px box and a Body label. The whole label is the target. */
export function Checkbox({ label, help, className = "", ...rest }: { label: ReactNode; help?: ReactNode } & Omit<ComponentProps<"input">, "type" | "size">) {
  const id = useId();
  return (
    <div className={`flex items-start gap-3 ${className}`}>
      <TickBox id={id} className="mt-0.5" aria-describedby={help ? `${id}-help` : undefined} {...rest} />
      <span className="flex flex-col">
        <label htmlFor={id} className="cursor-pointer text-body">
          {label}
        </label>
        {help ? (
          <span id={`${id}-help`} className="text-small text-muted">
            {help}
          </span>
        ) : null}
      </span>
    </div>
  );
}
