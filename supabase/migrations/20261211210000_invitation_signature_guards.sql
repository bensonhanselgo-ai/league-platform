-- Invitations must not grant more than the inviter could grant directly:
-- only league admins may invite league_admin / tournament_organizer.
drop policy if exists invitations_staff on public.invitations;
create policy invitations_staff on public.invitations for all
  using (public.is_league_staff(league_id))
  with check (
    public.is_league_staff(league_id)
    and (role not in ('league_admin', 'tournament_organizer') or public.is_league_admin(league_id))
  );

-- Defence in depth: re-check the inviter's authority when the invitation is accepted.
create or replace function public.guard_invitation_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role in ('league_admin', 'tournament_organizer') and auth.uid() is not null
     and not public.is_league_admin(new.league_id) then
    raise exception 'Only league administrators can invite administrators or organizers' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists invitations_guard_role on public.invitations;
create trigger invitations_guard_role before insert or update of role on public.invitations
  for each row execute function public.guard_invitation_role();

-- Signed records are immutable evidence. Staff may revoke a signature, or move it to another
-- player in the same league (duplicate-player merge); nothing else can change.
create or replace function public.guard_signature_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if (new.organization_id, new.league_id, new.template_id, new.version_id, new.signer_user_id, new.signer_name,
      new.signature_method, new.signature_data, new.consent_text, new.consents, new.content_hash,
      new.ip_address, new.user_agent, new.signed_at)
     is distinct from
     (old.organization_id, old.league_id, old.template_id, old.version_id, old.signer_user_id, old.signer_name,
      old.signature_method, old.signature_data, old.consent_text, old.consents, old.content_hash,
      old.ip_address, old.user_agent, old.signed_at) then
    raise exception 'Signature records cannot be altered; revoke and re-sign instead' using errcode = '42501';
  end if;
  if new.player_id is distinct from old.player_id
     and not exists (select 1 from players p where p.id = new.player_id and p.league_id = old.league_id) then
    raise exception 'A signature can only move to a player in the same league' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists signatures_guard_update on public.document_signatures;
create trigger signatures_guard_update before update on public.document_signatures
  for each row execute function public.guard_signature_update();
