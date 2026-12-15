"use client";

import { CalendarDays, Home, ShoppingBasket, Sparkles, UsersRound, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AppProvider } from "./app-context";
import { AssistantProvider, useAssistant } from "./assistant/assistant-context";
import { Logo } from "./logo";
import { ToastProvider } from "./toast";
import { OfflineBanner } from "./offline-banner";
import { UserMenu } from "./user-menu";

const NAV = [
  { href: "/home", label: "Home", icon: Home },
  { href: "/shop", label: "Shop", icon: ShoppingBasket },
  { href: "/recipes", label: "Recipes", icon: UtensilsCrossed },
  { href: "/plan", label: "Meal Plan", icon: CalendarDays },
  { href: "/household", label: "Household", icon: UsersRound },
];

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <AppProvider>
        <AssistantProvider>
          <Frame>{children}</Frame>
        </AssistantProvider>
      </AppProvider>
    </ToastProvider>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const immersive = pathname.endsWith("/go") || pathname.startsWith("/assistant");
  const { open } = useAssistant();

  return (
    <div className="min-h-dvh md:flex">
      {!immersive && (
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 border-r border-line bg-surface px-4 py-6 md:flex">
          <Logo withTagline />
          <nav className="flex flex-col gap-1" aria-label="Main">
            {NAV.map((n) => {
              const active = pathname.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} className={cn("flex items-center gap-3 rounded-2xl px-3 py-2.5 font-medium", active ? "bg-brand-soft text-brand" : "text-ink hover:bg-surface-2")}>
                  <n.icon className="h-5 w-5" aria-hidden /> {n.label}
                </Link>
              );
            })}
          </nav>
          <button type="button" onClick={() => open()} className="flex items-center gap-3 rounded-2xl bg-brand px-3 py-2.5 font-semibold text-brand-ink">
            <Sparkles className="h-5 w-5" aria-hidden /> Ask Cartwise
          </button>
          <div className="mt-auto"><UserMenu /></div>
        </aside>
      )}

      <div className="min-w-0 flex-1">
        <OfflineBanner />
        {!immersive && (
          <div className="flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),12px)] md:hidden">
            <Logo />
            <UserMenu compact />
          </div>
        )}
        <main className={cn("mx-auto w-full max-w-3xl px-4", immersive ? "pb-6" : "pb-32 md:pb-12 md:pt-6")}>{children}</main>
      </div>

      {!immersive && (
        <>
          <button
            type="button"
            onClick={() => open()}
            className="fixed bottom-[calc(env(safe-area-inset-bottom)+84px)] right-4 z-30 flex h-14 items-center gap-2 rounded-full bg-brand px-5 font-semibold text-brand-ink shadow-lg shadow-brand/30 md:hidden"
            aria-label="Ask Cartwise assistant"
          >
            <Sparkles className="h-5 w-5" aria-hidden /> Ask
          </button>
          <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur md:hidden" aria-label="Main">
            <ul className="mx-auto flex max-w-lg justify-around px-2 pt-1.5">
              {NAV.map((n) => {
                const active = pathname.startsWith(n.href);
                return (
                  <li key={n.href}>
                    <Link href={n.href} className={cn("flex min-w-16 flex-col items-center gap-0.5 rounded-2xl px-2 py-1.5 text-[11px] font-medium", active ? "text-brand" : "text-muted")}>
                      <span className={cn("rounded-full px-4 py-1", active && "bg-brand-soft")}>
                        <n.icon className="h-5 w-5" aria-hidden />
                      </span>
                      {n.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </>
      )}
    </div>
  );
}
