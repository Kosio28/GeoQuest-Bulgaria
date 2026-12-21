-- Preserve historical scores as nationwide; region is immutable through existing RLS.
alter table public.game_scores add column region text not null default 'all'
  check (region in ('all','sofia','plovdiv','varna','burgas','ruse','stara-zagora','pleven','sliven','dobrich','shumen','pernik','haskovo','yambol','pazardzhik','blagoevgrad','veliko-tarnovo','vratsa','gabrovo','vidin','kardzhali','kyustendil','montana','targovishte','lovech','silistra','razgrad','smolyan'));
alter table public.game_scores drop constraint game_scores_time_limit_seconds_check;
alter table public.game_scores add constraint game_scores_time_limit_seconds_check
  check (time_limit_seconds in (15,30,60,90,120));
alter table public.game_scores add constraint game_scores_city_settings_check
  check (region = 'all' or (difficulty is null and time_limit_seconds is not distinct from 90));
create index game_scores_region_best_idx on public.game_scores
  (region,user_id,total_points desc,completed_at,id);

create or replace function public.set_game_time_limit() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.time_limit_seconds := case when new.region <> 'all' or to_jsonb(new)->>'difficulty_ruleset' = 'geography-v1' then 90 else case new.difficulty
    when 'easy' then 120 when 'normal' then 60 when 'hard' then 30 when 'expert' then 15 else null end end;
  return new;
end $$;

create function public.submit_regional_game_score(p_id uuid,p_mode text,p_points integer,p_duration bigint,p_difficulty text default null,p_region text default 'all')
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
  if p_region is null or p_region not in ('all','sofia','plovdiv','varna','burgas','ruse','stara-zagora','pleven','sliven','dobrich','shumen','pernik','haskovo','yambol','pazardzhik','blagoevgrad','veliko-tarnovo','vratsa','gabrovo','vidin','kardzhali','kyustendil','montana','targovishte','lovech','silistra','razgrad','smolyan') or (p_region <> 'all' and p_difficulty is not null) then raise exception 'Invalid region'; end if;
  -- Serialize submissions per player for consistent personal-best notifications.
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text,0));
  select max(total_points) into previous_best from public.game_scores where user_id=owner_id and region=p_region and (scoring_version='distance-v1' or scoring_version is null);
  insert into public.game_scores(user_id,id,mode,total_points,duration_ms,completed_at,scoring_version,verification,difficulty,time_limit_seconds,region)
    values(owner_id,p_id,p_mode,p_points,p_duration,clock_timestamp(),'distance-v1','unverified',p_difficulty,
      case p_difficulty when 'easy' then 120 when 'normal' then 60 when 'hard' then 30 when 'expert' then 15 else null end,p_region)
    on conflict(user_id,id) do nothing;
  get diagnostics inserted_count = row_count;
  return jsonb_build_object('personal_best',inserted_count=1 and (previous_best is null or p_points>previous_best));
end $$;
revoke all on function public.submit_regional_game_score(uuid,text,integer,bigint,text,text) from public,anon;
grant execute on function public.submit_regional_game_score(uuid,text,integer,bigint,text,text) to authenticated;


create or replace function public.submit_game_score(p_id uuid,p_mode text,p_points integer,p_duration bigint,p_difficulty text default null)
returns jsonb language sql security definer set search_path='' as $$
  select public.submit_regional_game_score(p_id,p_mode,p_points,p_duration,p_difficulty,'all')
$$;

create function private.regional_leaderboard_rows(p_mode text,p_verified boolean,p_difficulty text,p_region text)
returns table(rank bigint,player_id uuid,username text,avatar_url text,score integer,mode text,difficulty text,achieved_at timestamptz,verification text)
language sql stable security definer set search_path='' as $$
  with best as (
    select distinct on(s.user_id) s.* from public.game_scores s
    join auth.users u on u.id=s.user_id and not u.is_anonymous
    where (s.scoring_version='distance-v1' or s.scoring_version is null)
      and s.region=p_region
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

revoke all on function private.regional_leaderboard_rows(text,boolean,text,text) from public,anon,authenticated;

create or replace function private.leaderboard_rows(p_mode text,p_verified boolean,p_difficulty text)
returns table(rank bigint,player_id uuid,username text,avatar_url text,score integer,mode text,difficulty text,achieved_at timestamptz,verification text)
language sql stable security definer set search_path='' as $$
  select * from private.regional_leaderboard_rows(p_mode,p_verified,p_difficulty,'all')
$$;

create function public.get_regional_leaderboard(p_mode text default null,p_verified boolean default false,p_offset integer default 0,p_difficulty text default null,p_region text default 'all')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if p_region is null or p_region not in ('all','sofia','plovdiv','varna','burgas','ruse','stara-zagora','pleven','sliven','dobrich','shumen','pernik','haskovo','yambol','pazardzhik','blagoevgrad','veliko-tarnovo','vratsa','gabrovo','vidin','kardzhali','kyustendil','montana','targovishte','lovech','silistra','razgrad','smolyan') then raise exception 'Invalid region'; end if;
  if p_difficulty is not null and p_difficulty not in ('relaxed','easy','normal','hard','expert') then raise exception 'Invalid difficulty'; end if;
  if p_mode is not null and p_mode not in ('classic','no-move') then raise exception 'Invalid mode'; end if;
  if p_offset is null or p_offset<0 or p_offset>1000000 or p_verified is null then raise exception 'Invalid page'; end if;
  with ranked as materialized (select * from private.regional_leaderboard_rows(p_mode,p_verified,p_difficulty,p_region)),
  page as (select * from ranked order by rank offset p_offset limit 20),
  podium as (select * from ranked order by rank limit 3)
  select jsonb_build_object(
    'rows',coalesce((select jsonb_agg(to_jsonb(p) order by p.rank) from page p),'[]'::jsonb),
    'podium',coalesce((select jsonb_agg(to_jsonb(p) order by p.rank) from podium p),'[]'::jsonb),
    'total',(select count(*) from ranked),
    'personal',(select to_jsonb(r) from ranked r where r.player_id=auth.uid()),
    'best',(select max(total_points) from public.game_scores where user_id=auth.uid() and region=p_region and (scoring_version='distance-v1' or scoring_version is null)),
    'completed_games',(select count(*) from public.game_scores where user_id=auth.uid() and region=p_region)
  ) into result;
  return result;
end $$;
revoke all on function public.get_regional_leaderboard(text,boolean,integer,text,text) from public;
grant execute on function public.get_regional_leaderboard(text,boolean,integer,text,text) to anon,authenticated;

create or replace function public.get_leaderboard(p_mode text default null,p_verified boolean default false,p_offset integer default 0,p_difficulty text default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select public.get_regional_leaderboard(p_mode,p_verified,p_offset,p_difficulty,'all')
$$;

-- Production may already have the geography-ruleset overload. Preserve its
-- existing implementation and filter the new regional scores from it.
do $$
declare definition text;
begin
  if to_regprocedure('private.leaderboard_rows(text,boolean,text,text)') is not null then
    definition := pg_get_functiondef('private.leaderboard_rows(text,boolean,text,text)'::regprocedure);
    execute replace(definition, 'and s.difficulty_ruleset is not distinct from p_difficulty_ruleset',
      'and s.region = ''all'' and s.difficulty_ruleset is not distinct from p_difficulty_ruleset');
  end if;
  if to_regprocedure('public.get_leaderboard(text,boolean,integer,text,text)') is not null then
    definition := pg_get_functiondef('public.get_leaderboard(text,boolean,integer,text,text)'::regprocedure);
    execute replace(definition, 'where user_id=auth.uid()', 'where user_id=auth.uid() and region=''all''');
  end if;
  if to_regprocedure('public.submit_game_score(uuid,text,integer,bigint,text,text)') is not null then
    definition := pg_get_functiondef('public.submit_game_score(uuid,text,integer,bigint,text,text)'::regprocedure);
    execute replace(definition, 'where user_id=owner_id and (', 'where user_id=owner_id and region=''all'' and (');
  end if;
end $$;
