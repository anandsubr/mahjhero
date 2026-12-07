begin;
set local search_path to extensions, public;
select plan(79);

/*
 * Date poll on a game (20261206100000_date_poll.sql). Alice organizes the
 * group; Bob and Carol are members; Zed is not. Game G starts at 19:00
 * club-local (America/New_York) five days out.
 */

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000d101', 'poll-alice@example.com'),
  ('bbbbbbbb-0000-0000-0000-00000000d102', 'poll-bob@example.com'),
  ('cccccccc-0000-0000-0000-00000000d103', 'poll-carol@example.com'),
  ('eeeeeeee-0000-0000-0000-00000000d105', 'poll-zed@example.com');

insert into public.clubs (id, name, slug, visibility, timezone, created_by) values
  ('c1c1c1c1-0000-0000-0000-00000000d101', 'Poll Group', 'poll-group',
   'private', 'America/New_York', 'aaaaaaaa-0000-0000-0000-00000000d101');

insert into public.club_members (club_id, profile_id, role) values
  ('c1c1c1c1-0000-0000-0000-00000000d101', 'aaaaaaaa-0000-0000-0000-00000000d101', 'host'),
  ('c1c1c1c1-0000-0000-0000-00000000d101', 'bbbbbbbb-0000-0000-0000-00000000d102', 'member'),
  ('c1c1c1c1-0000-0000-0000-00000000d101', 'cccccccc-0000-0000-0000-00000000d103', 'member');

insert into public.venues (id, name, added_by_club_id, created_by) values
  ('11111111-0000-0000-0000-00000000d101', 'The Hall',
   'c1c1c1c1-0000-0000-0000-00000000d101', 'aaaaaaaa-0000-0000-0000-00000000d101');

insert into public.events (id, club_id, venue_id, title, starts_at, ends_at, created_by) values
  ('e0e0e0e0-0000-0000-0000-00000000d101', 'c1c1c1c1-0000-0000-0000-00000000d101',
   '11111111-0000-0000-0000-00000000d101', 'Poll game',
   ((current_date + 5) + time '19:00') at time zone 'America/New_York',
   ((current_date + 5) + time '22:00') at time zone 'America/New_York',
   'aaaaaaaa-0000-0000-0000-00000000d101'),
  ('e0e0e0e0-0000-0000-0000-00000000d102', 'c1c1c1c1-0000-0000-0000-00000000d101',
   '11111111-0000-0000-0000-00000000d101', 'Cancelled game',
   ((current_date + 6) + time '19:00') at time zone 'America/New_York',
   ((current_date + 6) + time '22:00') at time zone 'America/New_York',
   'aaaaaaaa-0000-0000-0000-00000000d101'),
  ('e0e0e0e0-0000-0000-0000-00000000d103', 'c1c1c1c1-0000-0000-0000-00000000d101',
   '11111111-0000-0000-0000-00000000d101', 'Started game', now() - interval '1 hour', now() + interval '2 hours',
   'aaaaaaaa-0000-0000-0000-00000000d101'),
  ('e0e0e0e0-0000-0000-0000-00000000d104', 'c1c1c1c1-0000-0000-0000-00000000d101',
   '11111111-0000-0000-0000-00000000d101', 'Optionless game',
   ((current_date + 9) + time '19:00') at time zone 'America/New_York',
   ((current_date + 9) + time '22:00') at time zone 'America/New_York',
   'aaaaaaaa-0000-0000-0000-00000000d101');
update public.events set status = 'cancelled'
 where id = 'e0e0e0e0-0000-0000-0000-00000000d102';

-- ---------------------------------------------------------------------
-- offer_requires_organizer
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000d102", "role": "authenticated"}';
select throws_ok(
  format($$select public.offer_event_dates('e0e0e0e0-0000-0000-0000-00000000d101',
    jsonb_build_array(jsonb_build_object('date', %L, 'time', '19:00')))$$,
    (current_date + 8)::text),
  '42501', null, 'offer_requires_organizer: a member cannot offer dates');

-- ---------------------------------------------------------------------
-- offer_validates_options
-- ---------------------------------------------------------------------
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000d101", "role": "authenticated"}';
select throws_ok(
  $$select public.offer_event_dates('e0e0e0e0-0000-0000-0000-00000000d101', '[]'::jsonb)$$,
  'P0001', 'invalid_options', 'offer_validates_options: no options');
select throws_ok(
  format($$select public.offer_event_dates('e0e0e0e0-0000-0000-0000-00000000d101',
    jsonb_build_array(
      jsonb_build_object('date', %L, 'time', '19:00'),
      jsonb_build_object('date', %L, 'time', '19:00'),
      jsonb_build_object('date', %L, 'time', '19:00'),
      jsonb_build_object('date', %L, 'time', '19:00')))$$,
    (current_date + 8)::text, (current_date + 9)::text,
    (current_date + 10)::text, (current_date + 11)::text),
  'P0001', 'invalid_options', 'offer_validates_options: four options');
select throws_ok(
  format($$select public.offer_event_dates('e0e0e0e0-0000-0000-0000-00000000d101',
    jsonb_build_array(jsonb_build_object('date', %L, 'time', '19:00')))$$,
    (current_date - 1)::text),
  'P0001', 'invalid_options', 'offer_validates_options: a past option');
select throws_ok(
  format($$select public.offer_event_dates('e0e0e0e0-0000-0000-0000-00000000d101',
    jsonb_build_array(
      jsonb_build_object('date', %L, 'time', '19:00'),
      jsonb_build_object('date', %L, 'time', '19:00')))$$,
    (current_date + 8)::text, (current_date + 8)::text),
  'P0001', 'invalid_options', 'offer_validates_options: a duplicate');
select throws_ok(
  format($$select public.offer_event_dates('e0e0e0e0-0000-0000-0000-00000000d101',
    jsonb_build_array(jsonb_build_object('date', %L, 'time', '19:00')))$$,
    (current_date + 5)::text),
  'P0001', 'invalid_options', 'offer_validates_options: the current date');
select throws_ok(
  format($$select public.offer_event_dates('e0e0e0e0-0000-0000-0000-00000000d102',
    jsonb_build_array(jsonb_build_object('date', %L, 'time', '19:00')))$$,
    (current_date + 8)::text),
  '42501', 'a cancelled event cannot be edited',
  'offer_validates_options: a cancelled game');
select throws_ok(
  format($$select public.offer_event_dates('e0e0e0e0-0000-0000-0000-00000000d103',
    jsonb_build_array(jsonb_build_object('date', %L, 'time', '19:00')))$$,
    (current_date + 8)::text),
  'P0001', 'this game has already started',
  'offer_validates_options: a game that has started');
reset role;
select is((select count(*)::int from public.event_date_options), 0,
  'offer_validates_options: nothing was written');
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000d101", "role": "authenticated"}';

-- ---------------------------------------------------------------------
-- a valid offer; offer_refused_while_poll_open
-- ---------------------------------------------------------------------
select lives_ok(
  format($$select public.offer_event_dates('e0e0e0e0-0000-0000-0000-00000000d101',
    jsonb_build_array(
      jsonb_build_object('date', %L, 'time', '19:00'),
      jsonb_build_object('date', %L, 'time', '18:30')))$$,
    (current_date + 8)::text, (current_date + 7)::text),
  'offer: two dates are accepted');
select throws_ok(
  format($$select public.offer_event_dates('e0e0e0e0-0000-0000-0000-00000000d101',
    jsonb_build_array(jsonb_build_object('date', %L, 'time', '19:00')))$$,
    (current_date + 9)::text),
  'P0001', 'poll_open', 'offer_refused_while_poll_open: a second offer');
reset role;
select is(
  (select starts_at from public.event_date_options
    where event_id = 'e0e0e0e0-0000-0000-0000-00000000d101'
    order by starts_at limit 1),
  ((current_date + 7) + time '18:30') at time zone 'America/New_York',
  'offer: the option is stored as a club-local instant');
select set_config('dp.o1', (select id::text from public.event_date_options
  where event_id = 'e0e0e0e0-0000-0000-0000-00000000d101' order by starts_at limit 1), true);
select set_config('dp.o2', (select id::text from public.event_date_options
  where event_id = 'e0e0e0e0-0000-0000-0000-00000000d101' order by starts_at desc limit 1), true);

-- ---------------------------------------------------------------------
-- member_vote_replaces_previous_ticks
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000d102", "role": "authenticated"}';
select lives_ok(
  $$select public.vote_event_dates('e0e0e0e0-0000-0000-0000-00000000d101', true,
      array[current_setting('dp.o1')::uuid, current_setting('dp.o2')::uuid])$$,
  'member_vote_replaces_previous_ticks: Bob ticks everything');
select lives_ok(
  $$select public.vote_event_dates('e0e0e0e0-0000-0000-0000-00000000d101', false,
      array[current_setting('dp.o2')::uuid])$$,
  'member_vote_replaces_previous_ticks: Bob changes his mind');
reset role;
select is(
  (select count(*)::int from public.event_date_votes
    where voter_profile_id = 'bbbbbbbb-0000-0000-0000-00000000d102'),
  1, 'member_vote_replaces_previous_ticks: only the latest ticks remain');
select is(
  (select option_id from public.event_date_votes
    where voter_profile_id = 'bbbbbbbb-0000-0000-0000-00000000d102'),
  current_setting('dp.o2')::uuid,
  'member_vote_replaces_previous_ticks: the remaining tick is the second option');

-- ---------------------------------------------------------------------
-- non_member_cannot_vote_or_read
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "eeeeeeee-0000-0000-0000-00000000d105", "role": "authenticated"}';
select throws_ok(
  $$select public.vote_event_dates('e0e0e0e0-0000-0000-0000-00000000d101', true, array[]::uuid[])$$,
  '42501', null, 'non_member_cannot_vote_or_read: Zed cannot vote');
select is(public.event_date_poll('e0e0e0e0-0000-0000-0000-00000000d101'), null::jsonb,
  'non_member_cannot_vote_or_read: Zed reads nothing');

-- ---------------------------------------------------------------------
-- poll_counts_and_mine: Bob ticked o2; Carol ticks current + o1; a guest
-- (inserted directly) ticks current + o2.
-- ---------------------------------------------------------------------
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000d103", "role": "authenticated"}';
select public.vote_event_dates('e0e0e0e0-0000-0000-0000-00000000d101', true,
  array[current_setting('dp.o1')::uuid]);
reset role;
insert into public.event_date_votes (event_id, option_id, voter_secret, voter_name) values
  ('e0e0e0e0-0000-0000-0000-00000000d101', null, 'guest-secret', 'Gigi'),
  ('e0e0e0e0-0000-0000-0000-00000000d101', current_setting('dp.o2')::uuid, 'guest-secret', 'Gigi');
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000d103", "role": "authenticated"}';
select set_config('dp.poll', public.event_date_poll('e0e0e0e0-0000-0000-0000-00000000d101')::text, true);
select is(
  (select jsonb_agg(jsonb_build_object('id', o->'id', 'count', o->'count', 'mine', o->'mine'))
     from jsonb_array_elements(current_setting('dp.poll')::jsonb->'options') o),
  jsonb_build_array(
    jsonb_build_object('id', null, 'count', 2, 'mine', true),
    jsonb_build_object('id', to_jsonb(current_setting('dp.o1')), 'count', 1, 'mine', true),
    jsonb_build_object('id', to_jsonb(current_setting('dp.o2')), 'count', 2, 'mine', false)),
  'poll_counts_and_mine: counts include the guest; mine is Carol''s own ticks');
select is(
  (current_setting('dp.poll')::jsonb->'options'->0->>'starts_at')::timestamptz,
  ((current_date + 5) + time '19:00') at time zone 'America/New_York',
  'poll_counts_and_mine: the current date comes first');
reset role;
select is(
  public.date_poll_json('e0e0e0e0-0000-0000-0000-00000000d101', null, 'guest-secret')
    -> 'options' -> 0 ->> 'mine',
  'true', 'poll_counts_and_mine: a guest secret marks the guest''s ticks');

-- ---------------------------------------------------------------------
-- poll_hidden_once_earliest_option_passed
-- ---------------------------------------------------------------------
update public.event_date_options set starts_at = now() - interval '1 hour'
 where id = current_setting('dp.o1')::uuid;
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000d103", "role": "authenticated"}';
select is(public.event_date_poll('e0e0e0e0-0000-0000-0000-00000000d101'), null::jsonb,
  'poll_hidden_once_earliest_option_passed: the poll is hidden');
select throws_ok(
  $$select public.vote_event_dates('e0e0e0e0-0000-0000-0000-00000000d101', true, array[]::uuid[])$$,
  'P0001', 'poll_closed', 'poll_hidden_once_earliest_option_passed: voting is closed');
reset role;
update public.event_date_options
   set starts_at = ((current_date + 7) + time '18:30') at time zone 'America/New_York'
 where id = current_setting('dp.o1')::uuid;

-- ---------------------------------------------------------------------
-- no such option
-- ---------------------------------------------------------------------
insert into public.event_date_options (id, event_id, starts_at) values
  ('0b0b0b0b-0000-0000-0000-00000000d199', 'e0e0e0e0-0000-0000-0000-00000000d102',
   now() + interval '20 days');
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000d103", "role": "authenticated"}';
select throws_ok(
  $$select public.vote_event_dates('e0e0e0e0-0000-0000-0000-00000000d101', true,
      array['0b0b0b0b-0000-0000-0000-00000000d199'::uuid])$$,
  'P0001', 'no such option', 'vote: an option of another game is refused');

-- ---------------------------------------------------------------------
-- tables_closed_to_clients
-- ---------------------------------------------------------------------
select throws_ok($$select * from public.event_date_options$$,
  '42501', null, 'tables_closed_to_clients: options');
select throws_ok($$select * from public.event_date_votes$$,
  '42501', null, 'tables_closed_to_clients: votes');
select throws_ok(
  $$select public.date_poll_json('e0e0e0e0-0000-0000-0000-00000000d101', null, 'x')$$,
  '42501', null, 'date_poll_json is not callable by clients');
select throws_ok(
  $$select public.date_poll_open('e0e0e0e0-0000-0000-0000-00000000d101')$$,
  '42501', null, 'date_poll_open is not callable by clients');
reset role;

-- =====================================================================
-- Task 1 review fixes: the horizon, date_poll_open directly, the voter key
-- =====================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000d101", "role": "authenticated"}';
select throws_ok(
  $$select public.offer_event_dates('e0e0e0e0-0000-0000-0000-00000000d104',
    jsonb_build_array(jsonb_build_object('date', 'infinity', 'time', '19:00')))$$,
  'P0001', 'invalid_options', 'offer_validates_options: an infinite date');
select throws_ok(
  format($$select public.offer_event_dates('e0e0e0e0-0000-0000-0000-00000000d104',
    jsonb_build_array(jsonb_build_object('date', %L, 'time', '19:00')))$$,
    (current_date + 800)::text),
  'P0001', 'invalid_options', 'offer_validates_options: beyond the horizon');
reset role;
select is(public.date_poll_open('e0e0e0e0-0000-0000-0000-00000000d102'), false,
  'date_poll_open: false for a cancelled game that has an option');
select is(public.date_poll_open('e0e0e0e0-0000-0000-0000-00000000d104'), false,
  'date_poll_open: false for a game with no options');
select lives_ok(
  $$insert into public.event_date_votes (event_id, option_id, voter_profile_id) values
      ('e0e0e0e0-0000-0000-0000-00000000d101', current_setting('dp.o1')::uuid,
       'bbbbbbbb-0000-0000-0000-00000000d102');
    insert into public.event_date_votes (event_id, option_id, voter_secret, voter_name) values
      ('e0e0e0e0-0000-0000-0000-00000000d101', current_setting('dp.o1')::uuid,
       'bbbbbbbb-0000-0000-0000-00000000d102', 'Imposter')$$,
  'a guest secret can never collide with a member id');

-- ---------------------------------------------------------------------
-- Choosing a date (Task 2). Fixtures: keep K, move M (with bookings),
-- fourth-move F, past P, a series occurrence, a Mahj Night N.
-- ---------------------------------------------------------------------
insert into auth.users (id, email) values
  ('dddddddd-0000-0000-0000-00000000d106', 'poll-dan@example.com'),
  ('ffffffff-0000-0000-0000-00000000d107', 'poll-eve@example.com');
insert into public.club_members (club_id, profile_id, role) values
  ('c1c1c1c1-0000-0000-0000-00000000d101', 'dddddddd-0000-0000-0000-00000000d106', 'member'),
  ('c1c1c1c1-0000-0000-0000-00000000d101', 'ffffffff-0000-0000-0000-00000000d107', 'member');
update public.profiles set display_name = 'Alice Poll'
 where id = 'aaaaaaaa-0000-0000-0000-00000000d101';

insert into public.events (id, club_id, venue_id, title, starts_at, ends_at, created_by, event_type, public_area) values
  ('e0e0e0e0-0000-0000-0000-00000000d111', 'c1c1c1c1-0000-0000-0000-00000000d101',
   '11111111-0000-0000-0000-00000000d101', 'Keep game',
   ((current_date + 12) + time '19:00') at time zone 'America/New_York',
   ((current_date + 12) + time '22:00') at time zone 'America/New_York',
   'aaaaaaaa-0000-0000-0000-00000000d101', 'regular', ''),
  ('e0e0e0e0-0000-0000-0000-00000000d112', 'c1c1c1c1-0000-0000-0000-00000000d101',
   '11111111-0000-0000-0000-00000000d101', 'Move game',
   ((current_date + 13) + time '19:00') at time zone 'America/New_York',
   ((current_date + 13) + time '22:00') at time zone 'America/New_York',
   'aaaaaaaa-0000-0000-0000-00000000d101', 'regular', ''),
  ('e0e0e0e0-0000-0000-0000-00000000d113', 'c1c1c1c1-0000-0000-0000-00000000d101',
   '11111111-0000-0000-0000-00000000d101', 'Busy game',
   ((current_date + 16) + time '19:00') at time zone 'America/New_York',
   ((current_date + 16) + time '22:00') at time zone 'America/New_York',
   'aaaaaaaa-0000-0000-0000-00000000d101', 'regular', ''),
  ('e0e0e0e0-0000-0000-0000-00000000d114', 'c1c1c1c1-0000-0000-0000-00000000d101',
   '11111111-0000-0000-0000-00000000d101', 'Stale game',
   ((current_date + 17) + time '19:00') at time zone 'America/New_York',
   ((current_date + 17) + time '22:00') at time zone 'America/New_York',
   'aaaaaaaa-0000-0000-0000-00000000d101', 'regular', ''),
  ('e0e0e0e0-0000-0000-0000-00000000d115', 'c1c1c1c1-0000-0000-0000-00000000d101',
   '11111111-0000-0000-0000-00000000d101', 'Poll night',
   ((current_date + 18) + time '19:00') at time zone 'America/New_York',
   ((current_date + 18) + time '22:00') at time zone 'America/New_York',
   'aaaaaaaa-0000-0000-0000-00000000d101', 'mahj_night', 'Brooklyn');

insert into public.event_date_options (event_id, starts_at) values
  ('e0e0e0e0-0000-0000-0000-00000000d111', ((current_date + 14) + time '19:00') at time zone 'America/New_York'),
  ('e0e0e0e0-0000-0000-0000-00000000d112', ((current_date + 15) + time '20:00') at time zone 'America/New_York'),
  ('e0e0e0e0-0000-0000-0000-00000000d113', ((current_date + 19) + time '19:00') at time zone 'America/New_York'),
  ('e0e0e0e0-0000-0000-0000-00000000d114', now() - interval '1 hour');
insert into public.event_date_votes (event_id, option_id, voter_profile_id)
  select event_id, id, 'bbbbbbbb-0000-0000-0000-00000000d102'
    from public.event_date_options where event_id = 'e0e0e0e0-0000-0000-0000-00000000d111';
-- Current-date ticks (option_id null), one member and one guest, on the keep
-- and the move game: they must not outlive the poll.
insert into public.event_date_votes (event_id, option_id, voter_profile_id) values
  ('e0e0e0e0-0000-0000-0000-00000000d111', null, 'cccccccc-0000-0000-0000-00000000d103'),
  ('e0e0e0e0-0000-0000-0000-00000000d112', null, 'cccccccc-0000-0000-0000-00000000d103');
insert into public.event_date_votes (event_id, option_id, voter_secret, voter_name) values
  ('e0e0e0e0-0000-0000-0000-00000000d111', null, 'guest-secret-keep-0000000001', 'Gus Keep'),
  ('e0e0e0e0-0000-0000-0000-00000000d112', null, 'guest-secret-move-0000000001', 'Gus Move');

-- Bookings on M: Alice (the caller) and Bob confirmed, Carol waitlisted,
-- Dan invited, Eve cancelled.
insert into public.booking_groups (id, event_id, club_id, created_by, status, waitlisted_at) values
  ('9909aaaa-0000-0000-0000-00000000d101', 'e0e0e0e0-0000-0000-0000-00000000d112', 'c1c1c1c1-0000-0000-0000-00000000d101', 'aaaaaaaa-0000-0000-0000-00000000d101', 'confirmed', null),
  ('9909aaaa-0000-0000-0000-00000000d102', 'e0e0e0e0-0000-0000-0000-00000000d112', 'c1c1c1c1-0000-0000-0000-00000000d101', 'cccccccc-0000-0000-0000-00000000d103', 'waitlisted', now());
insert into public.bookings (group_id, event_id, club_id, profile_id, booked_by, status, cancelled_at) values
  ('9909aaaa-0000-0000-0000-00000000d101', 'e0e0e0e0-0000-0000-0000-00000000d112', 'c1c1c1c1-0000-0000-0000-00000000d101', 'aaaaaaaa-0000-0000-0000-00000000d101', 'aaaaaaaa-0000-0000-0000-00000000d101', 'confirmed', null),
  ('9909aaaa-0000-0000-0000-00000000d101', 'e0e0e0e0-0000-0000-0000-00000000d112', 'c1c1c1c1-0000-0000-0000-00000000d101', 'bbbbbbbb-0000-0000-0000-00000000d102', 'aaaaaaaa-0000-0000-0000-00000000d101', 'confirmed', null),
  ('9909aaaa-0000-0000-0000-00000000d102', 'e0e0e0e0-0000-0000-0000-00000000d112', 'c1c1c1c1-0000-0000-0000-00000000d101', 'cccccccc-0000-0000-0000-00000000d103', 'cccccccc-0000-0000-0000-00000000d103', 'waitlisted', null),
  ('9909aaaa-0000-0000-0000-00000000d101', 'e0e0e0e0-0000-0000-0000-00000000d112', 'c1c1c1c1-0000-0000-0000-00000000d101', 'ffffffff-0000-0000-0000-00000000d107', 'aaaaaaaa-0000-0000-0000-00000000d101', 'cancelled', now());

insert into public.bookings (group_id, event_id, club_id, profile_id, booked_by, status, invite_holds_seat) values
  ('9909aaaa-0000-0000-0000-00000000d101', 'e0e0e0e0-0000-0000-0000-00000000d112', 'c1c1c1c1-0000-0000-0000-00000000d101', 'dddddddd-0000-0000-0000-00000000d106', 'aaaaaaaa-0000-0000-0000-00000000d101', 'invited', false);

-- Three moves already today on F.
insert into public.event_date_moves (event_id, from_starts_at, to_starts_at)
  select 'e0e0e0e0-0000-0000-0000-00000000d113', now() + interval '16 days', now() + interval '17 days'
    from generate_series(1, 3);

-- A weekly series occurrence with Bob booked and holding a standing seat.
insert into public.event_series (
  id, club_id, title, venue_id, frequency, weekday, start_time,
  duration_minutes, table_count, seating_mode, capacity, game_mode,
  starts_on, ends_on, created_by
) values
  ('55555555-0000-0000-0000-00000000d101', 'c1c1c1c1-0000-0000-0000-00000000d101',
   'Weekly poll game', '11111111-0000-0000-0000-00000000d101',
   'weekly', extract(dow from current_date + 3)::smallint, '19:00', 180,
   1, 'assigned_tables', null, 'open_play',
   current_date + 3, null, 'aaaaaaaa-0000-0000-0000-00000000d101');
select public.materialize_one_series('55555555-0000-0000-0000-00000000d101');
select set_config('dp.occ', (select id::text from public.events
  where series_id = '55555555-0000-0000-0000-00000000d101'
  order by starts_at limit 1), true);
select set_config('dp.occ_start', (select starts_at::text from public.events
  where id = current_setting('dp.occ')::uuid), true);
insert into public.standing_seats (series_id, profile_id) values
  ('55555555-0000-0000-0000-00000000d101', 'bbbbbbbb-0000-0000-0000-00000000d102');
insert into public.booking_groups (id, event_id, club_id, created_by) values
  ('9909aaaa-0000-0000-0000-00000000d103', current_setting('dp.occ')::uuid,
   'c1c1c1c1-0000-0000-0000-00000000d101', 'bbbbbbbb-0000-0000-0000-00000000d102');
insert into public.bookings (group_id, event_id, club_id, profile_id, booked_by, status) values
  ('9909aaaa-0000-0000-0000-00000000d103', current_setting('dp.occ')::uuid,
   'c1c1c1c1-0000-0000-0000-00000000d101', 'bbbbbbbb-0000-0000-0000-00000000d102',
   'bbbbbbbb-0000-0000-0000-00000000d102', 'confirmed');
insert into public.event_date_options (event_id, starts_at) values
  (current_setting('dp.occ')::uuid,
   (((current_setting('dp.occ_start')::timestamptz at time zone 'America/New_York')::date + 1)
    + time '18:00') at time zone 'America/New_York');

select set_config('dp.opt_' || right(event_id::text, 3), id::text, true)
  from public.event_date_options where event_id::text like 'e0e0e0e0-0000-0000-0000-00000000d11%';
select set_config('dp.opt_occ', (select id::text from public.event_date_options
  where event_id = current_setting('dp.occ')::uuid), true);

-- RSVPs on the Mahj Night.
insert into public.event_rsvps (id, event_id, name, email, status) values
  ('99990000-0000-0000-0000-00000000d101', 'e0e0e0e0-0000-0000-0000-00000000d115', 'Gigi Going', 'gigi@example.com', 'going'),
  ('99990000-0000-0000-0000-00000000d102', 'e0e0e0e0-0000-0000-0000-00000000d115', 'Hana Maybe', 'hana@example.com', 'maybe'),
  ('99990000-0000-0000-0000-00000000d103', 'e0e0e0e0-0000-0000-0000-00000000d115', 'Ivy No', 'ivy@example.com', 'no');
insert into public.event_date_options (event_id, starts_at) values
  ('e0e0e0e0-0000-0000-0000-00000000d115', ((current_date + 20) + time '19:00') at time zone 'America/New_York');
select set_config('dp.opt_115', (select id::text from public.event_date_options
  where event_id = 'e0e0e0e0-0000-0000-0000-00000000d115'), true);

-- choose_requires_organizer
set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000d102", "role": "authenticated"}';
select throws_ok(
  $$select public.choose_event_date('e0e0e0e0-0000-0000-0000-00000000d101', current_setting('dp.o1')::uuid)$$,
  '42501', null, 'choose_requires_organizer: a member cannot move the game');
select throws_ok(
  $$select public.choose_event_date('e0e0e0e0-0000-0000-0000-00000000d111', null)$$,
  '42501', null, 'choose_requires_organizer: a member cannot keep the date either');

set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000d101", "role": "authenticated"}';
select throws_ok(
  $$select public.choose_event_date('e0e0e0e0-0000-0000-0000-00000000d101',
      '0b0b0b0b-0000-0000-0000-00000000d199')$$,
  'P0001', 'no such option', 'choose: an option of another game is refused');

-- keep_closes_poll_without_moving
select lives_ok(
  $$select public.choose_event_date('e0e0e0e0-0000-0000-0000-00000000d111', null)$$,
  'keep_closes_poll_without_moving: keep');
reset role;
select is((select count(*)::int from public.event_date_options
            where event_id = 'e0e0e0e0-0000-0000-0000-00000000d111'), 0,
  'keep_closes_poll_without_moving: the options are gone');
select is((select count(*)::int from public.event_date_votes
            where event_id = 'e0e0e0e0-0000-0000-0000-00000000d111'), 0,
  'keep_closes_poll_without_moving: the votes are gone');
select is((select starts_at from public.events where id = 'e0e0e0e0-0000-0000-0000-00000000d111'),
  ((current_date + 12) + time '19:00') at time zone 'America/New_York',
  'keep_closes_poll_without_moving: the game did not move');
select is((select count(*)::int from public.event_date_moves
            where event_id = 'e0e0e0e0-0000-0000-0000-00000000d111')
        + (select count(*)::int from public.notification_outbox
            where event_id = 'e0e0e0e0-0000-0000-0000-00000000d111' and kind = 'event_date_moved'),
  0, 'keep_closes_poll_without_moving: no move, no alerts');

-- move_changes_start_keeps_duration
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000d101", "role": "authenticated"}';
select lives_ok(
  $$select public.choose_event_date('e0e0e0e0-0000-0000-0000-00000000d112',
      current_setting('dp.opt_112')::uuid)$$,
  'move_changes_start_keeps_duration: move');
reset role;
select is((select starts_at from public.events where id = 'e0e0e0e0-0000-0000-0000-00000000d112'),
  ((current_date + 15) + time '20:00') at time zone 'America/New_York',
  'move_changes_start_keeps_duration: the game starts at the option');
select is((select ends_at - starts_at from public.events where id = 'e0e0e0e0-0000-0000-0000-00000000d112'),
  interval '3 hours', 'move_changes_start_keeps_duration: still three hours');
select is((select count(*)::int from public.event_date_options
            where event_id = 'e0e0e0e0-0000-0000-0000-00000000d112'), 0,
  'move_changes_start_keeps_duration: the poll is closed');
select is((select count(*)::int from public.event_date_votes
            where event_id = 'e0e0e0e0-0000-0000-0000-00000000d112'), 0,
  'move_closes_poll: member and guest current-date ticks are gone too');
select is(
  (select jsonb_build_array(from_starts_at, to_starts_at)
     from public.event_date_moves where event_id = 'e0e0e0e0-0000-0000-0000-00000000d112'),
  jsonb_build_array(((current_date + 13) + time '19:00') at time zone 'America/New_York',
                    ((current_date + 15) + time '20:00') at time zone 'America/New_York'),
  'move_changes_start_keeps_duration: the move is recorded');

-- move_alerts_booked_members_not_caller
select is(
  (select array_agg(recipient_id::text order by recipient_id::text)
     from public.notification_outbox
    where event_id = 'e0e0e0e0-0000-0000-0000-00000000d112' and kind = 'event_date_moved'),
  array['bbbbbbbb-0000-0000-0000-00000000d102', 'cccccccc-0000-0000-0000-00000000d103',
        'dddddddd-0000-0000-0000-00000000d106'],
  'move_alerts_booked_members_not_caller: confirmed, waitlisted, invited; not the cancelled, not the host');
select is(
  (select payload from public.notification_outbox
    where event_id = 'e0e0e0e0-0000-0000-0000-00000000d112' and kind = 'event_date_moved'
      and recipient_id = 'bbbbbbbb-0000-0000-0000-00000000d102'),
  jsonb_build_object('event_id', 'e0e0e0e0-0000-0000-0000-00000000d112',
    'starts_at', ((current_date + 15) + time '20:00') at time zone 'America/New_York',
    'from_starts_at', ((current_date + 13) + time '19:00') at time zone 'America/New_York'),
  'move_alerts_booked_members_not_caller: the payload');
select is(
  (select dedupe_key from public.notification_outbox
    where event_id = 'e0e0e0e0-0000-0000-0000-00000000d112' and kind = 'event_date_moved'
      and recipient_id = 'bbbbbbbb-0000-0000-0000-00000000d102'),
  'event_date_moved:e0e0e0e0-0000-0000-0000-00000000d112:'
    || (select id::text from public.event_date_moves where event_id = 'e0e0e0e0-0000-0000-0000-00000000d112')
    || ':bbbbbbbb-0000-0000-0000-00000000d102',
  'move_alerts_booked_members_not_caller: the dedupe key');
select is((select count(*)::int from public.date_move_emails e
            join public.event_rsvps r on r.id = e.rsvp_id
           where r.event_id = 'e0e0e0e0-0000-0000-0000-00000000d112'), 0,
  'a regular game queues no guest emails');

-- move_series_occurrence_records_override_and_keeps_bookings
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000d101", "role": "authenticated"}';
select lives_ok(
  $$select public.choose_event_date(current_setting('dp.occ')::uuid,
      current_setting('dp.opt_occ')::uuid)$$,
  'move_series_occurrence: move');
reset role;
select is((select overrides from public.events where id = current_setting('dp.occ')::uuid),
  array['starts_at'], 'move_series_occurrence_records_override_and_keeps_bookings: starts_at override');
select is((select status::text from public.bookings
            where event_id = current_setting('dp.occ')::uuid
              and profile_id = 'bbbbbbbb-0000-0000-0000-00000000d102'),
  'confirmed', 'move_series_occurrence_records_override_and_keeps_bookings: booking kept');
select is((select count(*)::int from public.standing_seats
            where series_id = '55555555-0000-0000-0000-00000000d101'), 1,
  'move_series_occurrence_records_override_and_keeps_bookings: standing seat kept');

-- fourth_move_in_a_day_refused / cannot_move_to_past_option
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000d101", "role": "authenticated"}';
select throws_ok(
  $$select public.choose_event_date('e0e0e0e0-0000-0000-0000-00000000d113',
      current_setting('dp.opt_113')::uuid)$$,
  'P0001', 'too_many_moves', 'fourth_move_in_a_day_refused');
select throws_ok(
  $$select public.choose_event_date('e0e0e0e0-0000-0000-0000-00000000d114',
      current_setting('dp.opt_114')::uuid)$$,
  'P0001', 'poll_closed', 'cannot_move_to_past_option');

-- move_queues_emails_for_going_and_maybe_only; second_move_replaces_unsent_email
select lives_ok(
  $$select public.choose_event_date('e0e0e0e0-0000-0000-0000-00000000d115',
      current_setting('dp.opt_115')::uuid)$$,
  'move_queues_emails: move the Mahj Night');
reset role;
select is(
  (select array_agg(r.name order by r.name)
     from public.date_move_emails e join public.event_rsvps r on r.id = e.rsvp_id
    where r.event_id = 'e0e0e0e0-0000-0000-0000-00000000d115'),
  array['Gigi Going', 'Hana Maybe'],
  'move_queues_emails_for_going_and_maybe_only');
insert into public.event_date_options (event_id, starts_at) values
  ('e0e0e0e0-0000-0000-0000-00000000d115', ((current_date + 21) + time '19:00') at time zone 'America/New_York');
select set_config('dp.opt_115', (select id::text from public.event_date_options
  where event_id = 'e0e0e0e0-0000-0000-0000-00000000d115'), true);
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000d101", "role": "authenticated"}';
select public.choose_event_date('e0e0e0e0-0000-0000-0000-00000000d115',
  current_setting('dp.opt_115')::uuid);
reset role;
select is(
  (select count(*)::int from public.date_move_emails e join public.event_rsvps r on r.id = e.rsvp_id
    where r.event_id = 'e0e0e0e0-0000-0000-0000-00000000d115'),
  2, 'second_move_replaces_unsent_email: still one row per RSVP');
select is(
  (select count(distinct e.move_id)::int from public.date_move_emails e join public.event_rsvps r on r.id = e.rsvp_id
    where r.event_id = 'e0e0e0e0-0000-0000-0000-00000000d115'),
  1, 'second_move_replaces_unsent_email: all for the latest move');

-- email_drain_is_service_role_only
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000d101", "role": "authenticated"}';
select throws_ok($$select public.due_date_move_emails()$$, '42501', null,
  'email_drain_is_service_role_only: authenticated cannot read the queue');
select throws_ok($$select public.mark_date_move_email_sent(1)$$, '42501', null,
  'email_drain_is_service_role_only: authenticated cannot mark sent');
reset role;
set local role anon;
select throws_ok($$select public.due_date_move_emails()$$, '42501', null,
  'email_drain_is_service_role_only: anon cannot read the queue');
reset role;
set local role service_role;
select set_config('dp.due', (select e::text from jsonb_array_elements(public.due_date_move_emails()) e
  where e->>'name' = 'Gigi Going'), true);
select is(
  (current_setting('dp.due')::jsonb) - 'id' - 'secret' - 'token',
  jsonb_build_object('name', 'Gigi Going', 'email', 'gigi@example.com',
    'title', 'Poll night', 'host_first_name', 'Alice',
    'starts_at', ((current_date + 21) + time '19:00') at time zone 'America/New_York',
    'timezone', 'America/New_York', 'area', 'Brooklyn'),
  'due_date_move_emails: the row carries what the email needs');
select is(current_setting('dp.due')::jsonb->>'secret',
  (select rsvp_secret from public.event_rsvps where id = '99990000-0000-0000-0000-00000000d101'),
  'due_date_move_emails: the RSVP secret');
select is(current_setting('dp.due')::jsonb->>'token',
  (select link_token from public.clubs where id = 'c1c1c1c1-0000-0000-0000-00000000d101'),
  'due_date_move_emails: the link token');
select public.mark_date_move_email_sent((current_setting('dp.due')::jsonb->>'id')::bigint);
select is(
  (select count(*)::int from jsonb_array_elements(public.due_date_move_emails()) e
    where e->>'name' = 'Gigi Going'),
  0, 'mark_date_move_email_sent: a sent email leaves the queue');
reset role;

-- =====================================================================
-- Final review fixes
-- =====================================================================
insert into public.events (id, club_id, venue_id, title, starts_at, ends_at, created_by, event_type, public_area, game_mode) values
  ('e0e0e0e0-0000-0000-0000-00000000d116', 'c1c1c1c1-0000-0000-0000-00000000d101',
   '11111111-0000-0000-0000-00000000d101', 'Expired poll game',
   ((current_date + 25) + time '19:00') at time zone 'America/New_York',
   ((current_date + 25) + time '22:00') at time zone 'America/New_York',
   'aaaaaaaa-0000-0000-0000-00000000d101', 'regular', '', 'open_play'),
  ('e0e0e0e0-0000-0000-0000-00000000d117', 'c1c1c1c1-0000-0000-0000-00000000d101',
   '11111111-0000-0000-0000-00000000d101', 'Invite-only game',
   ((current_date + 26) + time '19:00') at time zone 'America/New_York',
   ((current_date + 26) + time '22:00') at time zone 'America/New_York',
   'aaaaaaaa-0000-0000-0000-00000000d101', 'regular', '', 'invite_only');

-- offer_after_expiry: an option earlier than now hides the card; the host
-- can still offer new dates, and the stale options and ticks are cleared.
insert into public.event_date_options (event_id, starts_at) values
  ('e0e0e0e0-0000-0000-0000-00000000d116', now() - interval '1 hour');
insert into public.event_date_votes (event_id, option_id, voter_profile_id)
  select event_id, id, 'bbbbbbbb-0000-0000-0000-00000000d102'
    from public.event_date_options where event_id = 'e0e0e0e0-0000-0000-0000-00000000d116';
insert into public.event_date_votes (event_id, option_id, voter_profile_id) values
  ('e0e0e0e0-0000-0000-0000-00000000d116', null, 'bbbbbbbb-0000-0000-0000-00000000d102');
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000d101", "role": "authenticated"}';
select lives_ok(
  format($$select public.offer_event_dates('e0e0e0e0-0000-0000-0000-00000000d116',
    jsonb_build_array(jsonb_build_object('date', %L, 'time', '19:00')))$$,
    (current_date + 30)::text),
  'offer_after_expiry: a new offer works once the old poll has expired');
reset role;
select is((select count(*)::int from public.event_date_options
            where event_id = 'e0e0e0e0-0000-0000-0000-00000000d116'
              and starts_at > now()), 1,
  'offer_after_expiry: exactly the new option remains');
select is((select count(*)::int from public.event_date_options
            where event_id = 'e0e0e0e0-0000-0000-0000-00000000d116')
        + (select count(*)::int from public.event_date_votes
            where event_id = 'e0e0e0e0-0000-0000-0000-00000000d116'), 1,
  'offer_after_expiry: the stale options and ticks are cleared');

-- poll_respects_game_visibility: an invite-only game's poll is only for the
-- host and people with a booking.
insert into public.event_date_options (event_id, starts_at) values
  ('e0e0e0e0-0000-0000-0000-00000000d117', ((current_date + 28) + time '19:00') at time zone 'America/New_York');
insert into public.booking_groups (id, event_id, club_id, created_by, status) values
  ('9909aaaa-0000-0000-0000-00000000d117', 'e0e0e0e0-0000-0000-0000-00000000d117',
   'c1c1c1c1-0000-0000-0000-00000000d101', 'bbbbbbbb-0000-0000-0000-00000000d102', 'confirmed');
insert into public.bookings (group_id, event_id, club_id, profile_id, booked_by, status) values
  ('9909aaaa-0000-0000-0000-00000000d117', 'e0e0e0e0-0000-0000-0000-00000000d117',
   'c1c1c1c1-0000-0000-0000-00000000d101', 'bbbbbbbb-0000-0000-0000-00000000d102',
   'bbbbbbbb-0000-0000-0000-00000000d102', 'confirmed');
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000d103", "role": "authenticated"}';
select is(public.event_date_poll('e0e0e0e0-0000-0000-0000-00000000d117'), null::jsonb,
  'poll_respects_game_visibility: a member without a booking reads null');
select throws_ok(
  $$select public.vote_event_dates('e0e0e0e0-0000-0000-0000-00000000d117', true, array[]::uuid[])$$,
  '42501', null, 'poll_respects_game_visibility: and cannot vote');
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000d102", "role": "authenticated"}';
select isnt(public.event_date_poll('e0e0e0e0-0000-0000-0000-00000000d117'), null::jsonb,
  'poll_respects_game_visibility: a booked member reads the poll');
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000d101", "role": "authenticated"}';
select isnt(public.event_date_poll('e0e0e0e0-0000-0000-0000-00000000d117'), null::jsonb,
  'poll_respects_game_visibility: the host reads the poll');
reset role;

-- drain_rechecks_state: a queued email is dropped (marked sent) when the
-- game was cancelled or has started, or the RSVP is no longer going/maybe.
insert into public.events (id, club_id, venue_id, title, starts_at, ends_at, created_by, event_type, public_area, status) values
  ('e0e0e0e0-0000-0000-0000-00000000d118', 'c1c1c1c1-0000-0000-0000-00000000d101',
   '11111111-0000-0000-0000-00000000d101', 'Drain live',
   now() + interval '30 days', now() + interval '30 days 3 hours',
   'aaaaaaaa-0000-0000-0000-00000000d101', 'mahj_night', 'Queens', 'published'),
  ('e0e0e0e0-0000-0000-0000-00000000d119', 'c1c1c1c1-0000-0000-0000-00000000d101',
   '11111111-0000-0000-0000-00000000d101', 'Drain cancelled',
   now() + interval '31 days', now() + interval '31 days 3 hours',
   'aaaaaaaa-0000-0000-0000-00000000d101', 'mahj_night', 'Queens', 'cancelled'),
  ('e0e0e0e0-0000-0000-0000-00000000d120', 'c1c1c1c1-0000-0000-0000-00000000d101',
   '11111111-0000-0000-0000-00000000d101', 'Drain started',
   now() - interval '1 hour', now() + interval '2 hours',
   'aaaaaaaa-0000-0000-0000-00000000d101', 'mahj_night', 'Queens', 'published');
insert into public.event_rsvps (id, event_id, name, email, status) values
  ('99990000-0000-0000-0000-00000000d111', 'e0e0e0e0-0000-0000-0000-00000000d118', 'Rob Live', 'rob@example.com', 'going'),
  ('99990000-0000-0000-0000-00000000d112', 'e0e0e0e0-0000-0000-0000-00000000d118', 'Ned Notgoing', 'ned@example.com', 'no'),
  ('99990000-0000-0000-0000-00000000d113', 'e0e0e0e0-0000-0000-0000-00000000d119', 'Cal Cancelled', 'cal@example.com', 'going'),
  ('99990000-0000-0000-0000-00000000d114', 'e0e0e0e0-0000-0000-0000-00000000d120', 'Sam Started', 'sam@example.com', 'going');
insert into public.event_date_moves (event_id, from_starts_at, to_starts_at)
  select id, starts_at, starts_at from public.events
   where id in ('e0e0e0e0-0000-0000-0000-00000000d118', 'e0e0e0e0-0000-0000-0000-00000000d119',
                'e0e0e0e0-0000-0000-0000-00000000d120');
insert into public.date_move_emails (rsvp_id, move_id)
  select r.id, (select m.id from public.event_date_moves m where m.event_id = r.event_id)
    from public.event_rsvps r
   where r.name in ('Rob Live', 'Ned Notgoing', 'Cal Cancelled', 'Sam Started');
set local role service_role;
select set_config('dp.drain', public.due_date_move_emails()::text, true);
reset role;
select is((select count(*)::int from jsonb_array_elements(current_setting('dp.drain')::jsonb) e
            where e->>'name' = 'Rob Live'), 1,
  'drain_rechecks_state: a live going RSVP is still due');
select is((select count(*)::int from jsonb_array_elements(current_setting('dp.drain')::jsonb) e
            where e->>'name' in ('Ned Notgoing', 'Cal Cancelled', 'Sam Started')), 0,
  'drain_rechecks_state: not-going, cancelled and started are not due');
select is((select count(*)::int from public.date_move_emails d
            join public.event_rsvps r on r.id = d.rsvp_id
            where r.name in ('Ned Notgoing', 'Cal Cancelled', 'Sam Started')
              and d.sent_at is not null), 3,
  'drain_rechecks_state: the dropped ones are marked sent');
select is((select count(*)::int from public.date_move_emails d
            join public.event_rsvps r on r.id = d.rsvp_id
            where r.name = 'Rob Live' and d.sent_at is null), 1,
  'drain_rechecks_state: the live one stays unsent');

select * from finish();
rollback;
