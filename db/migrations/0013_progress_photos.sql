-- Progress photos: one per participant per day (the Rekod day), JPEG compressed on the phone (base64, no prefix).
-- Private: only the participant, a superadmin or a coach can read them (through the Worker).
create table if not exists progress_photos (
  user_id    text not null references profiles(id) on delete cascade,
  log_date   date not null,
  jpeg       text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, log_date),
  constraint progress_photos_size check (length(jpeg) between 100 and 600000)
);

/** {ok} | {ok:false, reason: tiada_profil|tarikh_tidak_sah|data_tidak_sah} — same date window as daily logs. */
create or replace function save_photo(p_uid text, p_date date, p_b64 text)
returns jsonb language plpgsql as $$
declare today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
  if p_uid is null or not exists (select 1 from profiles where id = p_uid) then
    return jsonb_build_object('ok', false, 'reason', 'tiada_profil');
  end if;
  if p_date is null or p_date > today or p_date < today - 7 then
    return jsonb_build_object('ok', false, 'reason', 'tarikh_tidak_sah');
  end if;
  if p_b64 is null or length(p_b64) < 100 or length(p_b64) > 600000 or left(p_b64, 4) <> '/9j/'
     or p_b64 !~ '^[A-Za-z0-9+/]+={0,2}$' then
    return jsonb_build_object('ok', false, 'reason', 'data_tidak_sah');
  end if;
  insert into progress_photos (user_id, log_date, jpeg) values (p_uid, p_date, p_b64)
  on conflict (user_id, log_date) do update set jpeg = excluded.jpeg, created_at = now();
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function delete_photo(p_uid text, p_date date)
returns jsonb language plpgsql as $$
declare today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
  if p_date is null or p_date > today or p_date < today - 7 then
    return jsonb_build_object('ok', false, 'reason', 'tarikh_tidak_sah');
  end if;
  delete from progress_photos where user_id = p_uid and log_date = p_date;
  return jsonb_build_object('ok', true);
end;
$$;

/** Dates that have a photo, oldest first. */
create or replace function photo_dates(p_uid text)
returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(log_date order by log_date), '[]'::jsonb) from progress_photos where user_id = p_uid
$$;

/** One photo {log_date, jpeg_b64} or null. Who may read: the owner, or a superadmin/coach. */
create or replace function read_photo(p_actor text, p_uid text, p_date date)
returns jsonb language sql stable as $$
  select jsonb_build_object('log_date', p.log_date, 'jpeg_b64', p.jpeg)
  from progress_photos p
  where p.user_id = p_uid and p.log_date = p_date
    and (p_actor = p_uid or roles_for(p_actor) && array['superadmin', 'coach'])
$$;
