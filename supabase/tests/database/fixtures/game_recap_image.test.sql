begin;
set local search_path to extensions, public;
select plan(21);

/*
 * The game recap's share image (batch 4c-1): issue_game_recap_key and
 * game_recap_image, both service-role only, and the helpers they share
 * with game_recap.
 *
 * One group. g1 ended two days ago (due); g2 ended an hour ago (not due
 * yet); g3 ended three days ago (due). Next up: an invite-only game in
 * four days, then an open game in eight days that Mia hosts.
 *
 *   Hal   host (organizer), not booked on anything
 *   Mia   member, confirmed on g1, g2 and g3; wins twice on g1
 *   Wes   member, waitlisted on g1
 *   Ozzy  not a member
 */

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000c401', 'gri-hal@example.com', now()),
  ('00000000-0000-0000-0000-00000000c402', 'gri-mia@example.com', now()),
  ('00000000-0000-0000-0000-00000000c403', 'gri-wes@example.com', now()),
  ('00000000-0000-0000-0000-00000000c404', 'gri-ozzy@example.com', now());
insert into public.profiles (id, display_name) values
  ('00000000-0000-0000-0000-00000000c401', 'Hal Host'),
  ('00000000-0000-0000-0000-00000000c402', 'Mia Member'),
  ('00000000-0000-0000-0000-00000000c403', 'Wes Wait'),
  ('00000000-0000-0000-0000-00000000c404', 'Ozzy Out')
on conflict (id) do update set display_name = excluded.display_name;

insert into public.clubs (id, name, slug, timezone, created_by, kind, theme_id) values
  ('c4c4c4c4-0000-0000-0000-0000000000a1', 'Image Group', 'image-group',
   'America/New_York', '00000000-0000-0000-0000-00000000c401', 'group', 'jade');
insert into public.club_members (club_id, profile_id, role, joined_at) values
  ('c4c4c4c4-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c401', 'host',   now() - interval '60 days'),
  ('c4c4c4c4-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c402', 'member', now() - interval '60 days'),
  ('c4c4c4c4-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c403', 'member', now() - interval '60 days');
insert into public.venues (id, name, added_by_club_id, created_by) values
  ('5e000000-0000-0000-0000-0000000004a1', 'Hal''s place',
   'c4c4c4c4-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c401');

insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, status, game_mode, host_id, created_by) values
  ('9e000000-0000-0000-0000-0000000004a1', 'c4c4c4c4-0000-0000-0000-0000000000a1', 'G1',
   '5e000000-0000-0000-0000-0000000004a1', now() - interval '2 days 3 hours', now() - interval '2 days',
   'published', 'open_play', null, '00000000-0000-0000-0000-00000000c401'),
  ('9e000000-0000-0000-0000-0000000004a2', 'c4c4c4c4-0000-0000-0000-0000000000a1', 'G2',
   '5e000000-0000-0000-0000-0000000004a1', now() - interval '4 hours', now() - interval '1 hour',
   'published', 'open_play', null, '00000000-0000-0000-0000-00000000c401'),
  ('9e000000-0000-0000-0000-0000000004a3', 'c4c4c4c4-0000-0000-0000-0000000000a1', 'G3',
   '5e000000-0000-0000-0000-0000000004a1', now() - interval '3 days 3 hours', now() - interval '3 days',
   'published', 'open_play', null, '00000000-0000-0000-0000-00000000c401'),
  ('9e000000-0000-0000-0000-0000000004a4', 'c4c4c4c4-0000-0000-0000-0000000000a1', 'Private',
   '5e000000-0000-0000-0000-0000000004a1', now() + interval '4 days', now() + interval '4 days 3 hours',
   'published', 'invite_only', null, '00000000-0000-0000-0000-00000000c401'),
  ('9e000000-0000-0000-0000-0000000004a5', 'c4c4c4c4-0000-0000-0000-0000000000a1', 'Open',
   '5e000000-0000-0000-0000-0000000004a1', now() + interval '8 days', now() + interval '8 days 3 hours',
   'published', 'open_play', '00000000-0000-0000-0000-00000000c402', '00000000-0000-0000-0000-00000000c401');

create function pg_temp.book(ev uuid, who uuid, st public.booking_status default 'confirmed')
returns void language plpgsql as $$
declare
  grp uuid;
  club uuid;
begin
  select club_id into club from public.events where id = ev;
  insert into public.booking_groups (event_id, club_id, created_by, status, waitlisted_at)
  values (ev, club, who,
          (case when st = 'waitlisted' then 'waitlisted' else 'confirmed' end)::public.booking_group_status,
          case when st = 'waitlisted' then now() end)
  returning id into grp;
  insert into public.bookings (group_id, event_id, club_id, profile_id, status)
  values (grp, ev, club, who, st);
end;
$$;

select pg_temp.book('9e000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-00000000c402');
select pg_temp.book('9e000000-0000-0000-0000-0000000004a2', '00000000-0000-0000-0000-00000000c402');
select pg_temp.book('9e000000-0000-0000-0000-0000000004a3', '00000000-0000-0000-0000-00000000c402');
select pg_temp.book('9e000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-00000000c403', 'waitlisted');

insert into public.event_tables (id, event_id, club_id, label, position) values
  ('7a000000-0000-0000-0000-0000000004a1', '9e000000-0000-0000-0000-0000000004a1',
   'c4c4c4c4-0000-0000-0000-0000000000a1', 'Table 1', 1);
insert into public.table_rounds (event_table_id, event_id, club_id, winner_profile_id, points)
select '7a000000-0000-0000-0000-0000000004a1', '9e000000-0000-0000-0000-0000000004a1',
       'c4c4c4c4-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c402', 25
  from generate_series(1, 2);

insert into public.club_media (club_id, kind, storage_path, file_name, mime_type, size_bytes, uploaded_by, created_at)
select 'c4c4c4c4-0000-0000-0000-0000000000a1', 'photo', 'club/g1-table.jpg', 'p.jpg', 'image/jpeg', 1,
       '00000000-0000-0000-0000-00000000c401', g1.starts_at + interval '1 hour'
  from public.events g1 where g1.id = '9e000000-0000-0000-0000-0000000004a1';

create temp table keys (name text primary key, k text) on commit drop;

-- ---- Issuing a key ---------------------------------------------------------
insert into keys values
  ('mia_g1',  public.issue_game_recap_key('9e000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-00000000c402')),
  ('hal_g1',  public.issue_game_recap_key('9e000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-00000000c401')),
  ('mia_g3',  public.issue_game_recap_key('9e000000-0000-0000-0000-0000000004a3', '00000000-0000-0000-0000-00000000c402')),
  ('mia_g2',  public.issue_game_recap_key('9e000000-0000-0000-0000-0000000004a2', '00000000-0000-0000-0000-00000000c402')),
  ('wes_g1',  public.issue_game_recap_key('9e000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-00000000c403')),
  ('ozzy_g1', public.issue_game_recap_key('9e000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-00000000c404')),
  ('anon_g1', public.issue_game_recap_key('9e000000-0000-0000-0000-0000000004a1', null));

select ok(
  (select k from keys where name = 'mia_g1') is not null
  and (select k from keys where name = 'hal_g1') is not null
  and (select k from keys where name = 'mia_g2') is null
  and (select k from keys where name = 'wes_g1') is null
  and (select k from keys where name = 'ozzy_g1') is null
  and (select k from keys where name = 'anon_g1') is null,
  'game_key_issued_only_when_due_and_allowed');

select ok(
  (select rk.event_id = '9e000000-0000-0000-0000-0000000004a1'
      and rk.club_id = 'c4c4c4c4-0000-0000-0000-0000000000a1'
      and rk.expires_at between now() + interval '59 minutes' and now() + interval '61 minutes'
     from public.recap_keys rk where rk.key = (select k from keys where name = 'mia_g1')),
  'game_key_row_carries_club_and_event_and_lives_an_hour');

-- ---- Opening the image -----------------------------------------------------
select is(
  public.game_recap_image('9e000000-0000-0000-0000-0000000004a1', null,
    (select k from keys where name = 'mia_g1'))
    - 'starts_at' - 'next_game',
  jsonb_build_object(
    'group_name', 'Image Group',
    'timezone',   'America/New_York',
    'theme_id',   'jade',
    'milestones', '["First win for Mia!"]'::jsonb,
    'winners',    '[{"name": "Mia", "wins": 2}]'::jsonb,
    'photos',     '[{"bucket": "club-media", "path": "club/g1-table.jpg"}]'::jsonb),
  'game_image_opens_with_event_key');

select ok(
  (select (r->>'starts_at')::timestamptz = e.starts_at
     from public.events e,
          public.game_recap_image(e.id, null, (select k from keys where name = 'mia_g1')) r
    where e.id = '9e000000-0000-0000-0000-0000000004a1'),
  'game_image_carries_the_game_start');

select is(
  public.game_recap_image('9e000000-0000-0000-0000-0000000004a1', null,
    (select k from keys where name = 'mia_g1'))->'next_game',
  (select jsonb_build_object('starts_at', starts_at, 'host_name', 'Mia')
     from public.events where id = '9e000000-0000-0000-0000-0000000004a5'),
  'key_only_next_game_skips_invite_only');

select is(
  public.game_recap_image('9e000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-00000000c401', null)->'next_game',
  (select jsonb_build_object('starts_at', starts_at, 'host_name', null)
     from public.events where id = '9e000000-0000-0000-0000-0000000004a4'),
  'organizer_viewer_next_game_includes_invite_only');

select isnt(
  public.game_recap_image('9e000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-00000000c402', null),
  null, 'game_image_opens_for_confirmed_player_viewer');

select ok(
  public.game_recap_image('9e000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-00000000c403', null) is null
  and public.game_recap_image('9e000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-00000000c404', null) is null
  and public.game_recap_image('9e000000-0000-0000-0000-0000000004a1', null, null) is null,
  'game_image_null_for_waitlisted_outsider_and_nobody');

select is(
  public.game_recap_image('9e000000-0000-0000-0000-0000000004a1', null, 'not-a-real-key-at-all-xxxxxxxx'),
  null, 'game_image_null_for_unknown_key');

select is(
  public.game_recap_image('9e000000-0000-0000-0000-0000000004a2', '00000000-0000-0000-0000-00000000c402', null),
  null, 'game_image_null_before_morning_after');

-- A Mahj Night's key is club-scoped (event_id null): it opens no game.
with n as (
  insert into public.recap_keys (club_id) values ('c4c4c4c4-0000-0000-0000-0000000000a1')
  returning key)
insert into keys select 'night', key from n;
select is(
  public.game_recap_image('9e000000-0000-0000-0000-0000000004a1', null, (select k from keys where name = 'night')),
  null, 'night_key_does_not_open_game_image');

select is(
  public.game_recap_image('9e000000-0000-0000-0000-0000000004a1', null,
    (select k from keys where name = 'mia_g3')),
  null, 'key_for_other_game_rejected');

update public.recap_keys set expires_at = now() - interval '1 minute'
 where key = (select k from keys where name = 'hal_g1');
select is(
  public.game_recap_image('9e000000-0000-0000-0000-0000000004a1', null,
    (select k from keys where name = 'hal_g1')),
  null, 'expired_game_key_rejected');

-- issue_recap_key (the night's) still writes a club-scoped row.
create temp table night (club_id uuid, link_token text) on commit drop;
grant all on night to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c401", "role": "authenticated"}';
insert into night
select (r->>'club_id')::uuid, r->>'link_token'
  from public.create_mahj_night('Image Night', current_date + 7, '19:00', 180, '1 Elm St', '', 1, 'jade', false,
    '', 'America/New_York') r;
reset role;
insert into keys
select 'issued_night', public.issue_recap_key((select link_token from night), '00000000-0000-0000-0000-00000000c401');
select ok(
  (select rk.event_id is null and rk.club_id is not null
     from public.recap_keys rk where rk.key = (select k from keys where name = 'issued_night')),
  'night_key_rows_have_no_event');

-- The night becomes a group and plays a regular game, now due. Its
-- link_token still opens the night's recap -- but never with a game key.
update public.clubs set kind = 'group' where id = (select club_id from night);
insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, status, game_mode, host_id, created_by)
select '9e000000-0000-0000-0000-0000000004b1', club_id, 'After the night', '5e000000-0000-0000-0000-0000000004a1',
       now() - interval '2 days 3 hours', now() - interval '2 days',
       'published', 'open_play', null, '00000000-0000-0000-0000-00000000c401'
  from night;
select pg_temp.book('9e000000-0000-0000-0000-0000000004b1', '00000000-0000-0000-0000-00000000c401');
insert into keys
select 'converted_game',
       public.issue_game_recap_key('9e000000-0000-0000-0000-0000000004b1', '00000000-0000-0000-0000-00000000c401');

select isnt(
  public.night_recap((select link_token from night), null, null, (select k from keys where name = 'issued_night')),
  null, 'night_key_still_opens_night_recap');
select ok(
  (select k from keys where name = 'converted_game') is not null
  and public.night_recap((select link_token from night), null, null,
        (select k from keys where name = 'converted_game')) is null,
  'game_key_does_not_open_night_recap_of_converted_group');

-- ---- Privileges ------------------------------------------------------------
select ok(
  not has_function_privilege('authenticated', 'public.issue_game_recap_key(uuid, uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.issue_game_recap_key(uuid, uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.game_recap_image(uuid, uuid, text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.game_recap_image(uuid, uuid, text)', 'EXECUTE'),
  'game_image_functions_not_granted_to_authenticated');

select ok(
  has_function_privilege('service_role', 'public.issue_game_recap_key(uuid, uuid)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.game_recap_image(uuid, uuid, text)', 'EXECUTE'),
  'game_image_functions_granted_to_service_role');

select ok(
  not has_function_privilege('authenticated', 'public.game_recap_photo(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.game_recap_photo(uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.game_recap_next(uuid, uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.game_recap_next(uuid, uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.game_recap_winners(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.game_recap_winners(uuid)', 'EXECUTE'),
  'game_recap_helpers_are_internal');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c402", "role": "authenticated"}';
select throws_ok(
  $$select public.game_recap_image('9e000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-00000000c402', null)$$,
  '42501', null, 'authenticated_cannot_call_game_recap_image');
select throws_ok(
  $$select public.issue_game_recap_key('9e000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-00000000c402')$$,
  '42501', null, 'authenticated_cannot_issue_game_key');
reset role;

select * from finish();
rollback;
