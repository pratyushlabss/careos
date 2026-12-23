// Types for tubes.js, which is copied unchanged from docs/prototype/tubes.js.

export type TubeStatus = "in" | "bo" | "out";
export type CapColour = "purple" | "gold" | "grey";

/** What set() takes. Liquid height maps values between min and max; the green shelf sits at limit. */
export interface TubeMarker {
  /** One value per tube. tubes.js always draws 4 tubes, so give exactly 4. */
  values: number[];
  /** Text in the tag above each tube. */
  show: (v: number) => string;
  limit: number;
  min: number;
  max: number;
  cap: CapColour;
  /** Text on the green limit tag, e.g. "Normal up to 5.6%". */
  limitText: string;
  /** Colours the tag: "out" red, "bo" amber, "in" plain. */
  status: (v: number) => TubeStatus;
}

export interface TubesHandle {
  set(m: TubeMarker): void;
  /** Camera: 0 overview, 1 straight on, 2 turned. Fractions blend. */
  view(n: number): void;
  /** Turn the rack by n radians (clamped to about ±1.1). */
  turn(n: number): void;
  dispose(): void;
}

/**
 * Builds the rack inside `el` (which must be position: relative and have a size).
 * `dates` gives the 4 label texts, "Mon YYYY" (split on the space). Adds `.tag` divs to `el`.
 */
export function createTubes(
  el: HTMLElement,
  options: { dates: string[]; reduced?: boolean; background?: string },
): TubesHandle;
