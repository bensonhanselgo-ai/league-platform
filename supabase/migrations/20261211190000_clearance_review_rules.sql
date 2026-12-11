-- Only eligibility rules that require proof/review block participation. Other enabled rules
-- (open, age, gender, employee domain…) are registration criteria checked when entries are approved.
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
  where r.league_id = p.league_id and r.enabled and r.requires_proof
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
revoke execute on function public.player_clearance(uuid, uuid) from public, anon, authenticated;
