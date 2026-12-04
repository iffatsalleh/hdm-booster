-- Ebook covers made from page 1 of the PDF (rendered in the admin's browser, saved as a small JPEG).
-- Served by the Worker at GET /api/cover/:id; never part of the catalog payload.
alter table ebooks add column if not exists cover_jpeg text;            -- base64 JPEG, no data: prefix
alter table ebooks add column if not exists cover_updated_at timestamptz;
do $$ begin
  alter table ebooks add constraint ebooks_cover_jpeg_size check (cover_jpeg is null or length(cover_jpeg) <= 200000);
exception when duplicate_object then null; end $$;
