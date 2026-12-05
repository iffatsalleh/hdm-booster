-- Admin "Pemenang": every member's weight change (onboarding start weight -> latest weight in Rekod), for the
-- prize categories (most kg lost, most % lost). Staff (superadmin, coach) are left out. Ranking is done in the
-- admin page; this only gathers the facts. Superadmin or coach only.
create or replace function admin_weight_board(p_actor text)
returns jsonb language sql stable as $$
  with latest as (
    select distinct on (d.user_id) d.user_id, d.weight_kg, d.log_date
    from daily_logs d where d.weight_kg is not null
    order by d.user_id, d.log_date desc
  ), stats as (
    select user_id, count(*) filter (where weight_kg is not null) as weigh_ins, min(log_date) as first_log
    from daily_logs group by user_id
  )
  select case when roles_for(p_actor) && array['superadmin', 'coach'] then coalesce(jsonb_agg(jsonb_build_object(
      'uid', p.id, 'full_name', p.full_name, 'email', p.email, 'phone', p.phone,
      'start_kg', p.start_weight_kg, 'latest_kg', l.weight_kg, 'latest_date', l.log_date,
      'first_log', s.first_log, 'weigh_ins', s.weigh_ins,
      'photos', (select count(*) from progress_photos ph where ph.user_id = p.id))
    order by p.full_name), '[]'::jsonb) end
  from profiles p
  join latest l on l.user_id = p.id
  left join stats s on s.user_id = p.id
  where p.start_weight_kg > 0
    and not (roles_for(p.id) && array['superadmin', 'coach'])
$$;
