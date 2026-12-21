-- Editorial coordinates and workflow state only. The legacy catalog is left intact
-- for earlier clients. Google responses are never written to this table.
create table public.google_location_catalog (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80 and name = btrim(name)),
  longitude numeric(7,5) not null check (longitude between 22 and 29),
  latitude numeric(7,5) not null check (latitude between 41 and 45),
  environment text not null check (environment in ('urban','rural','unknown')),
  status text not null default 'draft' check (status in ('draft','verified','published')),
  admin_revision bigint not null default 1,
  unique (longitude, latitude)
);

alter table public.google_location_catalog enable row level security;
revoke all on public.google_location_catalog from public, anon, authenticated;
grant select (id, longitude, latitude, environment, status) on public.google_location_catalog to anon;
grant select, delete on public.google_location_catalog to authenticated;
grant insert (name, longitude, latitude, environment) on public.google_location_catalog to authenticated;
grant update (name, longitude, latitude, environment) on public.google_location_catalog to authenticated;

create policy google_catalog_published_read on public.google_location_catalog
  for select to anon, authenticated using (status = 'published');
create policy google_catalog_admin_read on public.google_location_catalog
  for select to authenticated using ((select geoquest_private.is_catalog_admin()));
create policy google_catalog_admin_insert on public.google_location_catalog
  for insert to authenticated with check ((select geoquest_private.is_catalog_admin()) and status = 'draft');
create policy google_catalog_admin_update on public.google_location_catalog
  for update to authenticated using ((select geoquest_private.is_catalog_admin()) and status = 'draft')
  with check ((select geoquest_private.is_catalog_admin()) and status = 'draft');
create policy google_catalog_admin_delete on public.google_location_catalog
  for delete to authenticated using ((select geoquest_private.is_catalog_admin()) and status = 'draft');

create trigger google_catalog_revision before update on public.google_location_catalog
  for each row execute function geoquest_private.bump_catalog_revision();

-- Verification records an authorized editor's review of the unchanged draft.
-- All transitions compare the revision seen by that editor.
create function geoquest_private.transition_google_location(p_id uuid, p_revision bigint, p_status text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not geoquest_private.is_catalog_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  update public.google_location_catalog
     set status = p_status
   where id = p_id and admin_revision = p_revision
     and ((status = 'draft' and p_status = 'verified')
       or (status = 'verified' and p_status = 'published')
       or (status in ('verified','published') and p_status = 'draft'));
  return found;
end;
$$;
revoke all on function geoquest_private.transition_google_location(uuid,bigint,text) from public, anon, authenticated;
grant execute on function geoquest_private.transition_google_location(uuid,bigint,text) to authenticated;

create function public.admin_transition_google_location(p_id uuid, p_revision bigint, p_status text)
returns boolean language sql security invoker set search_path = '' as $$
  select geoquest_private.transition_google_location(p_id, p_revision, p_status);
$$;
revoke all on function public.admin_transition_google_location(uuid,bigint,text) from public, anon, authenticated;
grant execute on function public.admin_transition_google_location(uuid,bigint,text) to authenticated;
