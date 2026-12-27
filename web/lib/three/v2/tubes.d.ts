export interface HeroTubes {
  set(m: { values: number[]; limit: number; min: number; max: number; cap: "purple" | "gold" | "grey" }): void;
  /** 0 overview, 1 straight on, 2 turned. */
  view(n: number): void;
  /** One tube close up, or null for all four. */
  focus(i: number | null): void;
  turn(n: number): void;
  dispose(): void;
}
export function create(
  host: HTMLElement,
  o: { dates: string[]; tags: HTMLElement[]; limitTag: HTMLElement; background?: string; reduced?: boolean; onPick?: (i: number) => void },
): HeroTubes;
