const R = 34;
const LENGTH = 2 * Math.PI * R;
const GAP = 3;

/** v2 `donut`: shares of a whole with one figure in the middle. The counts must also be written beside it. */
export function Donut({ parts, text, label, className = "" }: { parts: { value: number; stroke: string }[]; text: string; label: string; className?: string }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  const used = parts.filter((p) => p.value > 0);
  const arcs = used.map((p, i) => ({
    stroke: p.stroke,
    from: (used.slice(0, i).reduce((n, q) => n + q.value, 0) / total) * LENGTH,
    size: Math.max(0, (p.value / total) * LENGTH - (used.length > 1 ? GAP : 0)),
  }));
  return (
    <svg viewBox="0 0 88 88" role="img" aria-label={label} className={`size-24 shrink-0 ${className}`}>
      <circle cx="44" cy="44" r={R} fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="11" />
      {arcs.map((a) => (
        <circle key={a.stroke} cx="44" cy="44" r={R} fill="none" className={a.stroke} strokeWidth="11" strokeDasharray={`${a.size} ${LENGTH}`} strokeDashoffset={-a.from} transform="rotate(-90 44 44)" />
      ))}
      <text x="44" y="44" textAnchor="middle" dominantBaseline="central" fill="currentColor" fontSize={text.length > 4 ? 18 : text.length > 3 ? 21 : 26} fontWeight="700">
        {text}
      </text>
    </svg>
  );
}
