-- =============================================================================
-- Transactional operations (RPCs). Anything that must be atomic or that writes
-- official results goes through these SECURITY DEFINER functions, each of which
-- performs its own authorization check.
-- =============================================================================

-- Official result columns can only change inside the result RPCs below.
create or replace function public.guard_result_columns()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('app.result_write', true), '') = 'on' then
    return new;
  end if;
  if (new.score1, new.score2, new.points1, new.points2, new.winner_entrant_id, new.forfeit_entrant_id, new.is_draw,
      new.finalized_at, new.finalized_by)
     is distinct from
     (old.score1, old.score2, old.points1, old.points2, old.winner_entrant_id, old.forfeit_entrant_id, old.is_draw,
      old.finalized_at, old.finalized_by)
     or (new.status in ('finalized', 'forfeit', 'completed', 'in_progress') and new.status is distinct from old.status)
     or (old.status in ('finalized', 'forfeit') and new.status is distinct from old.status)
     or ((new.entrant1_id, new.entrant2_id) is distinct from (old.entrant1_id, old.entrant2_id)
         and old.status not in ('scheduled', 'postponed'))
  then
    raise exception 'Official results can only be changed through finalization or the correction workflow'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger matches_guard_results before update on public.matches
  for each row execute function public.guard_result_columns();

-- ---------------------------------------------------------------------------
-- League creation (setup wizard) — atomic
-- ---------------------------------------------------------------------------
create or replace function public.create_league(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  org_id uuid := nullif(p ->> 'organization_id', '')::uuid;
  v_league uuid;
  v_season uuid;
  s jsonb;
  c jsonb;
  d jsonb;
  r jsonb;
  v_sport uuid;
  v_comp uuid;
  base_slug text;
  i int := 0;
begin
  if uid is null then raise exception 'Sign in to create a league' using errcode = 'insufficient_privilege'; end if;
  if coalesce(trim(p ->> 'name'), '') = '' then raise exception 'League name is required'; end if;
  if jsonb_array_length(coalesce(p -> 'sports', '[]'::jsonb)) = 0 then raise exception 'Enable at least one sport'; end if;

  if org_id is null then
    base_slug := trim(both '-' from regexp_replace(lower(coalesce(nullif(p ->> 'organizer_name', ''), p ->> 'name')), '[^a-z0-9]+', '-', 'g'));
    insert into organizations (name, slug, kind, created_by)
    values (coalesce(nullif(p ->> 'organizer_name', ''), p ->> 'name'),
            base_slug || '-' || substr(md5(random()::text), 1, 6),
            coalesce(nullif(p ->> 'organization_kind', ''), 'organization'), uid)
    returning id into org_id;
    insert into organization_members (organization_id, user_id, role) values (org_id, uid, 'owner');
  elsif not (public.is_org_admin(org_id) or public.is_super_admin()) then
    raise exception 'You are not an administrator of this organization' using errcode = 'insufficient_privilege';
  end if;

  base_slug := trim(both '-' from regexp_replace(lower(coalesce(nullif(p ->> 'slug', ''), p ->> 'name')), '[^a-z0-9]+', '-', 'g'));
  if base_slug = '' then base_slug := 'league'; end if;
  while exists (select 1 from leagues where slug = base_slug || case when i = 0 then '' else '-' || i end) loop
    i := i + 1;
  end loop;

  insert into leagues (organization_id, name, slug, description, organizer_name, category_key, category_label,
                       business_model, sponsorship_enabled, logo_url, cover_url, primary_color, secondary_color,
                       location, visibility, status, settings, created_by, published_at)
  values (org_id, p ->> 'name', base_slug || case when i = 0 then '' else '-' || i end,
          coalesce(p ->> 'description', ''), coalesce(p ->> 'organizer_name', ''),
          nullif(p ->> 'category_key', ''), coalesce(nullif(p ->> 'category_label', ''), 'Custom'),
          coalesce(nullif(p ->> 'business_model', ''), 'free')::business_model,
          coalesce((p ->> 'sponsorship_enabled')::boolean, false),
          nullif(p ->> 'logo_url', ''), nullif(p ->> 'cover_url', ''),
          coalesce(nullif(p ->> 'primary_color', ''), '#0f172a'), coalesce(nullif(p ->> 'secondary_color', ''), '#c8a24a'),
          coalesce(p ->> 'location', ''), coalesce(nullif(p ->> 'visibility', ''), 'public')::visibility,
          case when coalesce((p ->> 'publish')::boolean, false) then 'published' else 'draft' end::league_status,
          coalesce(p -> 'settings', '{}'::jsonb), uid,
          case when coalesce((p ->> 'publish')::boolean, false) then now() end)
  returning id into v_league;

  insert into seasons (organization_id, league_id, name, starts_on, ends_on)
  values (org_id, v_league, coalesce(nullif(p ->> 'season_name', ''), extract(year from now())::text || ' Season'),
          nullif(p ->> 'starts_on', '')::date, nullif(p ->> 'ends_on', '')::date)
  returning id into v_season;

  insert into league_roles (organization_id, league_id, user_id, role, granted_by)
  values (org_id, v_league, uid, 'league_admin', uid);

  for r in select * from jsonb_array_elements(coalesce(p -> 'eligibility', '[]'::jsonb)) loop
    insert into eligibility_rules (organization_id, league_id, kind, label, config, requires_proof)
    values (org_id, v_league, r ->> 'kind', coalesce(nullif(r ->> 'label', ''), initcap(r ->> 'kind')),
            coalesce(r -> 'config', '{}'::jsonb), coalesce((r ->> 'requires_proof')::boolean, false));
  end loop;

  i := 0;
  for s in select * from jsonb_array_elements(p -> 'sports') loop
    i := i + 1;
    insert into sports (organization_id, league_id, sport_key, name, config, sort_order)
    values (org_id, v_league, s ->> 'sport_key', s ->> 'name', coalesce(s -> 'config', '{}'::jsonb), i)
    returning id into v_sport;

    for c in select * from jsonb_array_elements(coalesce(s -> 'competitions', '[]'::jsonb)) loop
      insert into competitions (organization_id, league_id, season_id, sport_id, name, entrant_type, format, rules,
                                rules_text, status, registration_deadline, starts_on, ends_on)
      values (org_id, v_league, v_season, v_sport, c ->> 'name',
              coalesce(nullif(c ->> 'entrant_type', ''), 'team')::entrant_type,
              coalesce(nullif(c ->> 'format', ''), 'round_robin')::competition_format,
              coalesce(c -> 'rules', '{}'::jsonb), coalesce(c ->> 'rules_text', ''), 'registration',
              nullif(c ->> 'registration_deadline', '')::timestamptz,
              nullif(c ->> 'starts_on', '')::date, nullif(c ->> 'ends_on', '')::date)
      returning id into v_comp;
      for d in select * from jsonb_array_elements(coalesce(c -> 'divisions', '[]'::jsonb)) loop
        insert into divisions (organization_id, league_id, competition_id, name, criteria)
        values (org_id, v_league, v_comp, d ->> 'name', coalesce(d -> 'criteria', '{}'::jsonb));
      end loop;
    end loop;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p -> 'venues', '[]'::jsonb)) loop
    with v as (
      insert into venues (organization_id, league_id, name, address)
      values (org_id, v_league, r ->> 'name', coalesce(r ->> 'address', '')) returning id
    )
    insert into courts (organization_id, league_id, venue_id, name)
    select org_id, v_league, v.id, coalesce(nullif(x, ''), 'Court 1')
    from v, jsonb_array_elements_text(coalesce(r -> 'courts', '["Court 1"]'::jsonb)) x;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p -> 'documents', '[]'::jsonb)) loop
    perform public.upsert_document(v_league, null, r ->> 'kind', r ->> 'title', r ->> 'body', coalesce((r ->> 'required')::boolean, true));
  end loop;

  perform public.write_audit(org_id, v_league, 'create', 'leagues', v_league, p - 'documents');
  return v_league;
end $$;

-- ---------------------------------------------------------------------------
-- Documents: versioned templates and signing
-- ---------------------------------------------------------------------------
create or replace function public.upsert_document(p_league uuid, p_template uuid, p_kind text, p_title text, p_body text, p_required boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  t record;
  org uuid;
  tid uuid := p_template;
  next_version int;
begin
  if not public.is_league_staff(p_league) then
    raise exception 'Only league staff can manage documents' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'Document text is required'; end if;
  select organization_id into org from leagues where id = p_league;
  if tid is null then
    insert into document_templates (organization_id, league_id, kind, title, required, current_version, created_by)
    values (org, p_league, coalesce(nullif(p_kind, ''), 'waiver')::document_kind, p_title, p_required, 1, auth.uid())
    returning id into tid;
    next_version := 1;
  else
    select * into t from document_templates where id = tid and league_id = p_league for update;
    if t is null then raise exception 'Document not found'; end if;
    -- unchanged body: only metadata update, no re-signing required
    if exists (select 1 from document_versions where template_id = tid and version = t.current_version and body = p_body) then
      update document_templates set title = p_title, required = p_required where id = tid;
      return tid;
    end if;
    next_version := t.current_version + 1;
    update document_templates set title = p_title, required = p_required, current_version = next_version where id = tid;
  end if;
  insert into document_versions (template_id, organization_id, league_id, version, body, content_hash, created_by)
  values (tid, org, p_league, next_version, p_body, encode(extensions.digest(p_body, 'sha256'), 'hex'), auth.uid());
  return tid;
end $$;

create or replace function public.sign_document(
  p_template uuid, p_player uuid, p_method text, p_signature text, p_signer_name text,
  p_consents jsonb, p_ip text default null, p_user_agent text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  t record;
  v record;
  pl record;
  sid uuid;
begin
  select * into pl from players where id = p_player;
  if pl is null or pl.user_id is distinct from auth.uid() then
    raise exception 'You can only sign documents for your own player profile' using errcode = 'insufficient_privilege';
  end if;
  select * into t from document_templates where id = p_template and league_id = pl.league_id and active;
  if t is null then raise exception 'Document not found'; end if;
  select * into v from document_versions where template_id = t.id and version = t.current_version;
  if p_method not in ('drawn', 'typed') then raise exception 'Invalid signature method'; end if;
  if coalesce(length(trim(p_signature)), 0) < 2 or length(p_signature) > 500000 then raise exception 'A signature is required'; end if;
  if p_method = 'drawn' and p_signature !~ '^data:image/png;base64,' then raise exception 'Invalid drawn signature'; end if;
  if coalesce(trim(p_signer_name), '') = '' then raise exception 'Signer name is required'; end if;
  if not (coalesce((p_consents ->> 'read')::boolean, false) and coalesce((p_consents ->> 'agree')::boolean, false)
          and coalesce((p_consents ->> 'privacy')::boolean, false) and coalesce((p_consents ->> 'electronic')::boolean, false)) then
    raise exception 'All acknowledgements must be accepted before signing';
  end if;

  insert into document_signatures (organization_id, league_id, template_id, version_id, player_id, signer_user_id,
    signer_name, signature_method, signature_data, consent_text, consents, content_hash, ip_address, user_agent)
  values (pl.organization_id, pl.league_id, t.id, v.id, pl.id, auth.uid(), trim(p_signer_name), p_method, p_signature,
    'I have read the complete document "' || t.title || '" (version ' || v.version || '), agree to its terms, consent to '
    || 'the processing of my personal data for league administration under the Data Privacy Act of 2012 (RA 10173), and '
    || 'adopt this electronic signature as my own under the Electronic Commerce Act (RA 8792).',
    p_consents, v.content_hash, nullif(p_ip, '')::inet, left(p_user_agent, 500))
  on conflict (version_id, player_id) do update
    set signature_method = excluded.signature_method, signature_data = excluded.signature_data,
        signer_name = excluded.signer_name, consents = excluded.consents, signed_at = now(), revoked_at = null,
        ip_address = excluded.ip_address, user_agent = excluded.user_agent
  returning id into sid;
  return sid;
end $$;

-- Waiver/eligibility status of a team roster, without exposing signatures.
create or replace function public.team_clearance(p_team uuid)
returns table (player_id uuid, player_name text, clearance jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_manage_team(p_team) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  return query
    select distinct on (p.id) p.id, p.display_name, public.player_clearance(p.id, e.competition_id)
    from entrants e
    join entrant_players ep on ep.entrant_id = e.id
    join players p on p.id = ep.player_id
    where e.team_id = p_team
    order by p.id;
end $$;

create or replace function public.my_player_clearance(p_player uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_own_player(p_player) or public.is_captain_of_player(p_player)
          or exists (select 1 from players where id = p_player and public.is_league_staff(league_id))) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  return public.player_clearance(p_player, null);
end $$;

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------
create or replace function public.accept_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  inv record;
  my_email citext;
begin
  select * into inv from invitations where token = p_token and accepted_at is null for update;
  if inv is null then raise exception 'Invitation not found or already used'; end if;
  select email into my_email from auth.users where id = auth.uid();
  if my_email is null or my_email <> inv.email then
    raise exception 'This invitation was sent to a different email address' using errcode = 'insufficient_privilege';
  end if;
  if inv.player_id is not null then
    if exists (select 1 from players where league_id = inv.league_id and user_id = auth.uid() and id <> inv.player_id) then
      raise exception 'You already have a player profile in this league; ask an administrator to merge them';
    end if;
    update players set user_id = auth.uid() where id = inv.player_id and (user_id is null or user_id = auth.uid());
  end if;
  insert into league_roles (organization_id, league_id, user_id, role, scope_team_id, granted_by)
  values (inv.organization_id, inv.league_id, auth.uid(), inv.role,
          case when inv.role = 'team_captain' then inv.team_id end, inv.invited_by)
  on conflict do nothing;
  if inv.role = 'team_captain' and inv.team_id is not null then
    update teams set captain_user_id = auth.uid() where id = inv.team_id and captain_user_id is null;
  end if;
  update invitations set accepted_at = now() where id = inv.id;
  perform public.write_audit(inv.organization_id, inv.league_id, 'accept', 'invitations', inv.id, jsonb_build_object('role', inv.role));
  return inv.league_id;
end $$;

-- ---------------------------------------------------------------------------
-- Tournament stages / fixtures
-- ---------------------------------------------------------------------------
-- Persist an engine-generated stage. p_fixtures is FixtureSpec[] from src/lib/engine.
create or replace function public.create_stage(
  p_competition uuid, p_name text, p_kind text, p_sequence int, p_config jsonb, p_division uuid, p_fixtures jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c record;
  v_stage uuid;
  f jsonb;
  dur int;
begin
  select * into c from competitions where id = p_competition;
  if c is null or not public.is_league_staff(c.league_id, c.sport_id) then
    raise exception 'Only tournament organizers can generate fixtures' using errcode = 'insufficient_privilege';
  end if;
  -- every referenced entrant must be an approved entrant of this competition
  if exists (
    select 1 from jsonb_array_elements(p_fixtures) x, lateral (values (x ->> 'entrant1'), (x ->> 'entrant2')) v(eid)
    where v.eid is not null and not exists (
      select 1 from entrants e where e.id = v.eid::uuid and e.competition_id = p_competition and e.status = 'approved')
  ) then
    raise exception 'Fixtures reference entrants that are not approved in this competition';
  end if;

  dur := coalesce(nullif(c.rules ->> 'matchMinutes', '')::int, 60);
  insert into stages (organization_id, league_id, competition_id, division_id, name, kind, sequence, config)
  values (c.organization_id, c.league_id, c.id, p_division, p_name, p_kind::stage_kind, p_sequence, coalesce(p_config, '{}'::jsonb))
  returning id into v_stage;

  perform set_config('app.result_write', 'on', true);
  for f in select * from jsonb_array_elements(p_fixtures) loop
    insert into matches (organization_id, league_id, competition_id, division_id, stage_id, sport_id, key, bracket,
                         group_label, round, match_number, label, entrant1_id, entrant2_id, if_necessary, status,
                         duration_minutes, court_id)
    values (c.organization_id, c.league_id, c.id, p_division, v_stage, c.sport_id, f ->> 'key', f ->> 'bracket',
            nullif(f ->> 'groupLabel', ''), (f ->> 'round')::int, (f ->> 'matchNumber')::int, coalesce(f ->> 'label', ''),
            nullif(f ->> 'entrant1', '')::uuid, nullif(f ->> 'entrant2', '')::uuid,
            coalesce((f ->> 'ifNecessary')::boolean, false),
            case when coalesce((f ->> 'isBye')::boolean, false) then 'bye' else 'scheduled' end::match_status,
            dur, null);
  end loop;
  -- wire progression by key
  update matches m set
    winner_to_match_id = w.id, winner_to_slot = (f.x -> 'winnerTo' ->> 'slot')::smallint,
    loser_to_match_id = l.id, loser_to_slot = (f.x -> 'loserTo' ->> 'slot')::smallint
  from jsonb_array_elements(p_fixtures) f(x)
  left join matches w on w.stage_id = v_stage and w.key = f.x -> 'winnerTo' ->> 'key'
  left join matches l on l.stage_id = v_stage and l.key = f.x -> 'loserTo' ->> 'key'
  where m.stage_id = v_stage and m.key = f.x ->> 'key';
  perform set_config('app.result_write', 'off', true);

  update competitions set status = 'scheduled' where id = c.id and status in ('draft', 'registration');
  perform public.write_audit(c.organization_id, c.league_id, 'generate', 'stages', v_stage,
    jsonb_build_object('name', p_name, 'kind', p_kind, 'fixtures', jsonb_array_length(p_fixtures)));
  return v_stage;
end $$;

-- Delete a stage that has no played matches (regenerate fixtures).
create or replace function public.delete_stage(p_stage uuid)
returns void language plpgsql security definer set search_path = public as $$
declare st record;
begin
  select * into st from stages where id = p_stage;
  if st is null or not public.is_league_staff(st.league_id) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from matches where stage_id = p_stage and status in ('in_progress', 'completed', 'finalized', 'forfeit'))
     or exists (select 1 from scoring_events e join matches m on m.id = e.match_id where m.stage_id = p_stage) then
    raise exception 'This stage already has played matches and cannot be regenerated';
  end if;
  delete from stages where id = p_stage;
  perform public.write_audit(st.organization_id, st.league_id, 'delete', 'stages', p_stage, jsonb_build_object('name', st.name));
end $$;

-- ---------------------------------------------------------------------------
-- Bracket progression
-- ---------------------------------------------------------------------------
-- Place an entrant into a slot. Fixtures in status 'bye' only ever receive one entrant:
-- they are never played, so the arrival is forwarded straight through their winner path.
create or replace function public.place_entrant(p_match uuid, p_slot smallint, p_entrant uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m public.matches;
begin
  select * into m from matches where id = p_match for update;
  if m is null then return; end if;
  if m.status = 'cancelled' then return; end if;
  if p_slot = 1 then update matches set entrant1_id = p_entrant where id = p_match;
  else update matches set entrant2_id = p_entrant where id = p_match; end if;
  if m.status = 'bye' then
    update matches set winner_entrant_id = p_entrant where id = p_match;
    if m.winner_to_match_id is not null then
      perform public.place_entrant(m.winner_to_match_id, m.winner_to_slot, p_entrant);
    end if;
  end if;
end $$;

-- Inverse of place_entrant (used by corrections). Refuses when the destination was already played.
create or replace function public.unplace_entrant(p_match uuid, p_slot smallint, p_entrant uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m public.matches;
begin
  select * into m from matches where id = p_match for update;
  if m is null then return; end if;
  if m.status in ('in_progress', 'completed', 'finalized', 'forfeit')
     or exists (select 1 from scoring_events where match_id = p_match and not voided) then
    raise exception 'Match "%" has already been played. Correct that match first.', coalesce(nullif(m.label, ''), m.key);
  end if;
  if (case when p_slot = 1 then m.entrant1_id else m.entrant2_id end) is distinct from p_entrant then
    return; -- nothing placed (e.g. already corrected)
  end if;
  if p_slot = 1 then update matches set entrant1_id = null where id = p_match;
  else update matches set entrant2_id = null where id = p_match; end if;
  if m.status = 'bye' then
    update matches set winner_entrant_id = null where id = p_match;
    if m.winner_to_match_id is not null then
      perform public.unplace_entrant(m.winner_to_match_id, m.winner_to_slot, p_entrant);
    end if;
  end if;
end $$;

create or replace function public.advance_match(p_match uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  m public.matches;
  loser uuid;
  dest record;
begin
  select * into m from matches where id = p_match;
  if m.winner_entrant_id is null then return; end if;
  loser := case when m.winner_entrant_id = m.entrant1_id then m.entrant2_id else m.entrant1_id end;

  if m.winner_to_match_id is not null then
    select * into dest from matches where id = m.winner_to_match_id;
    if dest.if_necessary and m.winner_entrant_id = m.entrant1_id then
      -- winners-bracket champion won the grand final: reset match not needed
      update matches set status = 'cancelled', notes = 'Not necessary: winners bracket champion won the grand final'
      where id = dest.id;
    else
      perform public.place_entrant(m.winner_to_match_id, m.winner_to_slot, m.winner_entrant_id);
    end if;
  end if;
  if m.loser_to_match_id is not null and loser is not null then
    select * into dest from matches where id = m.loser_to_match_id;
    if not (dest.if_necessary and m.winner_entrant_id = m.entrant1_id) then
      perform public.place_entrant(m.loser_to_match_id, m.loser_to_slot, loser);
    end if;
  end if;
end $$;

create or replace function public.retract_match(p_match uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  m public.matches;
  loser uuid;
  dest record;
begin
  select * into m from matches where id = p_match;
  if m.winner_entrant_id is null then return; end if;
  loser := case when m.winner_entrant_id = m.entrant1_id then m.entrant2_id else m.entrant1_id end;
  if m.winner_to_match_id is not null then
    select * into dest from matches where id = m.winner_to_match_id;
    if dest.if_necessary and dest.status = 'cancelled' then
      update matches set status = 'scheduled', notes = '' where id = dest.id;
    else
      perform public.unplace_entrant(m.winner_to_match_id, m.winner_to_slot, m.winner_entrant_id);
    end if;
  end if;
  if m.loser_to_match_id is not null and loser is not null then
    select * into dest from matches where id = m.loser_to_match_id;
    if not (dest.if_necessary and dest.status = 'scheduled' and dest.entrant1_id is null and dest.entrant2_id is null) then
      perform public.unplace_entrant(m.loser_to_match_id, m.loser_to_slot, loser);
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Live scorekeeping
-- ---------------------------------------------------------------------------
-- One scorekeeper at a time per match. Locks expire after 15 minutes of inactivity.
create or replace function public.claim_scoring_lock(p_match uuid, p_force boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m public.matches;
begin
  if not public.can_score_match(p_match) then
    raise exception 'You are not assigned to score this match' using errcode = 'insufficient_privilege';
  end if;
  select * into m from matches where id = p_match for update;
  if m.scoring_lock_user_id is not null and m.scoring_lock_user_id <> auth.uid()
     and m.scoring_lock_expires_at > now()
     and not (p_force and public.is_league_staff(m.league_id, m.sport_id)) then
    return jsonb_build_object('ok', false, 'holder', (select full_name from profiles where id = m.scoring_lock_user_id),
                              'expires_at', m.scoring_lock_expires_at);
  end if;
  update matches set scoring_lock_user_id = auth.uid(), scoring_lock_expires_at = now() + interval '15 minutes'
  where id = p_match;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.release_scoring_lock(p_match uuid)
returns void language sql security definer set search_path = public as $$
  update matches set scoring_lock_user_id = null, scoring_lock_expires_at = null
  where id = p_match and scoring_lock_user_id = auth.uid();
$$;

create or replace function public.assert_can_write_score(p_id uuid, p_reopening boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare m public.matches;
begin
  select * into m from matches where id = p_id;
  if p_reopening and m.status = 'completed' then m.status := 'in_progress'; end if;
  if not public.can_score_match(m.id) then
    raise exception 'You are not assigned to score this match' using errcode = 'insufficient_privilege';
  end if;
  if m.status in ('finalized', 'forfeit', 'cancelled', 'bye', 'postponed') then
    raise exception 'This match is % and can no longer be scored', m.status;
  end if;
  if m.entrant1_id is null or m.entrant2_id is null then
    raise exception 'Both participants must be known before scoring';
  end if;
  if m.scoring_lock_user_id is not null and m.scoring_lock_user_id <> auth.uid() and m.scoring_lock_expires_at > now() then
    raise exception 'Another scorekeeper is currently scoring this match' using errcode = 'lock_not_available';
  end if;
end $$;

-- Append a scoring event. p_expected_version guards against concurrent edits; p_live_state is the
-- scoreboard recomputed by the server from the event log (src/lib/sports) for realtime viewers.
create or replace function public.add_scoring_event(
  p_match uuid, p_expected_version int, p_side smallint, p_player uuid, p_type text, p_value numeric,
  p_period int, p_clock int, p_payload jsonb, p_live_state jsonb, p_status text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  m public.matches;
  ent uuid;
  clr jsonb;
  next_seq int;
  eid uuid;
  sub_in uuid;
begin
  select * into m from matches where id = p_match for update;
  if m is null then raise exception 'Match not found'; end if;
  perform public.assert_can_write_score(m.id);
  if m.version <> p_expected_version then
    raise exception 'The match was updated by someone else. Refresh to continue.' using errcode = 'serialization_failure';
  end if;
  if m.status = 'completed' and p_type not in ('note') then
    raise exception 'The match is awaiting confirmation. Reopen it to keep scoring.';
  end if;

  -- player-attributed events: the player must be on that side's roster and cleared to play
  foreach sub_in in array array[p_player, nullif(p_payload ->> 'inPlayerId', '')::uuid] loop
    if sub_in is not null then
      ent := case p_side when 1 then m.entrant1_id when 2 then m.entrant2_id end;
      if not exists (select 1 from entrant_players where entrant_id = ent and player_id = sub_in) then
        raise exception 'That player is not on this side''s roster';
      end if;
      clr := public.player_clearance(sub_in, m.competition_id);
      if not coalesce((clr ->> 'cleared')::boolean, false) then
        raise exception 'Player is not cleared to play (pending eligibility approval or unsigned required documents)'
          using errcode = 'check_violation';
      end if;
    end if;
  end loop;

  select coalesce(max(seq), 0) + 1 into next_seq from scoring_events where match_id = p_match;
  insert into scoring_events (organization_id, league_id, match_id, seq, side, player_id, type, value, period,
                              clock_seconds, payload, created_by)
  values (m.organization_id, m.league_id, p_match, next_seq, p_side, p_player, p_type, p_value, p_period, p_clock,
          coalesce(p_payload, '{}'::jsonb), auth.uid())
  returning id into eid;

  perform set_config('app.result_write', 'on', true);
  update matches set
    version = version + 1,
    live_state = coalesce(p_live_state, live_state),
    status = case when p_status in ('in_progress', 'completed') then p_status::match_status
                  when status = 'scheduled' then 'in_progress'::match_status else status end,
    scoring_lock_user_id = auth.uid(),
    scoring_lock_expires_at = now() + interval '15 minutes'
  where id = p_match;
  perform set_config('app.result_write', 'off', true);
  return jsonb_build_object('id', eid, 'seq', next_seq, 'version', m.version + 1);
end $$;

-- Undo / correction during play: events are voided, never deleted.
create or replace function public.void_scoring_event(p_match uuid, p_event uuid, p_expected_version int, p_reason text,
                                                     p_live_state jsonb, p_status text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m public.matches;
begin
  select * into m from matches where id = p_match for update;
  if m is null then raise exception 'Match not found'; end if;
  -- un-completing is allowed by voiding (e.g. undoing the final whistle)
  perform public.assert_can_write_score(m.id, true);
  if m.version <> p_expected_version then
    raise exception 'The match was updated by someone else. Refresh to continue.' using errcode = 'serialization_failure';
  end if;
  update scoring_events set voided = true, voided_by = auth.uid(), voided_at = now(), void_reason = coalesce(p_reason, 'undo')
  where id = p_event and match_id = p_match and not voided;
  if not found then raise exception 'Event not found or already voided'; end if;
  perform set_config('app.result_write', 'on', true);
  update matches set version = version + 1, live_state = coalesce(p_live_state, live_state),
    status = coalesce(nullif(p_status, '')::match_status, case when status = 'completed' then 'in_progress'::match_status else status end),
    scoring_lock_user_id = auth.uid(), scoring_lock_expires_at = now() + interval '15 minutes'
  where id = p_match;
  perform set_config('app.result_write', 'off', true);
  perform public.write_audit(m.organization_id, m.league_id, 'void', 'scoring_events', p_event, jsonb_build_object('reason', p_reason));
  return jsonb_build_object('version', m.version + 1);
end $$;

-- ---------------------------------------------------------------------------
-- Official results
-- ---------------------------------------------------------------------------
create or replace function public.write_match_stats(p_id uuid, p_player_stats jsonb, p_team_stats jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare x jsonb; m public.matches;
begin
  select * into m from matches where id = p_id;
  delete from player_match_stats where match_id = m.id;
  delete from team_match_stats where match_id = m.id;
  for x in select * from jsonb_array_elements(coalesce(p_player_stats, '[]'::jsonb)) loop
    -- stats are only stored for players actually rostered on that entrant
    if exists (select 1 from entrant_players ep where ep.player_id = (x ->> 'player_id')::uuid
               and ep.entrant_id = (x ->> 'entrant_id')::uuid
               and ep.entrant_id in (m.entrant1_id, m.entrant2_id)) then
      insert into player_match_stats (match_id, player_id, entrant_id, organization_id, league_id, competition_id, sport_id, stats)
      values (m.id, (x ->> 'player_id')::uuid, (x ->> 'entrant_id')::uuid, m.organization_id, m.league_id,
              m.competition_id, m.sport_id, coalesce(x -> 'stats', '{}'::jsonb));
    end if;
  end loop;
  if p_team_stats is not null and jsonb_array_length(p_team_stats) = 2 then
    insert into team_match_stats (match_id, entrant_id, organization_id, league_id, stats) values
      (m.id, m.entrant1_id, m.organization_id, m.league_id, p_team_stats -> 0),
      (m.id, m.entrant2_id, m.organization_id, m.league_id, p_team_stats -> 1);
  end if;
end $$;

create or replace function public.assert_result_valid(p_id uuid, p_score1 int, p_score2 int, p_winner_side int, p_is_draw boolean)
returns void language plpgsql security definer set search_path = public as $$
declare m public.matches;
begin
  select * into m from matches where id = p_id;
  if p_score1 is null or p_score2 is null or p_score1 < 0 or p_score2 < 0 then
    raise exception 'Scores must be non-negative numbers';
  end if;
  if p_is_draw then
    if p_score1 <> p_score2 then raise exception 'A draw needs equal scores'; end if;
    if m.bracket not in ('round_robin', 'group') or m.winner_to_match_id is not null or m.loser_to_match_id is not null then
      raise exception 'Knockout matches cannot end in a draw';
    end if;
  else
    if p_winner_side not in (1, 2) then raise exception 'A winner is required'; end if;
    if (p_winner_side = 1 and p_score1 <= p_score2) or (p_winner_side = 2 and p_score2 <= p_score1) then
      raise exception 'The winner must have the higher score';
    end if;
  end if;
end $$;

-- Confirm the official result. Transactional: result + stats + bracket progression commit together.
create or replace function public.finalize_match(
  p_match uuid, p_expected_version int, p_score1 int, p_score2 int, p_points1 int, p_points2 int,
  p_winner_side int, p_is_draw boolean, p_player_stats jsonb, p_team_stats jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m public.matches;
begin
  select * into m from matches where id = p_match for update;
  if m is null then raise exception 'Match not found'; end if;
  if not public.can_finalize_match(p_match) then
    raise exception 'Only the referee or a tournament organizer can confirm official results' using errcode = 'insufficient_privilege';
  end if;
  if m.status not in ('in_progress', 'completed') then
    raise exception 'Only a played match can be finalized (current status: %)', m.status;
  end if;
  if m.version <> p_expected_version then
    raise exception 'The match was updated by someone else. Refresh to continue.' using errcode = 'serialization_failure';
  end if;
  if m.entrant1_id is null or m.entrant2_id is null then raise exception 'Both participants must be known'; end if;
  perform public.assert_result_valid(m.id, p_score1, p_score2, p_winner_side, p_is_draw);

  perform set_config('app.result_write', 'on', true);
  update matches set
    status = 'finalized', score1 = p_score1, score2 = p_score2, points1 = p_points1, points2 = p_points2,
    is_draw = coalesce(p_is_draw, false),
    winner_entrant_id = case when p_is_draw then null when p_winner_side = 1 then entrant1_id else entrant2_id end,
    forfeit_entrant_id = null, finalized_by = auth.uid(), finalized_at = now(), version = version + 1,
    scoring_lock_user_id = null, scoring_lock_expires_at = null
  where id = p_match;
  select * into m from matches where id = p_match;
  perform public.write_match_stats(m.id, p_player_stats, p_team_stats);
  perform public.advance_match(p_match);
  perform set_config('app.result_write', 'off', true);
  perform public.refresh_competition_status(m.competition_id);
  return jsonb_build_object('ok', true, 'version', m.version);
end $$;

-- Forfeit: the forfeiting side loses with the sport's configured forfeit score.
create or replace function public.record_forfeit(p_match uuid, p_forfeit_side int, p_score1 int, p_score2 int,
                                                 p_points1 int, p_points2 int, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m public.matches;
begin
  select * into m from matches where id = p_match for update;
  if m is null or not public.is_league_staff(m.league_id, m.sport_id) then
    raise exception 'Only tournament organizers can record forfeits' using errcode = 'insufficient_privilege';
  end if;
  if m.status in ('finalized', 'forfeit', 'bye', 'cancelled') then
    raise exception 'Match is already %; use the correction workflow', m.status;
  end if;
  if m.entrant1_id is null or m.entrant2_id is null then raise exception 'Both participants must be known'; end if;
  if p_forfeit_side not in (1, 2) then raise exception 'Choose which side forfeited'; end if;
  perform set_config('app.result_write', 'on', true);
  update matches set status = 'forfeit', score1 = p_score1, score2 = p_score2, points1 = p_points1, points2 = p_points2,
    is_draw = false,
    forfeit_entrant_id = case when p_forfeit_side = 1 then entrant1_id else entrant2_id end,
    winner_entrant_id = case when p_forfeit_side = 1 then entrant2_id else entrant1_id end,
    finalized_by = auth.uid(), finalized_at = now(), notes = coalesce(p_reason, ''), version = version + 1
  where id = p_match;
  perform public.advance_match(p_match);
  perform set_config('app.result_write', 'off', true);
  perform public.refresh_competition_status(m.competition_id);
  return jsonb_build_object('ok', true);
end $$;

-- Official correction of a finalized result. Downstream bracket placements are rolled back
-- and re-applied; refused if a dependent match has already been played.
create or replace function public.correct_result(
  p_match uuid, p_score1 int, p_score2 int, p_points1 int, p_points2 int, p_winner_side int, p_is_draw boolean,
  p_reason text, p_player_stats jsonb default null, p_team_stats jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  m public.matches;
  before jsonb;
begin
  select * into m from matches where id = p_match for update;
  if m is null or not public.is_league_staff(m.league_id, m.sport_id) then
    raise exception 'Only tournament organizers can correct official results' using errcode = 'insufficient_privilege';
  end if;
  if m.status not in ('finalized', 'forfeit') then raise exception 'Only official results can be corrected'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required for an official correction'; end if;
  perform public.assert_result_valid(m.id, p_score1, p_score2, p_winner_side, p_is_draw);
  before := jsonb_build_object('score1', m.score1, 'score2', m.score2, 'points1', m.points1, 'points2', m.points2,
                               'winner', m.winner_entrant_id, 'status', m.status);

  perform set_config('app.result_write', 'on', true);
  perform public.retract_match(p_match);
  update matches set status = 'finalized', score1 = p_score1, score2 = p_score2, points1 = p_points1, points2 = p_points2,
    is_draw = coalesce(p_is_draw, false), forfeit_entrant_id = null,
    winner_entrant_id = case when p_is_draw then null when p_winner_side = 1 then entrant1_id else entrant2_id end,
    finalized_by = auth.uid(), finalized_at = now(), version = version + 1,
    notes = trim(notes || E'\nCorrection: ' || p_reason)
  where id = p_match;
  select * into m from matches where id = p_match;
  if p_player_stats is not null then perform public.write_match_stats(m.id, p_player_stats, p_team_stats); end if;
  perform public.advance_match(p_match);
  perform set_config('app.result_write', 'off', true);
  perform public.write_audit(m.organization_id, m.league_id, 'correct', 'matches', p_match,
    jsonb_build_object('reason', p_reason, 'before', before,
      'after', jsonb_build_object('score1', p_score1, 'score2', p_score2, 'points1', p_points1, 'points2', p_points2,
                                  'winner', m.winner_entrant_id)));
  return jsonb_build_object('ok', true);
end $$;

-- Reopen a finished-but-unconfirmed match (scorekeeper pressed "complete" too early).
create or replace function public.reopen_match(p_match uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m public.matches;
begin
  select * into m from matches where id = p_match for update;
  if m is null or not public.can_score_match(p_match) then
    raise exception 'Not allowed' using errcode = 'insufficient_privilege';
  end if;
  if m.status <> 'completed' then raise exception 'Only matches awaiting confirmation can be reopened'; end if;
  perform set_config('app.result_write', 'on', true);
  update matches set status = 'in_progress', version = version + 1 where id = p_match;
  perform set_config('app.result_write', 'off', true);
end $$;

create or replace function public.refresh_competition_status(p_comp uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update competitions c set status = case
    when not exists (select 1 from matches m where m.competition_id = c.id
                     and m.status in ('scheduled', 'in_progress', 'completed', 'postponed')) then 'completed'::competition_status
    else 'in_progress'::competition_status end
  where c.id = p_comp and c.status in ('scheduled', 'in_progress', 'completed')
    and exists (select 1 from matches m where m.competition_id = c.id);
end $$;

-- ---------------------------------------------------------------------------
-- Notifications on schedule changes
-- ---------------------------------------------------------------------------
create or replace function public.notify_match_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  title text;
  body text;
begin
  if tg_op = 'UPDATE' and (new.scheduled_at is not distinct from old.scheduled_at)
     and (new.court_id is not distinct from old.court_id)
     and not (new.status in ('postponed', 'cancelled') and new.status is distinct from old.status) then
    return new;
  end if;
  if new.entrant1_id is null and new.entrant2_id is null then return new; end if;
  title := case
    when new.status = 'postponed' then 'Match postponed'
    when new.status = 'cancelled' then 'Match cancelled'
    else 'Schedule update' end;
  body := coalesce((select name from entrants where id = new.entrant1_id), 'TBD') || ' vs '
       || coalesce((select name from entrants where id = new.entrant2_id), 'TBD')
       || coalesce(' — ' || to_char(new.scheduled_at at time zone coalesce((select timezone from leagues where id = new.league_id), 'Asia/Manila'), 'Dy Mon DD, HH12:MI AM'), '')
       || coalesce(' @ ' || (select c.name || ', ' || v.name from courts c join venues v on v.id = c.venue_id where c.id = new.court_id), '');
  insert into notifications (user_id, organization_id, league_id, kind, title, body, link)
  select distinct u.user_id, new.organization_id, new.league_id, 'schedule', title, body, '/matches/' || new.id
  from (
    select p.user_id from entrant_players ep join players p on p.id = ep.player_id
    where ep.entrant_id in (new.entrant1_id, new.entrant2_id) and p.user_id is not null
    union
    select t.captain_user_id from entrants e join teams t on t.id = e.team_id
    where e.id in (new.entrant1_id, new.entrant2_id) and t.captain_user_id is not null
    union
    select o.user_id from match_officials mo join officials o on o.id = mo.official_id
    where mo.match_id = new.id and o.user_id is not null
  ) u where u.user_id is not null;
  return new;
end $$;
create trigger matches_notify after update of scheduled_at, court_id, status on public.matches
  for each row execute function public.notify_match_change();

-- Notify league members when an announcement is published.
create or replace function public.notify_announcement()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.published_at is null or (tg_op = 'UPDATE' and old.published_at is not null) then return new; end if;
  insert into notifications (user_id, organization_id, league_id, kind, title, body, link)
  select distinct u, new.organization_id, new.league_id, 'announcement', new.title, left(new.body, 200),
         '/announcements#' || new.id
  from (
    select p.user_id u from players p
    where p.league_id = new.league_id and p.user_id is not null and (
      new.scope in ('league')
      or (new.scope = 'sport' and exists (select 1 from entrant_players ep join competitions c on c.id = ep.competition_id
            where ep.player_id = p.id and c.sport_id = new.sport_id))
      or (new.scope = 'competition' and exists (select 1 from entrant_players ep where ep.player_id = p.id and ep.competition_id = new.competition_id))
      or (new.scope = 'division' and exists (select 1 from entrant_players ep join entrants e on e.id = ep.entrant_id
            where ep.player_id = p.id and e.division_id = new.division_id))
      or (new.scope = 'team' and exists (select 1 from entrant_players ep join entrants e on e.id = ep.entrant_id
            where ep.player_id = p.id and e.team_id = new.team_id))
    )
    union
    select t.captain_user_id from teams t where t.league_id = new.league_id and t.captain_user_id is not null
      and (new.scope in ('league', 'captains') or (new.scope = 'team' and t.id = new.team_id))
    union
    select r.user_id from league_roles r where r.league_id = new.league_id and new.scope in ('league')
  ) x where u is not null and u <> coalesce(new.created_by, '00000000-0000-0000-0000-000000000000');
  return new;
end $$;
create trigger announcements_notify after insert or update of published_at on public.announcements
  for each row execute function public.notify_announcement();

-- Grants: RPCs are callable by signed-in users only (each checks its own permissions).
do $$
declare f text;
begin
  foreach f in array array[
    'create_league(jsonb)', 'upsert_document(uuid, uuid, text, text, text, boolean)',
    'sign_document(uuid, uuid, text, text, text, jsonb, text, text)', 'team_clearance(uuid)', 'my_player_clearance(uuid)',
    'accept_invitation(text)', 'create_stage(uuid, text, text, int, jsonb, uuid, jsonb)', 'delete_stage(uuid)',
    'claim_scoring_lock(uuid, boolean)', 'release_scoring_lock(uuid)',
    'add_scoring_event(uuid, int, smallint, uuid, text, numeric, int, int, jsonb, jsonb, text)',
    'void_scoring_event(uuid, uuid, int, text, jsonb, text)',
    'finalize_match(uuid, int, int, int, int, int, int, boolean, jsonb, jsonb)',
    'record_forfeit(uuid, int, int, int, int, int, text)',
    'correct_result(uuid, int, int, int, int, int, boolean, text, jsonb, jsonb)', 'reopen_match(uuid)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  -- internal helpers are not callable from the API at all
  foreach f in array array[
    'place_entrant(uuid, smallint, uuid)', 'unplace_entrant(uuid, smallint, uuid)', 'advance_match(uuid)',
    'retract_match(uuid)', 'assert_can_write_score(uuid, boolean)', 'write_match_stats(uuid, jsonb, jsonb)', 'assert_result_valid(uuid, int, int, int, boolean)',
    'refresh_competition_status(uuid)', 'player_clearance(uuid, uuid)']
  loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
