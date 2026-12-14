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
