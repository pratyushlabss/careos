const DAY_NAMES: Record<string, string> = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
  Sun: "Sunday",
};

/** "Wednesday: 3 of 4 logged". Shared so lists and tubes say the same thing. */
export function dayTubeLabel(day: string, filled: number, steps: 3 | 4 = 4) {
  const name = DAY_NAMES[day] ?? day;
  const n = Math.max(0, Math.min(steps, Math.round(filled)));
  return `${name}: ${n} of ${steps} logged`;
}

/**
 * Figma Day tube (14:191), 32 x 84, Filled = 0 to 4. One day: one step for each of check-in, movement,
 * sleep and medicines logged. Three steps when no medicine is due that day. It shows what was logged,
 * never a health score, so there is no red, no warning colour and nothing for a missed day.
 *
 * Flat version for the app: Figma's cap and liquid gradients are replaced by token fills
 * (cap primary-deep with a primary top, glass ground with a 1.25 px primary outline at 60%,
 * liquid primary with a lavender surface). Geometry follows the Figma vectors.
 *
 * `current` draws the "today" highlight from Today (16:1065): ground card behind the tube and label.
 */
export function DayTube({
  day,
  filled,
  steps = 4,
  current = false,
  showDay = true,
  width = 32,
  label: customLabel,
  className = "",
}: {
  /** Short day name shown under the tube: Mon, Tue ... */
  day: string;
  filled: number;
  steps?: 3 | 4;
  current?: boolean;
  showDay?: boolean;
  /** Tube width in px; height keeps the Figma 32 x 84 shape. */
  width?: number;
  /** Replaces "x of 4 logged" for screen readers, for example on Goals. */
  label?: string;
  className?: string;
}) {
  const n = Math.max(0, Math.min(steps, Math.round(filled)));
  // Inside of the glass runs from y 18 to y 79 (61 px) in the Figma vector.
  const top = 18;
  const bottom = 79;
  const level = ((bottom - top) * n) / steps;
  const label = customLabel ?? dayTubeLabel(day, n, steps);
  const height = (width * 84) / 32;

  return (
    <figure
      className={`m-0 flex flex-col items-center gap-2 rounded-card pb-2 pt-2 min-[360px]:px-1 wide:px-2 ${current ? "bg-ground" : ""} ${className}`}
      role="img"
      aria-label={current ? `${label}, today` : label}
    >
      <svg width={width} height={height} viewBox="0 0 32 84" aria-hidden className="block overflow-visible">
        {/* Glass */}
        <path
          d="M5 12H27V70A11 11 0 0 1 5 70Z"
          className="fill-ground stroke-primary"
          fillOpacity={0.85}
          strokeOpacity={0.6}
          strokeWidth={1.25}
        />
        {/* Liquid, one step per thing logged */}
        {n > 0 ? (
          <g className="animate-rise">
            <path d={`M7 ${bottom - level}H25V70A9 9 0 0 1 7 70Z`} className="fill-primary" />
            <rect x={7} y={bottom - level - 2} width={18} height={4} rx={2} className="fill-lavender" />
          </g>
        ) : null}
        {/* Glass highlight */}
        <rect x={9} y={16} width={3} height={46} rx={1.5} className="fill-ground" fillOpacity={0.55} />
        {/* Cap */}
        <rect x={2} y={5} width={28} height={11} rx={2} className="fill-primary-deep" />
        <rect x={2} y={2} width={28} height={6} rx={3} className="fill-primary" />
      </svg>
      {showDay ? <figcaption className="text-nav text-ink">{day}</figcaption> : null}
    </figure>
  );
}

/** A week of day tubes (Today, Goals): "You logged 9 of 12 things this week" sits above it. */
export function DayTubeWeek({
  days,
  width = 32,
  className = "",
}: {
  days: { day: string; filled: number; steps?: 3 | 4; current?: boolean; label?: string }[];
  width?: number;
  className?: string;
}) {
  return (
    <ul className={`flex items-end justify-between ${className}`}>
      {days.map((d) => (
        <li key={d.day}>
          <DayTube day={d.day} filled={d.filled} steps={d.steps ?? 4} current={d.current} label={d.label} width={width} />
        </li>
      ))}
    </ul>
  );
}
