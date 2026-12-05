begin;
set local search_path to extensions, public;
select plan(55);

/*
 * Standing seats on repeating games (20261205120000_standing_seats.sql).
 * Alice runs a group (Hosts rotate on, Gina in the rotation, so the host-ask
 * insert trigger runs alongside the standing-seat one); Carol, Dan, Erin,
 * Fred and Gina are members. The weekly series S1 is assigned_tables with
 * one table (4 seats) and is materialized to the default horizon: games
 * g1 ... g6, soonest first, kept in transaction-local settings (ss.g1 ...)
 * so RPC calls made as `authenticated` can name them. g2 is filled by hand
 * before anyone claims. A one-off game outside the series (e1) carries a
 * manual booking of Carol's.
 */

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000f201', 'standing-alice@example.com'),
  ('cccccccc-0000-0000-0000-00000000f203', 'standing-carol@example.com'),
  ('dddddddd-0000-0000-0000-00000000f204', 'standing-dan@example.com'),
  ('eeeeeeee-0000-0000-0000-00000000f205', 'standing-erin@example.com'),
  ('ffffffff-0000-0000-0000-00000000f206', 'standing-fred@example.com'),
  ('99999999-0000-0000-0000-00000000f207', 'standing-gina@example.com');

insert into public.clubs (id, name, slug, visibility, timezone, created_by) values
  ('c1c1c1c1-0000-0000-0000-00000000f201', 'Standing Group', 'standing-group',
   'private', 'America/New_York', 'aaaaaaaa-0000-0000-0000-00000000f201');

insert into public.club_members (club_id, profile_id, role) values
  ('c1c1c1c1-0000-0000-0000-00000000f201', 'aaaaaaaa-0000-0000-0000-00000000f201', 'host'),
  ('c1c1c1c1-0000-0000-0000-00000000f201', 'cccccccc-0000-0000-0000-00000000f203', 'member'),
  ('c1c1c1c1-0000-0000-0000-00000000f201', 'dddddddd-0000-0000-0000-00000000f204', 'member'),
  ('c1c1c1c1-0000-0000-0000-00000000f201', 'eeeeeeee-0000-0000-0000-00000000f205', 'member'),
  ('c1c1c1c1-0000-0000-0000-00000000f201', 'ffffffff-0000-0000-0000-00000000f206', 'member'),
  ('c1c1c1c1-0000-0000-0000-00000000f201', '99999999-0000-0000-0000-00000000f207', 'member');

insert into public.venues (id, name, added_by_club_id, created_by) values
  ('11111111-0000-0000-0000-00000000f201', 'The Hall',
   'c1c1c1c1-0000-0000-0000-00000000f201', 'aaaaaaaa-0000-0000-0000-00000000f201');

set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f201", "role": "authenticated"}';
select public.set_hosts_rotate('c1c1c1c1-0000-0000-0000-00000000f201', true);
set local request.jwt.claims = '{"sub": "99999999-0000-0000-0000-00000000f207", "role": "authenticated"}';
select public.join_host_rotation('c1c1c1c1-0000-0000-0000-00000000f201', 'Gina''s place', '', 'Duluth');
reset role;

-- S1: weekly, assigned tables, one table. S2/S3: open seating, capped and
-- not. S4: invite only.
insert into public.event_series (
  id, club_id, title, venue_id, frequency, weekday, start_time,
  duration_minutes, table_count, seating_mode, capacity, game_mode,
  starts_on, ends_on, created_by
) values
  ('55555555-0000-0000-0000-00000000f201', 'c1c1c1c1-0000-0000-0000-00000000f201',
   'Weekly game', '11111111-0000-0000-0000-00000000f201',
   'weekly', extract(dow from current_date + 2)::smallint, '19:00', 180,
   1, 'assigned_tables', null, 'open_play',
   current_date + 2, null, 'aaaaaaaa-0000-0000-0000-00000000f201'),
  ('55555555-0000-0000-0000-00000000f202', 'c1c1c1c1-0000-0000-0000-00000000f201',
   'Open capped', '11111111-0000-0000-0000-00000000f201',
   'weekly', extract(dow from current_date + 3)::smallint, '19:00', 180,
   0, 'open_seating', 6, 'open_play',
   current_date + 3, null, 'aaaaaaaa-0000-0000-0000-00000000f201'),
  ('55555555-0000-0000-0000-00000000f203', 'c1c1c1c1-0000-0000-0000-00000000f201',
   'Open uncapped', '11111111-0000-0000-0000-00000000f201',
   'weekly', extract(dow from current_date + 4)::smallint, '19:00', 180,
   0, 'open_seating', null, 'open_play',
   current_date + 4, null, 'aaaaaaaa-0000-0000-0000-00000000f201'),
  ('55555555-0000-0000-0000-00000000f204', 'c1c1c1c1-0000-0000-0000-00000000f201',
   'Invite only', '11111111-0000-0000-0000-00000000f201',
   'weekly', extract(dow from current_date + 5)::smallint, '19:00', 180,
   1, 'assigned_tables', null, 'invite_only',
   current_date + 5, null, 'aaaaaaaa-0000-0000-0000-00000000f201');

select public.materialize_one_series('55555555-0000-0000-0000-00000000f201');

select set_config('ss.g' || n,
  (select id::text from public.events
    where series_id = '55555555-0000-0000-0000-00000000f201'
    order by starts_at offset n - 1 limit 1), true)
  from generate_series(1, 6) n;

-- e1: a one-off game outside the series, with one table.
insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, created_by) values
  ('e0e0e0e0-0000-0000-0000-00000000f201', 'c1c1c1c1-0000-0000-0000-00000000f201',
   'One-off game', '11111111-0000-0000-0000-00000000f201',
   now() + interval '3 days', now() + interval '3 days 3 hours',
   'aaaaaaaa-0000-0000-0000-00000000f201');
insert into public.event_tables (event_id, club_id, label, position) values
  ('e0e0e0e0-0000-0000-0000-00000000f201', 'c1c1c1c1-0000-0000-0000-00000000f201',
   'Table 1', 1);

-- ---------------------------------------------------------------------
-- limit_is_four_per_table / limit_open_seating_uses_capacity /
-- limit_open_seating_null_is_unlimited
-- ---------------------------------------------------------------------
select is(public.standing_seat_limit('55555555-0000-0000-0000-00000000f201'), 4,
  'limit_is_four_per_table: one table holds four standing seats');
select is(public.standing_seat_limit('55555555-0000-0000-0000-00000000f202'), 6,
  'limit_open_seating_uses_capacity: open seating uses the capacity');
select is(public.standing_seat_limit('55555555-0000-0000-0000-00000000f203'), null::int,
  'limit_open_seating_null_is_unlimited: no capacity, no limit');

-- ---------------------------------------------------------------------
-- claim_books_or_waitlists_each_future_game
-- ---------------------------------------------------------------------
-- Fill g2 by hand: Alice, Erin, Fred and Gina book themselves. Carol books
-- herself into e1 (outside the series) for the release case later.
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f201", "role": "authenticated"}';
select public.commit_booking(current_setting('ss.g2')::uuid, array['aaaaaaaa-0000-0000-0000-00000000f201'::uuid]);
set local request.jwt.claims = '{"sub": "eeeeeeee-0000-0000-0000-00000000f205", "role": "authenticated"}';
select public.commit_booking(current_setting('ss.g2')::uuid, array['eeeeeeee-0000-0000-0000-00000000f205'::uuid]);
set local request.jwt.claims = '{"sub": "ffffffff-0000-0000-0000-00000000f206", "role": "authenticated"}';
select public.commit_booking(current_setting('ss.g2')::uuid, array['ffffffff-0000-0000-0000-00000000f206'::uuid]);
set local request.jwt.claims = '{"sub": "99999999-0000-0000-0000-00000000f207", "role": "authenticated"}';
select public.commit_booking(current_setting('ss.g2')::uuid, array['99999999-0000-0000-0000-00000000f207'::uuid]);
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f203", "role": "authenticated"}';
select public.commit_booking('e0e0e0e0-0000-0000-0000-00000000f201', array['cccccccc-0000-0000-0000-00000000f203'::uuid]);

select set_config('ss.claim',
  public.claim_standing_seat('55555555-0000-0000-0000-00000000f201')::text, true);
reset role;

select set_config('ss.future', (
  select count(*)::text from public.events
   where series_id = '55555555-0000-0000-0000-00000000f201'
     and status = 'published' and starts_at > now()), true);

select cmp_ok(current_setting('ss.future')::int, '>=', 5,
  'claim_books_or_waitlists_each_future_game: the series has several future games');
select is(current_setting('ss.claim')::jsonb,
  jsonb_build_object('booked', current_setting('ss.future')::int - 1, 'waitlisted', 1),
  'claim_books_or_waitlists_each_future_game: booked in all but one, waitlisted in the full one');
select is(
  (select status::text from public.bookings
    where event_id = current_setting('ss.g2')::uuid
      and profile_id = 'cccccccc-0000-0000-0000-00000000f203'),
  'waitlisted', 'claim_books_or_waitlists_each_future_game: Carol waits in the full game');
select is(
  (select count(*)::int from public.bookings b
     join public.events e on e.id = b.event_id
    where e.series_id = '55555555-0000-0000-0000-00000000f201'
      and b.profile_id = 'cccccccc-0000-0000-0000-00000000f203'
      and b.status = 'confirmed' and b.source = 'standing'
      and b.booked_by = 'cccccccc-0000-0000-0000-00000000f203'),
  current_setting('ss.future')::int - 1,
  'claim_books_or_waitlists_each_future_game: Carol has a standing seat in every other game');
select is(
  (select count(*)::int from public.events e
    where e.series_id = '55555555-0000-0000-0000-00000000f201'
      and (select count(*) from public.bookings b
            where b.event_id = e.id and b.status = 'confirmed') > 4),
  0, 'claim_books_or_waitlists_each_future_game: no game is over capacity');
select is(
  (select source from public.bookings
    where event_id = current_setting('ss.g2')::uuid
      and profile_id = 'aaaaaaaa-0000-0000-0000-00000000f201'),
  'manual', 'claim_books_or_waitlists_each_future_game: a hand booking is manual');
select is(
  (select count(*)::int from public.standing_seats
    where series_id = '55555555-0000-0000-0000-00000000f201'
      and profile_id = 'cccccccc-0000-0000-0000-00000000f203'),
  1, 'claim_books_or_waitlists_each_future_game: Carol holds a standing seat');

-- ---------------------------------------------------------------------
-- claim_twice_is_noop
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f203", "role": "authenticated"}';
select is(public.claim_standing_seat('55555555-0000-0000-0000-00000000f201'),
  jsonb_build_object('booked', 0, 'waitlisted', 0),
  'claim_twice_is_noop: a second claim books nothing');
reset role;
select is(
  (select count(*)::int from public.bookings b
     join public.events e on e.id = b.event_id
    where e.series_id = '55555555-0000-0000-0000-00000000f201'
      and b.profile_id = 'cccccccc-0000-0000-0000-00000000f203'
      and b.status <> 'cancelled'),
  current_setting('ss.future')::int,
  'claim_twice_is_noop: Carol still has exactly one booking per game');

-- ---------------------------------------------------------------------
-- fifth_claim_refused
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "dddddddd-0000-0000-0000-00000000f204", "role": "authenticated"}';
select lives_ok($$select public.claim_standing_seat('55555555-0000-0000-0000-00000000f201')$$,
  'fifth_claim_refused: Dan claims the second seat');
set local request.jwt.claims = '{"sub": "eeeeeeee-0000-0000-0000-00000000f205", "role": "authenticated"}';
select lives_ok($$select public.claim_standing_seat('55555555-0000-0000-0000-00000000f201')$$,
  'fifth_claim_refused: Erin claims the third seat');
set local request.jwt.claims = '{"sub": "ffffffff-0000-0000-0000-00000000f206", "role": "authenticated"}';
select lives_ok($$select public.claim_standing_seat('55555555-0000-0000-0000-00000000f201')$$,
  'fifth_claim_refused: Fred claims the fourth seat');
set local request.jwt.claims = '{"sub": "99999999-0000-0000-0000-00000000f207", "role": "authenticated"}';
select throws_ok($$select public.claim_standing_seat('55555555-0000-0000-0000-00000000f201')$$,
  '23514', 'standing seats full', 'fifth_claim_refused: Gina cannot claim a fifth');
reset role;
select is(
  (select count(*)::int from public.standing_seats
    where series_id = '55555555-0000-0000-0000-00000000f201'),
  4, 'fifth_claim_refused: four standing seats');
select is(
  (select count(*)::int from public.bookings
    where event_id = current_setting('ss.g1')::uuid and status = 'confirmed'
      and source = 'standing'),
  4, 'fifth_claim_refused: the four holders fill g1');
select is(
  (select count(*)::int from public.bookings
    where event_id = current_setting('ss.g2')::uuid
      and profile_id in ('eeeeeeee-0000-0000-0000-00000000f205',
                         'ffffffff-0000-0000-0000-00000000f206')
      and status <> 'cancelled'),
  2, 'fifth_claim_refused: a holder already booked by hand is not booked twice');

-- ---------------------------------------------------------------------
-- invite_only_series_refused
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f203", "role": "authenticated"}';
select throws_ok($$select public.claim_standing_seat('55555555-0000-0000-0000-00000000f204')$$,
  '23514', 'invite_only', 'invite_only_series_refused: no standing seats on an invite-only series');
reset role;

-- ---------------------------------------------------------------------
-- new_occurrence_books_holders_in_claim_order
-- ---------------------------------------------------------------------
-- Claim order Carol, Erin, Fred, Dan (Dan last, although he claimed second),
-- and the series drops to three open seats, so the last holder waits.
update public.standing_seats set claimed_at = now() - case profile_id
    when 'cccccccc-0000-0000-0000-00000000f203' then interval '4 hours'
    when 'eeeeeeee-0000-0000-0000-00000000f205' then interval '3 hours'
    when 'ffffffff-0000-0000-0000-00000000f206' then interval '2 hours'
    else interval '1 hour' end
 where series_id = '55555555-0000-0000-0000-00000000f201';
update public.event_series
   set seating_mode = 'open_seating', capacity = 3, table_count = 0
 where id = '55555555-0000-0000-0000-00000000f201';

select cmp_ok(public.materialize_one_series('55555555-0000-0000-0000-00000000f201', 70),
  '>=', 1, 'new_occurrence_books_holders_in_claim_order: extending the horizon makes new games');
-- Holders are booked by a deferred trigger (it runs once the occurrence's
-- tables exist); fire it now rather than at commit, then defer it again.
set constraints all immediate;
set constraints all deferred;

select set_config('ss.g7',
  (select id::text from public.events
    where series_id = '55555555-0000-0000-0000-00000000f201'
    order by starts_at offset 6 limit 1), true);

select is(
  (select array_agg(profile_id order by profile_id) from public.bookings
    where event_id = current_setting('ss.g7')::uuid and status = 'confirmed'
      and source = 'standing'),
  array['cccccccc-0000-0000-0000-00000000f203',
        'eeeeeeee-0000-0000-0000-00000000f205',
        'ffffffff-0000-0000-0000-00000000f206']::uuid[],
  'new_occurrence_books_holders_in_claim_order: the first three holders are seated');
select is(
  (select status::text from public.bookings
    where event_id = current_setting('ss.g7')::uuid
      and profile_id = 'dddddddd-0000-0000-0000-00000000f204' and source = 'standing'),
  'waitlisted', 'new_occurrence_books_holders_in_claim_order: the last holder waits');
select is(
  (select count(*)::int from public.events e
    where e.series_id = '55555555-0000-0000-0000-00000000f201'
      and e.starts_at > (select starts_at from public.events
                          where id = current_setting('ss.g6')::uuid)
      and (select count(*) from public.bookings b
            where b.event_id = e.id and b.source = 'standing'
              and b.status in ('confirmed', 'waitlisted')) <> 4),
  0, 'new_occurrence_books_holders_in_claim_order: every new game has all four holders');
select is(
  (select host_asked_id from public.events where id = current_setting('ss.g1')::uuid),
  '99999999-0000-0000-0000-00000000f207'::uuid,
  'new_occurrence_books_holders_in_claim_order: the host ask still works alongside');

-- ---------------------------------------------------------------------
-- waitlisted_holders_keep_claim_order: several holders waitlisted on one
-- new game in the same transaction still queue in claimed_at order (the
-- waitlist is ordered by waitlisted_at first). On S2, as owner: Fred, Erin,
-- Dan claimed in that order, and a one-seat game is added by hand.
-- ---------------------------------------------------------------------
insert into public.standing_seats (series_id, profile_id, claimed_at) values
  ('55555555-0000-0000-0000-00000000f202', 'ffffffff-0000-0000-0000-00000000f206', now() - interval '3 hours'),
  ('55555555-0000-0000-0000-00000000f202', 'eeeeeeee-0000-0000-0000-00000000f205', now() - interval '2 hours'),
  ('55555555-0000-0000-0000-00000000f202', 'dddddddd-0000-0000-0000-00000000f204', now() - interval '1 hour');
insert into public.events (
  id, club_id, series_id, occurrence_date, title, venue_id, starts_at, ends_at,
  seating_mode, capacity, created_by
) values (
  'e2e2e2e2-0000-0000-0000-00000000f202', 'c1c1c1c1-0000-0000-0000-00000000f201',
  '55555555-0000-0000-0000-00000000f202', current_date + 50, 'Open capped',
  '11111111-0000-0000-0000-00000000f201',
  now() + interval '50 days', now() + interval '50 days 3 hours',
  'open_seating', 1, 'aaaaaaaa-0000-0000-0000-00000000f201');
set constraints all immediate;
set constraints all deferred;

select is(
  (select array_agg(b.profile_id order by g.waitlisted_at, g.created_at, g.id)
     from public.bookings b join public.booking_groups g on g.id = b.group_id
    where b.event_id = 'e2e2e2e2-0000-0000-0000-00000000f202' and b.status = 'waitlisted'),
  array['eeeeeeee-0000-0000-0000-00000000f205',
        'dddddddd-0000-0000-0000-00000000f204']::uuid[],
  'waitlisted_holders_keep_claim_order: Erin waits ahead of Dan, as they claimed');
select ok(
  (select g1.waitlisted_at < g2.waitlisted_at
     from public.booking_groups g1, public.booking_groups g2
    where g1.event_id = 'e2e2e2e2-0000-0000-0000-00000000f202'
      and g2.event_id = 'e2e2e2e2-0000-0000-0000-00000000f202'
      and g1.created_by = 'eeeeeeee-0000-0000-0000-00000000f205'
      and g2.created_by = 'dddddddd-0000-0000-0000-00000000f204'),
  'waitlisted_holders_keep_claim_order: their waitlist times differ, so the order is not left to chance');
delete from public.standing_seats where series_id = '55555555-0000-0000-0000-00000000f202';

-- ---------------------------------------------------------------------
-- one_holder_failure_does_not_block_others
-- ---------------------------------------------------------------------
-- A test-only trigger (rolled back with the test) makes booking Dan fail.
-- Extending the horizon to 72 days makes exactly one more game.
create function public.standing_test_refuse_dan()
returns trigger language plpgsql as $$
begin
  raise exception 'refused for the test' using errcode = 'P0001';
end;
$$;
create trigger standing_test_refuse_dan
  before insert on public.bookings
  for each row when (new.profile_id = 'dddddddd-0000-0000-0000-00000000f204')
  execute function public.standing_test_refuse_dan();

select is(public.materialize_one_series('55555555-0000-0000-0000-00000000f201', 72), 1,
  'one_holder_failure_does_not_block_others: one new game');
-- The skipped holder is reported as a WARNING; keep the test output quiet.
set local client_min_messages to error;
select lives_ok($$set constraints all immediate$$,
  'one_holder_failure_does_not_block_others: the booking trigger does not abort');
set local client_min_messages to notice;
set constraints all deferred;
drop trigger standing_test_refuse_dan on public.bookings;
drop function public.standing_test_refuse_dan();

select set_config('ss.g72',
  (select id::text from public.events
    where series_id = '55555555-0000-0000-0000-00000000f201'
      and occurrence_date = (select max(occurrence_date) from public.events
                              where series_id = '55555555-0000-0000-0000-00000000f201')),
  true);
select isnt(current_setting('ss.g72'), '',
  'one_holder_failure_does_not_block_others: the game still exists');
select is(
  (select array_agg(profile_id order by profile_id) from public.bookings
    where event_id = current_setting('ss.g72')::uuid and source = 'standing'
      and status in ('confirmed', 'waitlisted')),
  array['cccccccc-0000-0000-0000-00000000f203',
        'eeeeeeee-0000-0000-0000-00000000f205',
        'ffffffff-0000-0000-0000-00000000f206']::uuid[],
  'one_holder_failure_does_not_block_others: the other holders are booked');
select is(
  (select count(*)::int from public.booking_groups
    where event_id = current_setting('ss.g72')::uuid
      and created_by = 'dddddddd-0000-0000-0000-00000000f204'),
  0, 'one_holder_failure_does_not_block_others: nothing half-made for Dan');
select is(
  (select count(*)::int from public.standing_seats
    where series_id = '55555555-0000-0000-0000-00000000f201'
      and profile_id = 'dddddddd-0000-0000-0000-00000000f204'),
  1, 'one_holder_failure_does_not_block_others: Dan keeps his standing seat');

-- ---------------------------------------------------------------------
-- missing_one_game_keeps_standing_seat
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f203", "role": "authenticated"}';
select lives_ok($$
  select public.cancel_booking((select id from public.bookings
    where event_id = current_setting('ss.g3')::uuid
      and profile_id = 'cccccccc-0000-0000-0000-00000000f203'
      and status = 'confirmed'))$$,
  'missing_one_game_keeps_standing_seat: Carol cancels g3');
reset role;
select is(
  (select count(*)::int from public.standing_seats
    where series_id = '55555555-0000-0000-0000-00000000f201'
      and profile_id = 'cccccccc-0000-0000-0000-00000000f203'),
  1, 'missing_one_game_keeps_standing_seat: her standing seat stays');
select is(
  (select status::text from public.bookings
    where event_id = current_setting('ss.g4')::uuid
      and profile_id = 'cccccccc-0000-0000-0000-00000000f203'),
  'confirmed', 'missing_one_game_keeps_standing_seat: her other games stay booked');

-- ---------------------------------------------------------------------
-- release_cancels_only_standing_bookings
-- ---------------------------------------------------------------------
select set_config('ss.expect', (
  select count(*)::text from public.bookings b
    join public.events e on e.id = b.event_id
   where e.series_id = '55555555-0000-0000-0000-00000000f201'
     and e.starts_at > now()
     and b.profile_id = 'cccccccc-0000-0000-0000-00000000f203'
     and b.source = 'standing' and b.status in ('confirmed', 'waitlisted')), true);

set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f203", "role": "authenticated"}';
select set_config('ss.release',
  public.release_standing_seat('55555555-0000-0000-0000-00000000f201')::text, true);
reset role;

select is(current_setting('ss.release')::jsonb,
  jsonb_build_object('cancelled', current_setting('ss.expect')::int),
  'release_cancels_only_standing_bookings: reports every standing booking cancelled');
select cmp_ok(current_setting('ss.expect')::int, '>=', 5,
  'release_cancels_only_standing_bookings: there were several to cancel');
select is(
  (select count(*)::int from public.standing_seats
    where series_id = '55555555-0000-0000-0000-00000000f201'
      and profile_id = 'cccccccc-0000-0000-0000-00000000f203'),
  0, 'release_cancels_only_standing_bookings: the standing seat is gone');
select is(
  (select count(*)::int from public.bookings b
     join public.events e on e.id = b.event_id
    where e.series_id = '55555555-0000-0000-0000-00000000f201'
      and b.profile_id = 'cccccccc-0000-0000-0000-00000000f203'
      and b.status in ('confirmed', 'waitlisted')),
  0, 'release_cancels_only_standing_bookings: no series bookings left');
select is(
  (select status::text || '/' || source from public.bookings
    where event_id = 'e0e0e0e0-0000-0000-0000-00000000f201'
      and profile_id = 'cccccccc-0000-0000-0000-00000000f203'),
  'confirmed/manual', 'release_cancels_only_standing_bookings: the manual booking stays');
select is(
  (select status::text from public.bookings
    where event_id = current_setting('ss.g7')::uuid
      and profile_id = 'dddddddd-0000-0000-0000-00000000f204'),
  'confirmed', 'release_cancels_only_standing_bookings: waitlisted Dan is promoted');

-- ---------------------------------------------------------------------
-- organizer_releases_anyone / member_cannot_release_others
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f201", "role": "authenticated"}';
select lives_ok($$select public.release_standing_seat('55555555-0000-0000-0000-00000000f201',
                                                      'eeeeeeee-0000-0000-0000-00000000f205')$$,
  'organizer_releases_anyone: Alice releases Erin''s seat');
set local request.jwt.claims = '{"sub": "dddddddd-0000-0000-0000-00000000f204", "role": "authenticated"}';
select throws_ok($$select public.release_standing_seat('55555555-0000-0000-0000-00000000f201',
                                                       'ffffffff-0000-0000-0000-00000000f206')$$,
  '42501', null, 'member_cannot_release_others: Dan cannot release Fred''s seat');
reset role;
select is(
  (select array_agg(profile_id order by profile_id) from public.standing_seats
    where series_id = '55555555-0000-0000-0000-00000000f201'),
  array['dddddddd-0000-0000-0000-00000000f204',
        'ffffffff-0000-0000-0000-00000000f206']::uuid[],
  'organizer_releases_anyone: Erin''s seat is gone, Fred''s stays');
select is(
  (select status::text from public.bookings
    where event_id = current_setting('ss.g1')::uuid
      and profile_id = 'eeeeeeee-0000-0000-0000-00000000f205'),
  'cancelled', 'organizer_releases_anyone: Erin''s standing bookings are cancelled');
select is(
  (select status::text from public.bookings
    where event_id = current_setting('ss.g2')::uuid
      and profile_id = 'eeeeeeee-0000-0000-0000-00000000f205'),
  'confirmed', 'organizer_releases_anyone: Erin''s hand booking stays');

-- ---------------------------------------------------------------------
-- standing_seats_readable_by_members_only
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "dddddddd-0000-0000-0000-00000000f204", "role": "authenticated"}';
select is(
  (select count(*)::int from public.standing_seats
    where series_id = '55555555-0000-0000-0000-00000000f201'),
  2, 'standing_seats_readable_by_members_only: a member sees the holders');
select throws_ok(
  $$insert into public.standing_seats (series_id, profile_id)
    values ('55555555-0000-0000-0000-00000000f202', 'dddddddd-0000-0000-0000-00000000f204')$$,
  '42501', null, 'standing_seats_readable_by_members_only: no direct writes');
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000f2ff", "role": "authenticated"}';
select is(
  (select count(*)::int from public.standing_seats), 0,
  'standing_seats_readable_by_members_only: an outsider sees nothing');
reset role;

-- ---------------------------------------------------------------------
-- leaving_group_drops_standing_seat
-- ---------------------------------------------------------------------
delete from public.club_members
 where club_id = 'c1c1c1c1-0000-0000-0000-00000000f201'
   and profile_id = 'ffffffff-0000-0000-0000-00000000f206';
select is(
  (select count(*)::int from public.standing_seats
    where profile_id = 'ffffffff-0000-0000-0000-00000000f206'),
  0, 'leaving_group_drops_standing_seat: Fred''s standing seat goes when he leaves');

-- Back to assigned tables: the new game's holders only get a seat if the
-- trigger runs after materialize has added the game's tables.
update public.event_series
   set seating_mode = 'assigned_tables', capacity = null, table_count = 1
 where id = '55555555-0000-0000-0000-00000000f201';
select public.materialize_one_series('55555555-0000-0000-0000-00000000f201', 84);
set constraints all immediate;
select is(
  (select count(*)::int from public.bookings b
     join public.events e on e.id = b.event_id
    where e.series_id = '55555555-0000-0000-0000-00000000f201'
      and e.occurrence_date > current_date + 72
      and b.profile_id = 'ffffffff-0000-0000-0000-00000000f206'),
  0, 'leaving_group_drops_standing_seat: a former member is not booked into new games');
select cmp_ok(
  (select count(*)::int from public.bookings b
     join public.events e on e.id = b.event_id
    where e.series_id = '55555555-0000-0000-0000-00000000f201'
      and e.occurrence_date > current_date + 72
      and b.profile_id = 'dddddddd-0000-0000-0000-00000000f204'
      and b.source = 'standing' and b.status = 'confirmed'),
  '>=', 1, 'leaving_group_drops_standing_seat: remaining holders still are, with a seat');

-- ---------------------------------------------------------------------
-- ending_series_clears_standing_seats
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f201", "role": "authenticated"}';
select public.end_event_series('55555555-0000-0000-0000-00000000f201', false);
reset role;
select is(
  (select count(*)::int from public.standing_seats
    where series_id = '55555555-0000-0000-0000-00000000f201'),
  0, 'ending_series_clears_standing_seats: no standing seats after the series ends');
set local role authenticated;
set local request.jwt.claims = '{"sub": "dddddddd-0000-0000-0000-00000000f204", "role": "authenticated"}';
select throws_ok($$select public.claim_standing_seat('55555555-0000-0000-0000-00000000f201')$$,
  '23514', null, 'ending_series_clears_standing_seats: an ended series takes no new claims');
reset role;

select * from finish();
rollback;
