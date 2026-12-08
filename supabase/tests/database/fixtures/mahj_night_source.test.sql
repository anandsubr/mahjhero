begin;
set local search_path to extensions, public;
select plan(7);

insert into auth.users (id, email, email_confirmed_at) values
  ('aaaaaaaa-0000-0000-0000-00000000e301', 'source-host@example.com', now());

-- Counts already in the view this week (leftover local data), captured
-- before the inserts so the assertion can compare the difference.
create temp table base_counts (source text, published bigint) on commit drop;
insert into base_counts
select source, published from analytics.mahj_nights_by_source
where week = date_trunc('week', now())::date;

create temp table night (tag text, club_id uuid, event_id uuid, link_token text) on commit drop;
grant all on night to authenticated, service_role;

set local role authenticated;
set local request.jwt.claims =
  '{"sub": "aaaaaaaa-0000-0000-0000-00000000e301", "role": "authenticated"}';

-- The shipped iOS 1.0.1 passes the existing 14 named args and no source.
insert into night
select 'none', (r->>'club_id')::uuid, (r->>'event_id')::uuid, r->>'link_token'
from public.create_mahj_night(
  night_name => 'No Source', event_date => current_date + 7, start_time => '19:00',
  duration_minutes => 180, place_address => '1 Elm St', area_label => '', table_count => 1,
  theme => 'jade', beginners => false, host_note => '', night_timezone => 'America/New_York',
  sets => 1, money => 'none', money_text => '') r;

insert into night
select 'hero', (r->>'club_id')::uuid, (r->>'event_id')::uuid, r->>'link_token'
from public.create_mahj_night(
  'Hero Night', current_date + 7, '19:00', 180, '1 Elm St', '', 1, 'jade', false,
  '', 'America/New_York', source => 'home_hero') r;

insert into night
select 'hero2', (r->>'club_id')::uuid, (r->>'event_id')::uuid, r->>'link_token'
from public.create_mahj_night(
  'Hero Night 2', current_date + 8, '19:00', 180, '1 Elm St', '', 1, 'jade', false,
  '', 'America/New_York', source => 'home_hero') r;

insert into night
select 'bad', (r->>'club_id')::uuid, (r->>'event_id')::uuid, r->>'link_token'
from public.create_mahj_night(
  'Bad Night', current_date + 9, '19:00', 180, '1 Elm St', '', 1, 'jade', false,
  '', 'America/New_York', source => 'Bad Src!') r;

insert into night
select 'long', (r->>'club_id')::uuid, (r->>'event_id')::uuid, r->>'link_token'
from public.create_mahj_night(
  'Long Night', current_date + 10, '19:00', 180, '1 Elm St', '', 1, 'jade', false,
  '', 'America/New_York', source => repeat('a', 41)) r;

reset role;

select is(
  (select source from public.events where id = (select event_id from night where tag = 'none')),
  null, 'create_without_source_still_works');
select is(
  (select source from public.events where id = (select event_id from night where tag = 'hero')),
  'home_hero', 'create_stores_source');
select is(
  (select source from public.events where id = (select event_id from night where tag = 'bad')),
  null, 'create_mahj_night rejects bad source (characters)');
select is(
  (select source from public.events where id = (select event_id from night where tag = 'long')),
  null, 'create_mahj_night rejects bad source (41 characters)');

select ok(
  not (public.event_page((select link_token from night where tag = 'hero')) ? 'source'),
  'source_not_in_public_readers: event_page');
select ok(
  not (public.event_page((select link_token from night where tag = 'hero'),
         null, 'aaaaaaaa-0000-0000-0000-00000000e301') ? 'source'),
  'source_not_in_public_readers: event_page as host');

select is(
  (select jsonb_build_object(
      'home_hero', coalesce((select sum(published) from analytics.mahj_nights_by_source
                              where week = date_trunc('week', now())::date and source = 'home_hero'), 0)
                   - coalesce((select sum(published) from base_counts where source = 'home_hero'), 0),
      'direct', coalesce((select sum(published) from analytics.mahj_nights_by_source
                           where week = date_trunc('week', now())::date and source = 'direct'), 0)
                - coalesce((select sum(published) from base_counts where source = 'direct'), 0))),
  '{"home_hero": 2, "direct": 3}'::jsonb,
  'by_source_view_counts_published');

select * from finish();
rollback;
