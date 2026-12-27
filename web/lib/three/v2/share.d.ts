export interface ShareScene {
  set(m: { rows: { name: string; text: string }[]; joined: boolean; on: boolean }): void;
  dispose(): void;
}
export function create(host: HTMLElement, o: { name?: string; line?: string; background?: string; reduced?: boolean }): ShareScene;
