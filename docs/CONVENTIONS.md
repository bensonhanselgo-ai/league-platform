# Engineering conventions (read before writing UI)

Next.js **16** App Router (read `node_modules/next/dist/docs/` when unsure — APIs differ from older versions:
`params`/`searchParams` are Promises, global `PageProps<"/route/[x]">` / `LayoutProps<...>` helpers exist after
`npx next typegen`, middleware is `src/proxy.ts`). Cache Components are OFF: pages are dynamic by default.
Tailwind v4 (tokens in `src/app/globals.css`), TypeScript strict, Supabase via `@supabase/ssr`.

## Layers
| Layer | Location | Notes |
|---|---|---|
| Tournament engine (pure) | `src/lib/engine` | round robin, elimination, standings, scheduling. 200+ tests. |
| Sport scoring modules (pure) | `src/lib/sports` | event-sourced: `replay()`, `getSportModule()`, `configFields()`, `SPORT_PRESETS`, typed `xxxExtra(state)` accessors. |
| Domain services (server) | `src/lib/services/{scoring,fixtures,schedule}.ts` | take a Supabase client; return `{ok:true,data}|{ok:false,error}`. |
| Data helpers (server) | `src/lib/data/competition.ts` | `loadCompetition`, `buildStandings`/`standingsForBundle`, `MATCH_LIST_SELECT` + `MatchListItem`, label maps. |
| Auth/permissions | `src/lib/auth.ts` | `getUser`, `requireUser`, `getLeagueContext(slug)` → `{league, settings, access, sports}`, `requireStaff(slug)`, `canManageSport`, `ROLE_LABELS`. |
| DB | `supabase/migrations/*.sql`, types in `src/lib/supabase/database.types.ts` | **Never edit migrations** without coordinating with the lead. |

## Rules
1. **Security lives in the database.** Always use the user-bound client `await createClient()` from
   `@/lib/supabase/server` so RLS applies. `createAdminClient()` (service role) only for: looking up auth users by
   email for invitations — and only after checking permissions with the user client. UI permission checks
   (from `getLeagueContext().access`) only decide what to *show*.
2. **Official results** are written only via services in `src/lib/services/scoring.ts`
   (`finalizeMatch`, `recordForfeit`, `correctResult`). Live scoring only via `addEvent` / `voidEvent`. Fixtures
   via `generateFixtures` / `generatePlayoffs`; deleting a stage via RPC `delete_stage`.
3. **Standings** are computed on read with `buildStandings` (official results only). Never store them.
4. Server actions: put them in an `actions.ts` next to the route (`"use server"`), validate input with **zod**
   (`import { z } from "zod"` — zod v4: `z.email()`, `z.uuid()`), return `ActionResult` from `@/lib/utils`, map
   DB errors with `friendlyError(error)`, call `revalidatePath(...)` after writes. Client forms use
   `useActionState` + `toast` from `sonner`, or `<form action>` + `SubmitButton`.
5. Inserts into league-scoped tables must include `league_id` and `organization_id` (pass the league's
   `organization_id`; triggers also enforce it). `entrant_players` needs `competition_id` too.
6. Dates/times: store ISO UTC; display in the league `timezone` (default Asia/Manila) with helpers in
   `@/lib/utils` (`formatDateTime`, `formatTime`, `localInputToIso`, `isoToLocalInput`, `tzOffsetMinutes`).
7. UI kit: `@/components/ui/*` (button, card, input/Textarea/Select/Checkbox, label `Field`, badge, table
   `Table/THead/TBody/TR/TH/TD`, tabs, dialog, dropdown-menu, misc `Avatar/EmptyState/PageHeader/Stat/Alert/Separator`,
   submit-button). Icons: `lucide-react` (no brand icons exist; sport icons via `@/components/league/sport-icon`).
   Fonts: `font-display` (Fraunces, headings), `font-score` (Barlow Condensed tabular, scores/numbers).
   Brand colours per league: wrap in `<BrandStyle primary secondary>` and use `bg-brand text-brand-fg`, `text-brand-2`.
8. Mobile first. Tables scroll horizontally; touch targets ≥ 40px on scoring screens.
9. Only show navigation/modules that apply: hide sports not enabled, sponsor UI unless `league.sponsorship_enabled`,
   alumni/batch fields unless an `alumni`/`graduation_batch` eligibility rule exists, admin actions unless permitted.
10. No new npm dependencies without the lead's approval. Don't run `supabase db reset` (shared database).
    Verify with `npx tsc --noEmit -p .` and `npx eslint <your dirs>`.

## Shared competition components (owned by the portal team, importable by everyone)
`src/components/competition/`:
- `match-card.tsx` → `<MatchCard match={MatchListItem} tz={string} href?={string} showCompetition?={boolean} />`
- `standings-table.tsx` → `<StandingsTable table={StandingsTable} sportKey={string} highlightEntrantIds?={string[]} compact?={boolean} />`
- `bracket.tsx` → `<Bracket matches={MatchRow[]} entrants={{id:string;name:string;seed:number|null}[]} kind={"single_elimination"|"double_elimination"} hrefFor?={(matchId)=>string} />`
- `box-score.tsx` → `<BoxScore sportKey config playerStats={StatLine[]} players={{id,name,jersey}[]} entrantNames={[string,string]} />`
- `live-score.tsx` (client) → `<LiveScore matchId initial={MatchRow-ish} entrantNames sportKey />` realtime scoreboard.

## Routes and ownership
| Area | Routes | Notes |
|---|---|---|
| Platform | `/`, `/leagues`, `/login`, `/signup` | done |
| Setup wizard | `/leagues/new` | RPC `create_league(p jsonb)` (see migration `create_league` for payload shape) |
| Organizer console | `/manage/[slug]/**` | layout + sidebar owned by organizer team A |
| Public portal | `/l/[slug]/**`, `/matches/[id]` | branded |
| Scorekeeping | `/score/[matchId]` | mobile console |
| Personal | `/dashboard/**`, `/team/[teamId]/**`, `/sign/[templateId]`, `/invite/[token]` | |

Organizer console sidebar items (all under `/manage/[slug]`): `""` Overview, `/competitions` (and
`/competitions/[id]`), `/schedule`, `/teams` (and `/teams/[id]`), `/players` (and `/players/[id]`), `/eligibility`,
`/venues`, `/officials`, `/documents`, `/announcements`, `/sponsors` (only when sponsorship enabled), `/roles`,
`/settings`, `/audit`.

## Demo data (`npm run seed`)
Password for every demo account: `password123`. `admin@demo.local` (admin of all four demo leagues),
`organizer@demo.local`, `captain@demo.local`, `scorer@demo.local`, `referee@demo.local`, `player@demo.local`
(plays basketball AND pickleball in the alumni league). Leagues: `metro-rec-hoops` (basketball recreational),
`san-lorenzo-alumni-games` (multi-sport alumni), `cebu-pickleball-open` (sponsored pickleball, double elimination),
`techcorp-volleyball` (corporate volleyball, private).
