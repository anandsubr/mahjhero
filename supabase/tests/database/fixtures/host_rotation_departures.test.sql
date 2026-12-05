begin;
set local search_path to extensions, public;
select plan(17);

/*
 * The host-turn engine when people leave (20261205100000_host_rotation.sql,
 * 20261205110000_host_turn_asks.sql). Alice runs three groups with Hosts
 * rotate on. Group One: Carol, Dan, Erin in the rotation, games gA, gB, gC
 * (soonest first). Group Two: Carol, Erin. Group Three: Carol, Erin, Fred,
 * with a weekly series on which Erin holds a standing seat.
 */

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000f301', 'depart-alice@example.com'),
  ('cccccccc-0000-0000-0000-00000000f303', 'depart-carol@example.com'),
  ('dddddddd-0000-0000-0000-00000000f304', 'depart-dan@example.com'),
  ('eeeeeeee-0000-0000-0000-00000000f305', 'depart-erin@example.com'),
  ('ffffffff-0000-0000-0000-00000000f306', 'depart-fred@example.com');

insert into public.clubs (id, name, slug, visibility, timezone, created_by) values
  ('c1c1c1c1-0000-0000-0000-00000000f301', 'Depart One', 'depart-one',
   'private', 'America/New_York', 'aaaaaaaa-0000-0000-0000-00000000f301'),
  ('c2c2c2c2-0000-0000-0000-00000000f302', 'Depart Two', 'depart-two',
   'private', 'America/New_York', 'aaaaaaaa-0000-0000-0000-00000000f301'),
  ('c3c3c3c3-0000-0000-0000-00000000f303', 'Depart Three', 'depart-three',
   'private', 'America/New_York', 'aaaaaaaa-0000-0000-0000-00000000f301');

insert into public.club_members (club_id, profile_id, role)
select c.id, m.profile_id, m.role::public.club_role
  from (values ('c1c1c1c1-0000-0000-0000-00000000f301'::uuid),
               ('c2c2c2c2-0000-0000-0000-00000000f302'::uuid),
               ('c3c3c3c3-0000-0000-0000-00000000f303'::uuid)) c(id)
 cross join (values
   ('aaaaaaaa-0000-0000-0000-00000000f301'::uuid, 'host'),
   ('cccccccc-0000-0000-0000-00000000f303'::uuid, 'member'),
   ('dddddddd-0000-0000-0000-00000000f304'::uuid, 'member'),
   ('eeeeeeee-0000-0000-0000-00000000f305'::uuid, 'member'),
   ('ffffffff-0000-0000-0000-00000000f306'::uuid, 'member')) m(profile_id, role);

insert into public.venues (id, name, added_by_club_id, created_by) values
  ('11111111-0000-0000-0000-00000000f301', 'Hall One',
   'c1c1c1c1-0000-0000-0000-00000000f301', 'aaaaaaaa-0000-0000-0000-00000000f301'),
  ('22222222-0000-0000-0000-00000000f302', 'Hall Two',
   'c2c2c2c2-0000-0000-0000-00000000f302', 'aaaaaaaa-0000-0000-0000-00000000f301'),
  ('33333333-0000-0000-0000-00000000f303', 'Hall Three',
   'c3c3c3c3-0000-0000-0000-00000000f303', 'aaaaaaaa-0000-0000-0000-00000000f301');

set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f301", "role": "authenticated"}';
select public.set_hosts_rotate('c1c1c1c1-0000-0000-0000-00000000f301', true);
select public.set_hosts_rotate('c2c2c2c2-0000-0000-0000-00000000f302', true);
select public.set_hosts_rotate('c3c3c3c3-0000-0000-0000-00000000f303', true);
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f303", "role": "authenticated"}';
select public.join_host_rotation('c1c1c1c1-0000-0000-0000-00000000f301', 'Carol''s place', '', 'Suwanee');
select public.join_host_rotation('c2c2c2c2-0000-0000-0000-00000000f302', 'Carol''s place', '', 'Suwanee');
select public.join_host_rotation('c3c3c3c3-0000-0000-0000-00000000f303', 'Carol''s place', '', 'Suwanee');
set local request.jwt.claims = '{"sub": "dddddddd-0000-0000-0000-00000000f304", "role": "authenticated"}';
select public.join_host_rotation('c1c1c1c1-0000-0000-0000-00000000f301', 'Dan''s place', '', 'Duluth');
set local request.jwt.claims = '{"sub": "eeeeeeee-0000-0000-0000-00000000f305", "role": "authenticated"}';
select public.join_host_rotation('c1c1c1c1-0000-0000-0000-00000000f301', 'Erin''s place', '', 'Norcross');
select public.join_host_rotation('c2c2c2c2-0000-0000-0000-00000000f302', 'Erin''s place', '', 'Norcross');
select public.join_host_rotation('c3c3c3c3-0000-0000-0000-00000000f303', 'Erin''s place', '', 'Norcross');
set local request.jwt.claims = '{"sub": "ffffffff-0000-0000-0000-00000000f306", "role": "authenticated"}';
select public.join_host_rotation('c3c3c3c3-0000-0000-0000-00000000f303', 'Fred''s place', '', 'Tucker');
reset role;

-- ---------------------------------------------------------------------
-- host_ask_target: the one game per group that can carry an ask
-- ---------------------------------------------------------------------
insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, created_by) values
  ('e1e1e1e1-0000-0000-0000-00000000f3a1', 'c1c1c1c1-0000-0000-0000-00000000f301',
   'gA', '11111111-0000-0000-0000-00000000f301',
   now() + interval '2 days', now() + interval '2 days 3 hours',
   'aaaaaaaa-0000-0000-0000-00000000f301');

set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f301", "role": "authenticated"}';
select is(
  public.host_ask_target('c1c1c1c1-0000-0000-0000-00000000f301'),
  'e1e1e1e1-0000-0000-0000-00000000f3a1'::uuid,
  'host_ask_target: the soonest unhosted game');
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f303", "role": "authenticated"}';
select public.answer_host_turn('e1e1e1e1-0000-0000-0000-00000000f3a1', true);
reset role;

insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, created_by) values
  ('e1e1e1e1-0000-0000-0000-00000000f3b1', 'c1c1c1c1-0000-0000-0000-00000000f301',
   'gB', '11111111-0000-0000-0000-00000000f301',
   now() + interval '9 days', now() + interval '9 days 3 hours',
   'aaaaaaaa-0000-0000-0000-00000000f301'),
  ('e1e1e1e1-0000-0000-0000-00000000f3c1', 'c1c1c1c1-0000-0000-0000-00000000f301',
   'gC', '11111111-0000-0000-0000-00000000f301',
   now() + interval '16 days', now() + interval '16 days 3 hours',
   'aaaaaaaa-0000-0000-0000-00000000f301');

set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f301", "role": "authenticated"}';
select is(
  public.host_ask_target('c1c1c1c1-0000-0000-0000-00000000f301'),
  'e1e1e1e1-0000-0000-0000-00000000f3b1'::uuid,
  'host_ask_target: once gA has a host, gB (not gC)');
reset role;
select ok(
  not has_function_privilege('anon', 'public.host_ask_target(uuid)', 'EXECUTE'),
  'host_ask_target: not callable signed out');
select is(
  (select host_asked_id from public.events where id = 'e1e1e1e1-0000-0000-0000-00000000f3b1'),
  'dddddddd-0000-0000-0000-00000000f304'::uuid,
  'gB asks Dan, after Carol');

-- ---------------------------------------------------------------------
-- account_deletion_keeps_rotation_moving: Dan (asked, in the middle of the
-- rotation) deletes his account; the FK cascades remove his rotation row.
-- ---------------------------------------------------------------------
select lives_ok(
  $$delete from auth.users where id = 'dddddddd-0000-0000-0000-00000000f304'$$,
  'account_deletion_keeps_rotation_moving: Dan''s account can be deleted');
select is(
  (select host_asked_id from public.events where id = 'e1e1e1e1-0000-0000-0000-00000000f3b1'),
  'eeeeeeee-0000-0000-0000-00000000f305'::uuid,
  'account_deletion_keeps_rotation_moving: gB now asks Erin');

-- ---------------------------------------------------------------------
-- position_gap_does_not_stall: whatever order the cascades run in, a row
-- can vanish without host_rotation_remove closing the gap. Simulate it
-- with a raw delete (as owner) of Erin's row once Fred has joined.
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "ffffffff-0000-0000-0000-00000000f306", "role": "authenticated"}';
select public.join_host_rotation('c1c1c1c1-0000-0000-0000-00000000f301', 'Fred''s place', '', 'Tucker');
reset role;
delete from public.host_rotation
 where club_id = 'c1c1c1c1-0000-0000-0000-00000000f301'
   and profile_id = 'eeeeeeee-0000-0000-0000-00000000f305';

select ok(
  (select max(position) > count(*) from public.host_rotation
    where club_id = 'c1c1c1c1-0000-0000-0000-00000000f301'),
  'position_gap_does_not_stall: the rotation has a gap');
select is(
  (select host_asked_id from public.events where id = 'e1e1e1e1-0000-0000-0000-00000000f3b1'),
  'ffffffff-0000-0000-0000-00000000f306'::uuid,
  'position_gap_does_not_stall: gB asks Fred, the next one after Carol');

set local role authenticated;
set local request.jwt.claims = '{"sub": "ffffffff-0000-0000-0000-00000000f306", "role": "authenticated"}';
select public.answer_host_turn('e1e1e1e1-0000-0000-0000-00000000f3b1', false);
reset role;
select is(
  (select host_asked_id from public.events where id = 'e1e1e1e1-0000-0000-0000-00000000f3b1'),
  'cccccccc-0000-0000-0000-00000000f303'::uuid,
  'position_gap_does_not_stall: after Fred passes, the ask wraps round to Carol');
select is(
  (select host_asked_id from public.events where id = 'e1e1e1e1-0000-0000-0000-00000000f3c1'),
  null, 'position_gap_does_not_stall: gC still waits its turn');

-- ---------------------------------------------------------------------
-- cancelled_hosted_game_does_not_count: Carol hosts h1, h1 is cancelled,
-- so the next game is still her turn.
-- ---------------------------------------------------------------------
insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, created_by) values
  ('e2e2e2e2-0000-0000-0000-00000000f301', 'c2c2c2c2-0000-0000-0000-00000000f302',
   'h1', '22222222-0000-0000-0000-00000000f302',
   now() + interval '2 days', now() + interval '2 days 3 hours',
   'aaaaaaaa-0000-0000-0000-00000000f301');

set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f303", "role": "authenticated"}';
select public.answer_host_turn('e2e2e2e2-0000-0000-0000-00000000f301', true);
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f301", "role": "authenticated"}';
select public.cancel_event('e2e2e2e2-0000-0000-0000-00000000f301');
reset role;

insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, created_by) values
  ('e2e2e2e2-0000-0000-0000-00000000f302', 'c2c2c2c2-0000-0000-0000-00000000f302',
   'h2', '22222222-0000-0000-0000-00000000f302',
   now() + interval '9 days', now() + interval '9 days 3 hours',
   'aaaaaaaa-0000-0000-0000-00000000f301');

select is(
  (select host_asked_id from public.events where id = 'e2e2e2e2-0000-0000-0000-00000000f302'),
  'cccccccc-0000-0000-0000-00000000f303'::uuid,
  'cancelled_hosted_game_does_not_count: h2 asks Carol again, not Erin');

-- ---------------------------------------------------------------------
-- member_removed_drops_everything: the app removes a member by setting
-- club_members.status = 'removed' (as owner here). Erin is asked on k1
-- (Carol passed) and holds a standing seat on the group's series.
-- ---------------------------------------------------------------------
insert into public.event_series (
  id, club_id, title, venue_id, frequency, weekday, start_time,
  duration_minutes, table_count, starts_on, ends_on, created_by
) values (
  '55555555-0000-0000-0000-00000000f303',
  'c3c3c3c3-0000-0000-0000-00000000f303', 'Weekly game',
  '33333333-0000-0000-0000-00000000f303',
  'weekly', extract(dow from current_date + 20)::smallint, '19:00', 180, 1,
  current_date + 20, current_date + 60,
  'aaaaaaaa-0000-0000-0000-00000000f301');

insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, created_by) values
  ('e3e3e3e3-0000-0000-0000-00000000f301', 'c3c3c3c3-0000-0000-0000-00000000f303',
   'k1', '33333333-0000-0000-0000-00000000f303',
   now() + interval '2 days', now() + interval '2 days 3 hours',
   'aaaaaaaa-0000-0000-0000-00000000f301');

set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f303", "role": "authenticated"}';
select public.answer_host_turn('e3e3e3e3-0000-0000-0000-00000000f301', false);
set local request.jwt.claims = '{"sub": "eeeeeeee-0000-0000-0000-00000000f305", "role": "authenticated"}';
select public.claim_standing_seat('55555555-0000-0000-0000-00000000f303');
reset role;

select is(
  (select host_asked_id from public.events where id = 'e3e3e3e3-0000-0000-0000-00000000f301'),
  'eeeeeeee-0000-0000-0000-00000000f305'::uuid,
  'member_removed_drops_everything: k1 asks Erin (Carol passed)');
select set_config('dep.erin_home',
  (select venue_id::text from public.host_rotation
    where club_id = 'c3c3c3c3-0000-0000-0000-00000000f303'
      and profile_id = 'eeeeeeee-0000-0000-0000-00000000f305'), true);

update public.club_members set status = 'removed'
 where club_id = 'c3c3c3c3-0000-0000-0000-00000000f303'
   and profile_id = 'eeeeeeee-0000-0000-0000-00000000f305';

select is(
  (select string_agg(profile_id::text || '@' || position, ',' order by position)
     from public.host_rotation where club_id = 'c3c3c3c3-0000-0000-0000-00000000f303'),
  'cccccccc-0000-0000-0000-00000000f303@1,ffffffff-0000-0000-0000-00000000f306@2',
  'member_removed_drops_everything: Erin''s rotation row is gone and the gap closed');
select is(
  (select host_asked_id from public.events where id = 'e3e3e3e3-0000-0000-0000-00000000f301'),
  'ffffffff-0000-0000-0000-00000000f306'::uuid,
  'member_removed_drops_everything: k1 moves on to Fred');
select is(
  (select count(*)::int from public.standing_seats
    where series_id = '55555555-0000-0000-0000-00000000f303'
      and profile_id = 'eeeeeeee-0000-0000-0000-00000000f305'),
  0, 'member_removed_drops_everything: Erin''s standing seat is gone');
select isnt(
  (select archived_at from public.venues where id = current_setting('dep.erin_home')::uuid),
  null, 'member_removed_drops_everything: Erin''s place is archived');
select is(
  (select count(*)::int from public.host_rotation
    where club_id = 'c2c2c2c2-0000-0000-0000-00000000f302'
      and profile_id = 'eeeeeeee-0000-0000-0000-00000000f305'),
  1, 'member_removed_drops_everything: she is still in Group Two''s rotation');

select * from finish();
rollback;
