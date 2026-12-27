export interface RingItem {
  type: "report" | "visit" | "medicine" | "note";
  date: string;
  title: string;
  /** Up to three lines: text, and optionally a value on the right. */
  lines: string[][];
}
export interface RingScene {
  set(m: { sel: number; list: number[] }): void;
  dispose(): void;
}
export function create(host: HTMLElement, o: { items: RingItem[]; background?: string; reduced?: boolean; onPick?: (i: number) => void }): RingScene;
