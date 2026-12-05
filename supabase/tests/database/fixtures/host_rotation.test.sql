begin;
set local search_path to extensions, public;
select plan(41);

-- Alice hosts the group; Carol and Dan are members; Bob is an outsider.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000f001', 'rot-alice@example.com'),
  ('bbbbbbbb-0000-0000-0000-00000000f002', 'rot-bob@example.com'),
  ('cccccccc-0000-0000-0000-00000000f003', 'rot-carol@example.com'),
  ('dddddddd-0000-0000-0000-00000000f004', 'rot-dan@example.com');

insert into public.clubs (id, name, slug, visibility, timezone, created_by) values
  ('c1c1c1c1-0000-0000-0000-00000000f001', 'Rotation Group', 'rotation-group',
   'private', 'America/New_York', 'aaaaaaaa-0000-0000-0000-00000000f001');

insert into public.club_members (club_id, profile_id, role) values
  ('c1c1c1c1-0000-0000-0000-00000000f001', 'aaaaaaaa-0000-0000-0000-00000000f001', 'host'),
  ('c1c1c1c1-0000-0000-0000-00000000f001', 'cccccccc-0000-0000-0000-00000000f003', 'member'),
  ('c1c1c1c1-0000-0000-0000-00000000f001', 'dddddddd-0000-0000-0000-00000000f004', 'member');

insert into public.venues (id, name, added_by_club_id, created_by) values
  ('11111111-0000-0000-0000-00000000f001', 'Alice''s place',
   'c1c1c1c1-0000-0000-0000-00000000f001', 'aaaaaaaa-0000-0000-0000-00000000f001');
insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, created_by) values
  ('e1e1e1e1-0000-0000-0000-00000000f001', 'c1c1c1c1-0000-0000-0000-00000000f001',
   'Tuesday game', '11111111-0000-0000-0000-00000000f001',
   now() + interval '3 days', now() + interval '3 days 3 hours',
   'aaaaaaaa-0000-0000-0000-00000000f001');

-- Structure
select has_column('public', 'clubs', 'hosts_rotate', 'clubs.hosts_rotate exists');
select has_table('public', 'host_rotation', 'host_rotation exists');
select has_column('public', 'events', 'host_asked_id', 'events.host_asked_id exists');
select has_column('public', 'events', 'host_id', 'events.host_id exists');
select has_column('public', 'events', 'host_passed_ids', 'events.host_passed_ids exists');

-- Organizer-only switch
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f003", "role": "authenticated"}';
select throws_ok(
  $$select public.set_hosts_rotate('c1c1c1c1-0000-0000-0000-00000000f001', true)$$,
  '42501', null, 'a member cannot turn Hosts rotate on');

set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f001", "role": "authenticated"}';
select lives_ok(
  $$select public.set_hosts_rotate('c1c1c1c1-0000-0000-0000-00000000f001', true)$$,
  'the host can turn Hosts rotate on');
select is(
  (select hosts_rotate from public.clubs where id = 'c1c1c1c1-0000-0000-0000-00000000f001'),
  true, 'hosts_rotate is now true');

-- Joining
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f003", "role": "authenticated"}';
select lives_ok(
  $$select public.join_host_rotation('c1c1c1c1-0000-0000-0000-00000000f001', 'Carol''s place', '1 Elm St', 'Suwanee')$$,
  'Carol joins the rotation');
select is(
  (select position from public.host_rotation
    where profile_id = 'cccccccc-0000-0000-0000-00000000f003'),
  1, 'Carol is position 1');
select is(
  (select v.locality from public.host_rotation r join public.venues v on v.id = r.venue_id
    where r.profile_id = 'cccccccc-0000-0000-0000-00000000f003' and v.name = 'Carol''s place'),
  'Suwanee', 'her place was saved as a venue');
select throws_ok(
  $$select public.join_host_rotation('c1c1c1c1-0000-0000-0000-00000000f001', 'Again', '', '')$$,
  '23505', null, 'joining twice is refused');

set local request.jwt.claims = '{"sub": "dddddddd-0000-0000-0000-00000000f004", "role": "authenticated"}';
select lives_ok(
  $$select public.join_host_rotation('c1c1c1c1-0000-0000-0000-00000000f001', 'Dan''s place', '', 'Duluth')$$,
  'Dan joins the rotation');
select is(
  (select position from public.host_rotation
    where profile_id = 'dddddddd-0000-0000-0000-00000000f004'),
  2, 'Dan is position 2');
select is(
  (select count(*)::int from public.host_rotation), 2, 'a member sees both rows');

set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000f002", "role": "authenticated"}';
select throws_ok(
  $$select public.join_host_rotation('c1c1c1c1-0000-0000-0000-00000000f001', 'Bob''s place', '', '')$$,
  '42501', null, 'an outsider cannot join');
select is(
  (select count(*)::int from public.host_rotation), 0, 'an outsider sees no rotation rows');

-- Reordering
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f003", "role": "authenticated"}';
select throws_ok(
  $$select public.move_in_host_rotation('c1c1c1c1-0000-0000-0000-00000000f001', 'dddddddd-0000-0000-0000-00000000f004', 1)$$,
  '42501', null, 'a member cannot reorder');

set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f001", "role": "authenticated"}';
select public.move_in_host_rotation('c1c1c1c1-0000-0000-0000-00000000f001', 'dddddddd-0000-0000-0000-00000000f004', 1);
select is(
  (select string_agg(profile_id::text, ',' order by position) from public.host_rotation),
  'dddddddd-0000-0000-0000-00000000f004,cccccccc-0000-0000-0000-00000000f003',
  'Dan is 1, Carol is 2');

-- Changing my saved place: members in the rotation only, and only their own.
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000f002", "role": "authenticated"}';
select throws_ok(
  $$select public.update_my_home_place('c1c1c1c1-0000-0000-0000-00000000f001', 'Bob''s', '', '')$$,
  '42501', null, 'update_my_home_place: an outsider is refused');
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f001", "role": "authenticated"}';
select throws_ok(
  $$select public.update_my_home_place('c1c1c1c1-0000-0000-0000-00000000f001', 'Alice''s', '', '')$$,
  'P0002', null, 'update_my_home_place: a member not in the rotation is refused');
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f003", "role": "authenticated"}';
select lives_ok(
  $$select public.update_my_home_place('c1c1c1c1-0000-0000-0000-00000000f001', 'Carol''s new place', '2 Oak St', 'Duluth')$$,
  'update_my_home_place: Carol changes her place');
reset role;
select is(
  (select v.name || '|' || v.address_line || '|' || v.locality
     from public.host_rotation r join public.venues v on v.id = r.venue_id
    where r.profile_id = 'cccccccc-0000-0000-0000-00000000f003'),
  'Carol''s new place|2 Oak St|Duluth', 'update_my_home_place: her venue is updated');
select is(
  (select v.name from public.host_rotation r join public.venues v on v.id = r.venue_id
    where r.profile_id = 'dddddddd-0000-0000-0000-00000000f004'),
  'Dan''s place', 'update_my_home_place: nobody else''s place changes');
select is(
  (select position from public.host_rotation
    where profile_id = 'cccccccc-0000-0000-0000-00000000f003'),
  2, 'update_my_home_place: her spot is kept');

-- Removing someone else: organizers only.
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f003", "role": "authenticated"}';
select throws_ok(
  $$select public.remove_from_host_rotation('c1c1c1c1-0000-0000-0000-00000000f001', 'dddddddd-0000-0000-0000-00000000f004')$$,
  '42501', null, 'remove_from_host_rotation: a member cannot remove someone');
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000f002", "role": "authenticated"}';
select throws_ok(
  $$select public.remove_from_host_rotation('c1c1c1c1-0000-0000-0000-00000000f001', 'dddddddd-0000-0000-0000-00000000f004')$$,
  '42501', null, 'remove_from_host_rotation: an outsider cannot remove someone');
reset role;
select is(
  (select count(*)::int from public.host_rotation), 2,
  'remove_from_host_rotation: both refusals left the rotation alone');

-- Leaving closes the gap, and the home stops being a live group venue.
select set_config('rot.dan_home',
  (select venue_id::text from public.host_rotation
    where profile_id = 'dddddddd-0000-0000-0000-00000000f004'), true);
set local role authenticated;
set local request.jwt.claims = '{"sub": "dddddddd-0000-0000-0000-00000000f004", "role": "authenticated"}';
select public.leave_host_rotation('c1c1c1c1-0000-0000-0000-00000000f001');
select is(
  (select position from public.host_rotation
    where profile_id = 'cccccccc-0000-0000-0000-00000000f003'),
  1, 'after Dan leaves, Carol is position 1');
reset role;
select isnt(
  (select archived_at from public.venues where id = current_setting('rot.dan_home')::uuid),
  null, 'home_archived_on_leave: Dan''s place is archived when he leaves the rotation');

-- Carol (asked on the Tuesday game since she joined) hosts it at her place;
-- Dan rejoins. Then Alice removes Carol: the gap closes, her home is
-- archived, and the game she is hosting keeps its place.
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f003", "role": "authenticated"}';
select public.answer_host_turn('e1e1e1e1-0000-0000-0000-00000000f001', true);
set local request.jwt.claims = '{"sub": "dddddddd-0000-0000-0000-00000000f004", "role": "authenticated"}';
select public.join_host_rotation('c1c1c1c1-0000-0000-0000-00000000f001', 'Dan''s place', '', 'Duluth');
reset role;
select set_config('rot.carol_home',
  (select venue_id::text from public.host_rotation
    where profile_id = 'cccccccc-0000-0000-0000-00000000f003'), true);
select is(
  (select venue_id from public.events where id = 'e1e1e1e1-0000-0000-0000-00000000f001'),
  current_setting('rot.carol_home')::uuid,
  'the Tuesday game is at Carol''s place');

set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f001", "role": "authenticated"}';
select lives_ok(
  $$select public.remove_from_host_rotation('c1c1c1c1-0000-0000-0000-00000000f001', 'cccccccc-0000-0000-0000-00000000f003')$$,
  'remove_from_host_rotation: the host removes Carol');
reset role;
select is(
  (select string_agg(profile_id::text || '@' || position, ',' order by position) from public.host_rotation),
  'dddddddd-0000-0000-0000-00000000f004@1',
  'remove_from_host_rotation: Carol is gone and Dan closes the gap');
select isnt(
  (select archived_at from public.venues where id = current_setting('rot.carol_home')::uuid),
  null, 'home_archived_on_remove: Carol''s place is archived');
select is(
  (select venue_id from public.events where id = 'e1e1e1e1-0000-0000-0000-00000000f001'),
  current_setting('rot.carol_home')::uuid,
  'home_archived_on_remove: the game she hosts there keeps its place');

-- Leaving the group removes the rotation row and archives the home (as the
-- table owner: members cannot delete membership rows directly)
select set_config('rot.dan_home',
  (select venue_id::text from public.host_rotation
    where profile_id = 'dddddddd-0000-0000-0000-00000000f004'), true);
delete from public.club_members
 where profile_id = 'dddddddd-0000-0000-0000-00000000f004';
select is(
  (select count(*)::int from public.host_rotation), 0,
  'deleting a membership removes the rotation row');
select isnt(
  (select archived_at from public.venues where id = current_setting('rot.dan_home')::uuid),
  null, 'home_archived_on_leaving_group: Dan''s place is archived');

-- The guard. authenticated has no UPDATE on events today (writes go through
-- definer functions), so grant it inside this rolled-back transaction to prove
-- the trigger itself refuses, not just the missing privilege or policy.
reset role;
grant update on public.events to authenticated;
create policy tmp_events_update on public.events for update using (true);
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f001", "role": "authenticated"}';
select throws_ok(
  $$update public.events set host_id = 'aaaaaaaa-0000-0000-0000-00000000f001'
     where id = 'e1e1e1e1-0000-0000-0000-00000000f001'$$,
  '42501', 'event host turn cannot be changed directly',
  'an organizer cannot set host_id directly');
select throws_ok(
  $$update public.events set host_passed_ids = array['aaaaaaaa-0000-0000-0000-00000000f001']::uuid[]
     where id = 'e1e1e1e1-0000-0000-0000-00000000f001'$$,
  '42501', 'event host turn cannot be changed directly',
  'nor host_passed_ids');
select lives_ok(
  $$update public.events set title = 'Tuesday game!'
     where id = 'e1e1e1e1-0000-0000-0000-00000000f001'$$,
  'other event edits still work');
select lives_ok(
  $$select set_config('mahjhero.host_turn_write', 'on', true);
    update public.events set host_asked_id = 'aaaaaaaa-0000-0000-0000-00000000f001'
     where id = 'e1e1e1e1-0000-0000-0000-00000000f001'$$,
  'with the transaction-local setting the write is allowed');

select * from finish();
rollback;
