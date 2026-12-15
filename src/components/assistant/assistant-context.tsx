"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";

export interface AssistantOpenContext {
  /** Grocery list the user was looking at. */
  listId?: string;
  /** A message to send right away, e.g. from a suggestion button. */
  prompt?: string;
}

interface AssistantApi {
  open: (context?: AssistantOpenContext) => void;
}

const Ctx = createContext<AssistantApi | null>(null);

/** Opens the Cartwise chat from anywhere in the app, carrying what the user was looking at. */
export function AssistantProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const open = useCallback((context?: AssistantOpenContext) => {
    const q = new URLSearchParams();
    if (context?.listId) q.set("list", context.listId);
    if (context?.prompt) q.set("q", context.prompt);
    const qs = q.toString();
    router.push(`/assistant${qs ? `?${qs}` : ""}`);
  }, [router]);
  const value = useMemo(() => ({ open }), [open]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAssistant(): AssistantApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAssistant must be used inside <AssistantProvider>");
  return v;
}
