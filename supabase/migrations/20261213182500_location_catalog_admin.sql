-- Only trusted database operators may manage role grants or verify provider metadata.
create schema if not exists geoquest_private;
revoke all on schema geoquest_private from public, anon, authenticated;
grant usage on schema geoquest_private to authenticated;

create table geoquest_private.catalog_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table geoquest_private.catalog_admins enable row level security;
revoke all on table geoquest_private.catalog_admins from public, anon, authenticated;

create function geoquest_private.is_catalog_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from geoquest_private.catalog_admins a
    join auth.users u on u.id = a.user_id
    where a.user_id = (select auth.uid()) and u.is_anonymous is false
  );
$$;
revoke all on function geoquest_private.is_catalog_admin() from public, anon, authenticated;
grant execute on function geoquest_private.is_catalog_admin() to authenticated;

-- The client may ask about its own current access only.
create function public.can_manage_location_catalog()
returns boolean language sql stable security invoker set search_path = ''
as $$ select geoquest_private.is_catalog_admin(); $$;
revoke all on function public.can_manage_location_catalog() from public, anon, authenticated;
grant execute on function public.can_manage_location_catalog() to authenticated;

alter table public.location_catalog
  alter column verified_at drop not null,
  add constraint verified_catalog_has_timestamp check (verification_status <> 'verified' or verified_at is not null),
  add column admin_revision bigint not null default 1;

-- All updates, including trusted imports, invalidate an editor's stale copy.
create function geoquest_private.bump_catalog_revision()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.admin_revision := old.admin_revision + 1;
  return new;
end;
$$;
revoke all on function geoquest_private.bump_catalog_revision() from public, anon, authenticated;
create trigger location_catalog_revision
  before update on public.location_catalog
  for each row execute function geoquest_private.bump_catalog_revision();

-- Only draft metadata can be written from a browser. Real provider checks and
-- publication remain in the existing trusted maintenance process.
create function geoquest_private.valid_catalog_draft(id text, metadata jsonb, status text, verified_at timestamptz)
returns boolean language sql immutable security invoker set search_path = ''
as $$
  select case
  when id ~ '^[0-9]{1,24}$'
    and status in ('pending','unavailable')
    and verified_at is null
    and jsonb_typeof(metadata) = 'object'
    and metadata ->> 'id' = id
    and metadata ->> 'cameraType' = 'spherical'
    and metadata ->> 'verification' = 'metadata'
    and metadata - array['id','coordinates','region','environment','cameraType','verification'] = '{}'::jsonb
    and metadata ->> 'region' in ('Northwest','North Central','Northeast','Southwest','South Central','Southeast')
    and metadata ->> 'environment' in ('urban','rural','unknown')
    and jsonb_typeof(metadata -> 'coordinates' -> 0) = 'number'
    and jsonb_typeof(metadata -> 'coordinates' -> 1) = 'number'
  then (metadata -> 'coordinates' ->> 0)::numeric between 22 and 29
     and (metadata -> 'coordinates' ->> 1)::numeric between 41 and 45
  else false end;
$$;
revoke all on function geoquest_private.valid_catalog_draft(text,jsonb,text,timestamptz) from public, anon, authenticated;
grant execute on function geoquest_private.valid_catalog_draft(text,jsonb,text,timestamptz) to authenticated;

-- Ordinary signed-in players still see only the original verified rows.
create policy catalog_admin_read on public.location_catalog for select to authenticated
  using ((select geoquest_private.is_catalog_admin()));
grant insert (panorama_id, metadata, verification_status, verified_at) on public.location_catalog to authenticated;
grant update (metadata, verification_status, verified_at) on public.location_catalog to authenticated;
grant delete on public.location_catalog to authenticated;
create policy catalog_admin_draft_insert on public.location_catalog for insert to authenticated
  with check ((select geoquest_private.is_catalog_admin())
    and geoquest_private.valid_catalog_draft(panorama_id,metadata,verification_status,verified_at));
create policy catalog_admin_draft_update on public.location_catalog for update to authenticated
  using ((select geoquest_private.is_catalog_admin()) and verification_status in ('pending','unavailable'))
  with check ((select geoquest_private.is_catalog_admin())
    and geoquest_private.valid_catalog_draft(panorama_id,metadata,verification_status,verified_at));
create policy catalog_admin_delete on public.location_catalog for delete to authenticated
  using ((select geoquest_private.is_catalog_admin()) and verification_status in ('pending','unavailable'));
