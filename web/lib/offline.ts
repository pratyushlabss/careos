"use client";

import { useSyncExternalStore } from "react";

/**
 * Offline log queue. A log gets a client-made id when it is created, so sending it twice
 * (once now, once after reconnecting) never makes a duplicate: the server returns the existing row.
 * Only logs are queued (check-ins, readings, workouts, symptoms without emergency signs). The queue
 * lives in localStorage on this device and is emptied as soon as each item is accepted.
 */
export type QueuedLog = { client_id: string; path: string; body: Record<string, unknown>; label: string; queued_at: string };

const KEY = "mycareos.outbox";
const listeners = new Set<() => void>();
let cache: QueuedLog[] | null = null;
const EMPTY: QueuedLog[] = [];

function read(): QueuedLog[] {
  if (cache) return cache;
  if (typeof window === "undefined") return EMPTY;
  try {
    cache = JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    cache = [];
  }
  return cache!;
}

function write(items: QueuedLog[]) {
  cache = items;
  localStorage.setItem(KEY, JSON.stringify(items));
  listeners.forEach((l) => l());
}

export function newClientId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function enqueue(item: Omit<QueuedLog, "queued_at">) {
  if (read().some((q) => q.client_id === item.client_id)) return;
  write([...read(), { ...item, queued_at: new Date().toISOString() }]);
}

export function removeQueued(clientId: string) {
  write(read().filter((q) => q.client_id !== clientId));
}

export function outboxSize(): number {
  return read().length;
}

export function useOutbox(): QueuedLog[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => EMPTY,
  );
}

export function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

const statusOf = (e: unknown) => (e as { status?: unknown } | null)?.status;

/** True when a failed request should be queued instead of shown as an error (lib/api.ts uses status 0 for "no reply"). */
export function isNetworkError(e: unknown): boolean {
  return isOffline() || statusOf(e) === 0 || (e instanceof TypeError && /fetch|network|load failed/i.test(e.message));
}

/** The server looked at the log and said no, so sending it again cannot help. A sign-in, busy or server error can pass. */
function isRefused(e: unknown): boolean {
  const s = statusOf(e);
  return typeof s === "number" && s >= 400 && s < 500 && s !== 401 && s !== 408 && s !== 429;
}

/** Drops every waiting log on this device (used when signing out). */
export function clearOutbox() {
  write([]);
}

let flushing = false;

/** Sends every queued log in order. Stops at the first failure that may pass later and keeps the rest. */
export async function flushOutbox(send: (item: QueuedLog) => Promise<unknown>): Promise<number> {
  if (flushing || isOffline()) return 0;
  flushing = true;
  let sent = 0;
  try {
    for (const item of [...read()]) {
      try {
        await send(item);
        removeQueued(item.client_id);
        sent++;
      } catch (e) {
        if (!isRefused(e)) break;
        // The server refused it (for example a validation error): drop it so it cannot block the rest.
        removeQueued(item.client_id);
      }
    }
  } finally {
    flushing = false;
  }
  return sent;
}
