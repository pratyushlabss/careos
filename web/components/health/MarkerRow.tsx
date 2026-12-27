import Link from "next/link";
import { capFor, fmtValue } from "@/lib/markers";
import type { Status } from "@/lib/types";
import { Icon } from "@/components/ui/Icon";
import { RangeBar } from "@/components/health/RangeBar";
import { Sparkline } from "@/components/health/Sparkline";
import { StatusLabel } from "@/components/health/StatusLabel";
import { Tube } from "@/components/health/Tube";

/**
 * Figma Marker row (2:326): one test result. Tube, name, value, range bar, status and note.
 * `history` adds the v2 mini trend line, left out when the row is too narrow for it.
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
  history,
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
  /** Past results, oldest first, ending with this one. */
  history?: { value: number }[];
  href?: string;
}) {
  const body = (
    <div className="@container flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="@max-[280px]:hidden">
          <Tube cap={capFor(code, area)} />
        </span>
        <span className="min-w-0 flex-1 text-body font-semibold">{name}</span>
        {history ? <Sparkline values={history.map((h) => h.value)} low={low} high={high} status={status} className="hidden @min-[320px]:block @min-[320px]:w-14 @min-[400px]:w-[90px]" /> : null}
        <span className="text-value font-bold whitespace-nowrap tabular-nums">
          {fmtValue(code, value)}
          {unit ? <span className={`text-small font-semibold tracking-normal ${unit === "%" ? "" : "ml-1"}`}>{unit}</span> : null}
        </span>
        {href ? <Icon name="next" size={20} className="-mr-1 text-muted transition-transform group-hover:translate-x-0.5" /> : null}
      </div>
      <RangeBar code={code} name={name} value={value} unit={unit} low={low} high={high} status={status} />
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <StatusLabel status={status} />
        {note ? <span className="text-small text-muted">{note}</span> : null}
      </div>
    </div>
  );
  if (href) {
    return (
      <Link
        href={href}
        className="group -mx-3 block rounded-card px-3 py-4 transition-colors hover:bg-tint focus-visible:bg-tint active:bg-lavender"
        aria-label={`${name}, open details`}
      >
        {body}
      </Link>
    );
  }
  return <div className="py-4">{body}</div>;
}
