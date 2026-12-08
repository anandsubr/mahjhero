/*
 * Record which site link a Mahj Night was started from.
 *
 * - events.source: the `src` tag from the mahjhero.com button the host came
 *   through (e.g. 'home_hero'). Null when unknown. Stored only if it matches
 *   ^[a-z0-9_]{1,40}$; anything else is dropped to null rather than raising,
 *   so a bad tag never blocks a host. Not returned by any public reader.
 * - create_mahj_night gains a trailing `source text default null`. The old
 *   14-argument overload is dropped (shipped clients call by name and keep
 *   working through the default).
 * - analytics.mahj_nights_by_source: published nights per source per week.
 *   Null source reads as 'direct'. Same private schema and grants as the
 *   other activation views.
 */
alter table public.events add column source text;

drop function public.create_mahj_night(
  text, date, time, int, text, text, int, text, boolean, text, text, int, public.mahj_money, text);

create function public.create_mahj_night(
  night_name       text,
  event_date       date,
  start_time       time,
  duration_minutes int,
  place_address    text,
  area_label       text,
  table_count      int,
  theme            text,
  beginners        boolean,
  host_note        text,
  night_timezone   text,
  sets             int default 1,
  money            public.mahj_money default 'none',
  money_text       text default '',
  source           text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller     uuid := auth.uid();
  title      text := nullif(trim(coalesce(night_name, '')), '');
  address    text := trim(coalesce(place_address, ''));
  area       text := trim(coalesce(area_label, ''));
  note_money text := trim(coalesce(money_text, ''));
  -- Read here, where no table column can shadow the parameter.
  clean_source text := case when source ~ '^[a-z0-9_]{1,40}$' then source end;
  new_club   uuid;
  new_venue  uuid;
  new_event  uuid;
  token      text;
begin
  if caller is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if length(address) = 0 then
    raise exception 'an address is required' using errcode = '23514';
  end if;
  if length(area) > 40 then
    raise exception 'area label too long' using errcode = '23514';
  end if;
  if theme is null or theme !~ '^[a-z0-9_-]{1,40}$' then
    raise exception 'unknown theme' using errcode = '22023';
  end if;
  if night_timezone is null
     or not exists (select 1 from pg_timezone_names where name = night_timezone) then
    raise exception 'unknown timezone' using errcode = '22023';
  end if;
  if sets is null or sets not between 0 and 20 then
    raise exception 'set count out of range' using errcode = '23514';
  end if;
  if length(note_money) > 60 then
    raise exception 'money note too long' using errcode = '23514';
  end if;

  new_club := public.create_club(coalesce(title, 'Mahj Night'), '', null);

  update public.clubs
     set kind = 'event', theme_id = theme, timezone = night_timezone
   where id = new_club;

  new_venue := public.create_venue(left(address, 120), address, null, null, null, new_club, false);

  new_event := public.create_event(
    target_club      => new_club,
    event_title      => title,
    target_venue     => new_venue,
    event_notes      => coalesce(host_note, ''),
    event_date       => event_date,
    start_time       => start_time,
    duration_minutes => duration_minutes,
    table_count      => table_count
  );

  update public.events
     set event_type = 'mahj_night', public_area = area,
         beginners_welcome = coalesce(beginners, false),
         host_sets = sets,
         money_norm = coalesce(money, 'none'),
         money_note = case when money = 'host_choice' then note_money else '' end,
         source = clean_source
   where id = new_event;

  select link_token into token from public.clubs where id = new_club;

  return jsonb_build_object('club_id', new_club, 'event_id', new_event, 'link_token', token);
end;
$$;
revoke execute on function public.create_mahj_night(
  text, date, time, int, text, text, int, text, boolean, text, text, int, public.mahj_money, text, text)
  from public, anon;
grant execute on function public.create_mahj_night(
  text, date, time, int, text, text, int, text, boolean, text, text, int, public.mahj_money, text, text)
  to authenticated;

create view analytics.mahj_nights_by_source as
select
  coalesce(e.source, 'direct')             as source,
  date_trunc('week', e.created_at)::date   as week,
  count(*)::int                            as published
from public.events e
where e.event_type = 'mahj_night' and e.status = 'published'
group by 1, 2
order by 2 desc, 1;

revoke all on analytics.mahj_nights_by_source from public, anon, authenticated;
