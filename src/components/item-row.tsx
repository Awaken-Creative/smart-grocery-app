"use client";

import { Check } from "lucide-react";
import { formatMoney } from "@/lib/calc";
import { cn } from "@/lib/cn";
import { PRICE_SOURCE_LABEL } from "@/lib/labels";
import type { ListItem } from "@/lib/types";
import { Badge } from "./ui";

export function CheckCircle({ checked, onClick, size = "md", label }: { checked: boolean; onClick: () => void; size?: "md" | "lg"; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={checked} aria-label={label}
      className={cn("flex shrink-0 items-center justify-center rounded-full border-2 transition active:scale-90",
        size === "lg" ? "h-12 w-12" : "h-8 w-8",
        checked ? "border-brand bg-brand text-brand-ink" : "border-brand/70 text-transparent hover:bg-brand-soft")}>
      <Check className={size === "lg" ? "h-6 w-6" : "h-4 w-4"} strokeWidth={3} />
    </button>
  );
}

export function QtyBadge({ item }: { item: Pick<ListItem, "quantity" | "unit"> }) {
  return (
    <span className="tabular inline-flex h-7 min-w-10 items-center justify-center rounded-xl bg-brand-soft px-2 text-sm font-semibold text-brand">
      {Number(item.quantity)}{item.unit && item.unit !== "each" ? ` ${item.unit}` : ""}
    </span>
  );
}

export function ItemPrice({ item }: { item: ListItem }) {
  if (item.actual_price != null) return <span className="tabular text-sm font-semibold">{formatMoney(item.actual_price)}<span className="font-normal text-muted"> ea</span></span>;
  if (item.estimated_price != null) {
    return (
      <span className="tabular text-sm text-muted">
        ~{formatMoney(item.estimated_price)} ea{" "}
        {item.estimated_price_source && <span className="text-[11px] uppercase tracking-wide">· {PRICE_SOURCE_LABEL[item.estimated_price_source]}</span>}
      </span>
    );
  }
  return <span className="text-sm text-muted">No price yet</span>;
}

export function ItemRow({ item, onToggle, onOpen, addedBy }: { item: ListItem; onToggle: () => void; onOpen: () => void; addedBy?: string }) {
  const done = item.status !== "open";
  return (
    <li className={cn("flex items-center gap-3 px-4 py-3", done && "opacity-50")}>
      <CheckCircle checked={item.status === "purchased"} onClick={onToggle} label={item.status === "purchased" ? `Mark ${item.name} as not bought` : `Mark ${item.name} as bought`} />
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate font-medium", item.status === "purchased" && "line-through")}>{item.name}</span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <ItemPrice item={item} />
            {item.optional && <Badge>Optional</Badge>}
            {item.status === "skipped" && <Badge tone="warn">Skipped</Badge>}
            {item.brand && <span className="text-xs text-muted">{item.brand}</span>}
            {addedBy && <span className="text-xs text-muted">· {addedBy}</span>}
          </span>
          {item.notes && <span className="block truncate text-xs text-muted">{item.notes}</span>}
        </span>
        <QtyBadge item={item} />
      </button>
    </li>
  );
}
