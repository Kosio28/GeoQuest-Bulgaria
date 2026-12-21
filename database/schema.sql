-- GeoQuest application schema for a fresh Supabase project.
-- Supabase Auth and its roles are provided by the platform.
-- Existing projects should apply only unapplied migrations in timestamp order.


-- 20261124181619_personal_score_history.sql
create table public.game_scores (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null,
  mode text not null check (mode in ('classic', 'no-move')),
  total_points integer not null check (total_points between 0 and 25000),
  duration_ms bigint not null check (duration_ms between 0 and 9007199254740991),
  completed_at timestamptz not null check (isfinite(completed_at)),
  primary key (user_id, id)
);

create index game_scores_history_idx
  on public.game_scores (user_id, completed_at desc, id desc);

alter table public.game_scores enable row level security;
revoke all on public.game_scores from public, anon, authenticated;
grant select, insert on public.game_scores to authenticated;

create policy game_scores_select_own on public.game_scores
  for select to authenticated using ((select auth.uid()) = user_id);

create policy game_scores_insert_own on public.game_scores
  for insert to authenticated with check ((select auth.uid()) = user_id);


-- 20261124183303_gameplay_settings.sql
-- Additive only: old scores retain NULL difficulty/time limit and their original values.
alter table public.game_scores
  add column if not exists difficulty text check (difficulty in ('relaxed','easy','normal','hard','expert')),
  add column if not exists time_limit_seconds integer check (time_limit_seconds in (15,30,60,120)),
  add column if not exists scoring_version text;

-- Derive time limits for NEW submissions, including the existing submit RPC.
-- No backfill: an old unknown difficulty must remain unknown.
create function public.set_game_time_limit() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.time_limit_seconds := case new.difficulty
    when 'easy' then 120 when 'normal' then 60
    when 'hard' then 30 when 'expert' then 15 else null end;
  return new;
end $$;
revoke all on function public.set_game_time_limit() from public, anon, authenticated;
create trigger game_scores_time_limit before insert on public.game_scores
for each row execute function public.set_game_time_limit();


-- 20261124184104_global_leaderboard.sql
-- Existing records use the current five-round curve, but have no authoritative proof.
alter table public.game_scores add column if not exists scoring_version text default 'distance-v1';
alter table public.game_scores add column verification text not null default 'unverified'
  check (verification in ('unverified','verified'));
alter table public.game_scores add column if not exists difficulty text check (difficulty in ('relaxed','easy','normal','hard','expert'));
alter table public.game_scores add column if not exists time_limit_seconds integer;
create index game_scores_best_idx on public.game_scores
  (scoring_version, verification, user_id, total_points desc, completed_at, id);
create index game_scores_mode_best_idx on public.game_scores
  (mode, scoring_version, user_id, total_points desc, completed_at, id);

-- Only public display information; never copy emails or arbitrary auth metadata.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text check (username ~ '^[A-Za-z0-9А-Яа-я_ -]{3,30}$'),
  avatar_url text check (length(avatar_url) <= 2048 and avatar_url ~ '^https://')
);
alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant insert(id,username), update(username) on public.profiles to authenticated;
create policy profiles_own_read on public.profiles for select to authenticated using ((select auth.uid())=id);
create policy profiles_own_insert on public.profiles for insert to authenticated with check ((select auth.uid())=id);
create policy profiles_own_update on public.profiles for update to authenticated using ((select auth.uid())=id) with check ((select auth.uid())=id);

-- Direct browser inserts could choose verification, dates and scoring versions.
-- Preserve owner history policies; writes now go through the narrow RPC below.
revoke insert on public.game_scores from authenticated;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create function public.submit_game_score(p_id uuid,p_mode text,p_points integer,p_duration bigint,p_difficulty text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid(); previous_best integer; inserted_count integer;
begin
  if owner_id is null or not exists(select 1 from auth.users where id=owner_id and not is_anonymous) then
    raise exception 'Sign in required' using errcode='42501';
  end if;
  if p_id is null or p_mode is null or p_mode not in ('classic','no-move') or p_points is null or p_points not between 0 and 25000
    or p_duration is null or p_duration not between 0 and 9007199254740991 then
    raise exception 'Invalid game' using errcode='22023';
  end if;
  if p_difficulty is not null and p_difficulty not in ('relaxed','easy','normal','hard','expert') then raise exception 'Invalid difficulty'; end if;
  -- Serialize submissions per player for consistent personal-best notifications.
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text,0));
  select max(total_points) into previous_best from public.game_scores where user_id=owner_id and (scoring_version='distance-v1' or scoring_version is null);
  insert into public.game_scores(user_id,id,mode,total_points,duration_ms,completed_at,scoring_version,verification,difficulty,time_limit_seconds)
    values(owner_id,p_id,p_mode,p_points,p_duration,clock_timestamp(),'distance-v1','unverified',p_difficulty,
      case p_difficulty when 'easy' then 120 when 'normal' then 60 when 'hard' then 30 when 'expert' then 15 else null end)
    on conflict(user_id,id) do nothing;
  get diagnostics inserted_count = row_count;
  return jsonb_build_object('personal_best',inserted_count=1 and (previous_best is null or p_points>previous_best));
end $$;
revoke all on function public.submit_game_score(uuid,text,integer,bigint,text) from public,anon;
grant execute on function public.submit_game_score(uuid,text,integer,bigint,text) to authenticated;

-- A deliberately bounded public projection; owner-only table RLS stays in place.
-- These functions need definer privileges to aggregate across players, not to expose records.
create function private.leaderboard_rows(p_mode text,p_verified boolean,p_difficulty text)
returns table(rank bigint,player_id uuid,username text,avatar_url text,score integer,mode text,difficulty text,achieved_at timestamptz,verification text)
language sql stable security definer set search_path='' as $$
  with best as (
    select distinct on(s.user_id) s.* from public.game_scores s
    join auth.users u on u.id=s.user_id and not u.is_anonymous
    where (s.scoring_version='distance-v1' or s.scoring_version is null)
      and (p_mode is null or s.mode=p_mode)
      and (p_difficulty is null or s.difficulty=p_difficulty)
      and (not p_verified or s.verification='verified')
    order by s.user_id,s.total_points desc,s.completed_at,s.id
  )
  select row_number() over(order by b.total_points desc,b.completed_at,b.id,b.user_id),
    b.user_id,p.username,p.avatar_url,b.total_points,b.mode,b.difficulty,b.completed_at,b.verification
  from best b left join public.profiles p on p.id=b.user_id
$$;
revoke all on function private.leaderboard_rows(text,boolean,text) from public,anon,authenticated;

create function public.get_leaderboard(p_mode text default null,p_verified boolean default false,p_offset integer default 0,p_difficulty text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if p_difficulty is not null and p_difficulty not in ('relaxed','easy','normal','hard','expert') then raise exception 'Invalid difficulty'; end if;
  if p_mode is not null and p_mode not in ('classic','no-move') then raise exception 'Invalid mode'; end if;
  if p_offset is null or p_offset<0 or p_offset>1000000 or p_verified is null then raise exception 'Invalid page'; end if;
  with ranked as materialized (select * from private.leaderboard_rows(p_mode,p_verified,p_difficulty)),
  page as (select * from ranked order by rank offset p_offset limit 20),
  podium as (select * from ranked order by rank limit 3)
  select jsonb_build_object(
    'rows',coalesce((select jsonb_agg(to_jsonb(p) order by p.rank) from page p),'[]'::jsonb),
    'podium',coalesce((select jsonb_agg(to_jsonb(p) order by p.rank) from podium p),'[]'::jsonb),
    'total',(select count(*) from ranked),
    'personal',(select to_jsonb(r) from ranked r where r.player_id=auth.uid()),
    'best',(select max(total_points) from public.game_scores where user_id=auth.uid() and (scoring_version='distance-v1' or scoring_version is null)),
    'completed_games',(select count(*) from public.game_scores where user_id=auth.uid())
  ) into result;
  return result;
end $$;
revoke all on function public.get_leaderboard(text,boolean,integer,text) from public;
grant execute on function public.get_leaderboard(text,boolean,integer,text) to anon,authenticated;


-- 20261124185830_verified_location_catalog.sql
-- Metadata only. Original images and thumbnail URLs are never stored here.
create table public.location_catalog (
  panorama_id text primary key check (panorama_id ~ '^[0-9]+$'),
  metadata jsonb not null,
  verification_status text not null default 'verified' check (verification_status in ('verified','unavailable','pending')),
  verified_at timestamptz not null,
  check (metadata->>'id' = panorama_id),
  check (metadata->>'cameraType' = 'spherical'),
  check (metadata->>'verification' = 'metadata'),
  check (jsonb_typeof(metadata->'coordinates') = 'array'),
  check (jsonb_array_length(metadata->'coordinates') = 2),
  check (metadata - array['id','coordinates','sequence','region','environment','verifiedAt','cameraType','verification'] = '{}'::jsonb)
);
alter table public.location_catalog enable row level security;
revoke all on public.location_catalog from anon, authenticated;
grant select on public.location_catalog to anon, authenticated;
create policy verified_catalog_read on public.location_catalog for select to anon, authenticated
  using (verification_status = 'verified');
-- Only trusted maintenance (postgres/service role) may publish verified metadata.


-- 20261213182500_location_catalog_admin.sql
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


-- 20261213183000_leaderboard_moderation.sql
-- Hide a player's public leaderboard entries without changing their private history.
create table geoquest_private.leaderboard_hidden (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table geoquest_private.leaderboard_hidden enable row level security;
revoke all on geoquest_private.leaderboard_hidden from public, anon, authenticated;

create or replace function private.leaderboard_rows(p_mode text,p_verified boolean,p_difficulty text)
returns table(rank bigint,player_id uuid,username text,avatar_url text,score integer,mode text,difficulty text,achieved_at timestamptz,verification text)
language sql stable security definer set search_path='' as $$
  with best as (
    select distinct on(s.user_id) s.* from public.game_scores s
    join auth.users u on u.id=s.user_id and not u.is_anonymous
    where (s.scoring_version='distance-v1' or s.scoring_version is null)
      and (p_mode is null or s.mode=p_mode)
      and (p_difficulty is null or s.difficulty=p_difficulty)
      and (not p_verified or s.verification='verified')
      and not exists (select 1 from geoquest_private.leaderboard_hidden h where h.user_id=s.user_id)
    order by s.user_id,s.total_points desc,s.completed_at,s.id
  )
  select row_number() over(order by b.total_points desc,b.completed_at,b.id,b.user_id),
    b.user_id,p.username,p.avatar_url,b.total_points,b.mode,b.difficulty,b.completed_at,b.verification
  from best b left join public.profiles p on p.id=b.user_id
$$;

create function public.admin_leaderboard(p_search text default '',p_hidden boolean default null,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not geoquest_private.is_catalog_admin() then
    raise exception 'Admin access required' using errcode='42501';
  end if;
  if p_offset is null or p_offset not between 0 and 1000000 or length(coalesce(p_search,'')) > 40 then
    raise exception 'Invalid filters' using errcode='22023';
  end if;
  with players as materialized (
    select s.user_id as player_id, p.username, max(s.total_points) as score,
      h.user_id is not null as hidden
    from public.game_scores s
    join auth.users u on u.id=s.user_id and not u.is_anonymous
    left join public.profiles p on p.id=s.user_id
    left join geoquest_private.leaderboard_hidden h on h.user_id=s.user_id
    where s.scoring_version='distance-v1' or s.scoring_version is null
    group by s.user_id,p.username,h.user_id
  ), matches as (
    select * from players where (p_hidden is null or hidden=p_hidden)
      and (starts_with(lower(coalesce(username,'')), lower(btrim(coalesce(p_search,''))))
        or starts_with(player_id::text,lower(btrim(coalesce(p_search,'')))))
  ), page as (
    select * from matches order by score desc,player_id offset p_offset limit 20
  )
  select jsonb_build_object(
    'rows',coalesce((select jsonb_agg(to_jsonb(page) order by score desc,player_id) from page),'[]'::jsonb),
    'matches',(select count(*) from matches),
    'visible',(select count(*) from players where not hidden),
    'hidden',(select count(*) from players where hidden)
  ) into result;
  return result;
end $$;
revoke all on function public.admin_leaderboard(text,boolean,integer) from public, anon, authenticated;
grant execute on function public.admin_leaderboard(text,boolean,integer) to authenticated;

create function public.admin_set_leaderboard_hidden(p_player uuid,p_hidden boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not geoquest_private.is_catalog_admin() then
    raise exception 'Admin access required' using errcode='42501';
  end if;
  if p_player is null or p_hidden is null or not exists (
    select 1 from public.game_scores s
    join auth.users u on u.id=s.user_id and not u.is_anonymous
    where s.user_id=p_player and (s.scoring_version='distance-v1' or s.scoring_version is null)
  ) then
    raise exception 'Invalid player' using errcode='22023';
  end if;
  if p_hidden then
    insert into geoquest_private.leaderboard_hidden values (p_player) on conflict do nothing;
  else
    delete from geoquest_private.leaderboard_hidden where user_id=p_player;
  end if;
end $$;
revoke all on function public.admin_set_leaderboard_hidden(uuid,boolean) from public, anon, authenticated;
grant execute on function public.admin_set_leaderboard_hidden(uuid,boolean) to authenticated;

-- A single statement creates or updates the current user's display name.
-- The existing column grants and owner-only RLS apply.
create function public.save_public_username(p_username text)
returns void language sql security invoker set search_path='' as $$
  insert into public.profiles(id,username) values (auth.uid(),btrim(p_username))
  on conflict (id) do update set username=excluded.username
$$;
revoke all on function public.save_public_username(text) from public, anon, authenticated;
grant execute on function public.save_public_username(text) to authenticated;

-- 20261214112733_google_location_catalog.sql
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
