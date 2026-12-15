"use client";

import { CloudOff, RefreshCw } from "lucide-react";
import { useSyncExternalStore } from "react";
import { pendingCount, subscribeQueue } from "@/lib/offline-queue";

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); };
}

export function OfflineBanner() {
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const pending = useSyncExternalStore(subscribeQueue, pendingCount, () => 0);
  if (online && pending === 0) return null;
  return (
    <div className="sticky top-0 z-40 flex items-center justify-center gap-2 bg-warn-soft px-4 py-2 text-sm font-medium text-warn" role="status">
      {online ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden /> : <CloudOff className="h-4 w-4" aria-hidden />}
      {online ? `Syncing ${pending} change${pending === 1 ? "" : "s"}…` : `Offline. ${pending ? `${pending} change${pending === 1 ? "" : "s"} will sync when you reconnect.` : "Changes will sync when you reconnect."}`}
    </div>
  );
}
