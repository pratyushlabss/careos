export interface ScanRow {
  name: string;
  text: string;
  /** 0 to 1 in the tube. */
  level: number;
  limit: number;
  cap: "purple" | "gold" | "grey";
}
export interface ScanScene {
  /** Up to four rows. When `fixed` is false the last one waits above its tube. */
  set(m: { rows: ScanRow[]; idle?: boolean; play?: boolean; fixed: boolean }): void;
  dispose(): void;
}
export function create(host: HTMLElement, o: { lab?: string; line?: string; background?: string; reduced?: boolean; onDone?: () => void }): ScanScene;
