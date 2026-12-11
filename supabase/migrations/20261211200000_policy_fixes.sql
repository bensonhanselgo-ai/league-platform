-- Fix: profiles self-update policy recursed into profiles RLS. Protect is_super_admin with a trigger instead.
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

create or replace function public.guard_profile_flags()
returns trigger language plpgsql set search_path = public as $$
begin
  -- Only direct database access (no JWT) or the service role may change the flag.
  if new.is_super_admin is distinct from old.is_super_admin
     and auth.uid() is not null
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'is_super_admin cannot be changed' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard_flags on public.profiles;
create trigger profiles_guard_flags before update on public.profiles
  for each row execute function public.guard_profile_flags();

-- Fix: storage upload policy cast 'users' to uuid before checking the users/ branch.
create or replace function public.try_uuid(p text)
returns uuid language plpgsql immutable as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

drop policy if exists "public assets upload by members" on storage.objects;
create policy "public assets upload by members" on storage.objects for insert to authenticated with check (
  bucket_id = 'public-assets' and (
    ((storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = auth.uid()::text)
    or public.is_league_member(public.try_uuid((storage.foldername(name))[1]))
  )
);
drop policy if exists "public assets staff manage" on storage.objects;
create policy "public assets staff manage" on storage.objects for update to authenticated using (
  bucket_id = 'public-assets' and (owner = auth.uid() or public.is_league_staff(public.try_uuid((storage.foldername(name))[1])))
);
drop policy if exists "public assets staff delete" on storage.objects;
create policy "public assets staff delete" on storage.objects for delete to authenticated using (
  bucket_id = 'public-assets' and (owner = auth.uid() or public.is_league_staff(public.try_uuid((storage.foldername(name))[1])))
);

-- Fix: announcement notifications linked to a route without the league slug.
create or replace function public.notify_announcement_link()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'announcement' and new.link like '/announcements#%' and new.league_id is not null then
    select '/l/' || l.slug || new.link into new.link from leagues l where l.id = new.league_id;
  end if;
  return new;
end $$;
drop trigger if exists notifications_fix_link on public.notifications;
create trigger notifications_fix_link before insert on public.notifications
  for each row execute function public.notify_announcement_link();
update public.notifications n set link = '/l/' || l.slug || n.link
  from public.leagues l where l.id = n.league_id and n.kind = 'announcement' and n.link like '/announcements#%';
