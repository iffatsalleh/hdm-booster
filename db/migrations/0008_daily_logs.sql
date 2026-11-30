-- Daily tracker (Rekod harian): one row per participant per Malaysia date. Open to every registered profile,
-- whatever the package or challenge. Editable for today and the 7 days before (MYT), never the future.

create table if not exists daily_logs (
  user_id       text not null references profiles(id) on delete cascade,
  log_date      date not null,
  weight_kg     numeric(5,2),
  protein_g     int,
  kcal          int,
  water_l       numeric(4,2),
  eat_start     time,
  eat_end       time,
  exercise      boolean,
  exercise_type text,
  exercise_min  int,
  sleep_h       numeric(4,2),
  mood          smallint,
  note          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (user_id, log_date)
);

create index if not exists daily_logs_date_idx on daily_logs (log_date);

-- Number in [lo, hi] from a jsonb field, null when absent/empty; raises 'bad' when present but invalid.
create or replace function _dl_num(p jsonb, k text, lo numeric, hi numeric)
returns numeric language plpgsql immutable as $$
declare v jsonb := p -> k; n numeric;
begin
  if v is null or v = 'null'::jsonb or (jsonb_typeof(v) = 'string' and btrim(v #>> '{}') = '') then return null; end if;
  if jsonb_typeof(v) not in ('number', 'string') then raise exception 'bad'; end if;
  n := (v #>> '{}')::numeric;
  if n < lo or n > hi then raise exception 'bad'; end if;
  return n;
end;
$$;

create or replace function _dl_time(p jsonb, k text)
returns time language plpgsql immutable as $$
declare s text := p ->> k;
begin
  if s is null or btrim(s) = '' then return null; end if;
  if s !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'bad'; end if;
  return s::time;
end;
$$;

create or replace function _dl_text(p jsonb, k text, maxlen int)
returns text language plpgsql immutable as $$
declare s text := btrim(coalesce(p ->> k, ''));
begin
  if s = '' then return null; end if;
  if length(s) > maxlen then raise exception 'bad'; end if;
  return s;
end;
$$;

create or replace function daily_log_json(d daily_logs)
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'log_date', d.log_date, 'weight_kg', d.weight_kg, 'protein_g', d.protein_g, 'kcal', d.kcal, 'water_l', d.water_l,
    'eat_start', to_char(d.eat_start, 'HH24:MI'), 'eat_end', to_char(d.eat_end, 'HH24:MI'),
    'exercise', d.exercise, 'exercise_type', d.exercise_type, 'exercise_min', d.exercise_min,
    'sleep_h', d.sleep_h, 'mood', d.mood, 'note', d.note, 'updated_at', d.updated_at)
$$;

/** Save (insert or replace) one day. {ok:true, log} | {ok:false, reason: tiada_profil|tarikh_tidak_sah|data_tidak_sah|kosong} */
create or replace function save_daily_log(p_uid text, p_date date, p jsonb)
returns jsonb language plpgsql as $$
declare
  today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  r daily_logs;
begin
  if p_uid is null or p_uid = '' or not exists (select 1 from profiles where id = p_uid) then
    return jsonb_build_object('ok', false, 'reason', 'tiada_profil');
  end if;
  if p_date is null or p_date > today or p_date < today - 7 then
    return jsonb_build_object('ok', false, 'reason', 'tarikh_tidak_sah');
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    return jsonb_build_object('ok', false, 'reason', 'data_tidak_sah');
  end if;
  begin
    r.user_id := p_uid;
    r.log_date := p_date;
    r.weight_kg := _dl_num(p, 'weight_kg', 20, 400);
    r.protein_g := _dl_num(p, 'protein_g', 0, 1000)::int;
    r.kcal := _dl_num(p, 'kcal', 0, 10000)::int;
    r.water_l := _dl_num(p, 'water_l', 0, 15);
    r.eat_start := _dl_time(p, 'eat_start');
    r.eat_end := _dl_time(p, 'eat_end');
    if p ? 'exercise' and p -> 'exercise' <> 'null'::jsonb then
      if jsonb_typeof(p -> 'exercise') <> 'boolean' then raise exception 'bad'; end if;
      r.exercise := (p ->> 'exercise')::boolean;
    end if;
    r.exercise_type := _dl_text(p, 'exercise_type', 60);
    r.exercise_min := _dl_num(p, 'exercise_min', 0, 600)::int;
    r.sleep_h := _dl_num(p, 'sleep_h', 0, 24);
    r.mood := _dl_num(p, 'mood', 1, 5)::smallint;
    r.note := _dl_text(p, 'note', 500);
  exception when others then
    return jsonb_build_object('ok', false, 'reason', 'data_tidak_sah');
  end;
  if (r.eat_start is null) <> (r.eat_end is null) then
    return jsonb_build_object('ok', false, 'reason', 'data_tidak_sah');
  end if;
  if coalesce(r.exercise, false) = false then
    r.exercise_type := null;
    r.exercise_min := null;
  end if;
  if r.weight_kg is null and r.protein_g is null and r.kcal is null and r.water_l is null and r.eat_start is null
     and r.exercise is null and r.sleep_h is null and r.mood is null and r.note is null then
    return jsonb_build_object('ok', false, 'reason', 'kosong');
  end if;

  insert into daily_logs (user_id, log_date, weight_kg, protein_g, kcal, water_l, eat_start, eat_end, exercise,
                          exercise_type, exercise_min, sleep_h, mood, note, created_at, updated_at)
  values (r.user_id, r.log_date, r.weight_kg, r.protein_g, r.kcal, r.water_l, r.eat_start, r.eat_end, r.exercise,
          r.exercise_type, r.exercise_min, r.sleep_h, r.mood, r.note, now(), now())
  on conflict (user_id, log_date) do update set
    weight_kg = excluded.weight_kg, protein_g = excluded.protein_g, kcal = excluded.kcal, water_l = excluded.water_l,
    eat_start = excluded.eat_start, eat_end = excluded.eat_end, exercise = excluded.exercise,
    exercise_type = excluded.exercise_type, exercise_min = excluded.exercise_min, sleep_h = excluded.sleep_h,
    mood = excluded.mood, note = excluded.note, updated_at = now()
  returning * into r;
  return jsonb_build_object('ok', true, 'log', daily_log_json(r));
end;
$$;

/** The participant's logs, newest first (at most p_limit rows, 1..400). */
create or replace function daily_logs_for(p_uid text, p_limit int)
returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(daily_log_json(d) order by d.log_date desc), '[]'::jsonb)
  from (select * from daily_logs where user_id = p_uid order by log_date desc
        limit greatest(1, least(coalesce(p_limit, 120), 400))) d
$$;

-- Weight-loss ranking (all members): loss = start weight (onboarding) -> latest weight in daily_logs, ranked by % lost.
-- Only short names leave the database ("Ali B."); no weights, only the change. Implausible entries (a typo such as
-- 8 for 80 kg) are left out: more than 30% lost or a latest weight under half the start.
create or replace function short_name(p_full text)
returns text language sql immutable as $$
  select case
    when coalesce(btrim(p_full), '') = '' then 'Peserta'
    when split_part(regexp_replace(btrim(p_full), '\s+', ' ', 'g'), ' ', 2) = ''
      then initcap(split_part(regexp_replace(btrim(p_full), '\s+', ' ', 'g'), ' ', 1))
    else initcap(split_part(regexp_replace(btrim(p_full), '\s+', ' ', 'g'), ' ', 1)) || ' '
         || upper(left(split_part(regexp_replace(btrim(p_full), '\s+', ' ', 'g'), ' ', 2), 1)) || '.'
  end
$$;

/** {total, top:[{rank,name,lost_kg,lost_pct,me}], me:{rank,lost_kg,lost_pct}|null, reason?} */
create or replace function weight_ranking(p_uid text)
returns jsonb language sql stable as $$
  with latest as (
    select distinct on (d.user_id) d.user_id, d.weight_kg
    from daily_logs d where d.weight_kg is not null
    order by d.user_id, d.log_date desc
  ), scored as (
    select p.id, short_name(p.full_name) as name,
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
                                                         'lost_pct', lost_pct, 'me', id = p_uid) order by rk, name)
                     from (select * from ranked order by rk, name limit 10) t), '[]'::jsonb),
    'me', (select jsonb_build_object('rank', rk, 'lost_kg', lost_kg, 'lost_pct', lost_pct) from ranked where id = p_uid),
    'has_start', exists (select 1 from profiles where id = p_uid and start_weight_kg > 0),
    'has_weight', exists (select 1 from daily_logs where user_id = p_uid and weight_kg is not null)
  )
$$;
