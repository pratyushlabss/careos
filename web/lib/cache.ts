/** The last data each screen loaded, kept in memory only: it is gone when the tab closes and cleared on sign-out. */
const store = new Map<string, unknown>();

export function peek<T>(key: string): T | null {
  return (store.get(key) as T | undefined) ?? null;
}
export function remember(key: string, data: unknown) {
  store.set(key, data);
}
export function clearCache() {
  store.clear();
}
