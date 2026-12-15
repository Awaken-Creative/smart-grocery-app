import "server-only";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/**
 * A Supabase client that acts as the signed-in user, so every query obeys the
 * same row-level security as the browser. The token comes from the request's
 * Authorization header and is verified with Supabase before use.
 */
export async function userClientFromRequest(
  req: Request,
): Promise<{ db: SupabaseClient; user: User } | { error: string; status: number }> {
  if (!publicEnv.supabaseUrl || !publicEnv.supabaseAnonKey) {
    return { error: "Supabase is not configured on the server.", status: 503 };
  }
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return { error: "Sign in required.", status: 401 };
  const db = createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return { error: "Your session has expired. Sign in again.", status: 401 };
  return { db, user: data.user };
}
