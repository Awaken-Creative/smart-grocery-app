"use client";

import { supabase } from "@/lib/supabase/client";

/**
 * Offline write queue for shopping mode. Each write is idempotent (an update
 * by id, or an upsert with a client-generated id), so replaying the queue in
 * order after reconnecting gives the same result as if it had run live.
 * Conflicts resolve as last write wins per field.
 */

export type QueuedWrite =
  | { kind: "update"; table: string; id: string; values: Record<string, unknown> }
  | { kind: "upsert"; table: string; values: Record<string, unknown> & { id: string } };

const KEY = "cartwise-offline-queue-v1";
const listeners = new Set<() => void>();
let flushing = false;

function read(): QueuedWrite[] {
  if (typeof localStorage === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as QueuedWrite[];
  } catch {
    return [];
  }
}

function write(q: QueuedWrite[]) {
  localStorage.setItem(KEY, JSON.stringify(q));
  listeners.forEach((l) => l());
}

export function pendingCount(): number {
  return read().length;
}

export function subscribeQueue(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const msg = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);
  return /fetch|network|load failed|offline/i.test(msg);
}

async function run(op: QueuedWrite) {
  const sb = supabase();
  const res = op.kind === "update"
    ? await sb.from(op.table).update(op.values).eq("id", op.id)
    : await sb.from(op.table).upsert(op.values);
  if (res.error) throw res.error;
}

/**
 * Run a write now, or queue it if the device is offline. Returns "queued" when
 * it will sync later. Non-network errors (for example a permission problem)
 * are thrown so the caller can show them.
 */
export async function runOrQueue(op: QueuedWrite): Promise<"done" | "queued"> {
  if (read().length > 0 || !navigator.onLine) {
    write([...read(), op]);
    void flushQueue();
    return "queued";
  }
  try {
    await run(op);
    return "done";
  } catch (e) {
    if (isNetworkError(e)) {
      write([...read(), op]);
      return "queued";
    }
    throw e;
  }
}

export async function flushQueue(): Promise<void> {
  if (flushing || typeof navigator === "undefined" || !navigator.onLine) return;
  flushing = true;
  try {
    let q = read();
    while (q.length > 0) {
      try {
        await run(q[0]);
      } catch (e) {
        if (isNetworkError(e)) return;
        // A write the server rejects (for example the item was deleted by
        // someone else) is dropped so it cannot block the rest of the queue.
        console.warn("Dropped an offline change the server rejected", e);
      }
      q = read().slice(1);
      write(q);
    }
  } finally {
    flushing = false;
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void flushQueue());
  setInterval(() => void flushQueue(), 15000);
}
