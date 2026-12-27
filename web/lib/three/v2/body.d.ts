export interface BodyRow {
  name: string;
  area: string;
  status: "in" | "bo" | "out";
  /** Places on the range strip, 0 to 1. `edge` is the end of the borderline zone, 0 for none. */
  at: number;
  from: number;
  to: number;
  edge: number;
}
export interface BodyScene {
  set(m: { area: string; only: "" | "flag" | "in"; rows: BodyRow[] }): void;
  dispose(): void;
}
export const BODY_AREAS: string[];
export function create(host: HTMLElement, o: { names: string[]; labels: HTMLElement[]; background?: string; reduced?: boolean; onPick?: (name: string) => void }): BodyScene;
