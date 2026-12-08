begin;
set local search_path to extensions, public;
select plan(40);

/*
 * Season and year recaps (batch 4c-2): the boundary math, the stats, the
 * hourly job and the members-only reader.
 *
 * The job is tested through create_season_recaps_at(at), which does all the
 * work against a given instant; create_season_recaps() only calls it with
 * now(). That keeps every assertion here at a fixed instant instead of
 * depending on today's date.
 *
 * Clubs:
 *   a1 Season Group  America/New_York  group  4 games in Fall 2026, plus one
 *                                             before, one cancelled and one
 *                                             just after the period
 *   a2 Quiet Hosts   UTC               group  1 game, no host, no rounds
 *   a3 No Games      America/New_York  group  only a summer game
 *   a4 Night Club    America/New_York  event  1 game in the period
 *   a5 Recaps Off    America/New_York  group  recaps off, 1 game
 *   a6 Far East      Pacific/Kiritimati (UTC+14)  1 game
 *   a7 Far West      Pacific/Pago_Pago  (UTC-11)  1 game
 *   a8 Bad Zone      a timezone the server doesn't know (validation trigger
 *                    disabled for the insert), 1 game: skipped, nobody else
 *                    affected
 */

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000c501', 'sr-bea@example.com', now()),
  ('00000000-0000-0000-0000-00000000c502', 'sr-kiki@example.com', now()),
  ('00000000-0000-0000-0000-00000000c503', 'sr-dot@example.com', now()),
  ('00000000-0000-0000-0000-00000000c504', 'sr-rem@example.com', now()),
  ('00000000-0000-0000-0000-00000000c505', 'sr-nell@example.com', now()),
  ('00000000-0000-0000-0000-00000000c506', 'sr-olive@example.com', now()),
  ('00000000-0000-0000-0000-00000000c507', 'sr-kit@example.com', now()),
  ('00000000-0000-0000-0000-00000000c508', 'sr-wren@example.com', now()),
  ('00000000-0000-0000-0000-00000000c509', 'sr-cora@example.com', now());
insert into public.profiles (id, display_name) values
  ('00000000-0000-0000-0000-00000000c501', 'Bea Host'),
  ('00000000-0000-0000-0000-00000000c502', 'Kiki Member'),
  ('00000000-0000-0000-0000-00000000c503', 'Dot Member'),
  ('00000000-0000-0000-0000-00000000c504', 'Rem Removed'),
  ('00000000-0000-0000-0000-00000000c505', 'Nell New'),
  ('00000000-0000-0000-0000-00000000c506', 'Olive Outsider'),
  ('00000000-0000-0000-0000-00000000c507', 'Kit East'),
  ('00000000-0000-0000-0000-00000000c508', 'Wren West'),
  ('00000000-0000-0000-0000-00000000c509', 'Cora Other')
on conflict (id) do update set display_name = excluded.display_name;

insert into public.clubs (id, name, slug, timezone, created_by, kind, recaps_enabled) values
  ('c5c5c5c5-0000-0000-0000-0000000000a1', 'Season Group', 'sr-season-group', 'America/New_York',
   '00000000-0000-0000-0000-00000000c501', 'group', true),
  ('c5c5c5c5-0000-0000-0000-0000000000a2', 'Quiet Hosts', 'sr-quiet-hosts', 'UTC',
   '00000000-0000-0000-0000-00000000c506', 'group', true),
  ('c5c5c5c5-0000-0000-0000-0000000000a3', 'No Games', 'sr-no-games', 'America/New_York',
   '00000000-0000-0000-0000-00000000c509', 'group', true),
  ('c5c5c5c5-0000-0000-0000-0000000000a4', 'Night Club', 'sr-night-club', 'America/New_York',
   '00000000-0000-0000-0000-00000000c509', 'event', true),
  ('c5c5c5c5-0000-0000-0000-0000000000a5', 'Recaps Off', 'sr-recaps-off', 'America/New_York',
   '00000000-0000-0000-0000-00000000c509', 'group', false),
  ('c5c5c5c5-0000-0000-0000-0000000000a6', 'Far East', 'sr-far-east', 'Pacific/Kiritimati',
   '00000000-0000-0000-0000-00000000c507', 'group', true),
  ('c5c5c5c5-0000-0000-0000-0000000000a7', 'Far West', 'sr-far-west', 'Pacific/Pago_Pago',
   '00000000-0000-0000-0000-00000000c508', 'group', true);

alter table public.clubs disable trigger clubs_validate_timezone;
insert into public.clubs (id, name, slug, timezone, created_by, kind, recaps_enabled) values
  ('c5c5c5c5-0000-0000-0000-0000000000a8', 'Bad Zone', 'sr-bad-zone', 'Mars/Olympus',
   '00000000-0000-0000-0000-00000000c509', 'group', true);
alter table public.clubs enable trigger clubs_validate_timezone;

insert into public.club_members (club_id, profile_id, role, status, joined_at) values
  ('c5c5c5c5-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c501', 'host',   'active',  '2025-06-01'),
  ('c5c5c5c5-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c502', 'member', 'active',  '2025-06-01'),
  ('c5c5c5c5-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c503', 'member', 'active',  '2025-06-01'),
  ('c5c5c5c5-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c504', 'member', 'removed', '2026-10-11'),
  ('c5c5c5c5-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c505', 'member', 'active',  '2026-10-10'),
  ('c5c5c5c5-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000c506', 'host',   'active',  '2025-06-01'),
  ('c5c5c5c5-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-00000000c509', 'host',   'active',  '2025-06-01'),
  ('c5c5c5c5-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-00000000c509', 'host',   'active',  '2025-06-01'),
  ('c5c5c5c5-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-00000000c509', 'host',   'active',  '2025-06-01'),
  ('c5c5c5c5-0000-0000-0000-0000000000a6', '00000000-0000-0000-0000-00000000c507', 'host',   'active',  '2025-06-01'),
  ('c5c5c5c5-0000-0000-0000-0000000000a7', '00000000-0000-0000-0000-00000000c508', 'host',   'active',  '2025-06-01'),
  ('c5c5c5c5-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-00000000c509', 'host',   'active',  '2025-06-01');

insert into public.venues (name, added_by_club_id, created_by)
select 'Venue ' || c.name, c.id, c.created_by
  from public.clubs c where c.id::text like 'c5c5c5c5-%';

-- A three-hour game ending at `ends` (local wall time in the club's zone).
create function pg_temp.game(ev uuid, club uuid, ends timestamp, host uuid default null,
                             st public.event_status default 'published')
returns void language plpgsql as $$
declare
  tz text;
  v uuid;
  creator uuid;
begin
  select c.timezone, c.created_by into tz, creator from public.clubs c where c.id = club;
  select id into v from public.venues where added_by_club_id = club;
  insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, status, host_id, created_by)
  values (ev, club, 'Game', v, (ends - interval '3 hours') at time zone tz, ends at time zone tz,
          st, host, creator);
end;
$$;

select pg_temp.game('9e000000-0000-0000-0000-0000000005a1', 'c5c5c5c5-0000-0000-0000-0000000000a1', '2026-10-05 22:00', '00000000-0000-0000-0000-00000000c501');
select pg_temp.game('9e000000-0000-0000-0000-0000000005a2', 'c5c5c5c5-0000-0000-0000-0000000000a1', '2026-11-02 22:00', '00000000-0000-0000-0000-00000000c502');
select pg_temp.game('9e000000-0000-0000-0000-0000000005a3', 'c5c5c5c5-0000-0000-0000-0000000000a1', '2026-11-20 22:00', '00000000-0000-0000-0000-00000000c503');
select pg_temp.game('9e000000-0000-0000-0000-0000000005a4', 'c5c5c5c5-0000-0000-0000-0000000000a1', '2026-12-10 22:00');
-- Outside the period or not a played game: before, cancelled, just after.
select pg_temp.game('9e000000-0000-0000-0000-0000000005b1', 'c5c5c5c5-0000-0000-0000-0000000000a1', '2026-09-20 22:00', '00000000-0000-0000-0000-00000000c502');
select pg_temp.game('9e000000-0000-0000-0000-0000000005b2', 'c5c5c5c5-0000-0000-0000-0000000000a1', '2026-11-10 22:00', '00000000-0000-0000-0000-00000000c502', 'cancelled');
select pg_temp.game('9e000000-0000-0000-0000-0000000005b3', 'c5c5c5c5-0000-0000-0000-0000000000a1', '2026-12-21 10:00', '00000000-0000-0000-0000-00000000c502');

select pg_temp.game('9e000000-0000-0000-0000-0000000005c1', 'c5c5c5c5-0000-0000-0000-0000000000a2', '2026-11-01 22:00');
select pg_temp.game('9e000000-0000-0000-0000-0000000005c2', 'c5c5c5c5-0000-0000-0000-0000000000a3', '2026-08-15 22:00');
select pg_temp.game('9e000000-0000-0000-0000-0000000005c3', 'c5c5c5c5-0000-0000-0000-0000000000a4', '2026-11-01 22:00');
select pg_temp.game('9e000000-0000-0000-0000-0000000005c4', 'c5c5c5c5-0000-0000-0000-0000000000a5', '2026-11-01 22:00');
select pg_temp.game('9e000000-0000-0000-0000-0000000005c5', 'c5c5c5c5-0000-0000-0000-0000000000a6', '2026-11-01 22:00');
select pg_temp.game('9e000000-0000-0000-0000-0000000005c6', 'c5c5c5c5-0000-0000-0000-0000000000a7', '2026-11-01 22:00');
insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, created_by)
select '9e000000-0000-0000-0000-0000000005c7', 'c5c5c5c5-0000-0000-0000-0000000000a8', 'Game', v.id,
       '2026-11-01 19:00 UTC', '2026-11-01 22:00 UTC', '00000000-0000-0000-0000-00000000c509'
  from public.venues v where v.added_by_club_id = 'c5c5c5c5-0000-0000-0000-0000000000a8';

-- Rounds: g1 won by Bea and Kiki, g2 by Kiki; the pre-season game by Dot.
insert into public.event_tables (id, event_id, club_id, label, position) values
  ('7a000000-0000-0000-0000-0000000005a1', '9e000000-0000-0000-0000-0000000005a1', 'c5c5c5c5-0000-0000-0000-0000000000a1', 'Table 1', 1),
  ('7a000000-0000-0000-0000-0000000005a2', '9e000000-0000-0000-0000-0000000005a2', 'c5c5c5c5-0000-0000-0000-0000000000a1', 'Table 1', 1),
  ('7a000000-0000-0000-0000-0000000005b1', '9e000000-0000-0000-0000-0000000005b1', 'c5c5c5c5-0000-0000-0000-0000000000a1', 'Table 1', 1);
insert into public.table_rounds (event_table_id, event_id, club_id, winner_profile_id, points, recorded_by) values
  ('7a000000-0000-0000-0000-0000000005a1', '9e000000-0000-0000-0000-0000000005a1', 'c5c5c5c5-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c501', 25, '00000000-0000-0000-0000-00000000c501'),
  ('7a000000-0000-0000-0000-0000000005a1', '9e000000-0000-0000-0000-0000000005a1', 'c5c5c5c5-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c502', 25, '00000000-0000-0000-0000-00000000c501'),
  ('7a000000-0000-0000-0000-0000000005a2', '9e000000-0000-0000-0000-0000000005a2', 'c5c5c5c5-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c502', 25, '00000000-0000-0000-0000-00000000c501'),
  ('7a000000-0000-0000-0000-0000000005b1', '9e000000-0000-0000-0000-0000000005b1', 'c5c5c5c5-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c503', 25, '00000000-0000-0000-0000-00000000c501');

-- Photos: three in g1's game thread (newer than every group photo, and never
-- in a season recap: only the game's players can read that thread), plus
-- group photos: five in the period, one before it, and a file.
insert into public.message_threads (id, club_id, event_id, created_by) values
  ('11110000-0000-0000-0000-0000000005a1', 'c5c5c5c5-0000-0000-0000-0000000000a1',
   '9e000000-0000-0000-0000-0000000005a1', '00000000-0000-0000-0000-00000000c501');
insert into public.messages (id, thread_id, author_id, body, created_at) values
  ('a1000000-0000-0000-0000-0000000005a1', '11110000-0000-0000-0000-0000000005a1',
   '00000000-0000-0000-0000-00000000c501', 'Pics', '2026-10-05 23:00 America/New_York');
insert into public.message_attachments (message_id, thread_id, storage_path, width, height, sort_order, created_at) values
  ('a1000000-0000-0000-0000-0000000005a1', '11110000-0000-0000-0000-0000000005a1', 'thread/a.jpg', 800, 600, 0, '2026-12-15 12:00 America/New_York'),
  ('a1000000-0000-0000-0000-0000000005a1', '11110000-0000-0000-0000-0000000005a1', 'thread/b.jpg', 800, 600, 1, '2026-12-15 12:01 America/New_York'),
  ('a1000000-0000-0000-0000-0000000005a1', '11110000-0000-0000-0000-0000000005a1', 'thread/c.jpg', 800, 600, 2, '2026-12-15 12:02 America/New_York');
insert into public.club_media (club_id, kind, storage_path, file_name, mime_type, size_bytes, uploaded_by, created_at) values
  ('c5c5c5c5-0000-0000-0000-0000000000a1', 'photo', 'club/nov.jpg', 'p.jpg', 'image/jpeg', 1, '00000000-0000-0000-0000-00000000c501', '2026-11-25 12:00 America/New_York'),
  ('c5c5c5c5-0000-0000-0000-0000000000a1', 'photo', 'club/dec.jpg', 'p.jpg', 'image/jpeg', 1, '00000000-0000-0000-0000-00000000c501', '2026-12-01 12:00 America/New_York'),
  ('c5c5c5c5-0000-0000-0000-0000000000a1', 'photo', 'club/oct1.jpg', 'p.jpg', 'image/jpeg', 1, '00000000-0000-0000-0000-00000000c501', '2026-10-10 12:00 America/New_York'),
  ('c5c5c5c5-0000-0000-0000-0000000000a1', 'photo', 'club/oct2.jpg', 'p.jpg', 'image/jpeg', 1, '00000000-0000-0000-0000-00000000c501', '2026-10-11 12:00 America/New_York'),
  ('c5c5c5c5-0000-0000-0000-0000000000a1', 'photo', 'club/oct3.jpg', 'p.jpg', 'image/jpeg', 1, '00000000-0000-0000-0000-00000000c501', '2026-10-12 12:00 America/New_York'),
  ('c5c5c5c5-0000-0000-0000-0000000000a1', 'photo', 'club/sep.jpg', 'p.jpg', 'image/jpeg', 1, '00000000-0000-0000-0000-00000000c501', '2026-09-01 12:00 America/New_York'),
  ('c5c5c5c5-0000-0000-0000-0000000000a1', 'file',  'club/doc.pdf', 'd.pdf', 'application/pdf', 1, '00000000-0000-0000-0000-00000000c501', '2026-12-02 12:00 America/New_York');

-- ---- Boundaries --------------------------------------------------------------

select results_eq(
  $$select kind, label, period_start, period_end
      from public.season_boundary_due('America/New_York', '2026-12-21 09:30 America/New_York')$$,
  $$values ('season'::text, 'Fall 2026'::text,
            '2026-09-22 09:00 America/New_York'::timestamptz,
            '2026-12-21 09:00 America/New_York'::timestamptz)$$,
  'boundary_due_dec21_is_fall_with_sep22_start');

select results_eq(
  $$select kind, label, period_start, period_end
      from public.season_boundary_due('America/New_York', '2027-04-02 08:00 America/New_York')$$,
  $$values ('year'::text, 'Your year of mahj'::text,
            '2026-04-01 09:00 America/New_York'::timestamptz,
            '2027-04-01 09:00 America/New_York'::timestamptz)$$,
  'boundary_due_apr1_is_year_with_12_month_period');

select results_eq(
  $$select label, period_start, period_end
      from public.season_boundary_due('America/New_York', '2027-03-21 10:00 America/New_York')
    union all
    select label, period_start, period_end
      from public.season_boundary_due('UTC', '2027-06-21 09:00 UTC')
    union all
    select label, period_start, period_end
      from public.season_boundary_due('UTC', '2027-09-23 12:00 UTC')$$,
  $$values ('Winter 2027'::text, '2026-12-21 09:00 America/New_York'::timestamptz, '2027-03-20 09:00 America/New_York'::timestamptz),
           ('Spring 2027'::text, '2027-03-20 09:00 UTC'::timestamptz, '2027-06-21 09:00 UTC'::timestamptz),
           ('Summer 2027'::text, '2027-06-21 09:00 UTC'::timestamptz, '2027-09-22 09:00 UTC'::timestamptz)$$,
  'boundary_labels_name_the_season_that_ended');

select is(
  (select count(*)::int from (
     select * from public.season_boundary_due('America/New_York', '2026-11-05 12:00 America/New_York')
     union all
     select * from public.season_boundary_due('America/New_York', '2026-12-21 08:59 America/New_York')
     union all
     select * from public.season_boundary_due('America/New_York', '2026-12-23 09:00 America/New_York')
     union all
     select * from public.season_boundary_due('America/New_York', '2027-01-01 00:30 America/New_York')) x),
  0, 'boundary_due_none_mid_season');

select is(
  (select count(*)::int
     from public.season_boundary_due('America/New_York', '2026-12-23 08:59:59 America/New_York')),
  1, 'boundary_due_until_just_before_two_days');

select results_eq(
  $$select 'east', (select count(*)::int from public.season_boundary_due('Pacific/Kiritimati', '2026-12-20 18:59 UTC')),
           (select period_start from public.season_boundary_due('Pacific/Kiritimati', '2026-12-20 19:00 UTC')),
           (select period_end   from public.season_boundary_due('Pacific/Kiritimati', '2026-12-20 19:00 UTC'))
    union all
    select 'west', (select count(*)::int from public.season_boundary_due('Pacific/Pago_Pago', '2026-12-21 19:59 UTC')),
           (select period_start from public.season_boundary_due('Pacific/Pago_Pago', '2026-12-21 20:00 UTC')),
           (select period_end   from public.season_boundary_due('Pacific/Pago_Pago', '2026-12-21 20:00 UTC'))$$,
  $$values ('east', 0, '2026-09-21 19:00 UTC'::timestamptz, '2026-12-20 19:00 UTC'::timestamptz),
           ('west', 0, '2026-09-22 20:00 UTC'::timestamptz, '2026-12-21 20:00 UTC'::timestamptz)$$,
  'boundary_in_far_east_and_far_west_zones');

-- ---- Stats --------------------------------------------------------------------

select is(
  (select s - 'photos'
     from public.season_recap_stats('c5c5c5c5-0000-0000-0000-0000000000a1',
            '2026-09-22 09:00 America/New_York', '2026-12-21 09:00 America/New_York') s),
  '{"games": 4, "winners": 2, "new_members": 1,
    "most_hosted": {"names": ["Bea", "Dot"], "count": 1}}'::jsonb,
  'stats_counts_games_winners_new_members');

-- Bea hosts the December game too: Bea 2, Kiki 1, Dot 1.
update public.events set host_id = '00000000-0000-0000-0000-00000000c501'
 where id = '9e000000-0000-0000-0000-0000000005a4';
select is(
  (select s->'most_hosted'
     from public.season_recap_stats('c5c5c5c5-0000-0000-0000-0000000000a1',
            '2026-09-22 09:00 America/New_York', '2026-12-21 09:00 America/New_York') s),
  '{"names": ["Bea"], "count": 2}'::jsonb,
  'most_hosted_single_top_host');
-- And Kiki the November game Dot had: Bea 2, Kiki 2.
update public.events set host_id = '00000000-0000-0000-0000-00000000c502'
 where id = '9e000000-0000-0000-0000-0000000005a3';
select is(
  (select s->'most_hosted'
     from public.season_recap_stats('c5c5c5c5-0000-0000-0000-0000000000a1',
            '2026-09-22 09:00 America/New_York', '2026-12-21 09:00 America/New_York') s),
  '{"names": ["Bea", "Kiki"], "count": 2}'::jsonb,
  'most_hosted_tie_two_names');

-- Bea's October game becomes invite-only: Bea's name is no longer counted.
update public.events set game_mode = 'invite_only'
 where id = '9e000000-0000-0000-0000-0000000005a1';
select is(
  (select s->'most_hosted'
     from public.season_recap_stats('c5c5c5c5-0000-0000-0000-0000000000a1',
            '2026-09-22 09:00 America/New_York', '2026-12-21 09:00 America/New_York') s),
  '{"names": ["Kiki"], "count": 2}'::jsonb,
  'most_hosted_ignores_invite_only_games');
update public.events set game_mode = 'open_play'
 where id = '9e000000-0000-0000-0000-0000000005a1';

select is(
  public.season_recap_stats('c5c5c5c5-0000-0000-0000-0000000000a2',
    '2026-09-22 09:00 UTC', '2026-12-21 09:00 UTC'),
  '{"games": 1, "winners": 0, "new_members": 0, "most_hosted": null, "photos": []}'::jsonb,
  'stats_omit_empty_lines');

select is(
  (select s->'photos'
     from public.season_recap_stats('c5c5c5c5-0000-0000-0000-0000000000a1',
            '2026-09-22 09:00 America/New_York', '2026-12-21 09:00 America/New_York') s),
  '[{"bucket": "club-media", "path": "club/dec.jpg"},
    {"bucket": "club-media", "path": "club/nov.jpg"},
    {"bucket": "club-media", "path": "club/oct3.jpg"},
    {"bucket": "club-media", "path": "club/oct2.jpg"}]'::jsonb,
  'photos_at_most_four_newest');

-- ---- The job --------------------------------------------------------------------

-- Two days and an hour after every zone's Dec 21 9am: nothing is back-filled.
select is(public.create_season_recaps_at('2026-12-23 21:00 UTC'), 0, 'old_boundary_not_backfilled');
select is((select count(*)::int from public.season_recaps where club_id::text like 'c5c5c5c5-%'), 0,
  'old_boundary_left_no_snapshot');

-- Every hour at :07, as the cron job runs, across the whole window.
create temp table runs (at timestamptz, made int) on commit drop;
insert into runs
select t, public.create_season_recaps_at(t)
  from generate_series('2026-12-20 00:07 UTC'::timestamptz,
                       '2026-12-24 00:07 UTC'::timestamptz, interval '1 hour') t;

select results_eq(
  $$select club_id, kind, label, period_start, period_end
      from public.season_recaps where club_id::text like 'c5c5c5c5-%' order by club_id$$,
  $$values
    ('c5c5c5c5-0000-0000-0000-0000000000a1'::uuid, 'season'::text, 'Fall 2026'::text,
     '2026-09-22 09:00 America/New_York'::timestamptz, '2026-12-21 09:00 America/New_York'::timestamptz),
    ('c5c5c5c5-0000-0000-0000-0000000000a2'::uuid, 'season', 'Fall 2026',
     '2026-09-22 09:00 UTC'::timestamptz, '2026-12-21 09:00 UTC'::timestamptz),
    ('c5c5c5c5-0000-0000-0000-0000000000a6'::uuid, 'season', 'Fall 2026',
     '2026-09-22 09:00 Pacific/Kiritimati'::timestamptz, '2026-12-21 09:00 Pacific/Kiritimati'::timestamptz),
    ('c5c5c5c5-0000-0000-0000-0000000000a7'::uuid, 'season', 'Fall 2026',
     '2026-09-22 09:00 Pacific/Pago_Pago'::timestamptz, '2026-12-21 09:00 Pacific/Pago_Pago'::timestamptz)$$,
  'one_recap_per_boundary');

select results_eq(
  $$select at, made from runs where made > 0 order by at$$,
  $$values ('2026-12-20 19:07 UTC'::timestamptz, 1),
           ('2026-12-21 09:07 UTC'::timestamptz, 1),
           ('2026-12-21 14:07 UTC'::timestamptz, 1),
           ('2026-12-21 20:07 UTC'::timestamptz, 1)$$,
  'each_zone_gets_its_recap_at_its_own_9am');

select is(
  (select count(*)::int from public.season_recaps where club_id = 'c5c5c5c5-0000-0000-0000-0000000000a8')
  + (select count(*)::int from public.notification_outbox
      where kind = 'season_recap' and club_id = 'c5c5c5c5-0000-0000-0000-0000000000a8'),
  0, 'unknown_timezone_club_skipped_others_unaffected');

select is(
  (select stats from public.season_recaps where club_id = 'c5c5c5c5-0000-0000-0000-0000000000a1'),
  public.season_recap_stats('c5c5c5c5-0000-0000-0000-0000000000a1',
    '2026-09-22 09:00 America/New_York', '2026-12-21 09:00 America/New_York'),
  'snapshot_holds_the_stats');

select is(
  (select count(*)::int from public.season_recaps where club_id = 'c5c5c5c5-0000-0000-0000-0000000000a3')
  + (select count(*)::int from public.notification_outbox
      where kind = 'season_recap' and club_id = 'c5c5c5c5-0000-0000-0000-0000000000a3'),
  0, 'group_without_games_gets_nothing');

select is(
  (select count(*)::int from public.season_recaps where club_id = 'c5c5c5c5-0000-0000-0000-0000000000a4')
  + (select count(*)::int from public.notification_outbox
      where kind = 'season_recap' and club_id = 'c5c5c5c5-0000-0000-0000-0000000000a4'),
  0, 'event_kind_club_gets_nothing');

select is(
  (select count(*)::int from public.season_recaps where club_id = 'c5c5c5c5-0000-0000-0000-0000000000a5')
  + (select count(*)::int from public.notification_outbox
      where kind = 'season_recap' and club_id = 'c5c5c5c5-0000-0000-0000-0000000000a5'),
  0, 'recaps_off_gets_nothing');

create temp table outbox_before as
  select count(*)::int as n from public.notification_outbox where kind = 'season_recap';
select is(public.create_season_recaps_at('2026-12-21 09:30 America/New_York'), 0, 'job_is_idempotent');
select is(
  (select count(*)::int from public.notification_outbox where kind = 'season_recap'),
  (select n from outbox_before), 'job_is_idempotent_no_new_alerts');

-- The host moves the group from New York to Los Angeles inside the window:
-- Dec 21 9am is now three hours later, a new period_end, but no second
-- snapshot and no second round of alerts.
update public.clubs set timezone = 'America/Los_Angeles'
 where id = 'c5c5c5c5-0000-0000-0000-0000000000a1';
select public.create_season_recaps_at('2026-12-21 09:30 America/Los_Angeles');
select is(
  (select count(*)::int from public.season_recaps where club_id = 'c5c5c5c5-0000-0000-0000-0000000000a1')
  + (select count(*)::int from public.notification_outbox where kind = 'season_recap'),
  1 + (select n from outbox_before), 'timezone_change_in_window_makes_no_second_recap');
update public.clubs set timezone = 'America/New_York'
 where id = 'c5c5c5c5-0000-0000-0000-0000000000a1';

-- ---- Alerts -------------------------------------------------------------------

select results_eq(
  $$select recipient_id from public.notification_outbox
     where kind = 'season_recap' and club_id = 'c5c5c5c5-0000-0000-0000-0000000000a1'
     order by recipient_id$$,
  $$values ('00000000-0000-0000-0000-00000000c501'::uuid),
           ('00000000-0000-0000-0000-00000000c502'::uuid),
           ('00000000-0000-0000-0000-00000000c503'::uuid),
           ('00000000-0000-0000-0000-00000000c505'::uuid)$$,
  'alert_rows_for_every_active_member_not_removed');

select is(
  (select jsonb_build_object('event_id', o.event_id, 'sent_at', o.sent_at,
                             'payload', o.payload,
                             'dedupe_ok', o.dedupe_key = 'season_recap:' || r.id || ':' || o.recipient_id)
     from public.notification_outbox o
     join public.season_recaps r on r.id = (o.payload->>'season_recap_id')::uuid
    where o.kind = 'season_recap'
      and o.recipient_id = '00000000-0000-0000-0000-00000000c502'
      and o.club_id = 'c5c5c5c5-0000-0000-0000-0000000000a1'),
  (select jsonb_build_object('event_id', null, 'sent_at', null,
                             'payload', jsonb_build_object(
                               'season_recap_id', r.id, 'kind', 'season', 'label', 'Fall 2026',
                               'games', 4, 'winners', 2),
                             'dedupe_ok', true)
     from public.season_recaps r where r.club_id = 'c5c5c5c5-0000-0000-0000-0000000000a1'),
  'alert_payload_and_dedupe_key');

select is(
  (select count(*)::int from public.claim_notification_batch(200) c where c.kind = 'season_recap'),
  (select n from outbox_before),
  'rows_are_claimed_for_email');

-- ---- The reader ---------------------------------------------------------------

create temp table expected_latest on commit drop as
  select jsonb_build_object('id', r.id, 'club_id', r.club_id, 'kind', r.kind,
                            'label', r.label, 'stats', r.stats) as j
    from public.season_recaps r where r.club_id = 'c5c5c5c5-0000-0000-0000-0000000000a1';
grant select on expected_latest to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c502", "role": "authenticated"}';
select is(
  public.season_recap_latest('c5c5c5c5-0000-0000-0000-0000000000a1'),
  (select j from expected_latest),
  'latest_visible_to_member_for_14_days');
reset role;

-- A newer year recap wins over the season one.
insert into public.season_recaps (club_id, kind, label, period_start, period_end, stats, created_at)
values ('c5c5c5c5-0000-0000-0000-0000000000a1', 'year', 'Your year of mahj',
        '2026-04-01 09:00 America/New_York', '2027-04-01 09:00 America/New_York',
        '{"games": 9}'::jsonb, now() + interval '1 minute');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c502", "role": "authenticated"}';
select is(
  public.season_recap_latest('c5c5c5c5-0000-0000-0000-0000000000a1')->>'label',
  'Your year of mahj', 'latest_is_the_newest_snapshot');
reset role;
delete from public.season_recaps
 where club_id = 'c5c5c5c5-0000-0000-0000-0000000000a1' and kind = 'year';

update public.season_recaps set created_at = now() - interval '13 days 23 hours'
 where club_id = 'c5c5c5c5-0000-0000-0000-0000000000a1';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c505", "role": "authenticated"}';
select is(
  public.season_recap_latest('c5c5c5c5-0000-0000-0000-0000000000a1')->>'label',
  'Fall 2026', 'latest_still_visible_at_13_days');

-- Not a member (Olive is in another group), and a removed member.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c506", "role": "authenticated"}';
select is(public.season_recap_latest('c5c5c5c5-0000-0000-0000-0000000000a1'), null,
  'latest_null_for_non_member');
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c504", "role": "authenticated"}';
select is(public.season_recap_latest('c5c5c5c5-0000-0000-0000-0000000000a1'), null,
  'latest_null_for_removed_member');
reset role;

-- A photo removed after the snapshot (resolve_report deletes the club_media
-- row) leaves both the card and the image; the rest keep their order.
delete from public.club_media where storage_path = 'club/nov.jpg';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c502", "role": "authenticated"}';
create temp table latest_after_removal on commit drop as
  select public.season_recap_latest('c5c5c5c5-0000-0000-0000-0000000000a1')->'stats'->'photos' as p;
reset role;
select is(
  jsonb_build_array(
    (select p from latest_after_removal),
    (select public.season_recap_image(r.id, '00000000-0000-0000-0000-00000000c502', null)->'stats'->'photos'
       from public.season_recaps r where r.club_id = 'c5c5c5c5-0000-0000-0000-0000000000a1')),
  jsonb_build_array(
    '[{"bucket": "club-media", "path": "club/dec.jpg"},
      {"bucket": "club-media", "path": "club/oct3.jpg"},
      {"bucket": "club-media", "path": "club/oct2.jpg"}]'::jsonb,
    '[{"bucket": "club-media", "path": "club/dec.jpg"},
      {"bucket": "club-media", "path": "club/oct3.jpg"},
      {"bucket": "club-media", "path": "club/oct2.jpg"}]'::jsonb),
  'removed_photo_drops_from_latest_and_image');

-- Kiki blocks Dot, who uploaded oct3: Kiki's card drops it, Nell's keeps it.
update public.club_media set uploaded_by = '00000000-0000-0000-0000-00000000c503'
 where storage_path = 'club/oct3.jpg';
insert into public.user_blocks (blocker_id, blocked_id)
values ('00000000-0000-0000-0000-00000000c502', '00000000-0000-0000-0000-00000000c503');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c502", "role": "authenticated"}';
create temp table latest_kiki on commit drop as
  select public.season_recap_latest('c5c5c5c5-0000-0000-0000-0000000000a1')->'stats'->'photos' as p;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c505", "role": "authenticated"}';
create temp table latest_nell on commit drop as
  select public.season_recap_latest('c5c5c5c5-0000-0000-0000-0000000000a1')->'stats'->'photos' as p;
reset role;
select is(
  jsonb_build_array((select p from latest_kiki), (select p from latest_nell)),
  jsonb_build_array(
    '[{"bucket": "club-media", "path": "club/dec.jpg"},
      {"bucket": "club-media", "path": "club/oct2.jpg"}]'::jsonb,
    '[{"bucket": "club-media", "path": "club/dec.jpg"},
      {"bucket": "club-media", "path": "club/oct3.jpg"},
      {"bucket": "club-media", "path": "club/oct2.jpg"}]'::jsonb),
  'blocked_uploader_photo_hidden_from_blocker');
delete from public.user_blocks where blocker_id = '00000000-0000-0000-0000-00000000c502';

update public.clubs set recaps_enabled = false where id = 'c5c5c5c5-0000-0000-0000-0000000000a1';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c502", "role": "authenticated"}';
select is(public.season_recap_latest('c5c5c5c5-0000-0000-0000-0000000000a1'), null,
  'latest_null_when_recaps_off');
reset role;
update public.clubs set recaps_enabled = true where id = 'c5c5c5c5-0000-0000-0000-0000000000a1';

update public.season_recaps set created_at = now() - interval '14 days 1 minute'
 where club_id = 'c5c5c5c5-0000-0000-0000-0000000000a1';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c502", "role": "authenticated"}';
select is(public.season_recap_latest('c5c5c5c5-0000-0000-0000-0000000000a1'), null,
  'latest_null_after_14_days');
reset role;

-- ---- Privileges -----------------------------------------------------------------

set local role anon;
select throws_ok(
  $$select public.season_recap_latest('c5c5c5c5-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'anon_cannot_execute_season_recap_latest');
reset role;

select is(
  (select array_agg(f order by f) from unnest(array[
     'public.season_boundary_due(text, timestamptz)',
     'public.season_recap_stats(uuid, timestamptz, timestamptz)',
     'public.create_season_recaps()',
     'public.create_season_recaps_at(timestamptz)']) f
    where has_function_privilege('authenticated', f, 'EXECUTE')
       or has_function_privilege('anon', f, 'EXECUTE')),
  null, 'internal_helpers_not_executable_by_authenticated');

select ok(
  not has_table_privilege('authenticated', 'public.season_recaps', 'SELECT')
  and not has_table_privilege('authenticated', 'public.season_recaps', 'TRUNCATE')
  and not has_table_privilege('anon', 'public.season_recaps', 'SELECT'),
  'season_recaps_table_not_readable_by_clients');

select is(
  (select count(*)::int from cron.job
    where jobname = 'create-season-recaps' and schedule = '7 * * * *'
      and command like '%create_season_recaps()%'),
  1, 'cron_job_scheduled');

select * from finish();
rollback;
