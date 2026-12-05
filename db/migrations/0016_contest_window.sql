-- Prize readings only count inside the contest window (app settings pemenang_mula / pemenang_tamat, default
-- 10/12/2026 - 15/03/2027): start = first weigh-in on/after the start, end = last weigh-in on/before the end.
-- The onboarding weight is not used, so nobody can inflate their start.
insert into app_settings (key, value, public) values
  ('pemenang_mula', to_jsonb('2026-12-10'::text), false),
  ('pemenang_tamat', to_jsonb('2027-03-15'::text), false)
on conflict (key) do nothing;

create or replace function contest_window()
returns table (d_from date, d_to date) language sql stable as $$
  select coalesce((select (value #>> '{}')::date from app_settings where key = 'pemenang_mula'), date '2026-12-10'),
         coalesce((select (value #>> '{}')::date from app_settings where key = 'pemenang_tamat'), date '2027-03-15')
$$;

create or replace function admin_weight_board(p_actor text)
returns jsonb language sql stable as $$
  with w as (select * from contest_window()),
  inwin as (
    select d.user_id, d.log_date, d.weight_kg
    from daily_logs d, w
    where d.weight_kg is not null and d.log_date between w.d_from and w.d_to
  ), firsts as (
    select distinct on (user_id) user_id, weight_kg, log_date from inwin order by user_id, log_date asc
  ), lasts as (
    select distinct on (user_id) user_id, weight_kg, log_date from inwin order by user_id, log_date desc
  ), stats as (
    select user_id, count(*) as weigh_ins from inwin group by user_id
  )
  select case when roles_for(p_actor) && array['superadmin', 'coach'] then coalesce(jsonb_agg(jsonb_build_object(
      'uid', p.id, 'full_name', p.full_name, 'email', p.email, 'phone', p.phone, 'sex', p.sex,
      'start_kg', f.weight_kg, 'start_date', f.log_date, 'latest_kg', l.weight_kg, 'latest_date', l.log_date,
      'first_log', f.log_date, 'weigh_ins', s.weigh_ins,
      'photos', (select count(*) from progress_photos ph where ph.user_id = p.id))
    order by p.full_name), '[]'::jsonb) end
  from profiles p
  join firsts f on f.user_id = p.id
  join lasts l on l.user_id = p.id
  join stats s on s.user_id = p.id
  where s.weigh_ins >= 2
    and not (roles_for(p.id) && array['superadmin', 'coach'])
$$;

/** The window, for the admin page. */
create or replace function admin_contest_window(p_actor text)
returns jsonb language sql stable as $$
  select case when roles_for(p_actor) && array['superadmin', 'coach']
    then (select jsonb_build_object('from', d_from, 'to', d_to) from contest_window()) end
$$;
