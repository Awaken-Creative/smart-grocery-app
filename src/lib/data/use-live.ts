"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";

interface LiveOptions {
  /** Postgres table to watch for realtime changes. */
  table?: string;
  /** Realtime filter, e.g. `household_id=eq.<uuid>`. */
  filter?: string;
}

/**
 * Loads data and reloads it whenever another household member changes the
 * watched table. Realtime events are filtered by RLS on the server.
 */
export function useLive<T>(fetcher: () => Promise<T>, deps: unknown[], opts: LiveOptions = {}) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const fetchRef = useRef(fetcher);
  useEffect(() => { fetchRef.current = fetcher; });

  const reload = useCallback(async () => {
    try {
      setData(await fetchRef.current());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (!opts.table) return;
    const sb = supabase();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = sb
      .channel(`live:${opts.table}:${opts.filter ?? "all"}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: opts.table, filter: opts.filter }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => void reload(), 150);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      void sb.removeChannel(channel);
    };
  }, [opts.table, opts.filter, reload]);

  return { data, error, reload, setData, loading: data === undefined && !error };
}

/** Throws the Supabase error so useLive can show it. */
export function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}
