"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";

/** Finishes email-link and confirmation sign-ins (PKCE code exchange). */
export function AuthCallback() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const next = params.get("next");
    const dest = next && next.startsWith("/") && !next.startsWith("//") ? next : "/home";
    const sb = supabase();
    const code = params.get("code");
    (async () => {
      const existing = await sb.auth.getSession();
      if (!existing.data.session && code) {
        const { error } = await sb.auth.exchangeCodeForSession(code);
        if (error) { setError(error.message); return; }
      }
      const { data } = await sb.auth.getSession();
      if (data.session) router.replace(dest);
      else setError(params.get("error_description") ?? "This sign-in link is invalid or has expired.");
    })();
  }, [params, router]);

  if (error) {
    return (
      <main className="mx-auto max-w-sm p-6">
        <p className="rounded-2xl bg-danger-soft p-4 text-danger">{error}</p>
        <a href="/login" className="mt-4 inline-block font-semibold text-brand">Back to sign in</a>
      </main>
    );
  }
  return <Spinner label="Signing you in" />;
}
