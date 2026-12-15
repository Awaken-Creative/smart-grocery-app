import { formatMoney } from "@/lib/calc";
import { PRICE_SOURCE_HELP, PRICE_SOURCE_LABEL } from "@/lib/labels";
import type { PriceSource } from "@/lib/types";
import { Badge } from "./ui";

/** A price with a visible label saying where it came from. */
export function PriceWithSource({ amount, source, className }: { amount: number | null; source: PriceSource | null; className?: string }) {
  if (amount == null) return <span className={className}>No price</span>;
  const tone = source === "verified_retailer" ? "brand" : source === "estimated" ? "warn" : "neutral";
  return (
    <span className={className}>
      <span className="tabular font-semibold">{source === "estimated" ? "~" : ""}{formatMoney(amount)}</span>{" "}
      {source && <Badge tone={tone} title={PRICE_SOURCE_HELP[source]}>{PRICE_SOURCE_LABEL[source]}</Badge>}
    </span>
  );
}
