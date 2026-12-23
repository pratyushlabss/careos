import type { Cap } from "@/lib/markers";

const CAP: Record<Cap, string> = { lavender: "bg-primary", gold: "bg-cap-gold", grey: "bg-cap-grey" };
const CAP_WORDS: Record<Cap, string> = { lavender: "purple", gold: "gold", grey: "grey" };

/**
 * Figma Tube (2:196), 16 x 28: which blood tube a test uses.
 * Purple cap: HbA1c and blood count. Gold: chemistry. Grey: glucose.
 */
export function Tube({ cap = "lavender", className = "" }: { cap?: Cap; className?: string }) {
  return (
    <span className={`relative inline-block h-7 w-4 shrink-0 ${className}`} role="img" aria-label={`${CAP_WORDS[cap]} cap tube`}>
      <span className="absolute left-[3px] top-[14px] h-3 w-2.5 rounded-b-[5px] bg-bad" />
      <span className="absolute left-[3px] top-[7px] h-[19px] w-2.5 rounded-b-[5px] border-[1.25px] border-ink" />
      <span className={`absolute left-px top-px h-[7px] w-3.5 rounded-[2px] ${CAP[cap]}`} />
    </span>
  );
}

/** Large empty tube for the "No results yet" state (Figma 4:655). */
export function EmptyTube() {
  return (
    <span className="relative block h-[142px] w-[56px]" aria-hidden>
      <span className="absolute left-[4px] top-[16px] h-[126px] w-[48px] rounded-b-[24px] border-2 border-ink bg-ground" />
      <span className="absolute left-0 top-0 h-[20px] w-[56px] rounded-[4px] bg-primary" />
    </span>
  );
}
