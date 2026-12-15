import { NextResponse } from "next/server";
import { z } from "zod";
import { userClientFromRequest } from "@/lib/supabase/server";
import { applyAction } from "@/lib/ai/apply";

const Body = z.object({ decision: z.enum(["apply", "dismiss"]) });

export async function POST(req: Request, ctx: RouteContext<"/api/assistant/actions/[id]">) {
  const { id } = await ctx.params;
  const auth = await userClientFromRequest(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { db, user } = auth;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  const { data: action } = await db.from("ai_pending_actions").select("id, household_id, status").eq("id", id).maybeSingle();
  if (!action) return NextResponse.json({ error: "That suggestion no longer exists." }, { status: 404 });

  if (parsed.data.decision === "dismiss") {
    if (action.status !== "pending") return NextResponse.json({ status: action.status });
    await db.from("ai_pending_actions").update({ status: "dismissed", resolved_at: new Date().toISOString() }).eq("id", id);
    return NextResponse.json({ status: "dismissed" });
  }

  try {
    const result = await applyAction(db, user.id, action.household_id, id);
    return NextResponse.json({ status: "applied", result });
  } catch (e) {
    return NextResponse.json({ status: "failed", error: e instanceof Error ? e.message : "Could not apply." }, { status: 422 });
  }
}
