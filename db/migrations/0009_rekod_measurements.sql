-- Rekod: body measurements (cm) and height. All six are required until the participant has saved them once;
-- after that every one is optional. A height given here also updates profiles.height_cm (used by TDEE).

alter table daily_logs add column if not exists arm_cm    numeric(5,1);
alter table daily_logs add column if not exists waist_cm  numeric(5,1);
alter table daily_logs add column if not exists hip_cm    numeric(5,1);
alter table daily_logs add column if not exists chest_cm  numeric(5,1);
alter table daily_logs add column if not exists thigh_cm  numeric(5,1);
alter table daily_logs add column if not exists height_cm numeric(5,1);

create or replace function daily_log_json(d daily_logs)
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'log_date', d.log_date, 'weight_kg', d.weight_kg, 'protein_g', d.protein_g, 'kcal', d.kcal, 'water_l', d.water_l,
    'eat_start', to_char(d.eat_start, 'HH24:MI'), 'eat_end', to_char(d.eat_end, 'HH24:MI'),
    'exercise', d.exercise, 'exercise_type', d.exercise_type, 'exercise_min', d.exercise_min,
    'sleep_h', d.sleep_h, 'mood', d.mood, 'note', d.note,
    'arm_cm', d.arm_cm, 'waist_cm', d.waist_cm, 'hip_cm', d.hip_cm, 'chest_cm', d.chest_cm, 'thigh_cm', d.thigh_cm,
    'height_cm', d.height_cm, 'updated_at', d.updated_at)
$$;

/** True while the participant has never saved the full set of measurements. */
create or replace function needs_measurements(p_uid text)
returns boolean language sql stable as $$
  select not exists (select 1 from daily_logs where user_id = p_uid and arm_cm is not null and waist_cm is not null
                       and hip_cm is not null and chest_cm is not null and thigh_cm is not null and height_cm is not null)
$$;

/** {ok:true, log} | {ok:false, reason: tiada_profil|tarikh_tidak_sah|data_tidak_sah|kosong|ukuran_wajib} */
create or replace function save_daily_log(p_uid text, p_date date, p jsonb)
returns jsonb language plpgsql as $$
declare
  today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  r daily_logs;
  need boolean;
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
    r.arm_cm := _dl_num(p, 'arm_cm', 10, 80);
    r.waist_cm := _dl_num(p, 'waist_cm', 30, 250);
    r.hip_cm := _dl_num(p, 'hip_cm', 40, 250);
    r.chest_cm := _dl_num(p, 'chest_cm', 40, 250);
    r.thigh_cm := _dl_num(p, 'thigh_cm', 20, 120);
    r.height_cm := _dl_num(p, 'height_cm', 100, 250);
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
  need := needs_measurements(p_uid);
  if need and (r.arm_cm is null or r.waist_cm is null or r.hip_cm is null or r.chest_cm is null or r.thigh_cm is null
               or r.height_cm is null) then
    return jsonb_build_object('ok', false, 'reason', 'ukuran_wajib');
  end if;
  if r.weight_kg is null and r.protein_g is null and r.kcal is null and r.water_l is null and r.eat_start is null
     and r.exercise is null and r.sleep_h is null and r.mood is null and r.note is null and r.arm_cm is null
     and r.waist_cm is null and r.hip_cm is null and r.chest_cm is null and r.thigh_cm is null and r.height_cm is null then
    return jsonb_build_object('ok', false, 'reason', 'kosong');
  end if;

  insert into daily_logs (user_id, log_date, weight_kg, protein_g, kcal, water_l, eat_start, eat_end, exercise,
                          exercise_type, exercise_min, sleep_h, mood, note, arm_cm, waist_cm, hip_cm, chest_cm, thigh_cm,
                          height_cm, created_at, updated_at)
  values (r.user_id, r.log_date, r.weight_kg, r.protein_g, r.kcal, r.water_l, r.eat_start, r.eat_end, r.exercise,
          r.exercise_type, r.exercise_min, r.sleep_h, r.mood, r.note, r.arm_cm, r.waist_cm, r.hip_cm, r.chest_cm,
          r.thigh_cm, r.height_cm, now(), now())
  on conflict (user_id, log_date) do update set
    weight_kg = excluded.weight_kg, protein_g = excluded.protein_g, kcal = excluded.kcal, water_l = excluded.water_l,
    eat_start = excluded.eat_start, eat_end = excluded.eat_end, exercise = excluded.exercise,
    exercise_type = excluded.exercise_type, exercise_min = excluded.exercise_min, sleep_h = excluded.sleep_h,
    mood = excluded.mood, note = excluded.note, arm_cm = excluded.arm_cm, waist_cm = excluded.waist_cm,
    hip_cm = excluded.hip_cm, chest_cm = excluded.chest_cm, thigh_cm = excluded.thigh_cm,
    height_cm = excluded.height_cm, updated_at = now()
  returning * into r;

  if r.height_cm is not null then
    update profiles set height_cm = r.height_cm where id = p_uid;
  end if;
  return jsonb_build_object('ok', true, 'log', daily_log_json(r));
end;
$$;
