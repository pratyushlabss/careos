import { useId, type ComponentProps, type ReactNode } from "react";

const INPUT =
  "w-full min-h-12 rounded-card bg-ground px-3 py-3 text-body text-ink placeholder:text-muted " +
  "transition-[border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-lavender " +
  "disabled:bg-tint disabled:text-muted";

function border(needsFix?: boolean) {
  return needsFix ? "border-2 border-warn focus-visible:border-warn" : "border border-muted hover:border-ink focus-visible:border-primary";
}

/**
 * Figma Field (2:339): label, input, help. "Needs fix" gives a 2 px warn border and warn help text,
 * for rows the user must complete. Errors are announced with the input.
 */
export function Field({
  label,
  help,
  needsFix,
  className = "",
  ...input
}: { label: ReactNode; help?: ReactNode; needsFix?: boolean } & ComponentProps<"input">) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-small text-ink">
        {label}
      </label>
      <input id={id} className={`${INPUT} ${border(needsFix)}`} aria-invalid={needsFix || undefined} aria-describedby={help ? `${id}-help` : undefined} {...input} />
      {help ? (
        <p id={`${id}-help`} className={`text-small ${needsFix ? "text-warn" : "text-muted"}`}>
          {help}
        </p>
      ) : null}
    </div>
  );
}

export function SelectField({
  label,
  help,
  needsFix,
  className = "",
  children,
  ...select
}: { label: ReactNode; help?: ReactNode; needsFix?: boolean } & ComponentProps<"select">) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-small text-ink">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          className={`${INPUT} ${border(needsFix)} appearance-none pr-10`}
          aria-invalid={needsFix || undefined}
          aria-describedby={help ? `${id}-help` : undefined}
          {...select}
        >
          {children}
        </select>
        <svg className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      {help ? (
        <p id={`${id}-help`} className={`text-small ${needsFix ? "text-warn" : "text-muted"}`}>
          {help}
        </p>
      ) : null}
    </div>
  );
}

export function TextArea({ label, help, className = "", ...rest }: { label: ReactNode; help?: ReactNode } & ComponentProps<"textarea">) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-small text-ink">
        {label}
      </label>
      <textarea id={id} className={`${INPUT} ${border()} min-h-24 resize-y`} aria-describedby={help ? `${id}-help` : undefined} {...rest} />
      {help ? (
        <p id={`${id}-help`} className="text-small text-muted">
          {help}
        </p>
      ) : null}
    </div>
  );
}

/** Figma Share checkbox: 24 px, primary filled when ticked. */
export function Checkbox({ label, className = "", ...rest }: { label: ReactNode } & Omit<ComponentProps<"input">, "type">) {
  const id = useId();
  return (
    <div className={`flex items-start gap-3 ${className}`}>
      <span className="relative mt-0.5 grid size-6 shrink-0 place-items-center">
        <input
          id={id}
          type="checkbox"
          className="peer size-6 cursor-pointer appearance-none rounded-[6px] border-2 border-primary bg-ground transition-colors checked:bg-primary hover:bg-tint checked:hover:bg-primary-hover"
          {...rest}
        />
        <svg className="pointer-events-none absolute size-4 text-ground opacity-0 peer-checked:opacity-100" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
          <path d="M5 12l5 5 9-10" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <label htmlFor={id} className="cursor-pointer text-body">
        {label}
      </label>
    </div>
  );
}
