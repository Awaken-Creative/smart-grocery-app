import { NextResponse } from "next/server";
import { z } from "zod";
import { userClientFromRequest } from "@/lib/supabase/server";
import { buildHouseholdContext } from "@/lib/ai/context";
import { getProvider, isAssistantConfigured, type BetaContentBlockParam, type BetaMessageParam } from "@/lib/ai/provider";
import { systemPrompt } from "@/lib/ai/prompt";
import { TOOLS, runTool, type ToolEnv } from "@/lib/ai/tools";

export const maxDuration = 300;

const Body = z.object({
  household_id: z.string().uuid(),
  conversation_id: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(4000),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  page_context: z.string().max(300).optional(),
});

const MAX_STEPS = 8;
const HISTORY_LIMIT = 60;

export async function POST(req: Request) {
  if (!isAssistantConfigured()) {
    return NextResponse.json({ error: "not_configured", message: "The assistant needs an ANTHROPIC_API_KEY on the server. See the README." }, { status: 503 });
  }
  const auth = await userClientFromRequest(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { db, user } = auth;

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { household_id: householdId, message, today, page_context } = parsed.data;

  // Load or start the conversation. RLS limits this to the user's own.
  let conversationId = parsed.data.conversation_id;
  if (conversationId) {
    const { data } = await db.from("ai_conversations").select("id, household_id").eq("id", conversationId).maybeSingle();
    if (!data || data.household_id !== householdId) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  } else {
    const { data, error } = await db.from("ai_conversations").insert({ user_id: user.id, household_id: householdId, title: message.slice(0, 80) }).select("id").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 403 });
    conversationId = data.id;
  }

  const { data: history } = await db.from("ai_messages").select("role, content").eq("conversation_id", conversationId)
    .order("created_at", { ascending: false }).limit(HISTORY_LIMIT);
  const messages: BetaMessageParam[] = trimToTurnStart((history ?? []).reverse().map((m) => ({ role: m.role as "user" | "assistant", content: m.content as BetaContentBlockParam[] })));

  const save = async (role: "user" | "assistant", content: unknown) => {
    const { error } = await db.from("ai_messages").insert({ conversation_id: conversationId, role, content });
    if (error) throw new Error(error.message);
  };

  const userTurn: BetaContentBlockParam[] = [{ type: "text", text: message }];
  messages.push({ role: "user", content: userTurn });
  await save("user", userTurn);

  const context = await buildHouseholdContext(db, user.id, householdId);
  const system = systemPrompt(context, today, page_context);
  const env: ToolEnv = { db, userId: user.id, householdId, conversationId: conversationId!, createdActions: [] };
  const provider = getProvider();
  let reply = "";
  let notice: string | null = null;

  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      const res = await provider.respond({ system, messages, tools: TOOLS });
      // Keep every block (thinking included) exactly as returned.
      const assistantContent = res.content as unknown as BetaContentBlockParam[];
      messages.push({ role: "assistant", content: assistantContent });
      await save("assistant", assistantContent);
      const text = res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n").trim();
      if (text) reply = reply ? `${reply}\n\n${text}` : text;

      if (res.stopReason === "refusal") {
        notice = "The assistant couldn't help with that request.";
        break;
      }
      if (res.stopReason === "pause_turn") continue;
      if (res.stopReason !== "tool_use") {
        if (res.stopReason === "max_tokens") notice = "The reply was cut short. Ask it to continue.";
        break;
      }

      const results: BetaContentBlockParam[] = [];
      for (const block of res.content) {
        if (block.type !== "tool_use") continue;
        let output: unknown;
        try {
          output = await runTool(block.name, block.input, env);
        } catch (e) {
          output = { error: e instanceof Error ? e.message : "Tool failed" };
        }
        const isError = !!output && typeof output === "object" && "error" in (output as object);
        results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(output), ...(isError ? { is_error: true } : {}) });
      }
      messages.push({ role: "user", content: results });
      await save("user", results);
      if (step === MAX_STEPS - 1) notice = "The assistant stopped after several steps. Ask it to continue if something is missing.";
    }
  } catch (e) {
    console.error("assistant error", e);
    return NextResponse.json({ conversation_id: conversationId, error: "The assistant is unavailable right now. Try again in a moment." }, { status: 502 });
  }

  // If the loop ended on tool results with no reply, close the turn so the next
  // request starts cleanly.
  if (messages[messages.length - 1].role === "user") {
    const close: BetaContentBlockParam[] = [{ type: "text", text: "(Stopped here.)" }];
    await save("assistant", close);
  }

  await db.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
  const { data: actions } = env.createdActions.length
    ? await db.from("ai_pending_actions").select("id, kind, summary, payload, status, result").in("id", env.createdActions).order("created_at")
    : { data: [] };

  return NextResponse.json({ conversation_id: conversationId, reply, notice, actions: actions ?? [] });
}

/** Drop leading messages until the history starts with a plain user message (not a tool result). */
function trimToTurnStart(msgs: BetaMessageParam[]): BetaMessageParam[] {
  let i = 0;
  while (i < msgs.length) {
    const m = msgs[i];
    const c = Array.isArray(m.content) ? m.content : [];
    if (m.role === "user" && !c.some((b) => b.type === "tool_result")) break;
    i++;
  }
  return msgs.slice(i);
}

/** Lets the app show a setup notice instead of a chat box that can't answer. */
export async function GET() {
  return NextResponse.json({ configured: isAssistantConfigured() });
}
