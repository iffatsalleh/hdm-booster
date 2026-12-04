-- Videos (YouTube, unlisted) shown inside the app. Access follows the item_key like ebooks and groups:
-- default 'sistem', which both packages include. The YouTube id is only sent to members who hold the item.
create table if not exists videos (
  id          uuid primary key default gen_random_uuid(),
  item_key    text not null default 'sistem' references items(key),
  title       text not null,
  description text,
  youtube     text not null,            -- YouTube link or 11-char id, as the admin pasted it
  duration    text,                     -- optional label, e.g. "6:30"
  sort        int not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

/** 11-char YouTube id from a link (watch?v=, youtu.be/, /embed/, /shorts/, /live/) or a bare id; null if none. */
create or replace function youtube_id(p text)
returns text language sql immutable as $$
  select coalesce(
    substring(btrim(coalesce(p, '')) from '(?:v=|youtu\.be/|/embed/|/shorts/|/live/)([A-Za-z0-9_-]{11})'),
    substring(btrim(coalesce(p, '')) from '^([A-Za-z0-9_-]{11})$'))
$$;

/** Active videos in order; youtube_id only where the member holds the item (else locked). */
create or replace function my_videos(p_uid text)
returns jsonb language sql stable as $$
  with ent as (select entitlements_for(p_uid) as e)
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', v.id, 'title', v.title, 'description', v.description, 'duration', v.duration, 'sort', v.sort,
           'item_key', v.item_key, 'locked', not (v.item_key = any(ent.e)),
           'youtube_id', case when v.item_key = any(ent.e) then youtube_id(v.youtube) end)
         order by v.sort, v.created_at), '[]'::jsonb)
  from videos v, ent
  where v.active and youtube_id(v.youtube) is not null
$$;
