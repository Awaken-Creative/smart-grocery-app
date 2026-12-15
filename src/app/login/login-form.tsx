"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";
import { SetupNotice } from "@/components/setup-notice";
import { Button, ErrorNote, Field, Input } from "@/components/ui";
import { cn } from "@/lib/cn";
import { isSupabaseConfigured, siteUrl } from "@/lib/env";
import { supabase } from "@/lib/supabase/client";

type Mode = "signin" | "signup" | "link";

function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/home";
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    supabase().auth.getSession().then(({ data }) => { if (data.session) router.replace(next); });
  }, [router, next]);

  if (!isSupabaseConfigured()) return <SetupNotice />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setSent(null);
    const sb = supabase();
    const redirect = `${siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`;
    try {
      if (mode === "signin") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(next);
      } else if (mode === "signup") {
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirect, data: { display_name: name.trim() } } });
        if (error) throw error;
        if (data.session) router.replace(next);
        else setSent("Check your email to confirm your account, then come back here.");
      } else {
        const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
        if (error) throw error;
        setSent("We sent a sign-in link to your email.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6 py-10">
      <Logo withTagline />
      <div>
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">
          {mode === "signup" ? "Create your account" : "Welcome back"}
        </h1>
        <p className="mt-1 text-muted">Shop smarter, eat better and stay on budget together.</p>
      </div>
      <div className="grid grid-cols-3 rounded-full bg-surface-2 p-1 text-sm font-medium" role="tablist">
        {([["signin", "Sign in"], ["signup", "Sign up"], ["link", "Email link"]] as const).map(([m, label]) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setError(null); setSent(null); }}
            className={cn("rounded-full py-2", mode === m ? "bg-surface shadow-sm" : "text-muted")}>{label}</button>
        ))}
      </div>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {mode === "signup" && (
          <Field label="Your name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={80} />}</Field>
        )}
        <Field label="Email">{(id) => <Input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />}</Field>
        {mode !== "link" && (
          <Field label="Password" hint={mode === "signup" ? "At least 8 characters." : undefined}>
            {(id) => <Input id={id} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={8} required />}
          </Field>
        )}
        <ErrorNote>{error}</ErrorNote>
        {sent && <p className="rounded-2xl bg-brand-soft px-3 py-2 text-sm text-brand" role="status">{sent}</p>}
        <Button type="submit" size="lg" block loading={busy}>
          {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send me a link"}
        </Button>
      </form>
    </main>
  );
}
