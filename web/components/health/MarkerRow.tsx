import Link from "next/link";
import { capFor, fmtValue } from "@/lib/markers";
import type { Status } from "@/lib/types";
import { Icon } from "@/components/ui/Icon";
import { RangeBar } from "@/components/health/RangeBar";
import { StatusLabel } from "@/components/health/StatusLabel";
import { Tube } from "@/components/health/Tube";

/**
 * Figma Marker row (2:326): one test result. Tube, name, value, range bar, status and note.
 * With `href` the whole row is a link to the result page, with hover and focus states.
 */
export function MarkerRow({
  code,
  name,
  area,
  value,
  unit,
  low,
  high,
  status,
  note,
  href,
}: {
  code: string | null;
  name: string;
  area?: string | null;
  value: number;
  unit: string | null;
  low: number | null;
  high: number | null;
  status: Status;
  note?: string;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-center gap-3">
        <Tube cap={capFor(code, area)} />
        <span className="min-w-0 flex-1 text-body font-semibold">{name}</span>
        <span className="text-value whitespace-nowrap tabular-nums">
          {fmtValue(code, value)}
          {unit ? <span className={unit === "%" ? "" : "ml-1"}>{unit}</span> : null}
        </span>
        {href ? <Icon name="next" size={20} className="-mr-1 text-muted transition-transform group-hover:translate-x-0.5" /> : null}
      </div>
      <RangeBar code={code} name={name} value={value} unit={unit} low={low} high={high} status={status} />
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <StatusLabel status={status} />
        {note ? <span className="text-small text-muted">{note}</span> : null}
      </div>
    </>
  );
  if (href) {
    return (
      <Link
        href={href}
        className="group -mx-3 flex flex-col gap-3 rounded-card px-3 py-4 transition-colors hover:bg-tint focus-visible:bg-tint active:bg-lavender"
        aria-label={`${name}, open details`}
      >
        {body}
      </Link>
    );
  }
  return <div className="flex flex-col gap-3 py-4">{body}</div>;
}
