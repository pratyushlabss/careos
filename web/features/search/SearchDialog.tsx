"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";
import { buildItems, find, type FindItem } from "@/features/search/items";
import { FIELD } from "@/features/search/open";
import { api } from "@/lib/api";
import { care } from "@/lib/care";
import { plural, STATUS_WORDS } from "@/lib/format";
import { useProfile } from "@/lib/profile";
import type { Status } from "@/lib/types";
import { useLoad } from "@/lib/useApi";

const STATUS: Record<Status, { icon: IconName; tone: string }> = {
  in_range: { icon: "check", tone: "text-good" },
  borderline: { icon: "alert", tone: "text-warn" },
  out_of_range: { icon: "out-of-range", tone: "text-bad" },
};

/**
 * The inside of the search box: the field, and the best matches. Loaded only when search is first opened
 * (see SearchLauncher). What is typed stays in this component's memory and goes nowhere.
 */
export function Finder({ close, start }: { close: () => void; start: string }) {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const router = useRouter();
  const path = usePathname();
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const [q, setQ] = useState(start);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const [at, setAt] = useState(0);

  // Same keys as the screens, so anything already opened is here at once.
  const dash = useLoad(pid && `dash:${pid}`, () => api.dashboard(pid!));
  const tl = useLoad(pid && `tl:${pid}`, () => api.timeline(pid!));
  const meds = useLoad(pid && `meds:${pid}`, () => api.listMedicines(pid!));
  const checks = useLoad(pid && `checkups:${pid}`, () => care.checkUps(pid!));
  const parts = [dash, tl, meds, checks];
  const waiting = parts.some((p) => p.loading && !p.data);
  const missing = parts.some((p) => p.error && !p.data);

  const items = useMemo(
    () => buildItems({ markers: dash.data?.markers, timeline: tl.data ?? undefined, medicines: meds.data ?? undefined, checkUps: checks.data ?? undefined }),
    [dash.data, tl.data, meds.data, checks.data],
  );
  const hits = useMemo(() => find(items, q), [items, q]);
  const cur = Math.min(at, Math.max(0, hits.length - 1));
  const typed = Boolean(q.trim());

  const pick = (hit: FindItem | undefined) => {
    if (!hit) return;
    close();
    const [page, query] = hit.href.split("?");
    // A different test or report on the screen that is already open needs a fresh page, because these screens read the address once.
    if (query && path.replace(/\/$/, "") === page.replace(/\/$/, "")) return location.assign(hit.href);
    document.getElementById("main")?.focus({ preventScroll: true });
    router.push(hit.href);
  };
  const move = (n: number) => {
    if (!hits.length) return;
    const next = (n + hits.length) % hits.length;
    setAt(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  };

  const note = !typed ? "" : hits.length ? plural(hits.length, "result") : waiting ? "" : "Nothing found";
  return (
    <div className="flex flex-col gap-2 p-3 wide:p-3.5">
      <div className="flex gap-2.5">
        <input
          ref={field}
          type="text"
          role="combobox"
          aria-label="Search"
          aria-expanded={hits.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={hits.length ? `${id}-${cur}` : undefined}
          aria-describedby={`${id}-help`}
          value={q}
          placeholder="Test, record or screen"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="go"
          onChange={(e) => {
            setQ(e.target.value);
            setAt(0);
            list.current?.scrollTo(0, 0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              move(cur + (e.key === "ArrowDown" ? 1 : -1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              pick(hits[cur]);
            }
          }}
          className={FIELD}
        />
        <Button kind="secondary" onClick={close}>
          Close
        </Button>
      </div>
      <p id={`${id}-help`} className="sr-only">
        Use the up and down arrows to choose, and Enter to open.
      </p>
      <p role="status" className="sr-only">
        {note}
      </p>
      <ul ref={list} id={`${id}-list`} role="listbox" aria-label={typed ? "Results" : "Suggestions"} className="max-h-[52dvh] overflow-y-auto overscroll-contain wide:max-h-[64dvh]">
        {hits.map((h, i) => (
          <li
            key={h.id}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === cur}
            onMouseMove={() => i !== cur && setAt(i)}
            onClick={() => pick(h)}
            className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-card px-3 py-2 ${i === cur ? "bg-tint" : ""}`}
          >
            <Icon name={h.icon} size={22} className="text-primary" />
            <span className="flex min-w-0 flex-1 flex-col gap-x-4 wide:flex-row wide:items-baseline">
              <span className="min-w-0 text-body font-semibold wide:flex-1">{h.title}</span>
              <span className="flex flex-wrap items-center gap-x-2 text-small text-muted wide:max-w-[52%] wide:justify-end wide:text-right">
                {h.sub}
                {h.status ? (
                  <span className={`inline-flex items-center gap-1 ${STATUS[h.status].tone}`}>
                    <Icon name={STATUS[h.status].icon} size={16} />
                    {STATUS_WORDS[h.status]}
                  </span>
                ) : null}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {typed && !hits.length && !waiting ? <p className="px-3 py-3 text-body text-muted">Nothing found. Try a test, a medicine or a month.</p> : null}
      {waiting ? <p className="px-3 pb-2 text-small text-muted">Loading your records.</p> : null}
      {missing ? <p className="px-3 pb-2 text-small text-muted">Some of your records could not be loaded. The rest of search still works.</p> : null}
    </div>
  );
}
