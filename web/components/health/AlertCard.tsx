import Link from "next/link";
import type { Alert } from "@/lib/types";
import { Icon } from "@/components/ui/Icon";

const LEVEL_WORDS: Record<Alert["level"], string> = { urgent: "Urgent", attention: "Needs attention", watch: "Watch" };
const ORDER: Record<Alert["level"], number> = { urgent: 0, attention: 1, watch: 2 };

/** Most serious first, newest first within a level. The API already sorts; this keeps it true for any source. */
export function sortAlerts(alerts: Alert[]): Alert[] {
  return [...alerts].sort((a, b) => ORDER[a.level] - ORDER[b.level] || (b.taken_on ?? "").localeCompare(a.taken_on ?? ""));
}

/** Red for urgent and out-of-range results, amber for overdue reminders and "watch". Always with words and an icon. */
function tone(a: Alert) {
  return a.level === "urgent" || a.rule === "out_of_range" || a.rule === "critical_recent" ? "bad" : "warn";
}

/** Figma alert card (Alerts and medicines 4:401). */
export function AlertCard({ alert, compact = false }: { alert: Alert; compact?: boolean }) {
  const t = tone(alert);
  const href = alert.marker_code ? `/result/?code=${alert.marker_code}` : alert.rule === "reminder_overdue" ? "/alerts/#reminders" : null;
  const body = (
    <>
      <Icon name={alert.level === "urgent" ? "out-of-range" : "alert"} className={t === "bad" ? "text-bad" : "text-warn"} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className={`text-nav uppercase tracking-wide ${t === "bad" ? "text-bad" : "text-warn"}`}>{LEVEL_WORDS[alert.level]}</span>
        <span className="text-body font-semibold">{alert.title}</span>
        {!compact ? <span className="text-small">{alert.text}</span> : null}
      </div>
      {href ? <Icon name="next" size={20} className="self-center text-ink transition-transform group-hover:translate-x-0.5" /> : null}
    </>
  );
  const cls = `group flex gap-3 rounded-card p-4 ${t === "bad" ? "bg-bad-tint" : "bg-warn-tint"}`;
  return href ? (
    <Link href={href} className={`${cls} transition-shadow duration-150 hover:ring-2 hover:ring-inset active:inset-shadow-pressed ${t === "bad" ? "ring-bad" : "ring-warn"}`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
