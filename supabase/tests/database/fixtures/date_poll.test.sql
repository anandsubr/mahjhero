begin;
set local search_path to extensions, public;
select plan(28);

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

select * from finish();
rollback;
