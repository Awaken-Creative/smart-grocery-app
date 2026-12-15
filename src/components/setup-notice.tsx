import { Logo } from "./logo";

/** Shown when the app is deployed without its Supabase settings. */
export function SetupNotice() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <Logo />
      <h1 className="text-2xl font-bold">Finish setting up Cartwise</h1>
      <p className="text-muted">
        Cartwise needs a Supabase project to store your household data. Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
        <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to the environment, apply the database migrations, and reload. The README
        in the repository walks through each step.
      </p>
    </main>
  );
}
