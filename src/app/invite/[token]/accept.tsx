"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useSession } from "@/components/app-context";
import { Logo } from "@/components/logo";
import { Button, ErrorNote, Spinner } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";

interface InviteInfo { household_name: string; role: string; email: string | null; expired: boolean; used: boolean }

export function AcceptInvite() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { session, loading } = useSession();
  const [info, setInfo] = useState<InviteInfo | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!session) { router.replace(`/login?next=${encodeURIComponent(`/invite/${token}`)}`); return; }
    supabase().rpc("get_invitation", { p_token: token }).then(({ data, error }) => {
      if (error) setError(error.message);
      setInfo(((data as InviteInfo[] | null) ?? [])[0] ?? null);
    });
  }, [loading, session, token, router]);

  if (loading || info === undefined) return <Spinner />;

  async function accept() {
    setBusy(true); setError(null);
    const { error } = await supabase().rpc("accept_invitation", { p_token: token });
    setBusy(false);
    if (error) { setError(error.message); return; }
    router.replace("/onboarding");
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-5 p-6">
      <Logo />
      {!info ? (
        <p className="text-muted">This invitation link isn&apos;t valid. Ask for a new one.</p>
      ) : info.used ? (
        <p className="text-muted">This invitation has already been used or was cancelled.</p>
      ) : info.expired ? (
        <p className="text-muted">This invitation has expired. Ask {info.household_name} for a new one.</p>
      ) : (
        <>
          <h1 className="text-[28px] font-bold leading-tight tracking-tight">Join {info.household_name}</h1>
          <p className="text-muted">You&apos;ll share grocery lists, recipes, meal plans and budgets as a {info.role}.</p>
          {info.email && session?.user.email?.toLowerCase() !== info.email && (
            <p className="rounded-2xl bg-warn-soft p-3 text-sm text-warn">This invitation was sent to {info.email}. Sign in with that email to accept it.</p>
          )}
          <ErrorNote>{error}</ErrorNote>
          <Button size="lg" block onClick={accept} loading={busy}>Join household</Button>
        </>
      )}
      <Link href="/home" className="text-sm font-medium text-muted">Not now</Link>
    </main>
  );
}
