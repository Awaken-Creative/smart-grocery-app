# Cartwise

*Intelligent grocery shopping.*

A mobile-first grocery, meal planning and nutrition app for households: shared
lists that sync in real time, a fast in-store shopping mode with budget and tax
math, recipes with serving scaling, and an AI assistant that proposes changes
for you to confirm. It installs as a Progressive Web App on iPhone, Android and
desktop.

The implementation plan (architecture, database, UX, external APIs, MVP scope,
privacy) lives in the project's planning doc. This README covers running and
deploying the code.

## Status

Phase 1 (MVP) is being built in stages. See the pull requests for progress.

| Area | State |
| --- | --- |
| Calculations (cart totals, tax, discounts, budgets, unit price, recipe scaling) | Done, unit tested |
| Database schema, RLS policies, sample data | Done, tested against Postgres |
| Auth, onboarding, households, roles, invite links | Done |
| Lists, real-time sync, shopping mode, trip checkout, budgets | Done |
| Recipes (scaling, estimated cost and nutrition), weekly meal planner | Done |
| AI assistant (plans meals, drafts recipes and lists; you approve each change) | Done, needs `ANTHROPIC_API_KEY` |
| Stores (added by hand, favorites, directions) | Done; nearby search needs `GOOGLE_PLACES_API_KEY` (not built yet) |
| Pantry, nutrition APIs, barcode scanning, meal prep | Phase 2 |
| Retailer prices, receipts, analytics | Phase 3 |

## Honest data rules

- Every price carries a source: verified retailer, receipt, user entered,
  historical, or estimated. The UI shows which one you are looking at.
- Users can only record user-entered, receipt or estimated prices. Verified
  retailer prices can only be written by the server from an authorized API.
- Nutrition values carry a source and a `verified` flag. Estimates are labeled.
- Sample data exists only in `supabase/seed.sql`, is marked `is_sample` or
  "(Sample)", and is never loaded in production.

## Tech stack

Next.js (App Router, TypeScript), React, Tailwind CSS, Supabase (Postgres, Auth,
Realtime, Storage, row-level security), Anthropic Claude for the assistant
(behind a provider interface), Vitest and PGlite for tests.

## Project layout

```
src/app/            routes (Home, Shop, Recipes, Meal Plan, Household) and API routes
src/components/     shared UI
src/lib/calc/       deterministic math: money, units, cart totals, tax, budgets, recipes
src/lib/providers/  swappable integrations (AI, places, pricing, nutrition)
supabase/migrations SQL schema and RLS policies
supabase/seed.sql   local sample data (clearly marked)
tests/unit          calculation tests
tests/db            RLS and permission tests against real Postgres (PGlite)
```

## AI assistant

`/api/assistant` runs a tool loop with Claude (`claude-opus-5-5` by default,
override with `AI_MODEL`). Read tools (lists, recipes, meal plan) run right
away; arithmetic runs in `src/lib/calc` through the `scale_recipe` and
`calculate_totals` tools. Every change is stored in `ai_pending_actions` and is
applied only when the user taps **Apply**, using the user's own Supabase session
so row-level security applies. There is no delete tool. Requests opt into the
API's server-side refusal fallback (`server-side-fallback-2026-07-01`,
`fallbacks: "default"`), so a declined request is retried on a suitable model.

## Local development

Requirements: Node.js 22+, npm, and either a Supabase cloud project or Docker
for a local Supabase.

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm test                     # calculations + database permission tests
npm run dev                  # http://localhost:3000
```

### Option A: local Supabase (Docker)

```bash
npx supabase start           # prints the local URL and anon key
npx supabase db reset        # applies migrations and loads sample data
```

Put the printed API URL and anon key into `.env.local`. Sign in with
`demo@example.com` / `demo-password-123` to explore the sample household.

### Option B: Supabase cloud project

1. Create a project at https://supabase.com/dashboard.
2. In Project Settings > API, copy the Project URL and the anon key into
   `.env.local`, and the service role key into `SUPABASE_SERVICE_ROLE_KEY`.
3. Apply the schema:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```
   Do not load `seed.sql` into a project real people use.
4. In Authentication > URL Configuration, set the Site URL to your app URL and
   add `<your-app-url>/auth/callback` to the redirect URLs.

## Environment variables

All variables are documented in [`.env.example`](.env.example). Only
`NEXT_PUBLIC_*` values reach the browser; `npm run check:secrets` fails the
build if a secret-looking variable is made public.

| Variable | Required | Without it |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | App cannot start |
| `SUPABASE_SERVICE_ROLE_KEY` | For server jobs | Verified-price writes are disabled |
| `NEXT_PUBLIC_SITE_URL` | Recommended | Invite links use the current origin |
| `ANTHROPIC_API_KEY` | No | Assistant shows a setup notice; everything else works |
| `GOOGLE_PLACES_API_KEY` | No | Add stores by name and address |
| `KROGER_CLIENT_ID` / `SECRET` | No (Phase 3) | Prices are manual or from receipts |
| `USDA_FDC_API_KEY` | No (Phase 2) | Nutrition is entered by hand |

## Testing

```bash
npm test             # all tests
npm run typecheck
npm run lint
npm run check:secrets
```

Database tests run the real migrations in PGlite (Postgres compiled to
WebAssembly) with a small stand-in for Supabase's `auth` schema, then check
household isolation, roles, invitations, private lists, price-source rules and
shopping-trip completion as different users.

## Deployment (Vercel)

1. Import the GitHub repository at https://vercel.com/new.
2. Add the environment variables from `.env.example` for Production and
   Preview. Keep `SUPABASE_SERVICE_ROLE_KEY` and `ANTHROPIC_API_KEY` as
   server-only (no `NEXT_PUBLIC_` prefix).
3. Deploy, then set the Supabase Site URL and redirect URL to the Vercel domain.
4. Apply new migrations with `npx supabase db push` before deploying code that
   depends on them.

## License

Private. All rights reserved.
