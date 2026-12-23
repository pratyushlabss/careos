import type { Status } from "@/lib/types";
import { Icon, type IconName } from "@/components/ui/Icon";

const LOOK: Record<Status, { box: string; icon: IconName; words: string }> = {
  in_range: { box: "bg-good-tint text-good", icon: "check", words: "In range" },
  borderline: { box: "bg-warn-tint text-warn", icon: "alert", words: "Borderline" },
  out_of_range: { box: "bg-bad-tint text-bad", icon: "out-of-range", words: "Out of range" },
};

/**
 * Figma Status label (2:212): status in words and an icon, never colour alone.
 */
export function StatusLabel({ status, label, className = "" }: { status: Status; label?: string; className?: string }) {
  const l = LOOK[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-label px-2 py-1 text-small whitespace-nowrap ${l.box} ${className}`}>
      <Icon name={l.icon} size={16} />
      {label ?? l.words}
    </span>
  );
}

/** A neutral done label (for medicines taken), same shape as a status label. */
export function DoneLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex animate-pop items-center gap-1 rounded-label bg-good-tint px-2 py-1 text-small text-good">
      <Icon name="check" size={16} />
      {children}
    </span>
  );
}
