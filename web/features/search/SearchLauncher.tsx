"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { flushSync } from "react-dom";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FIELD, openSearch, SEARCH_EVENT } from "@/features/search/open";

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/**
 * Search (MyCareOS v2): one box for every screen, test, record, medicine and action.
 * Opens with "/", Ctrl or Cmd + K, or openSearch(). Only this small part ships with every screen. The rest is
 * fetched the first time search opens, and a plain field takes the focus and the typing until it arrives.
 */
export function SearchLauncher() {
  const ref = useRef<HTMLDialogElement>(null);
  const early = useRef("");
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [Finder, setFinder] = useState<ComponentType<{ close: () => void; start: string }> | null>(null);

  useEffect(() => {
    const show = () => {
      const d = ref.current;
      if (!d || d.open) return;
      early.current = "";
      // Drawn first, so the field takes focus in the same tap and phones bring up the keyboard.
      flushSync(() => {
        setFailed(false);
        setOpen(true);
      });
      d.showModal();
      d.querySelector("input")?.focus();
      import("@/features/search/SearchDialog").then((m) => setFinder(() => m.Finder)).catch(() => setFailed(true));
    };
    const onKey = (e: KeyboardEvent) => {
      const slash = e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e.target);
      const k = e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
      if ((!slash && !k) || e.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) {
        if (k) e.preventDefault();
        return;
      }
      e.preventDefault();
      openSearch();
    };
    addEventListener(SEARCH_EVENT, show);
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener(SEARCH_EVENT, show);
      removeEventListener("keydown", onKey);
    };
  }, []);

  const close = () => ref.current?.close();
  return (
    <dialog
      ref={ref}
      aria-label="Search MyCareOS"
      onClose={() => setOpen(false)}
      onClick={(e) => e.target === ref.current && close()}
      className="no-print mx-auto mb-auto mt-[max(8px,env(safe-area-inset-top))] w-[calc(100%-16px)] max-w-[600px] rounded-panel bg-ground p-0 text-ink backdrop:bg-scrim open:animate-rise wide:mt-[12vh]"
    >
      {!open ? null : Finder ? (
        <FinderWithStart Finder={Finder} close={close} take={() => early.current} />
      ) : (
        <div className="flex flex-col gap-2 p-3 wide:p-3.5">
          <div className="flex gap-2.5">
            <input type="text" aria-label="Search" autoComplete="off" spellCheck={false} onChange={(e) => (early.current = e.target.value)} className={FIELD} />
            <Button kind="secondary" onClick={close}>
              Close
            </Button>
          </div>
          <div role="status" className="flex flex-col items-start gap-3 px-3 py-3 text-body text-muted">
            {failed ? "Search needs a connection to open. Urgent help works without one." : "Opening search."}
            {failed ? (
              <ButtonLink kind="secondary" href="/urgent/">
                Urgent help
              </ButtonLink>
            ) : null}
          </div>
        </div>
      )}
    </dialog>
  );
}

/** Hands over what was typed while search was loading. */
function FinderWithStart({ Finder, close, take }: { Finder: ComponentType<{ close: () => void; start: string }>; close: () => void; take: () => string }) {
  const [start] = useState(take);
  return <Finder close={close} start={start} />;
}
