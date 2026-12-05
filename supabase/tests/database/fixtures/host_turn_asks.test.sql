begin;
set local search_path to extensions, public;
select plan(42);

/*
 * The host-turn engine (20261205110000_host_turn_asks.sql). Alice runs two
 * groups with Hosts rotate on; Carol, Dan and Erin join each rotation in that
 * order (positions 1, 2, 3). Group One gets a single one-off game; Group Two
 * a weekly series, whose games g1 ... g6 (soonest first) carry the rest
 * of the story. Game ids are kept in transaction-local settings (turn.g1 ...)
 * so the RPC calls made as `authenticated` can name them.
 */

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000f101', 'turn-alice@example.com'),
  ('cccccccc-0000-0000-0000-00000000f103', 'turn-carol@example.com'),
  ('dddddddd-0000-0000-0000-00000000f104', 'turn-dan@example.com'),
  ('eeeeeeee-0000-0000-0000-00000000f105', 'turn-erin@example.com');

insert into public.clubs (id, name, slug, visibility, timezone, created_by) values
  ('c1c1c1c1-0000-0000-0000-00000000f101', 'Turn Group One', 'turn-group-one',
   'private', 'America/New_York', 'aaaaaaaa-0000-0000-0000-00000000f101'),
  ('c2c2c2c2-0000-0000-0000-00000000f102', 'Turn Group Two', 'turn-group-two',
   'private', 'America/New_York', 'aaaaaaaa-0000-0000-0000-00000000f101');

insert into public.club_members (club_id, profile_id, role)
select c.id, m.profile_id, m.role::public.club_role
  from (values ('c1c1c1c1-0000-0000-0000-00000000f101'::uuid),
               ('c2c2c2c2-0000-0000-0000-00000000f102'::uuid)) c(id)
 cross join (values
   ('aaaaaaaa-0000-0000-0000-00000000f101'::uuid, 'host'),
   ('cccccccc-0000-0000-0000-00000000f103'::uuid, 'member'),
   ('dddddddd-0000-0000-0000-00000000f104'::uuid, 'member'),
   ('eeeeeeee-0000-0000-0000-00000000f105'::uuid, 'member')) m(profile_id, role);

insert into public.venues (id, name, added_by_club_id, created_by) values
  ('11111111-0000-0000-0000-00000000f101', 'The Hall',
   'c1c1c1c1-0000-0000-0000-00000000f101', 'aaaaaaaa-0000-0000-0000-00000000f101'),
  ('22222222-0000-0000-0000-00000000f102', 'The Library',
   'c2c2c2c2-0000-0000-0000-00000000f102', 'aaaaaaaa-0000-0000-0000-00000000f101');

-- Hosts rotate on, and Carol, Dan, Erin join both rotations in that order.
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f101", "role": "authenticated"}';
select public.set_hosts_rotate('c1c1c1c1-0000-0000-0000-00000000f101', true);
select public.set_hosts_rotate('c2c2c2c2-0000-0000-0000-00000000f102', true);
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f103", "role": "authenticated"}';
select public.join_host_rotation('c1c1c1c1-0000-0000-0000-00000000f101', 'Carol''s place', '1 Elm St', 'Suwanee');
select public.join_host_rotation('c2c2c2c2-0000-0000-0000-00000000f102', 'Carol''s place', '1 Elm St', 'Suwanee');
set local request.jwt.claims = '{"sub": "dddddddd-0000-0000-0000-00000000f104", "role": "authenticated"}';
select public.join_host_rotation('c1c1c1c1-0000-0000-0000-00000000f101', 'Dan''s place', '', 'Duluth');
select public.join_host_rotation('c2c2c2c2-0000-0000-0000-00000000f102', 'Dan''s place', '', 'Duluth');
set local request.jwt.claims = '{"sub": "eeeeeeee-0000-0000-0000-00000000f105", "role": "authenticated"}';
select public.join_host_rotation('c1c1c1c1-0000-0000-0000-00000000f101', 'Erin''s place', '', 'Norcross');
select public.join_host_rotation('c2c2c2c2-0000-0000-0000-00000000f102', 'Erin''s place', '', 'Norcross');
reset role;

-- ---------------------------------------------------------------------
-- first_game_asks_position_1
-- ---------------------------------------------------------------------
insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, created_by) values
  ('e0e0e0e0-0000-0000-0000-00000000f101', 'c1c1c1c1-0000-0000-0000-00000000f101',
   'One-off game', '11111111-0000-0000-0000-00000000f101',
   now() + interval '2 days', now() + interval '2 days 3 hours',
   'aaaaaaaa-0000-0000-0000-00000000f101');

select is(
  (select host_asked_id from public.events where id = 'e0e0e0e0-0000-0000-0000-00000000f101'),
  'cccccccc-0000-0000-0000-00000000f103'::uuid,
  'first_game_asks_position_1: a new game asks Carol (position 1)');
select is(
  (select count(*)::int from public.notification_outbox
    where recipient_id = 'cccccccc-0000-0000-0000-00000000f103'
      and club_id = 'c1c1c1c1-0000-0000-0000-00000000f101'
      and event_id = 'e0e0e0e0-0000-0000-0000-00000000f101'
      and kind = 'host_turn'),
  1, 'first_game_asks_position_1: Carol gets one host_turn alert');

-- ---------------------------------------------------------------------
-- one_ask_across_materialized_series
-- ---------------------------------------------------------------------
insert into public.event_series (
  id, club_id, title, venue_id, frequency, weekday, start_time,
  duration_minutes, table_count, starts_on, ends_on, created_by
) values (
  '55555555-0000-0000-0000-00000000f102',
  'c2c2c2c2-0000-0000-0000-00000000f102', 'Weekly game',
  '22222222-0000-0000-0000-00000000f102',
  'weekly', extract(dow from current_date + 2)::smallint, '19:00', 180, 1,
  current_date + 2, current_date + 40,
  'aaaaaaaa-0000-0000-0000-00000000f101');

select public.materialize_one_series('55555555-0000-0000-0000-00000000f102');

select set_config('turn.g' || n,
  (select id::text from public.events
    where series_id = '55555555-0000-0000-0000-00000000f102'
    order by starts_at offset n - 1 limit 1), true)
  from generate_series(1, 6) n;

select cmp_ok(
  (select count(*)::int from public.events
    where series_id = '55555555-0000-0000-0000-00000000f102' and starts_at > now()),
  '>=', 5, 'one_ask_across_materialized_series: the series made several future games');
select is(
  (select count(*)::int from public.events
    where series_id = '55555555-0000-0000-0000-00000000f102' and host_asked_id is not null),
  1, 'one_ask_across_materialized_series: exactly one of them carries an ask');
select is(
  (select host_asked_id from public.events where id = current_setting('turn.g1')::uuid),
  'cccccccc-0000-0000-0000-00000000f103'::uuid,
  'one_ask_across_materialized_series: the soonest game asks Carol');
select is(
  (select count(*)::int from public.notification_outbox
    where recipient_id = 'cccccccc-0000-0000-0000-00000000f103'
      and club_id = 'c2c2c2c2-0000-0000-0000-00000000f102'
      and kind = 'host_turn'),
  1, 'one_ask_across_materialized_series: Carol gets exactly one host_turn alert');

-- ---------------------------------------------------------------------
-- answer_by_someone_else_refused
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "dddddddd-0000-0000-0000-00000000f104", "role": "authenticated"}';
select throws_ok(
  $$select public.answer_host_turn(current_setting('turn.g1')::uuid, true)$$,
  '42501', null, 'answer_by_someone_else_refused: Dan cannot answer Carol''s ask');

-- ---------------------------------------------------------------------
-- accept_moves_game_and_asks_next_game
-- ---------------------------------------------------------------------
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f103", "role": "authenticated"}';
select lives_ok(
  $$select public.answer_host_turn(current_setting('turn.g1')::uuid, true)$$,
  'accept_moves_game_and_asks_next_game: Carol accepts g1');
reset role;

select is(
  (select host_id from public.events where id = current_setting('turn.g1')::uuid),
  'cccccccc-0000-0000-0000-00000000f103'::uuid,
  'accept_moves_game_and_asks_next_game: Carol is g1''s host');
select is(
  (select host_asked_id from public.events where id = current_setting('turn.g1')::uuid),
  null, 'accept_moves_game_and_asks_next_game: g1 no longer carries an ask');
select is(
  (select venue_id from public.events where id = current_setting('turn.g1')::uuid),
  (select venue_id from public.host_rotation
    where club_id = 'c2c2c2c2-0000-0000-0000-00000000f102'
      and profile_id = 'cccccccc-0000-0000-0000-00000000f103'),
  'accept_moves_game_and_asks_next_game: g1 moves to Carol''s place');
select ok(
  (select 'venue_id' = any(overrides) from public.events where id = current_setting('turn.g1')::uuid),
  'accept_moves_game_and_asks_next_game: the place is a series override');
select isnt(
  (select details_changed_at from public.events where id = current_setting('turn.g1')::uuid),
  null, 'accept_moves_game_and_asks_next_game: g1 is stamped as updated');
select ok(
  exists (select 1 from public.event_views
           where profile_id = 'cccccccc-0000-0000-0000-00000000f103'
             and event_id = current_setting('turn.g1')::uuid),
  'accept_moves_game_and_asks_next_game: Carol has seen her own change');
select is(
  (select host_asked_id from public.events where id = current_setting('turn.g2')::uuid),
  'dddddddd-0000-0000-0000-00000000f104'::uuid,
  'accept_moves_game_and_asks_next_game: g2 now asks Dan');

-- ---------------------------------------------------------------------
-- pass_asks_next_person
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "dddddddd-0000-0000-0000-00000000f104", "role": "authenticated"}';
select public.answer_host_turn(current_setting('turn.g2')::uuid, false);
reset role;

select is(
  (select host_asked_id from public.events where id = current_setting('turn.g2')::uuid),
  'eeeeeeee-0000-0000-0000-00000000f105'::uuid,
  'pass_asks_next_person: after Dan passes, g2 asks Erin');
select ok(
  (select 'dddddddd-0000-0000-0000-00000000f104'::uuid = any(host_passed_ids)
     from public.events where id = current_setting('turn.g2')::uuid),
  'pass_asks_next_person: Dan is recorded as having passed');

-- ---------------------------------------------------------------------
-- everyone_passes_leaves_no_ask
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "eeeeeeee-0000-0000-0000-00000000f105", "role": "authenticated"}';
select public.answer_host_turn(current_setting('turn.g2')::uuid, false);
reset role;

select is(
  (select host_asked_id from public.events where id = current_setting('turn.g2')::uuid),
  'cccccccc-0000-0000-0000-00000000f103'::uuid,
  'everyone_passes_leaves_no_ask: after Erin passes, the ask wraps round to Carol');

set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f103", "role": "authenticated"}';
select public.answer_host_turn(current_setting('turn.g2')::uuid, false);
reset role;

select is(
  (select host_asked_id from public.events where id = current_setting('turn.g2')::uuid),
  null, 'everyone_passes_leaves_no_ask: once everyone has passed, nobody is asked');
select is(
  (select venue_id from public.events where id = current_setting('turn.g2')::uuid),
  '22222222-0000-0000-0000-00000000f102'::uuid,
  'everyone_passes_leaves_no_ask: g2 keeps its place');
select is(
  (select count(*)::int from public.events
    where club_id = 'c2c2c2c2-0000-0000-0000-00000000f102' and host_asked_id is not null),
  0, 'everyone_passes_leaves_no_ask: later games still wait their turn');

-- ---------------------------------------------------------------------
-- assign_requires_organizer
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f103", "role": "authenticated"}';
select throws_ok(
  $$select public.assign_host_ask(current_setting('turn.g2')::uuid, 'eeeeeeee-0000-0000-0000-00000000f105')$$,
  '42501', null, 'assign_requires_organizer: Carol cannot assign the ask');

-- ---------------------------------------------------------------------
-- rotation_continues_from_accepted
-- ---------------------------------------------------------------------
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f101", "role": "authenticated"}';
select lives_ok(
  $$select public.assign_host_ask(current_setting('turn.g2')::uuid, 'eeeeeeee-0000-0000-0000-00000000f105')$$,
  'rotation_continues_from_accepted: Alice asks Erin by hand');
reset role;

select is(
  (select host_asked_id from public.events where id = current_setting('turn.g2')::uuid),
  'eeeeeeee-0000-0000-0000-00000000f105'::uuid,
  'rotation_continues_from_accepted: g2 asks Erin');

set local role authenticated;
set local request.jwt.claims = '{"sub": "eeeeeeee-0000-0000-0000-00000000f105", "role": "authenticated"}';
select public.answer_host_turn(current_setting('turn.g2')::uuid, true);
reset role;

select is(
  (select host_id from public.events where id = current_setting('turn.g2')::uuid),
  'eeeeeeee-0000-0000-0000-00000000f105'::uuid,
  'rotation_continues_from_accepted: Erin hosts g2');
select is(
  (select host_asked_id from public.events where id = current_setting('turn.g3')::uuid),
  'cccccccc-0000-0000-0000-00000000f103'::uuid,
  'rotation_continues_from_accepted: g3 asks Carol (after Erin), not Dan');

-- ---------------------------------------------------------------------
-- manual_assign_survives_refresh
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f101", "role": "authenticated"}';
select public.assign_host_ask(current_setting('turn.g3')::uuid, 'eeeeeeee-0000-0000-0000-00000000f105');
reset role;

insert into public.events (club_id, title, venue_id, starts_at, ends_at, created_by) values
  ('c2c2c2c2-0000-0000-0000-00000000f102', 'Far-off game',
   '22222222-0000-0000-0000-00000000f102',
   now() + interval '90 days', now() + interval '90 days 3 hours',
   'aaaaaaaa-0000-0000-0000-00000000f101');

select is(
  (select host_asked_id from public.events where id = current_setting('turn.g3')::uuid),
  'eeeeeeee-0000-0000-0000-00000000f105'::uuid,
  'manual_assign_survives_refresh: Erin is still asked after another game is added');
select is(
  (select count(*)::int from public.notification_outbox
    where recipient_id = 'eeeeeeee-0000-0000-0000-00000000f105'
      and event_id = current_setting('turn.g3')::uuid
      and kind = 'host_turn'),
  1, 'manual_assign_survives_refresh: Erin was alerted once for g3');

-- ---------------------------------------------------------------------
-- ask_moves_when_asked_game_cancelled (through cancel_event, as Alice)
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f101", "role": "authenticated"}';
select public.cancel_event(current_setting('turn.g3')::uuid);
reset role;

select is(
  (select host_asked_id from public.events where id = current_setting('turn.g3')::uuid),
  null, 'ask_moves_when_asked_game_cancelled: the cancelled game carries no ask');
select is(
  (select host_asked_id from public.events where id = current_setting('turn.g4')::uuid),
  'cccccccc-0000-0000-0000-00000000f103'::uuid,
  'ask_moves_when_asked_game_cancelled: the next game asks Carol (after Erin)');

-- ---------------------------------------------------------------------
-- ask_moves_when_asked_member_leaves (as the table owner: members cannot
-- delete membership rows directly)
-- ---------------------------------------------------------------------
delete from public.club_members
 where club_id = 'c2c2c2c2-0000-0000-0000-00000000f102'
   and profile_id = 'cccccccc-0000-0000-0000-00000000f103';

select is(
  (select host_asked_id from public.events where id = current_setting('turn.g4')::uuid),
  'dddddddd-0000-0000-0000-00000000f104'::uuid,
  'ask_moves_when_asked_member_leaves: with Carol gone, g4 asks Dan');

-- ---------------------------------------------------------------------
-- ask_moves_when_asked_game_deleted (shortening a series deletes its later
-- games outright; here as the table owner)
-- ---------------------------------------------------------------------
delete from public.events where id = current_setting('turn.g4')::uuid;

select is(
  (select host_asked_id from public.events where id = current_setting('turn.g5')::uuid),
  'dddddddd-0000-0000-0000-00000000f104'::uuid,
  'ask_moves_when_asked_game_deleted: the next game asks Dan');

-- ---------------------------------------------------------------------
-- ask_moves_when_asked_game_starts: time passes with no write, so no
-- trigger fires (simulated by moving g5 into the past with triggers off);
-- the cron sweep moves the ask on.
-- ---------------------------------------------------------------------
set local session_replication_role = replica;
update public.events set starts_at = now() - interval '1 hour'
 where id = current_setting('turn.g5')::uuid;
set local session_replication_role = origin;

select is(
  (select host_asked_id from public.events where id = current_setting('turn.g5')::uuid),
  'dddddddd-0000-0000-0000-00000000f104'::uuid,
  'ask_moves_when_asked_game_starts: before the sweep the started game is still asked');

select public.refresh_due_host_asks();

select is(
  (select host_asked_id from public.events where id = current_setting('turn.g5')::uuid),
  null, 'ask_moves_when_asked_game_starts: the started game no longer carries an ask');
select is(
  (select host_asked_id from public.events where id = current_setting('turn.g6')::uuid),
  'dddddddd-0000-0000-0000-00000000f104'::uuid,
  'ask_moves_when_asked_game_starts: the next game asks Dan');
select is(
  (select count(*)::int from cron.job
    where jobname = 'refresh-host-asks' and schedule = '*/15 * * * *'),
  1, 'ask_moves_when_asked_game_starts: the sweep runs every 15 minutes');
select ok(
  not has_function_privilege('authenticated', 'public.refresh_due_host_asks()', 'EXECUTE'),
  'ask_moves_when_asked_game_starts: clients cannot call the sweep');

-- ---------------------------------------------------------------------
-- turning_off_clears_asks
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f101", "role": "authenticated"}';
select public.set_hosts_rotate('c2c2c2c2-0000-0000-0000-00000000f102', false);
reset role;

select is(
  (select count(*)::int from public.events
    where club_id = 'c2c2c2c2-0000-0000-0000-00000000f102'
      and starts_at > now() and host_asked_id is not null),
  0, 'turning_off_clears_asks: no future game carries an ask');
select is(
  (select host_id from public.events where id = current_setting('turn.g2')::uuid),
  'eeeeeeee-0000-0000-0000-00000000f105'::uuid,
  'turning_off_clears_asks: an accepted game keeps its host');

-- ---------------------------------------------------------------------
-- Guard rails on answer / assign
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f101", "role": "authenticated"}';
select throws_ok(
  $$select public.assign_host_ask(current_setting('turn.g6')::uuid, 'dddddddd-0000-0000-0000-00000000f104')$$,
  '23514', null, 'assign is refused while Hosts rotate is off');
select throws_ok(
  $$select public.assign_host_ask('e0e0e0e0-0000-0000-0000-00000000f101', 'aaaaaaaa-0000-0000-0000-00000000f101')$$,
  'P0002', null, 'assign is refused for someone not in the rotation');
reset role;

-- A game that has started can no longer be answered (as owner, move Group
-- One's game into the past while it still carries Carol's ask).
select set_config('mahjhero.host_turn_write', 'on', true);
update public.events
   set starts_at = now() - interval '1 hour', ends_at = now() + interval '2 hours'
 where id = 'e0e0e0e0-0000-0000-0000-00000000f101';
update public.events set host_asked_id = 'cccccccc-0000-0000-0000-00000000f103'
 where id = 'e0e0e0e0-0000-0000-0000-00000000f101';

set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f103", "role": "authenticated"}';
select throws_ok(
  $$select public.answer_host_turn('e0e0e0e0-0000-0000-0000-00000000f101', true)$$,
  '23514', null, 'a game that has started cannot be answered');
reset role;

select * from finish();
rollback;
