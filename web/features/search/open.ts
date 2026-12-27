/** Opens the search box from anywhere inside the app shell: `onClick={openSearch}`. */
export const SEARCH_EVENT = "mycareos:search";
export function openSearch() {
  window.dispatchEvent(new Event(SEARCH_EVENT));
}

/** The search field's look, shared by the real field and the one shown while search loads. */
export const FIELD = "min-h-12 min-w-0 flex-1 rounded-card border-[1.5px] border-muted bg-ground px-3.5 text-body placeholder:text-muted";
