-- Profile photos (avatars): one per member, a small square JPEG made on the phone (base64, no data: prefix).
-- Served by GET /api/avatar/:key where key is a random uuid that changes on every upload, so the image can be
-- cached for a long time and the URL cannot be guessed from the user id. Only members see the keys (in /api/me
-- for their own photo and in the ranking for the top 10).
create table if not exists avatars (
  key        uuid primary key default gen_random_uuid(),
  user_id    text not null unique references profiles(id) on delete cascade,
  jpeg       text not null,
  created_at timestamptz not null default now(),
  constraint avatars_size check (length(jpeg) between 100 and 120000)
);

alter table profiles add column if not exists avatar_key uuid;

/** {ok, key} | {ok:false, reason: tiada_profil|data_tidak_sah}. Replaces any earlier photo (new key). */
create or replace function save_avatar(p_uid text, p_b64 text)
returns jsonb language plpgsql as $$
declare v_key uuid;
begin
  if p_uid is null or not exists (select 1 from profiles where id = p_uid) then
    return jsonb_build_object('ok', false, 'reason', 'tiada_profil');
  end if;
  if p_b64 is null or length(p_b64) < 100 or length(p_b64) > 120000 or left(p_b64, 4) <> '/9j/'
     or p_b64 !~ '^[A-Za-z0-9+/]+={0,2}$' then
    return jsonb_build_object('ok', false, 'reason', 'data_tidak_sah');
  end if;
  delete from avatars where user_id = p_uid;
  insert into avatars (user_id, jpeg) values (p_uid, p_b64) returning key into v_key;
  update profiles set avatar_key = v_key where id = p_uid;
  return jsonb_build_object('ok', true, 'key', v_key);
end;
$$;

create or replace function delete_avatar(p_uid text)
returns jsonb language plpgsql as $$
begin
  delete from avatars where user_id = p_uid;
  update profiles set avatar_key = null where id = p_uid;
  return jsonb_build_object('ok', true);
end;
$$;

-- Ranking: same as 0008, plus each row's avatar key (null when the member has no photo).
create or replace function weight_ranking(p_uid text)
returns jsonb language sql stable as $$
  with latest as (
    select distinct on (d.user_id) d.user_id, d.weight_kg
    from daily_logs d where d.weight_kg is not null
    order by d.user_id, d.log_date desc
  ), scored as (
    select p.id, short_name(p.full_name) as name, p.avatar_key,
           round(p.start_weight_kg - l.weight_kg, 1) as lost_kg,
           round((p.start_weight_kg - l.weight_kg) / p.start_weight_kg * 100, 2) as lost_pct
    from profiles p join latest l on l.user_id = p.id
    where p.start_weight_kg > 0
      and l.weight_kg >= p.start_weight_kg * 0.5
      and (p.start_weight_kg - l.weight_kg) / p.start_weight_kg <= 0.30
  ), ranked as (
    select *, rank() over (order by lost_pct desc) as rk from scored
  )
  select jsonb_build_object(
    'total', (select count(*) from ranked),
    'top', coalesce((select jsonb_agg(jsonb_build_object('rank', rk, 'name', name, 'lost_kg', lost_kg,
                                                         'lost_pct', lost_pct, 'me', id = p_uid,
                                                         'avatar', avatar_key) order by rk, name)
                     from (select * from ranked order by rk, name limit 10) t), '[]'::jsonb),
    'me', (select jsonb_build_object('rank', rk, 'lost_kg', lost_kg, 'lost_pct', lost_pct) from ranked where id = p_uid),
    'has_start', exists (select 1 from profiles where id = p_uid and start_weight_kg > 0),
    'has_weight', exists (select 1 from daily_logs where user_id = p_uid and weight_kg is not null)
  )
$$;
