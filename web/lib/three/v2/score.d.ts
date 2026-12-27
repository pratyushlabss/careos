export interface ScorePart {
  name: string;
  points: number;
}
export interface ScoreScene {
  /** Up to four blocks, from the bottom up. An empty list shows the empty column. */
  set(m: { parts: ScorePart[] }): void;
  dispose(): void;
}
export function create(host: HTMLElement, o: { background?: string; reduced?: boolean }): ScoreScene;
