"use client";

import { ArrowLeft, ArrowUp, History, Plus, Sparkles } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/app-context";
import { ActionCard, type PendingAction } from "@/components/assistant/action-card";
import { Button, Chip, ErrorNote, Select, Spinner, Textarea } from "@/components/ui";
import { isoDate } from "@/lib/data/meals";
import { apiFetch, supabase } from "@/lib/supabase/client";

type Entry =
  | { type: "user"; id: string; text: string; at: string }
  | { type: "assistant"; id: string; text: string; at: string }
  | { type: "action"; id: string; action: PendingAction; at: string }
  | { type: "notice"; id: string; text: string; at: string };

type Block = { type: string; text?: string };

const SUGGESTIONS = [
  "Plan dinners for this week",
  "Build a grocery list from my meal plan",
  "High-protein lunches I can prep on Sunday",
  "Cheap breakfasts for the whole household",
];

function textOf(content: Block[]): string {
  return content.filter((b) => b.type === "text" && b.text).map((b) => b.text!).join("\n").trim();
}

export function AssistantChat() {
  const { household, userId } = useApp();
  const router = useRouter();
  const params = useSearchParams();
  const listId = params.get("list");
  const initialPrompt = params.get("q");

  const [configured, setConfigured] = useState<boolean | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<{ id: string; title: string | null; updated_at: string }[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const sentInitial = useRef(false);

  useEffect(() => {
    fetch("/api/assistant").then((r) => r.json()).then((b) => setConfigured(Boolean(b.configured))).catch(() => setConfigured(false));
  }, []);

  const loadConversations = useCallback(async () => {
    const { data } = await supabase().from("ai_conversations").select("id, title, updated_at")
      .eq("household_id", household.id).eq("user_id", userId).order("updated_at", { ascending: false }).limit(20);
    setConversations(data ?? []);
  }, [household.id, userId]);

  // Fetch on mount; state is set after the request resolves.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadConversations(); }, [loadConversations]);

  const openConversation = useCallback(async (id: string) => {
    setLoadingHistory(true); setError(null);
    const sb = supabase();
    const [{ data: msgs }, { data: acts }] = await Promise.all([
      sb.from("ai_messages").select("id, role, content, created_at").eq("conversation_id", id).order("created_at"),
      sb.from("ai_pending_actions").select("id, kind, summary, payload, status, result, created_at").eq("conversation_id", id).order("created_at"),
    ]);
    const list: Entry[] = [];
    for (const m of msgs ?? []) {
      const content = (m.content ?? []) as Block[];
      if (content.some((b) => b.type === "tool_result")) continue;
      const text = textOf(content);
      if (text) list.push({ type: m.role === "user" ? "user" : "assistant", id: m.id, text, at: m.created_at });
    }
    for (const a of acts ?? []) list.push({ type: "action", id: a.id, action: a as PendingAction, at: a.created_at });
    list.sort((x, y) => x.at.localeCompare(y.at));
    setEntries(list);
    setConversationId(id);
    setLoadingHistory(false);
  }, []);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [entries, sending]);

  const send = useCallback(async (text: string) => {
    const message = text.trim();
    if (!message || sending) return;
    setError(null); setDraft(""); setSending(true);
    const now = new Date().toISOString();
    setEntries((e) => [...e, { type: "user", id: `local-${now}`, text: message, at: now }]);
    try {
      const res = await apiFetch("/api/assistant", {
        method: "POST",
        body: JSON.stringify({
          household_id: household.id,
          conversation_id: conversationId ?? undefined,
          message,
          today: isoDate(new Date()),
          page_context: listId ? `the grocery list with id ${listId}` : undefined,
        }),
      });
      const body = await res.json();
      if (body.conversation_id) setConversationId(body.conversation_id);
      if (!res.ok) {
        if (body.error === "not_configured") setConfigured(false);
        setError(body.message ?? body.error ?? "Something went wrong.");
        return;
      }
      const at = new Date().toISOString();
      setEntries((e) => [
        ...e,
        ...(body.actions as PendingAction[]).map((a) => ({ type: "action" as const, id: a.id, action: a, at })),
        ...(body.reply ? [{ type: "assistant" as const, id: `reply-${at}`, text: body.reply as string, at }] : []),
        ...(body.notice ? [{ type: "notice" as const, id: `notice-${at}`, text: body.notice as string, at }] : []),
      ]);
      loadConversations();
    } catch {
      setError("You appear to be offline. The assistant needs a connection.");
    } finally {
      setSending(false);
    }
  }, [conversationId, household.id, listId, loadConversations, sending]);

  useEffect(() => {
    if (configured && initialPrompt && !sentInitial.current) {
      sentInitial.current = true;
      send(initialPrompt);
    }
  }, [configured, initialPrompt, send]);

  const updateAction = (a: PendingAction) =>
    setEntries((list) => list.map((e) => (e.type === "action" && e.id === a.id ? { ...e, action: a } : e)));

  const newChat = () => { setConversationId(null); setEntries([]); setError(null); };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 -mx-4 flex items-center gap-2 border-b border-line bg-bg/95 px-4 pb-3 pt-[max(env(safe-area-inset-top),12px)] backdrop-blur">
        <Button variant="ghost" size="icon" aria-label="Back" onClick={() => router.back()}><ArrowLeft className="h-5 w-5" /></Button>
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-1.5 text-lg font-bold"><Sparkles className="h-5 w-5 text-brand" aria-hidden /> Ask Cartwise</h1>
          <p className="truncate text-xs text-muted">Plans meals and lists. You approve every change.</p>
        </div>
        {conversations.length > 0 && (
          <label className="relative">
            <span className="sr-only">Past chats</span>
            <History className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <Select className="h-9 w-36 pl-8 text-sm" value={conversationId ?? ""} onChange={(e) => (e.target.value ? openConversation(e.target.value) : newChat())}>
              <option value="">Current chat</option>
              {conversations.map((c) => <option key={c.id} value={c.id}>{c.title || "Untitled chat"}</option>)}
            </Select>
          </label>
        )}
        <Button variant="soft" size="icon" aria-label="New chat" onClick={newChat}><Plus className="h-5 w-5" /></Button>
      </header>

      <div className="flex flex-1 flex-col gap-3 py-4">
        {configured === false && (
          <ErrorNote>
            The assistant isn&apos;t set up yet. Add <code>ANTHROPIC_API_KEY</code> to the server environment and redeploy. Everything else in Cartwise works without it.
          </ErrorNote>
        )}
        {loadingHistory && <Spinner label="Loading chat" />}

        {entries.length === 0 && !loadingHistory && configured !== false && (
          <div className="mt-6 flex flex-col items-center gap-4 text-center">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-brand-soft text-brand"><Sparkles className="h-8 w-8" aria-hidden /></span>
            <div>
              <p className="text-xl font-bold">What are we eating this week?</p>
              <p className="mx-auto mt-1 max-w-sm text-muted">I know your household&apos;s allergies, dislikes, budget and kitchen. I&apos;ll suggest meals, recipes and grocery items, and nothing changes until you tap Apply.</p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => <Chip key={s} onClick={() => send(s)}>{s}</Chip>)}
              {listId && <Chip onClick={() => send("Suggest three dinners using what's on this list")}>Dinners from this list</Chip>}
            </div>
          </div>
        )}

        {entries.map((e) => {
          if (e.type === "user") return <div key={e.id} className="ml-10 self-end whitespace-pre-wrap rounded-3xl rounded-br-lg bg-brand px-4 py-2.5 text-brand-ink">{e.text}</div>;
          if (e.type === "assistant") return <div key={e.id} className="mr-6 whitespace-pre-wrap rounded-3xl rounded-bl-lg bg-surface px-4 py-3 shadow-sm">{e.text}</div>;
          if (e.type === "notice") return <p key={e.id} className="text-center text-sm text-muted">{e.text}</p>;
          return <ActionCard key={e.id} action={e.action} onChange={updateAction} />;
        })}

        {sending && (
          <div className="mr-6 flex items-center gap-2 self-start rounded-3xl bg-surface px-4 py-3 text-muted shadow-sm">
            <span className="h-2 w-2 animate-pulse rounded-full bg-brand" /> Thinking about your meals…
          </div>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <div ref={bottomRef} />
      </div>

      <form
        className="pb-safe sticky bottom-0 -mx-4 border-t border-line bg-bg/95 px-4 pt-3 backdrop-blur"
        onSubmit={(ev) => { ev.preventDefault(); send(draft); }}
      >
        <div className="flex items-end gap-2 pb-3">
          <Textarea
            value={draft}
            onChange={(ev) => setDraft(ev.target.value)}
            onKeyDown={(ev) => { if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); send(draft); } }}
            rows={1}
            placeholder={configured === false ? "Assistant not set up" : "Ask for a meal plan, recipe or list…"}
            disabled={configured === false}
            aria-label="Message"
            className="max-h-40 min-h-11 flex-1 resize-none"
          />
          <Button type="submit" size="icon" aria-label="Send" disabled={!draft.trim() || sending || configured === false}><ArrowUp className="h-5 w-5" /></Button>
        </div>
      </form>
    </div>
  );
}
