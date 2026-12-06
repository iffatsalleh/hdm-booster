-- Phone numbers from any country (Brunei, Singapore and others buy too). Same rule as src/lib/phone.ts:
-- Malaysia first (601x mobile; "01…"/"1…" get 60), SG / Brunei local numbers without a country code
-- (8 digits starting 3/6/8/9 -> 65, 7 digits -> 673), else any number with a country code (8-15 digits).
create or replace function normalize_phone(p text)
returns text language plpgsql immutable as $$
declare d text;
begin
  if p is null then return null; end if;
  d := regexp_replace(p, '\D', '', 'g');
  if d = '' then return null; end if;
  if d like '00%' then d := substr(d, 3); end if;
  if d like '60%' then
    return case when d ~ '^601\d{8,9}$' then d end;
  elsif d like '0%' then
    d := '60' || substr(d, 2);
    return case when d ~ '^601\d{8,9}$' then d end;
  elsif d like '1%' and ('60' || d) ~ '^601\d{8,9}$' then
    return '60' || d;
  elsif d ~ '^[3689]\d{7}$' then
    return '65' || d;
  elsif d ~ '^[2-8]\d{6}$' then
    return '673' || d;
  elsif d ~ '^[1-9]\d{7,14}$' then
    return d;
  end if;
  return null;
end;
$$;
