-- When an ebook's Drive file changes, the old cover no longer matches and readers hold a stale copy:
-- drop the cover (the admin page regenerates it automatically) and bump file_updated_at (readers re-download).
create or replace function ebooks_file_changed() returns trigger language plpgsql as $$
begin
  if new.file_drive_id is distinct from old.file_drive_id then
    new.cover_jpeg := null;
    new.cover_updated_at := null;
    if new.file_updated_at is not distinct from old.file_updated_at then
      new.file_updated_at := now();
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists ebooks_file_changed on ebooks;
create trigger ebooks_file_changed before update on ebooks
  for each row execute function ebooks_file_changed();
