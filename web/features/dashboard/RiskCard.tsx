import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

/** v2 `.mini` as one slim row: the way into the diabetes risk score. For adults only; the page itself asks the questions. */
export function RiskRow() {
  return (
    <Link href="/risk/" className="group flex min-h-14 items-center gap-3 rounded-panel bg-lavender px-4 py-3 transition-shadow hover:ring-2 hover:ring-primary wide:px-[18px]">
      <Icon name="risk" className="text-primary" />
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
        <span className="text-body font-semibold">Diabetes risk score</span>
        <span className="text-small">A few short questions</span>
      </span>
      <Icon name="next" className="transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
