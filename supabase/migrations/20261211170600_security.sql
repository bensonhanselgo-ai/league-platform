-- =============================================================================
-- Permission helpers, row-level security, integrity triggers, storage, realtime
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Permission helpers (SECURITY DEFINER so they can read role tables under RLS)
-- ---------------------------------------------------------------------------
create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_super_admin from profiles where id = auth.uid()), false);
$$;

create or replace function public.is_org_admin(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from organization_members
    where organization_id = p_org and user_id = auth.uid() and role in ('owner', 'admin')
  );
$$;

-- True when the current user holds any of the given roles in the league.
-- Sport-scoped grants only count when p_sport matches (or the grant is unscoped).
create or replace function public.has_league_role(p_league uuid, p_roles public.league_role[], p_sport uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from league_roles r
    where r.league_id = p_league and r.user_id = auth.uid() and r.role = any (p_roles)
      and (r.scope_sport_id is null or p_sport is null or r.scope_sport_id = p_sport)
  );
$$;

-- League staff: league admins, tournament organizers, org admins and super admins.
create or replace function public.is_league_staff(p_league uuid, p_sport uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_super_admin()
      or public.has_league_role(p_league, array['league_admin', 'tournament_organizer']::public.league_role[], p_sport)
      or exists (select 1 from leagues l where l.id = p_league and public.is_org_admin(l.organization_id));
$$;

create or replace function public.is_league_admin(p_league uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_super_admin()
      or public.has_league_role(p_league, array['league_admin']::public.league_role[])
      or exists (select 1 from leagues l where l.id = p_league and public.is_org_admin(l.organization_id));
$$;

-- Any participation in the league (role or linked player identity).
create or replace function public.is_league_member(p_league uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_league_staff(p_league)
      or exists (select 1 from league_roles where league_id = p_league and user_id = auth.uid())
      or exists (select 1 from players where league_id = p_league and user_id = auth.uid())
      or exists (select 1 from teams where league_id = p_league and captain_user_id = auth.uid())
      or exists (select 1 from officials where league_id = p_league and user_id = auth.uid());
$$;

-- Who may read league-level data: published public/unlisted leagues are open to everyone,
-- private leagues only to members, drafts only to staff.
create or replace function public.can_view_league(p_league uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from leagues l
    where l.id = p_league
      and (
        (l.status = 'published' and l.visibility in ('public', 'unlisted'))
        or (l.status = 'published' and public.is_league_member(l.id))
        or public.is_league_staff(l.id)
      )
  );
$$;

-- Public-portal toggles stored in leagues.settings (default true). Members always see rosters.
create or replace function public.league_flag(p_league uuid, p_flag text, p_default boolean default true)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (settings ->> p_flag)::boolean from leagues where id = p_league), p_default);
$$;

create or replace function public.is_team_captain(p_team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from teams t where t.id = p_team and t.captain_user_id = auth.uid())
      or exists (
        select 1 from league_roles r
        where r.scope_team_id = p_team and r.user_id = auth.uid() and r.role = 'team_captain'
      );
$$;

create or replace function public.can_manage_team(p_team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_team_captain(p_team)
      or exists (select 1 from teams t where t.id = p_team and public.is_league_staff(t.league_id));
$$;

-- Entrant management: staff, the captain of the entrant's team, or (individual entrants)
-- a player on the entrant / its creator.
create or replace function public.can_manage_entrant(p_entrant uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from entrants e
    where e.id = p_entrant and (
      public.is_league_staff(e.league_id)
      or (e.team_id is not null and public.is_team_captain(e.team_id))
      or (e.team_id is null and e.created_by = auth.uid())
      or exists (
        select 1 from entrant_players ep join players p on p.id = ep.player_id
        where ep.entrant_id = e.id and ep.is_captain and p.user_id = auth.uid()
      )
    )
  );
$$;

-- Captain of any entrant the player is rostered on (grants view of private contact/waiver status).
create or replace function public.is_captain_of_player(p_player uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from entrant_players ep
    join entrants e on e.id = ep.entrant_id
    where ep.player_id = p_player
      and e.team_id is not null and public.is_team_captain(e.team_id)
  );
$$;

create or replace function public.is_own_player(p_player uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from players where id = p_player and user_id = auth.uid());
$$;

-- Scorekeeping: staff, scorekeepers/referees of the league (optionally sport scoped),
-- or an official assigned to the match.
create or replace function public.can_score_match(p_match uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from matches m
    where m.id = p_match and (
      public.is_league_staff(m.league_id, m.sport_id)
      or public.has_league_role(m.league_id, array['scorekeeper', 'referee']::public.league_role[], m.sport_id)
      or exists (
        select 1 from match_officials mo join officials o on o.id = mo.official_id
        where mo.match_id = m.id and o.user_id = auth.uid()
      )
    )
  );
$$;

-- Official result confirmation: staff, league referees, or an assigned referee/umpire.
create or replace function public.can_finalize_match(p_match uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from matches m
    where m.id = p_match and (
      public.is_league_staff(m.league_id, m.sport_id)
      or public.has_league_role(m.league_id, array['referee']::public.league_role[], m.sport_id)
      or (public.league_flag(m.league_id, 'scorekeepersCanFinalize', false)
          and public.has_league_role(m.league_id, array['scorekeeper']::public.league_role[], m.sport_id))
      or exists (
        select 1 from match_officials mo join officials o on o.id = mo.official_id
        where mo.match_id = m.id and o.user_id = auth.uid() and o.kind in ('referee', 'umpire')
      )
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- Generic triggers
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger leagues_touch before update on public.leagues for each row execute function public.touch_updated_at();
create trigger players_touch before update on public.players for each row execute function public.touch_updated_at();
create trigger matches_touch before update on public.matches for each row execute function public.touch_updated_at();

create or replace function public.write_audit(p_org uuid, p_league uuid, p_action text, p_entity text, p_entity_id uuid, p_data jsonb)
returns void language sql security definer set search_path = public as $$
  insert into audit_log (organization_id, league_id, actor_id, action, entity, entity_id, data)
  values (p_org, p_league, auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_data, '{}'::jsonb));
$$;
revoke execute on function public.write_audit(uuid, uuid, text, text, uuid, jsonb) from public, anon, authenticated;

-- Row-change audit for sensitive tables.
create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r jsonb := to_jsonb(coalesce(new, old));
  changes jsonb := '{}'::jsonb;
  k text;
begin
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(to_jsonb(new)) loop
      if k not in ('updated_at', 'live_state', 'version', 'scoring_lock_user_id', 'scoring_lock_expires_at')
         and (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
        changes := changes || jsonb_build_object(k, jsonb_build_array(to_jsonb(old) -> k, to_jsonb(new) -> k));
      end if;
    end loop;
    if changes = '{}'::jsonb then return new; end if;
  else
    changes := r - 'signature_data';
  end if;
  insert into audit_log (organization_id, league_id, actor_id, action, entity, entity_id, data)
  values ((r ->> 'organization_id')::uuid, (r ->> 'league_id')::uuid, auth.uid(), lower(tg_op), tg_table_name,
          nullif(r ->> 'id', '')::uuid, changes);
  return coalesce(new, old);
end $$;

create trigger audit_matches after insert or update or delete on public.matches for each row execute function public.audit_row();
create trigger audit_entrants after insert or update or delete on public.entrants for each row execute function public.audit_row();
create trigger audit_eligibility after insert or update or delete on public.player_eligibility for each row execute function public.audit_row();
create trigger audit_roles after insert or update or delete on public.league_roles for each row execute function public.audit_row();
create trigger audit_signatures after insert or update or delete on public.document_signatures for each row execute function public.audit_row();
create trigger audit_leagues after update on public.leagues for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- New auth user → profile; auto-link pending invitations by verified email.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  insert into profile_private (profile_id, email) values (new.id, new.email) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Roster integrity: league consistency, entrant size, roster limits, deadlines
-- ---------------------------------------------------------------------------
create or replace function public.check_roster_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  e record;
  c record;
  p record;
  n int;
  max_size int;
begin
  select * into e from entrants where id = new.entrant_id;
  select * into c from competitions where id = e.competition_id;
  select * into p from players where id = new.player_id;
  if p.league_id <> e.league_id then
    raise exception 'Player belongs to a different league' using errcode = 'check_violation';
  end if;
  -- denormalised scope columns always follow the entrant
  new.organization_id := e.organization_id;
  new.league_id := e.league_id;
  new.competition_id := e.competition_id;

  select count(*) into n from entrant_players where entrant_id = new.entrant_id;
  max_size := case c.entrant_type
    when 'singles' then 1
    when 'doubles' then 2
    when 'mixed_doubles' then 2
    else nullif(c.rules ->> 'rosterMax', '')::int
  end;
  if max_size is not null and n >= max_size then
    raise exception 'Roster limit reached (% players)', max_size using errcode = 'check_violation';
  end if;

  if c.entrant_type = 'mixed_doubles' and n = 1 then
    if exists (
      select 1 from entrant_players ep join players o on o.id = ep.player_id
      where ep.entrant_id = new.entrant_id and o.gender is not distinct from p.gender
    ) then
      raise exception 'Mixed doubles pairs need one male and one female player' using errcode = 'check_violation';
    end if;
  end if;

  if c.registration_deadline is not null and now() > c.registration_deadline
     and not public.is_league_staff(c.league_id) and auth.uid() is not null then
    raise exception 'Registration deadline has passed; contact the league administrator' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger roster_insert_check before insert on public.entrant_players
  for each row execute function public.check_roster_insert();

-- Denormalised org/league ids must match the parent competition / league.
create or replace function public.inherit_scope_from_competition()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select organization_id, league_id into new.organization_id, new.league_id
  from competitions where id = new.competition_id;
  return new;
end $$;
create trigger entrants_scope before insert or update of competition_id on public.entrants
  for each row execute function public.inherit_scope_from_competition();
create trigger divisions_scope before insert or update of competition_id on public.divisions
  for each row execute function public.inherit_scope_from_competition();
create trigger stages_scope before insert or update of competition_id on public.stages
  for each row execute function public.inherit_scope_from_competition();

create or replace function public.inherit_scope_from_league()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select organization_id into new.organization_id from leagues where id = new.league_id;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['seasons', 'league_roles', 'invitations', 'eligibility_rules', 'sports', 'venues', 'courts',
    'competitions', 'players', 'player_contacts', 'player_eligibility', 'teams', 'officials', 'document_templates',
    'document_versions', 'document_signatures', 'announcements', 'sponsors', 'sponsor_placements', 'awards']
  loop
    execute format('create trigger %I before insert or update of league_id on public.%I
      for each row execute function public.inherit_scope_from_league()', t || '_scope', t);
  end loop;
end $$;

-- Player "cleared to play": approved eligibility for every enabled rule that needs review,
-- and (when the league requires it) current versions of all required documents signed.
create or replace function public.player_clearance(p_player uuid, p_competition uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  p record;
  missing_docs jsonb;
  pending_rules jsonb;
  require_waivers boolean;
begin
  select * into p from players where id = p_player;
  if p is null then return null; end if;
  require_waivers := public.league_flag(p.league_id, 'requireWaiverBeforePlay', true);

  select coalesce(jsonb_agg(jsonb_build_object('rule_id', r.id, 'label', r.label,
           'status', coalesce(pe.status::text, 'missing'))), '[]'::jsonb)
  into pending_rules
  from eligibility_rules r
  left join player_eligibility pe on pe.rule_id = r.id and pe.player_id = p.id
  where r.league_id = p.league_id and r.enabled and r.kind not in ('open', 'invited')
    and coalesce(pe.status::text, 'missing') <> 'approved';

  select coalesce(jsonb_agg(jsonb_build_object('template_id', t.id, 'title', t.title, 'version', t.current_version)), '[]'::jsonb)
  into missing_docs
  from document_templates t
  join document_versions v on v.template_id = t.id and v.version = t.current_version
  where t.league_id = p.league_id and t.active and t.required
    and (t.applies_to_competition_id is null or p_competition is null or t.applies_to_competition_id = p_competition)
    and not exists (
      select 1 from document_signatures s
      where s.version_id = v.id and s.player_id = p.id and s.revoked_at is null
    );

  return jsonb_build_object(
    'cleared', jsonb_array_length(pending_rules) = 0 and (not require_waivers or jsonb_array_length(missing_docs) = 0),
    'eligibility', pending_rules,
    'documents', missing_docs,
    'waiversRequired', require_waivers
  );
end $$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['profiles', 'profile_private', 'organizations', 'organization_members', 'league_category_presets',
    'leagues', 'seasons', 'league_roles', 'invitations', 'eligibility_rules', 'sports', 'venues', 'courts', 'competitions',
    'divisions', 'players', 'player_contacts', 'player_eligibility', 'teams', 'entrants', 'entrant_players', 'officials',
    'stages', 'matches', 'match_officials', 'scoring_events', 'player_match_stats', 'team_match_stats',
    'document_templates', 'document_versions', 'document_signatures', 'announcements', 'announcement_reads',
    'notifications', 'sponsors', 'sponsor_placements', 'awards', 'audit_log']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Staff can fully manage league-scoped configuration tables; everyone who can view the league can read them.
do $$
declare t text;
begin
  foreach t in array array['seasons', 'eligibility_rules', 'sports', 'venues', 'courts', 'competitions', 'divisions',
    'stages', 'officials', 'match_officials', 'awards', 'sponsor_placements']
  loop
    execute format('create policy %I on public.%I for select using (public.can_view_league(league_id))', t || '_read', t);
    execute format('create policy %I on public.%I for all using (public.is_league_staff(league_id)) with check (public.is_league_staff(league_id))', t || '_staff', t);
  end loop;
end $$;

-- category presets: world-readable reference data
create policy presets_read on public.league_category_presets for select using (true);

-- profiles
create policy profiles_self on public.profiles for select using (id = auth.uid() or public.is_super_admin());
create policy profiles_staff_read on public.profiles for select using (
  exists (select 1 from league_roles r where r.user_id = profiles.id and public.is_league_staff(r.league_id))
  or exists (select 1 from players p where p.user_id = profiles.id and public.is_league_staff(p.league_id))
);
create policy profiles_update_self on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid() and is_super_admin = (select is_super_admin from public.profiles where id = auth.uid()));
create policy profile_private_self on public.profile_private for all using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- organizations
create policy orgs_read on public.organizations for select using (
  public.is_super_admin() or public.is_org_admin(id)
  or exists (select 1 from organization_members m where m.organization_id = id and m.user_id = auth.uid())
  or exists (select 1 from leagues l where l.organization_id = organizations.id and public.can_view_league(l.id))
);
create policy orgs_insert on public.organizations for insert with check (auth.uid() is not null and created_by = auth.uid());
create policy orgs_update on public.organizations for update using (public.is_org_admin(id) or public.is_super_admin());
create policy org_members_read on public.organization_members for select using (user_id = auth.uid() or public.is_org_admin(organization_id));
create policy org_members_manage on public.organization_members for all using (public.is_org_admin(organization_id) or public.is_super_admin())
  with check (public.is_org_admin(organization_id) or public.is_super_admin());
-- the creator of an org becomes its owner
create policy org_members_bootstrap on public.organization_members for insert with check (
  user_id = auth.uid() and role = 'owner'
  and exists (select 1 from organizations o where o.id = organization_id and o.created_by = auth.uid())
  and not exists (select 1 from organization_members m where m.organization_id = organization_members.organization_id)
);

-- leagues
create policy leagues_read on public.leagues for select using (public.can_view_league(id));
create policy leagues_insert on public.leagues for insert with check (public.is_org_admin(organization_id) or public.is_super_admin());
create policy leagues_update on public.leagues for update using (public.is_league_admin(id)) with check (public.is_league_admin(id));
create policy leagues_delete on public.leagues for delete using (public.is_league_admin(id));

-- league roles: own roles + staff can see all; only admins can grant admin, staff can grant other roles
create policy roles_read on public.league_roles for select using (user_id = auth.uid() or public.is_league_staff(league_id));
create policy roles_admin on public.league_roles for all using (public.is_league_admin(league_id)) with check (public.is_league_admin(league_id));
create policy roles_staff on public.league_roles for insert with check (
  public.is_league_staff(league_id) and role not in ('league_admin', 'tournament_organizer')
);
create policy roles_staff_delete on public.league_roles for delete using (
  public.is_league_staff(league_id) and role not in ('league_admin', 'tournament_organizer')
);

-- invitations
create policy invitations_read on public.invitations for select using (
  public.is_league_staff(league_id) or invited_by = auth.uid()
  or email = (select email from public.profile_private where profile_id = auth.uid())
);
create policy invitations_staff on public.invitations for all using (public.is_league_staff(league_id)) with check (public.is_league_staff(league_id));
create policy invitations_captain on public.invitations for insert with check (
  role = 'player' and team_id is not null and public.is_team_captain(team_id) and invited_by = auth.uid()
);

-- players: public profiles when the league is visible and the player opted in; full row for members
create policy players_read on public.players for select using (
  public.is_league_staff(league_id)
  or user_id = auth.uid()
  or (public.can_view_league(league_id) and is_public and public.league_flag(league_id, 'publicShowsRosters', true))
  or (public.is_league_member(league_id) and public.can_view_league(league_id))
);
create policy players_staff on public.players for all using (public.is_league_staff(league_id)) with check (public.is_league_staff(league_id));
create policy players_self_update on public.players for update using (user_id = auth.uid()) with check (user_id = auth.uid());
-- captains create player identities for their rosters
create policy players_captain_insert on public.players for insert with check (
  created_by = auth.uid() and (
    exists (select 1 from teams t where t.league_id = players.league_id and public.is_team_captain(t.id))
    or public.has_league_role(league_id, array['team_captain']::public.league_role[])
  )
);
create policy players_captain_update on public.players for update using (public.is_captain_of_player(id) and user_id is null);
-- self registration for individual sports: a user may create their own player identity
create policy players_self_insert on public.players for insert with check (
  user_id = auth.uid() and created_by = auth.uid() and public.can_view_league(league_id)
);

create policy contacts_read on public.player_contacts for select using (
  public.is_league_staff(league_id) or public.is_own_player(player_id) or public.is_captain_of_player(player_id)
);
create policy contacts_write on public.player_contacts for all using (
  public.is_league_staff(league_id) or public.is_own_player(player_id)
  or (public.is_captain_of_player(player_id) and exists (select 1 from players p where p.id = player_id and p.user_id is null))
  or exists (select 1 from players p where p.id = player_id and p.created_by = auth.uid())
) with check (
  public.is_league_staff(league_id) or public.is_own_player(player_id)
  or public.is_captain_of_player(player_id)
  or exists (select 1 from players p where p.id = player_id and p.created_by = auth.uid())
);

-- eligibility submissions: player / their captains submit, staff review
create policy elig_read on public.player_eligibility for select using (
  public.is_league_staff(league_id) or public.is_own_player(player_id) or public.is_captain_of_player(player_id)
  or exists (select 1 from players p where p.id = player_id and p.created_by = auth.uid())
);
create policy elig_staff on public.player_eligibility for all using (public.is_league_staff(league_id)) with check (public.is_league_staff(league_id));
create policy elig_submit on public.player_eligibility for insert with check (
  status = 'pending' and reviewed_by is null and submitted_by = auth.uid() and (
    public.is_own_player(player_id) or public.is_captain_of_player(player_id)
    or exists (select 1 from players p where p.id = player_id and p.created_by = auth.uid())
  )
);
create policy elig_resubmit on public.player_eligibility for update using (
  status <> 'approved' and (public.is_own_player(player_id) or public.is_captain_of_player(player_id))
) with check (status = 'pending' and reviewed_by is null);

-- teams
create policy teams_read on public.teams for select using (public.can_view_league(league_id));
create policy teams_staff on public.teams for all using (public.is_league_staff(league_id)) with check (public.is_league_staff(league_id));
create policy teams_captain_update on public.teams for update using (public.is_team_captain(id))
  with check (public.is_team_captain(id));
create policy teams_captain_create on public.teams for insert with check (
  created_by = auth.uid() and captain_user_id = auth.uid()
  and public.league_flag(league_id, 'captainsCanCreateTeams', true)
  and public.can_view_league(league_id) and auth.uid() is not null
);

-- entrants
create policy entrants_read on public.entrants for select using (public.can_view_league(league_id));
create policy entrants_staff on public.entrants for all using (public.is_league_staff(league_id)) with check (public.is_league_staff(league_id));
create policy entrants_register on public.entrants for insert with check (
  status = 'pending' and seed is null and group_label is null and created_by = auth.uid()
  and (team_id is null or public.is_team_captain(team_id))
  and exists (select 1 from competitions c where c.id = competition_id and c.status in ('registration', 'draft')
              and (c.registration_deadline is null or c.registration_deadline > now()))
);
create policy entrants_withdraw on public.entrants for update using (public.can_manage_entrant(id) and status in ('pending', 'approved'))
  with check (status in ('pending', 'withdrawn'));

create policy roster_read on public.entrant_players for select using (
  public.is_league_staff(league_id) or public.is_league_member(league_id)
  or (public.can_view_league(league_id) and public.league_flag(league_id, 'publicShowsRosters', true))
);
create policy roster_manage on public.entrant_players for all using (public.can_manage_entrant(entrant_id))
  with check (public.can_manage_entrant(entrant_id));

-- matches: everyone who can view; writes only via staff (schedule edits) or SECURITY DEFINER RPCs (scoring)
create policy matches_read on public.matches for select using (public.can_view_league(league_id));
create policy matches_staff on public.matches for all using (public.is_league_staff(league_id, sport_id))
  with check (public.is_league_staff(league_id, sport_id));

create policy events_read on public.scoring_events for select using (public.can_view_league(league_id));
create policy pms_read on public.player_match_stats for select using (
  public.can_view_league(league_id) and (public.league_flag(league_id, 'publicShowsPlayerStats', true) or public.is_league_member(league_id))
);
create policy tms_read on public.team_match_stats for select using (public.can_view_league(league_id));

-- documents
create policy templates_read on public.document_templates for select using (public.is_league_member(league_id) or public.is_league_staff(league_id));
create policy templates_staff on public.document_templates for all using (public.is_league_staff(league_id)) with check (public.is_league_staff(league_id));
create policy versions_read on public.document_versions for select using (public.is_league_member(league_id) or public.is_league_staff(league_id));
create policy versions_staff on public.document_versions for all using (public.is_league_staff(league_id)) with check (public.is_league_staff(league_id));
-- Signatures (including the signature image) are visible only to staff and the signer.
-- Captains see completion status through team_document_status().
create policy signatures_read on public.document_signatures for select using (
  public.is_league_staff(league_id) or signer_user_id = auth.uid() or public.is_own_player(player_id)
);
create policy signatures_staff_revoke on public.document_signatures for update using (public.is_league_staff(league_id))
  with check (public.is_league_staff(league_id));
-- inserts happen only through sign_document()

-- announcements
create policy ann_read on public.announcements for select using (
  public.is_league_staff(league_id)
  or (published_at is not null and published_at <= now() and (
    (is_public and scope <> 'captains' and team_id is null and public.can_view_league(league_id))
    or (public.is_league_member(league_id) and (
      scope in ('league', 'sport', 'competition', 'division')
      or (scope = 'team' and (public.can_manage_team(team_id) or exists (
        select 1 from entrant_players ep join entrants e on e.id = ep.entrant_id join players p on p.id = ep.player_id
        where e.team_id = announcements.team_id and p.user_id = auth.uid())))
      or (scope = 'captains' and (exists (select 1 from teams t where t.league_id = announcements.league_id and public.is_team_captain(t.id))
                                  or public.has_league_role(league_id, array['team_captain']::public.league_role[])))
    ))
  ))
);
create policy ann_staff on public.announcements for all using (public.is_league_staff(league_id)) with check (public.is_league_staff(league_id));
create policy ann_captain on public.announcements for insert with check (
  scope = 'team' and team_id is not null and public.is_team_captain(team_id) and created_by = auth.uid() and not is_public
);
create policy ann_reads_self on public.announcement_reads for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy notifications_self on public.notifications for select using (user_id = auth.uid());
create policy notifications_mark on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete using (user_id = auth.uid());

-- sponsors: shown publicly only when the league enables sponsorship
create policy sponsors_read on public.sponsors for select using (
  public.is_league_staff(league_id)
  or (active and public.can_view_league(league_id)
      and exists (select 1 from leagues l where l.id = league_id and l.sponsorship_enabled))
);
create policy sponsors_staff on public.sponsors for all using (public.is_league_staff(league_id)) with check (public.is_league_staff(league_id));

create policy audit_read on public.audit_log for select using (public.is_league_staff(league_id) or public.is_super_admin());

-- ---------------------------------------------------------------------------
-- Storage
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('public-assets', 'public-assets', true, 5242880),
       ('private-documents', 'private-documents', false, 10485760)
on conflict (id) do nothing;

-- Paths: public-assets/{league_id}/… and private-documents/{league_id}/{player_id|templates}/…
create policy "public assets readable" on storage.objects for select using (bucket_id = 'public-assets');
create policy "public assets upload by members" on storage.objects for insert to authenticated with check (
  bucket_id = 'public-assets' and (
    public.is_league_member(nullif((storage.foldername(name))[1], '')::uuid)
    or (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = auth.uid()::text
  )
);
create policy "public assets staff manage" on storage.objects for update to authenticated using (
  bucket_id = 'public-assets' and (owner = auth.uid() or public.is_league_staff(nullif((storage.foldername(name))[1], '')::uuid))
);
create policy "public assets staff delete" on storage.objects for delete to authenticated using (
  bucket_id = 'public-assets' and (owner = auth.uid() or public.is_league_staff(nullif((storage.foldername(name))[1], '')::uuid))
);
create policy "private docs read" on storage.objects for select to authenticated using (
  bucket_id = 'private-documents' and (
    owner = auth.uid()
    or public.is_league_staff(nullif((storage.foldername(name))[1], '')::uuid)
  )
);
create policy "private docs upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'private-documents' and public.is_league_member(nullif((storage.foldername(name))[1], '')::uuid)
);

-- ---------------------------------------------------------------------------
-- Realtime: live scoreboards follow matches and scoring events (RLS applies)
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.matches, public.scoring_events, public.notifications;
alter table public.matches replica identity full;
