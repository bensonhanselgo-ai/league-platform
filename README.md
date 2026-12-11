# Courtside: multi-sport league management

Courtside is one configurable platform for alumni, recreational, semi-commercial, commercial, corporate, school, club, community and invitation-only leagues. A single deployment covers registration and eligibility, tournament engines, live scorekeeping, standings and statistics, scheduling, digital waivers, announcements, sponsorship, and a branded public portal for each league.

Leagues are not hardcoded by type. Each one is configured along four independent dimensions:

| Dimension | Stored in | Examples |
|---|---|---|
| Category | `leagues.category_key/category_label` | Alumni, Recreational, Corporate, or a custom label |
| Business model | `leagues.business_model`, `sponsorship_enabled` | Free, cost-sharing, sponsored, commercial |
| Eligibility | `eligibility_rules` | Open, invited, verified alumni, graduation batch, employees, students, members, age, gender, custom |
| Sports | `sports` + `competitions` | Basketball, volleyball, badminton, pickleball, custom sports |

A category preset only pre-fills defaults in the setup wizard. Every setting it fills in can still be changed afterwards.

## Stack

Next.js 16 (App Router, Server Actions) · TypeScript · Tailwind CSS v4 · shadcn-style components on Radix primitives · Supabase (Postgres, Auth, Storage, Realtime) · Zod · Vitest.

## Getting started

Requirements: Node 20+, Docker (for the local Supabase stack).

Install dependencies:

```bash
npm install
```

Start local Supabase. This prints the API URL and keys:

```bash
npx supabase start
```

Create your local environment file, then fill it in from the values `supabase start` printed:

```bash
cp .env.example .env.local
```

Apply the migrations and the category presets:

```bash
npm run db:reset
```

Load the four demo leagues. This takes about 8 minutes because every game is scored event by event through the real services:

```bash
npm run seed
```

Start the app at http://localhost:3000:

```bash
npm run dev
```

### Demo accounts

All demo accounts use the password `password123`.

| Email | What to try |
|---|---|
| `admin@demo.local` | League admin of all four leagues: setup wizard, `/manage/*` |
| `organizer@demo.local` | Tournament organizer in the alumni league |
| `captain@demo.local` | Captain of *Pasig Pacers* and *Batch 2010*: `/team/*` |
| `scorer@demo.local` | Scorekeeper: `/score` |
| `referee@demo.local` | Referee who confirms official results |
| `player@demo.local` | Plays basketball **and** pickleball in the alumni league with one identity: `/dashboard` |

### Demo leagues

1. **metro-rec-hoops**: basketball-only recreational league. Round robin followed by top-4 playoffs, cost-sharing, no waiver requirement.
2. **san-lorenzo-alumni-games**: multi-sport alumni league. Basketball runs groups then playoffs, alongside volleyball round robin, badminton singles knockout and pickleball doubles. Players need alumni verification and a waiver before they can play.
3. **cebu-pickleball-open**: sponsored semi-commercial pickleball tournament. Mixed doubles is double elimination with a grand-final reset, men's doubles is single elimination with a third-place match. Includes sponsor tiers, placements and prizes.
4. **techcorp-volleyball**: private corporate volleyball league with employee eligibility and a double round robin. Only members can see it.

## Architecture

```
src/
  lib/engine/      Pure tournament engine: round robin (circle method, byes), single/double elimination
                   (seeding, byes, losers-bracket drop wiring, grand-final reset), standings with recursive
                   head-to-head tiebreakers, conflict detection and auto-scheduling.
  lib/sports/      Pure, event-sourced scoring modules (basketball, volleyball, badminton, pickleball, custom).
                   State and statistics are always derived by replaying the event log; undo voids an event.
  lib/services/    Server-side domain services: scoring (validate → persist with optimistic concurrency →
                   finalize), fixtures (generate stages, playoffs from standings), schedule, invitations.
  lib/data/        Read models (competition bundle, standings computed on read from official results).
  lib/auth.ts      Session + scoped league permissions used for UI decisions.
  app/             Routes: /leagues/new (wizard), /manage/[slug]/* (organizer console), /l/[slug]/* (public
                   portal), /matches/[id] (match centre), /score/[matchId] (scorekeeping), /dashboard,
                   /team/[id] (captains), /sign/[templateId] (waivers), /invite/[token].
supabase/migrations/
  *_schema.sql     Normalized schema. organization_id + league_id on every league-scoped row.
  *_security.sql   Permission helpers, row-level security on every table, roster integrity triggers,
                   storage policies, realtime publication.
  *_operations.sql Transactional RPCs: create_league, create_stage, add/void scoring event (lock + version),
                   finalize_match, record_forfeit, correct_result (with bracket rollback), sign_document,
                   accept_invitation, notifications.
  *_clearance_review_rules.sql, *_policy_fixes.sql
                   Follow-up changes: only proof-required eligibility rules block play; profile edits
                   cannot self-grant super admin; storage path checks; league-scoped notification links.
```

### Security model

- **Row-level security enforces every permission.** The app talks to Postgres with the user's own session, so the UI checks in `lib/auth.ts` only decide what to show.
- **Private data is split out:**
  - Player contact details live in `player_contacts`, which only league staff, the player and that player's captains can read.
  - Signatures are visible only to staff and the signer. Captains can see waiver *status* through `team_clearance()`, but not the signatures themselves.
  - Private documents are stored in a private storage bucket.
- **Official results are protected by a trigger.** Result columns can only change inside `finalize_match`, `record_forfeit` and `correct_result`. A correction requires a reason, is audited, rolls back downstream bracket placements, and is refused if a dependent match has already been played.
- **Live scoring:** only one scorekeeper can hold a match's lock at a time. Every event carries the match `version`, so conflicting simultaneous edits are rejected. Events are never deleted, only voided.
- **Profiles:** users edit their own profile, but `is_super_admin` can only be changed with direct database access or the service role.
- **Clearance:** a player can't be credited with stats or subbed in until their eligibility is approved for every enabled rule that requires proof and they have signed the required documents for the current version (`player_clearance()`).
- **Standings** are computed from `finalized` and `forfeit` matches only. Brackets advance only after a result has been officially confirmed.

### Waivers and e-signatures

Documents are versioned and immutable. Changing a document's text creates a new version that players must sign again. When someone signs, the app stores:

- the signer and the version signed, with a SHA-256 hash of that version's content;
- the drawn or typed signature;
- the four acknowledgements: read, agree, Data Privacy Act (RA 10173) consent, and electronic-signature adoption (RA 8792);
- the timestamp, IP address and user agent.

## Testing

```bash
npm test                    # everything
npm run test:unit           # engine + sport modules (pure)
npm run test:integration    # against the local Supabase stack (registration, permissions, privacy,
                            # scoring locks/versions, waiver enforcement, finalization, corrections,
                            # single/double elimination progression with byes and grand-final reset,
                            # cross-sport scheduling conflicts, waiver re-signing, account security)
npm run typecheck
npm run lint
```

## Deployment

1. Create a Supabase project and run `npx supabase link`, then `npx supabase db push` to apply the migrations. Load `supabase/seed.sql`, which contains only the category presets; never run the demo seed in production.
2. In Supabase Auth, set the Site URL and redirect URLs (`/auth/callback`). Enable email confirmations.
3. Deploy the Next.js app (for example on Vercel) with the variables from `.env.example`. `SUPABASE_SERVICE_ROLE_KEY` is server-only and used only for invitation lookups.

## Not in V1 (the schema leaves room for these)

Payment processing, registration fees, invoicing and accounting, ticketing, historical season archives and career records, native apps, and a public multi-organization marketplace. The data model already keeps organization and league identifiers and a `seasons` table to support them later.
