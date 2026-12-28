-- "Sejak mula" for members (Utama chart, Ranking, Sijil): start = first weigh-in in Rekod inside the contest window
-- (contest_window(), default from 10/12/2026), the same start the prize board uses. Members without a weigh-in in the
-- window keep the onboarding weight. profiles.start_weight_kg itself is not changed.

/** {kg, date}: date is null when kg is the onboarding weight. */
create or replace function program_start(p_uid text)
returns jsonb language sql stable as $$
  select coalesce(
    (select jsonb_build_object('kg', d.weight_kg, 'date', d.log_date)
     from daily_logs d, contest_window() w
     where d.user_id = p_uid and d.weight_kg is not null and d.log_date between w.d_from and w.d_to
     order by d.log_date limit 1),
    (select jsonb_build_object('kg', p.start_weight_kg, 'date', null) from profiles p where p.id = p_uid))
$$;

-- Ranking: same as 0018 except for the start weight.
create or replace function weight_ranking(p_uid text)
returns jsonb language sql stable as $$
  with latest as (
    select distinct on (d.user_id) d.user_id, d.weight_kg
    from daily_logs d where d.weight_kg is not null
    order by d.user_id, d.log_date desc
  ), firsts as (
    select distinct on (d.user_id) d.user_id, d.weight_kg
    from daily_logs d, contest_window() w
    where d.weight_kg is not null and d.log_date between w.d_from and w.d_to
    order by d.user_id, d.log_date
  ), base as (
    select p.id, p.full_name, p.avatar_key, coalesce(f.weight_kg, p.start_weight_kg) as start_kg, l.weight_kg as now_kg
    from profiles p join latest l on l.user_id = p.id left join firsts f on f.user_id = p.id
  ), scored as (
    select id, short_name(full_name) as name, avatar_key,
           round(start_kg - now_kg, 1) as lost_kg,
           round((start_kg - now_kg) / start_kg * 100, 2) as lost_pct
    from base
    where start_kg > 0
      and now_kg >= start_kg * 0.5
      and (start_kg - now_kg) / start_kg <= 0.30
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
    'has_start', exists (select 1 from profiles where id = p_uid and start_weight_kg > 0)
                 or exists (select 1 from firsts where user_id = p_uid),
    'has_weight', exists (select 1 from daily_logs where user_id = p_uid and weight_kg is not null)
  )
$$;
