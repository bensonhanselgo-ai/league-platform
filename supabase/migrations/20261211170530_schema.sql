-- =============================================================================
-- Universal multi-sport league platform — core schema
--
-- Design notes
--  * Every league-scoped row carries organization_id + league_id so that future
--    multi-organization / multi-school tenancy needs no data migration.
--  * League category, business model, eligibility and enabled sports are four
--    independent configuration dimensions (see leagues.* and eligibility_rules).
--  * Teams and individual competitors are unified as "entrants" (team, singles,
--    doubles, mixed doubles) so the tournament engine is sport-agnostic.
--  * Scoring is event sourced: scoring_events is the append-only log; voiding is
--    the only correction mechanism, and every change lands in audit_log.
-- =============================================================================

create extension if not exists pgcrypto;
create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type public.league_role as enum (
  'league_admin', 'tournament_organizer', 'team_captain', 'scorekeeper', 'referee', 'player'
);
create type public.visibility as enum ('public', 'private', 'unlisted');
create type public.business_model as enum ('free', 'cost_sharing', 'sponsored', 'commercial');
create type public.league_status as enum ('draft', 'published', 'archived');
create type public.entrant_type as enum ('team', 'singles', 'doubles', 'mixed_doubles');
create type public.competition_format as enum (
  'round_robin', 'single_elimination', 'double_elimination', 'groups_playoffs', 'league_playoffs'
);
create type public.competition_status as enum ('draft', 'registration', 'scheduled', 'in_progress', 'completed');
create type public.entrant_status as enum ('pending', 'approved', 'rejected', 'withdrawn');
create type public.eligibility_status as enum ('pending', 'approved', 'rejected');
create type public.match_status as enum (
  'scheduled', 'in_progress', 'completed', 'finalized', 'postponed', 'cancelled', 'forfeit', 'bye'
);
create type public.stage_kind as enum ('round_robin', 'group', 'single_elimination', 'double_elimination');
create type public.announcement_scope as enum ('league', 'sport', 'competition', 'division', 'team', 'captains');
create type public.document_kind as enum ('waiver', 'consent', 'code_of_conduct', 'participation', 'custom');

-- ---------------------------------------------------------------------------
-- Identity
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  display_name text,
  avatar_url text,
  is_super_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Private contact data: never exposed via public player profiles.
create table public.profile_private (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  email citext,
  phone text,
  birth_date date,
  emergency_contact text,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Organization / league
-- ---------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug citext not null unique,
  kind text not null default 'organization', -- school, alumni association, company, club…
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'admin' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table public.league_category_presets (
  key text primary key,
  label text not null,
  description text not null,
  sort_order int not null default 0,
  -- default values applied by the setup wizard; never a permanent restriction
  defaults jsonb not null default '{}'::jsonb
);

create table public.leagues (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  slug citext not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null default '',
  organizer_name text not null default '',
  -- dimension 1: category (preset key or custom label)
  category_key text references public.league_category_presets (key),
  category_label text not null,
  -- dimension 2: business model
  business_model public.business_model not null default 'free',
  sponsorship_enabled boolean not null default false,
  -- branding
  logo_url text,
  cover_url text,
  primary_color text not null default '#0f172a' check (primary_color ~ '^#[0-9a-fA-F]{6}$'),
  secondary_color text not null default '#c8a24a' check (secondary_color ~ '^#[0-9a-fA-F]{6}$'),
  location text not null default '',
  timezone text not null default 'Asia/Manila',
  visibility public.visibility not null default 'public',
  status public.league_status not null default 'draft',
  -- dimension 3 (eligibility) lives in eligibility_rules; dimension 4 in sports.
  settings jsonb not null default '{}'::jsonb, -- {requireWaiverBeforePlay, captainsCanCreateTeams, publicShowsRosters, publicShowsPlayerStats, …}
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);
create index on public.leagues (organization_id);

-- An operating instance of a league. V1 keeps one current season but the model supports more.
create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  name text not null,
  starts_on date,
  ends_on date,
  is_current boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index seasons_one_current on public.seasons (league_id) where is_current;

-- Scoped role grants. scope_team_id narrows captaincy; scope_sport_id narrows organizers/officials.
create table public.league_roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.league_role not null,
  scope_sport_id uuid,
  scope_team_id uuid,
  granted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index league_roles_unique on public.league_roles (
  league_id, user_id, role,
  coalesce(scope_sport_id, '00000000-0000-0000-0000-000000000000'),
  coalesce(scope_team_id, '00000000-0000-0000-0000-000000000000')
);
create index on public.league_roles (user_id);

-- Pending invitations (captain → player claim, admin → staff) keyed by email.
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  email citext not null,
  role public.league_role not null default 'player',
  player_id uuid,
  team_id uuid,
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  invited_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Eligibility (dimension 3)
-- ---------------------------------------------------------------------------
create table public.eligibility_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  -- open | invited | alumni | graduation_batch | employee | student | member | age | gender | custom
  kind text not null check (kind in ('open', 'invited', 'alumni', 'graduation_batch', 'employee', 'student', 'member', 'age', 'gender', 'custom')),
  label text not null,
  config jsonb not null default '{}'::jsonb, -- {minAge,maxAge} | {batches:[…], minBatch, maxBatch} | {genders:[…]} | {domain} | {description}
  requires_proof boolean not null default false,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.eligibility_rules (league_id);

-- ---------------------------------------------------------------------------
-- Sports (dimension 4), competitions, divisions
-- ---------------------------------------------------------------------------
create table public.sports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  sport_key text not null check (sport_key in ('basketball', 'volleyball', 'badminton', 'pickleball', 'custom')),
  name text not null,
  config jsonb not null default '{}'::jsonb, -- scoring rules, parsed by src/lib/sports module
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (league_id, name)
);
alter table public.league_roles
  add constraint league_roles_scope_sport_fk foreign key (scope_sport_id) references public.sports (id) on delete cascade;

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  name text not null,
  address text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table public.courts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  venue_id uuid not null references public.venues (id) on delete cascade,
  name text not null,
  -- sports this court can host; empty = any
  sport_ids uuid[] not null default '{}',
  open_time time not null default '08:00',
  close_time time not null default '22:00',
  available_dates date[] not null default '{}', -- empty = every date in the competition window
  created_at timestamptz not null default now()
);

create table public.competitions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  season_id uuid references public.seasons (id) on delete set null,
  sport_id uuid not null references public.sports (id) on delete cascade,
  name text not null,
  entrant_type public.entrant_type not null default 'team',
  format public.competition_format not null default 'round_robin',
  -- {rounds, groupCount, qualifiersPerGroup, playoffTeams, thirdPlaceMatch, grandFinalReset,
  --  standings:{pointsWin,…,tiebreakers}, matchMinutes, restMinutes, gapMinutes, rosterMin, rosterMax,
  --  scoringOverrides:{…sport config}}
  rules jsonb not null default '{}'::jsonb,
  rules_text text not null default '',
  status public.competition_status not null default 'draft',
  registration_opens_at timestamptz,
  registration_deadline timestamptz,
  starts_on date,
  ends_on date,
  default_venue_id uuid references public.venues (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.competitions (league_id);
create index on public.competitions (sport_id);

create table public.divisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  name text not null,
  -- {gender:'male'|'female'|'mixed'|null, minAge, maxAge, skill, batches:[…]}
  criteria jsonb not null default '{}'::jsonb,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (competition_id, name)
);

-- ---------------------------------------------------------------------------
-- Players, teams, entrants, rosters
-- ---------------------------------------------------------------------------
-- One canonical player identity per person per league (claimable by a user account).
create table public.players (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  first_name text not null,
  last_name text not null,
  display_name text generated always as (first_name || ' ' || last_name) stored,
  gender text check (gender in ('male', 'female', 'other')),
  graduation_batch int,
  jersey_number text,
  position text,
  photo_url text,
  bio text not null default '',
  is_public boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index players_unique_user on public.players (league_id, user_id) where user_id is not null;
create index on public.players (league_id);

-- Private player details, split out so row-level security can protect them separately from the
-- public player profile. Visible to league staff, the player's captains and the player only.
create table public.player_contacts (
  player_id uuid primary key references public.players (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  email citext,
  phone text,
  birth_date date,
  employee_id text,
  student_id text,
  member_id text,
  updated_at timestamptz not null default now()
);
-- One player identity per email per league: blocks duplicate registrations.
create unique index player_contacts_unique_email on public.player_contacts (league_id, email) where email is not null;

create table public.player_eligibility (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  rule_id uuid not null references public.eligibility_rules (id) on delete cascade,
  status public.eligibility_status not null default 'pending',
  evidence text not null default '',
  evidence_path text, -- private storage object
  submitted_by uuid references public.profiles (id) on delete set null,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_note text not null default '',
  created_at timestamptz not null default now(),
  unique (player_id, rule_id)
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  name text not null,
  short_name text,
  logo_url text,
  primary_color text check (primary_color is null or primary_color ~ '^#[0-9a-fA-F]{6}$'),
  graduation_batch int, -- batch-based teams (alumni leagues)
  affiliation text,     -- company / department / club
  captain_user_id uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (league_id, name)
);
alter table public.league_roles
  add constraint league_roles_scope_team_fk foreign key (scope_team_id) references public.teams (id) on delete cascade;
alter table public.invitations
  add constraint invitations_player_fk foreign key (player_id) references public.players (id) on delete cascade,
  add constraint invitations_team_fk foreign key (team_id) references public.teams (id) on delete cascade;

-- A participant in one competition: a team, a singles player or a doubles pair.
create table public.entrants (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  division_id uuid references public.divisions (id) on delete set null,
  team_id uuid references public.teams (id) on delete cascade,
  name text not null,
  seed int,
  group_label text,
  status public.entrant_status not null default 'pending',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (competition_id, name)
);
create unique index entrants_team_once on public.entrants (competition_id, team_id) where team_id is not null;
create index on public.entrants (competition_id);

-- Roster: players registered for an entrant.
create table public.entrant_players (
  entrant_id uuid not null references public.entrants (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  jersey_number text,
  is_captain boolean not null default false,
  added_at timestamptz not null default now(),
  primary key (entrant_id, player_id)
);
-- A player may only appear on ONE entrant within the same competition (duplicate/eligibility conflict).
create unique index entrant_players_once_per_competition on public.entrant_players (competition_id, player_id);
create index on public.entrant_players (player_id);

-- ---------------------------------------------------------------------------
-- Officials
-- ---------------------------------------------------------------------------
create table public.officials (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  name text not null,
  kind text not null default 'referee' check (kind in ('referee', 'scorekeeper', 'umpire', 'line_judge', 'other')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Stages, matches, scoring
-- ---------------------------------------------------------------------------
create table public.stages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  division_id uuid references public.divisions (id) on delete cascade,
  name text not null,
  kind public.stage_kind not null,
  sequence int not null default 1,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  division_id uuid references public.divisions (id) on delete set null,
  stage_id uuid not null references public.stages (id) on delete cascade,
  sport_id uuid not null references public.sports (id) on delete cascade,
  key text not null,         -- engine key, e.g. W-R1-M2
  bracket text not null,     -- round_robin | group | main | winners | losers | final
  group_label text,
  round int not null,
  match_number int not null,
  label text not null default '',
  entrant1_id uuid references public.entrants (id) on delete set null,
  entrant2_id uuid references public.entrants (id) on delete set null,
  winner_to_match_id uuid references public.matches (id) on delete set null,
  winner_to_slot smallint check (winner_to_slot in (1, 2)),
  loser_to_match_id uuid references public.matches (id) on delete set null,
  loser_to_slot smallint check (loser_to_slot in (1, 2)),
  if_necessary boolean not null default false,
  status public.match_status not null default 'scheduled',
  scheduled_at timestamptz,
  duration_minutes int not null default 60,
  court_id uuid references public.courts (id) on delete set null,
  -- official result (written only by finalize_match / record_forfeit / correct_result)
  score1 int,
  score2 int,
  points1 int,
  points2 int,
  winner_entrant_id uuid references public.entrants (id) on delete set null,
  forfeit_entrant_id uuid references public.entrants (id) on delete set null,
  is_draw boolean not null default false,
  live_state jsonb not null default '{}'::jsonb, -- denormalised scoreboard for realtime viewers
  scoring_lock_user_id uuid references public.profiles (id) on delete set null,
  scoring_lock_expires_at timestamptz,
  version int not null default 0,     -- optimistic concurrency for scorekeepers
  finalized_by uuid references public.profiles (id) on delete set null,
  finalized_at timestamptz,
  notes text not null default '',
  sponsor_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (stage_id, key),
  check (entrant1_id is null or entrant1_id is distinct from entrant2_id)
);
create index on public.matches (competition_id);
create index on public.matches (scheduled_at);
create index on public.matches (entrant1_id);
create index on public.matches (entrant2_id);
create index on public.matches (court_id, scheduled_at);

create table public.match_officials (
  match_id uuid not null references public.matches (id) on delete cascade,
  official_id uuid not null references public.officials (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  role text not null default 'referee',
  primary key (match_id, official_id)
);

create table public.scoring_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  match_id uuid not null references public.matches (id) on delete cascade,
  seq int not null,
  side smallint check (side in (1, 2)),
  player_id uuid references public.players (id) on delete set null,
  type text not null,
  value numeric,
  period int,
  clock_seconds int,
  payload jsonb not null default '{}'::jsonb,
  voided boolean not null default false,
  voided_by uuid references public.profiles (id) on delete set null,
  voided_at timestamptz,
  void_reason text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (match_id, seq)
);

-- Per-player stats snapshot written at finalization (derived from events by the sport module).
create table public.player_match_stats (
  match_id uuid not null references public.matches (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  entrant_id uuid not null references public.entrants (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  sport_id uuid not null references public.sports (id) on delete cascade,
  stats jsonb not null default '{}'::jsonb,
  primary key (match_id, player_id)
);
create index on public.player_match_stats (player_id);

create table public.team_match_stats (
  match_id uuid not null references public.matches (id) on delete cascade,
  entrant_id uuid not null references public.entrants (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  stats jsonb not null default '{}'::jsonb,
  primary key (match_id, entrant_id)
);

-- ---------------------------------------------------------------------------
-- Documents & signatures
-- ---------------------------------------------------------------------------
create table public.document_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  kind public.document_kind not null default 'waiver',
  title text not null,
  required boolean not null default true,
  applies_to_competition_id uuid references public.competitions (id) on delete cascade,
  current_version int not null default 1,
  active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Immutable versions; edits create a new version and require re-signing.
create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.document_templates (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  version int not null,
  body text not null,
  file_path text, -- optional uploaded PDF in private bucket
  content_hash text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (template_id, version)
);

create table public.document_signatures (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  template_id uuid not null references public.document_templates (id) on delete cascade,
  version_id uuid not null references public.document_versions (id) on delete restrict,
  player_id uuid not null references public.players (id) on delete cascade,
  signer_user_id uuid not null references public.profiles (id) on delete restrict,
  signer_name text not null,
  signature_method text not null check (signature_method in ('drawn', 'typed')),
  signature_data text not null, -- typed name or data:image/png;base64 of drawn signature (never public)
  consent_text text not null,
  consents jsonb not null default '{}'::jsonb, -- each checkbox acknowledged (incl. data privacy consent)
  content_hash text not null,  -- hash of the exact version signed
  ip_address inet,
  user_agent text,
  signed_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (version_id, player_id)
);

-- ---------------------------------------------------------------------------
-- Announcements & notifications
-- ---------------------------------------------------------------------------
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  scope public.announcement_scope not null default 'league',
  sport_id uuid references public.sports (id) on delete cascade,
  competition_id uuid references public.competitions (id) on delete cascade,
  division_id uuid references public.divisions (id) on delete cascade,
  team_id uuid references public.teams (id) on delete cascade,
  title text not null,
  body text not null default '',
  image_url text,
  attachments jsonb not null default '[]'::jsonb, -- [{name,url}]
  event_at timestamptz,
  event_location text,
  is_public boolean not null default true,
  pinned boolean not null default false,
  sponsor_id uuid,
  published_at timestamptz, -- null = draft
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.announcements (league_id, published_at desc);

create table public.announcement_reads (
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  organization_id uuid references public.organizations (id) on delete cascade,
  league_id uuid references public.leagues (id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Sponsors
-- ---------------------------------------------------------------------------
create table public.sponsors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  name text not null,
  logo_url text,
  website_url text,
  social_links jsonb not null default '[]'::jsonb,
  tier text not null default 'partner' check (tier in ('title', 'presenting', 'gold', 'silver', 'bronze', 'partner', 'media')),
  description text not null default '',
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Where a sponsor is shown. placement: league_title | homepage | competition | scoreboard | match | announcement
create table public.sponsor_placements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  sponsor_id uuid not null references public.sponsors (id) on delete cascade,
  placement text not null check (placement in ('league_title', 'homepage', 'competition', 'scoreboard', 'match', 'announcement')),
  competition_id uuid references public.competitions (id) on delete cascade,
  match_id uuid references public.matches (id) on delete cascade,
  label text, -- "Official ball partner"
  created_at timestamptz not null default now()
);

alter table public.matches add constraint matches_sponsor_fk foreign key (sponsor_id) references public.sponsors (id) on delete set null;
alter table public.announcements add constraint announcements_sponsor_fk foreign key (sponsor_id) references public.sponsors (id) on delete set null;

create table public.awards (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  competition_id uuid references public.competitions (id) on delete cascade,
  sponsor_id uuid references public.sponsors (id) on delete set null,
  title text not null,
  description text not null default '',
  prize text not null default '',
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Audit trail
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  organization_id uuid,
  league_id uuid,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id uuid,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_log (league_id, created_at desc);
create index on public.audit_log (entity, entity_id);
