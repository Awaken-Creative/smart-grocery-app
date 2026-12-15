"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import type { Category, GroceryList, ListItem } from "@/lib/types";
import { loadCategories } from "./lists";

const num = (v: unknown) => (v == null ? null : Number(v));

export function normalizeItem(i: ListItem): ListItem {
  return {
    ...i,
    quantity: Number(i.quantity),
    estimated_price: num(i.estimated_price),
    actual_price: num(i.actual_price),
    discount: Number(i.discount ?? 0),
  };
}

/**
 * A list with its items and categories, kept in sync with other household
 * members in real time. Local edits apply immediately (optimistic) and the
 * realtime echo reconciles them.
 */
export function useList(listId: string) {
  const [list, setList] = useState<GroceryList | null | undefined>(undefined);
  const [items, setItems] = useState<ListItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const sb = supabase();
    const { data: l, error: lErr } = await sb.from("grocery_lists").select("*").eq("id", listId).maybeSingle();
    if (lErr) { setError(lErr.message); return; }
    setList(l as GroceryList | null);
    if (!l) return;
    const [{ data: its, error: iErr }, cats] = await Promise.all([
      sb.from("grocery_list_items").select("*").eq("list_id", listId).order("sort_order").order("created_at"),
      loadCategories(l.household_id),
    ]);
    if (iErr) { setError(iErr.message); return; }
    setItems((its as ListItem[]).map(normalizeItem));
    setCategories(cats);
  }, [listId]);

  // Fetch on mount and when the list changes; state is set after the request resolves.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void reload(); }, [reload]);

  useEffect(() => {
    const sb = supabase();
    const channel = sb.channel(`list:${listId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "grocery_list_items", filter: `list_id=eq.${listId}` }, (payload) => {
        if (payload.eventType === "DELETE") {
          const id = (payload.old as { id: string }).id;
          setItems((cur) => cur.filter((i) => i.id !== id));
        } else {
          const row = normalizeItem(payload.new as ListItem);
          setItems((cur) => {
            const idx = cur.findIndex((i) => i.id === row.id);
            if (idx === -1) return [...cur, row];
            // Keep the newer version (an optimistic local edit may be ahead).
            if (new Date(cur[idx].updated_at) > new Date(row.updated_at)) return cur;
            const next = cur.slice();
            next[idx] = row;
            return next;
          });
        }
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "grocery_lists", filter: `id=eq.${listId}` }, (payload) => {
        setList(payload.new as GroceryList);
      })
      .subscribe((status) => {
        // After a reconnect, refetch so nothing missed while offline is lost.
        if (status === "SUBSCRIBED") void reload();
      });
    return () => { void sb.removeChannel(channel); };
  }, [listId, reload]);

  /** Apply a change locally right away; the caller persists it. */
  const patchLocal = useCallback((id: string, patch: Partial<ListItem>) => {
    setItems((cur) => cur.map((i) => (i.id === id ? { ...i, ...patch, updated_at: new Date().toISOString() } : i)));
  }, []);

  return { list, setList, items, setItems, categories, setCategories, error, reload, patchLocal };
}
