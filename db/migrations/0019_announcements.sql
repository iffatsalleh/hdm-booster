-- Announcements (Pengumuman) written by the admin and shown as cards on the members' Utama page.
-- audience: 'semua' = every member; otherwise a package id ('basic', 'complete'): only members whose package
-- tier is exactly that one (tier = complete when they hold every Complete item, else basic when they hold every
-- Basic item; the same rule the app uses for "Pakej anda").
create table if not exists announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (length(btrim(title)) between 1 and 120),
  body       text not null check (length(body) between 1 and 3000),
  audience   text not null default 'semua',
  active     boolean not null default true,
  show_until date,                          -- optional: hidden after this day (MYT)
  created_at timestamptz not null default now()
);

/** The member's package tier: 'complete' | 'basic' | null. */
create or replace function package_tier(p_uid text)
returns text language sql stable as $$
  with ent as (select entitlements_for(p_uid) as e),
  holds as (
    select k.id from packages k, ent
    where exists (select 1 from package_items pi where pi.package_id = k.id)
      and not exists (select 1 from package_items pi where pi.package_id = k.id and not (pi.item_key = any(ent.e)))
  )
  select case when exists (select 1 from holds where id = 'complete') then 'complete'
              when exists (select 1 from holds where id = 'basic') then 'basic' end
$$;

/** Active announcements for this member, newest first (at most 10). */
create or replace function my_announcements(p_uid text)
returns jsonb language sql stable as $$
  with t as (select package_tier(p_uid) as tier),
  today as (select (now() at time zone 'Asia/Kuala_Lumpur')::date as d)
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'body', a.body,
                                               'created_at', a.created_at) order by a.created_at desc), '[]'::jsonb)
  from (
    select a.* from announcements a, t, today
    where a.active
      and (a.show_until is null or a.show_until >= today.d)
      and (a.audience = 'semua' or a.audience = t.tier)
    order by a.created_at desc limit 10
  ) a
$$;
