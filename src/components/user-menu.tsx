"use client";

import { Check, LogOut, Monitor, Moon, PiggyBank, Settings, Sun } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
import { supabase } from "@/lib/supabase/client";
import { useApp } from "./app-context";
import { Sheet } from "./ui";

type Theme = "system" | "light" | "dark";

function readTheme(): Theme {
  return (localStorage.getItem("cartwise-theme") as Theme) || "system";
}
const themeListeners = new Set<() => void>();
export function setTheme(t: Theme) {
  localStorage.setItem("cartwise-theme", t);
  const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  themeListeners.forEach((l) => l());
}

export function Avatar({ name, url, size = 36 }: { name: string; url?: string | null; size?: number }) {
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" width={size} height={size} className="rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <span className="inline-flex items-center justify-center rounded-full bg-brand-soft font-semibold text-brand" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden>
      {initial}
    </span>
  );
}

export function UserMenu({ compact = false }: { compact?: boolean }) {
  const { profile, memberships, household, switchHousehold } = useApp();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const theme = useSyncExternalStore((cb) => { themeListeners.add(cb); return () => themeListeners.delete(cb); }, readTheme, () => "system" as Theme);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn("flex items-center gap-2 rounded-full", !compact && "w-full rounded-2xl p-2 hover:bg-surface-2")} aria-label="Account and settings">
        <Avatar name={profile.display_name} url={profile.avatar_url} />
        {!compact && (
          <span className="min-w-0 text-left">
            <span className="block truncate text-sm font-semibold">{profile.display_name || "You"}</span>
            <span className="block truncate text-xs text-muted">{household.name}</span>
          </span>
        )}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Account">
        {memberships.length > 1 && (
          <div className="mb-4">
            <p className="mb-2 text-sm font-medium text-muted">Households</p>
            <div className="flex flex-col gap-1">
              {memberships.map((m) => (
                <button key={m.household.id} type="button" className="flex items-center justify-between rounded-2xl px-3 py-3 text-left hover:bg-surface-2"
                  onClick={async () => { await switchHousehold(m.household.id); setOpen(false); }}>
                  <span>{m.household.name} <span className="text-xs capitalize text-muted">· {m.role}</span></span>
                  {m.household.id === household.id && <Check className="h-5 w-5 text-brand" aria-label="Current" />}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <Link href="/settings" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-2xl px-3 py-3 hover:bg-surface-2"><Settings className="h-5 w-5" /> Profile and preferences</Link>
          <Link href="/budget" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-2xl px-3 py-3 hover:bg-surface-2"><PiggyBank className="h-5 w-5" /> Budget and spending</Link>
        </div>
        <p className="mb-2 mt-4 text-sm font-medium text-muted">Appearance</p>
        <div className="grid grid-cols-3 gap-2">
          {([["system", Monitor, "System"], ["light", Sun, "Light"], ["dark", Moon, "Dark"]] as const).map(([t, Icon, label]) => (
            <button key={t} type="button" onClick={() => setTheme(t)} aria-pressed={theme === t}
              className={cn("flex flex-col items-center gap-1 rounded-2xl border py-3 text-sm", theme === t ? "border-brand bg-brand-soft text-brand" : "border-line")}>
              <Icon className="h-5 w-5" /> {label}
            </button>
          ))}
        </div>
        <button type="button" className="mt-4 flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-danger hover:bg-danger-soft"
          onClick={async () => { await supabase().auth.signOut(); router.replace("/login"); }}>
          <LogOut className="h-5 w-5" /> Sign out
        </button>
      </Sheet>
    </>
  );
}
