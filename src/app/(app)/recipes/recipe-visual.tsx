import { ChefHat } from "lucide-react";
import { cn } from "@/lib/cn";

/** Recipe photo, or a plain branded tile when there is no photo. Never a stock image passed off as the dish. */
export function RecipeVisual({ url, illustrative, title, className }: { url: string | null; illustrative?: boolean; title: string; className?: string }) {
  if (!url) {
    return (
      <div className={cn("grid place-items-center bg-gradient-to-br from-brand-soft to-surface-2 text-brand", className)} aria-hidden>
        <ChefHat className="h-1/3 w-1/3 max-h-16 max-w-16 opacity-70" />
      </div>
    );
  }
  return (
    <div className={cn("relative overflow-hidden", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={title} className="h-full w-full object-cover" />
      {illustrative && <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white">Illustrative photo</span>}
    </div>
  );
}
