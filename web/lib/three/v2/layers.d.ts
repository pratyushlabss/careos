export interface LayerTest {
  key: string;
  name: string;
  color: string;
  /** One value per date; 1 is the limit, above 1 is outside normal. */
  rel: number[];
}
export interface LayersScene {
  set(m: { on: string[]; sel: string }): void;
  dispose(): void;
}
export function create(host: HTMLElement, o: { tests: LayerTest[]; dates: string[]; background?: string; reduced?: boolean; onPick?: (key: string) => void }): LayersScene;
