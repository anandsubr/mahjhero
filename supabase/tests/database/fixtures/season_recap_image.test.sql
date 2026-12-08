begin;
set local search_path to extensions, public;
select plan(20);

/*
 * The season recap's share image (batch 4c-2): issue_season_recap_key and
 * season_recap_image, both service-role only, and the key scoping between
 * season, game and Mahj Night keys.
 *
 * Image Group (a1) has two snapshots: Fall 2026 (s1) and the year (s2).
 *
 *   Hal   host
 *   Mia   member
 *   Rae   removed member
 *   Ozzy  not a member
 *
 * Later a Mahj Night is made and turned into a group (it keeps its
 * link_token), with a due game and a season snapshot of its own (s3), to
 * check that no kind of key opens another kind's recap.
 */

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000c601', 'sri-hal@example.com', now()),
  ('00000000-0000-0000-0000-00000000c602', 'sri-mia@example.com', now()),
  ('00000000-0000-0000-0000-00000000c603', 'sri-rae@example.com', now()),
  ('00000000-0000-0000-0000-00000000c604', 'sri-ozzy@example.com', now());
insert into public.profiles (id, display_name) values
  ('00000000-0000-0000-0000-00000000c601', 'Hal Host'),
  ('00000000-0000-0000-0000-00000000c602', 'Mia Member'),
  ('00000000-0000-0000-0000-00000000c603', 'Rae Removed'),
  ('00000000-0000-0000-0000-00000000c604', 'Ozzy Out')
on conflict (id) do update set display_name = excluded.display_name;

insert into public.clubs (id, name, slug, timezone, created_by, kind, theme_id) values
  ('c6c6c6c6-0000-0000-0000-0000000000a1', 'Image Group', 'sri-image-group',
   'America/New_York', '00000000-0000-0000-0000-00000000c601', 'group', 'jade');
insert into public.club_members (club_id, profile_id, role, status, joined_at) values
  ('c6c6c6c6-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c601', 'host',   'active',  now() - interval '90 days'),
  ('c6c6c6c6-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c602', 'member', 'active',  now() - interval '90 days'),
  ('c6c6c6c6-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c603', 'member', 'removed', now() - interval '90 days');

-- The group photos s1's snapshot names. The image keeps only photos whose
-- club_media row still exists.
insert into public.club_media (club_id, kind, storage_path, file_name, mime_type, size_bytes, uploaded_by) values
  ('c6c6c6c6-0000-0000-0000-0000000000a1', 'photo', 'c6/p2.jpg', 'p.jpg', 'image/jpeg', 1, '00000000-0000-0000-0000-00000000c601'),
  ('c6c6c6c6-0000-0000-0000-0000000000a1', 'photo', 'c6/p3.jpg', 'p.jpg', 'image/jpeg', 1, '00000000-0000-0000-0000-00000000c601'),
  ('c6c6c6c6-0000-0000-0000-0000000000a1', 'photo', 'c6/p4.jpg', 'p.jpg', 'image/jpeg', 1, '00000000-0000-0000-0000-00000000c601'),
  ('c6c6c6c6-0000-0000-0000-0000000000a1', 'photo', 'c6/p5.jpg', 'p.jpg', 'image/jpeg', 1, '00000000-0000-0000-0000-00000000c601');

insert into public.season_recaps (id, club_id, kind, label, period_start, period_end, stats) values
  ('5ea50000-0000-0000-0000-0000000006a1', 'c6c6c6c6-0000-0000-0000-0000000000a1', 'season', 'Fall 2026',
   '2026-09-22 13:00Z', '2026-12-21 14:00Z',
   '{"games": 4, "winners": 3, "new_members": 1,
     "most_hosted": {"names": ["Mia"], "count": 2},
     "photos": [{"bucket": "club-media", "path": "c6/p5.jpg"},
                {"bucket": "club-media", "path": "c6/p4.jpg"},
                {"bucket": "club-media", "path": "c6/p3.jpg"},
                {"bucket": "club-media", "path": "c6/p2.jpg"}]}'::jsonb),
  ('5ea50000-0000-0000-0000-0000000006a2', 'c6c6c6c6-0000-0000-0000-0000000000a1', 'year', 'Your year of mahj',
   '2026-04-01 13:00Z', '2027-04-01 13:00Z',
   '{"games": 30, "winners": 6, "new_members": 0, "most_hosted": null, "photos": []}'::jsonb);

create temp table keys (name text primary key, k text) on commit drop;

-- ---- Issuing a key ---------------------------------------------------------
insert into keys values
  ('mia_s1',  public.issue_season_recap_key('5ea50000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-00000000c602')),
  ('hal_s1',  public.issue_season_recap_key('5ea50000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-00000000c601')),
  ('mia_s2',  public.issue_season_recap_key('5ea50000-0000-0000-0000-0000000006a2', '00000000-0000-0000-0000-00000000c602')),
  ('rae_s1',  public.issue_season_recap_key('5ea50000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-00000000c603')),
  ('ozzy_s1', public.issue_season_recap_key('5ea50000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-00000000c604')),
  ('anon_s1', public.issue_season_recap_key('5ea50000-0000-0000-0000-0000000006a1', null)),
  ('mia_none', public.issue_season_recap_key('5ea50000-0000-0000-0000-0000000006ff', '00000000-0000-0000-0000-00000000c602'));

select ok(
  (select k from keys where name = 'mia_s1') is not null
  and (select k from keys where name = 'hal_s1') is not null
  and (select k from keys where name = 'rae_s1') is null
  and (select k from keys where name = 'ozzy_s1') is null
  and (select k from keys where name = 'anon_s1') is null
  and (select k from keys where name = 'mia_none') is null,
  'season_key_issued_only_to_active_member');

select ok(
  (select rk.season_recap_id = '5ea50000-0000-0000-0000-0000000006a1'
      and rk.club_id = 'c6c6c6c6-0000-0000-0000-0000000000a1'
      and rk.event_id is null
      and rk.expires_at between now() + interval '59 minutes' and now() + interval '61 minutes'
     from public.recap_keys rk where rk.key = (select k from keys where name = 'mia_s1')),
  'season_key_row_carries_club_and_season_and_lives_an_hour');

-- ---- Opening the image -----------------------------------------------------
select is(
  public.season_recap_image('5ea50000-0000-0000-0000-0000000006a1', null,
    (select k from keys where name = 'mia_s1')),
  jsonb_build_object(
    'kind',       'season',
    'label',      'Fall 2026',
    'group_name', 'Image Group',
    'theme_id',   'jade',
    'stats', '{"games": 4, "winners": 3, "new_members": 1,
               "most_hosted": {"names": ["Mia"], "count": 2},
               "photos": [{"bucket": "club-media", "path": "c6/p5.jpg"},
                          {"bucket": "club-media", "path": "c6/p4.jpg"},
                          {"bucket": "club-media", "path": "c6/p3.jpg"},
                          {"bucket": "club-media", "path": "c6/p2.jpg"}]}'::jsonb),
  'season_image_opens_with_its_key');

select is(
  public.season_recap_image('5ea50000-0000-0000-0000-0000000006a2', null,
    (select k from keys where name = 'mia_s2')) - 'stats' - 'group_name' - 'theme_id',
  '{"kind": "year", "label": "Your year of mahj"}'::jsonb,
  'year_image_carries_kind_and_label');

select ok(
  public.season_recap_image('5ea50000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-00000000c602', null) is not null
  and public.season_recap_image('5ea50000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-00000000c601', null) is not null,
  'season_image_opens_for_active_member_viewer');

select ok(
  public.season_recap_image('5ea50000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-00000000c603', null) is null
  and public.season_recap_image('5ea50000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-00000000c604', null) is null
  and public.season_recap_image('5ea50000-0000-0000-0000-0000000006a1', null, null) is null
  and public.season_recap_image('5ea50000-0000-0000-0000-0000000006ff', '00000000-0000-0000-0000-00000000c602', null) is null,
  'season_image_null_for_removed_outsider_nobody_and_unknown_recap');

select is(
  public.season_recap_image('5ea50000-0000-0000-0000-0000000006a1', null, 'not-a-real-key-at-all-xxxxxxxx'),
  null, 'season_image_null_for_unknown_key');

select is(
  public.season_recap_image('5ea50000-0000-0000-0000-0000000006a1', null,
    (select k from keys where name = 'mia_s2')),
  null, 'key_for_other_season_rejected');

update public.recap_keys set expires_at = now() - interval '1 minute'
 where key = (select k from keys where name = 'hal_s1');
select is(
  public.season_recap_image('5ea50000-0000-0000-0000-0000000006a1', null,
    (select k from keys where name = 'hal_s1')),
  null, 'expired_season_key_rejected');

-- ---- Key scoping across kinds ----------------------------------------------
-- A Mahj Night turned into a group keeps its link_token. It gets a due
-- regular game and a season snapshot of its own.
create temp table night (club_id uuid, link_token text) on commit drop;
grant all on night to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c601", "role": "authenticated"}';
insert into night
select (r->>'club_id')::uuid, r->>'link_token'
  from public.create_mahj_night('Season Night', current_date + 7, '19:00', 180, '1 Elm St', '', 1, 'jade', false,
    '', 'America/New_York') r;
reset role;
update public.clubs set kind = 'group' where id = (select club_id from night);

insert into public.venues (id, name, added_by_club_id, created_by)
select '5e000000-0000-0000-0000-0000000006a1', 'Hal''s place', club_id, '00000000-0000-0000-0000-00000000c601'
  from night;
insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, status, game_mode, host_id, created_by)
select '9e000000-0000-0000-0000-0000000006b1', club_id, 'After the night', '5e000000-0000-0000-0000-0000000006a1',
       now() - interval '2 days 3 hours', now() - interval '2 days',
       'published', 'open_play', null, '00000000-0000-0000-0000-00000000c601'
  from night;
-- A game is only due with a confirmed booking on it.
insert into public.booking_groups (id, event_id, club_id, created_by, status)
select '6b000000-0000-0000-0000-0000000006b1', '9e000000-0000-0000-0000-0000000006b1', club_id,
       '00000000-0000-0000-0000-00000000c601', 'confirmed'
  from night;
insert into public.bookings (group_id, event_id, club_id, profile_id, status)
select '6b000000-0000-0000-0000-0000000006b1', '9e000000-0000-0000-0000-0000000006b1', club_id,
       '00000000-0000-0000-0000-00000000c601', 'confirmed'
  from night;
insert into public.season_recaps (id, club_id, kind, label, period_start, period_end, stats)
select '5ea50000-0000-0000-0000-0000000006b3', club_id, 'season', 'Fall 2026',
       '2026-09-22 13:00Z', '2026-12-21 14:00Z',
       '{"games": 1, "winners": 0, "new_members": 0, "most_hosted": null, "photos": []}'::jsonb
  from night;

insert into keys values
  ('night_key', public.issue_recap_key((select link_token from night), '00000000-0000-0000-0000-00000000c601')),
  ('game_key',  public.issue_game_recap_key('9e000000-0000-0000-0000-0000000006b1', '00000000-0000-0000-0000-00000000c601')),
  ('season_key', public.issue_season_recap_key('5ea50000-0000-0000-0000-0000000006b3', '00000000-0000-0000-0000-00000000c601'));

select ok(
  (select k from keys where name = 'night_key') is not null
  and (select k from keys where name = 'game_key') is not null
  and (select k from keys where name = 'season_key') is not null
  and public.night_recap((select link_token from night), null, null, (select k from keys where name = 'night_key')) is not null
  and public.game_recap_image('9e000000-0000-0000-0000-0000000006b1', null, (select k from keys where name = 'game_key')) is not null
  and public.season_recap_image('5ea50000-0000-0000-0000-0000000006b3', null, (select k from keys where name = 'season_key')) is not null,
  'each_key_opens_its_own_recap');

select ok(
  public.night_recap((select link_token from night), null, null, (select k from keys where name = 'season_key')) is null
  and public.game_recap_image('9e000000-0000-0000-0000-0000000006b1', null, (select k from keys where name = 'season_key')) is null,
  'season_key_never_opens_night_or_game');

select ok(
  public.season_recap_image('5ea50000-0000-0000-0000-0000000006b3', null, (select k from keys where name = 'night_key')) is null
  and public.season_recap_image('5ea50000-0000-0000-0000-0000000006b3', null, (select k from keys where name = 'game_key')) is null,
  'night_and_game_keys_never_open_season');

select ok(
  public.season_recap_image('5ea50000-0000-0000-0000-0000000006a1', null, (select k from keys where name = 'season_key')) is null,
  'season_key_of_another_group_rejected');

-- Deleting a snapshot takes its keys with it.
delete from public.season_recaps where id = '5ea50000-0000-0000-0000-0000000006b3';
select ok(
  not exists (select 1 from public.recap_keys where key = (select k from keys where name = 'season_key')),
  'season_key_goes_with_its_snapshot');

-- ---- The Recaps switch -----------------------------------------------------
-- With recaps off, no key is issued and the image opens for nobody: not a
-- member, not a key issued while recaps were on.
insert into keys values
  ('mia_s1_on', public.issue_season_recap_key('5ea50000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-00000000c602'));
update public.clubs set recaps_enabled = false where id = 'c6c6c6c6-0000-0000-0000-0000000000a1';
select ok(
  public.issue_season_recap_key('5ea50000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-00000000c602') is null
  and public.issue_season_recap_key('5ea50000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-00000000c601') is null,
  'season_key_not_issued_while_recaps_off');
select ok(
  (select k from keys where name = 'mia_s1_on') is not null
  and public.season_recap_image('5ea50000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-00000000c602', null) is null
  and public.season_recap_image('5ea50000-0000-0000-0000-0000000006a1', null,
        (select k from keys where name = 'mia_s1_on')) is null,
  'season_image_closed_while_recaps_off');
update public.clubs set recaps_enabled = true where id = 'c6c6c6c6-0000-0000-0000-0000000000a1';

-- ---- Privileges ------------------------------------------------------------
select ok(
  not has_function_privilege('authenticated', 'public.issue_season_recap_key(uuid, uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.issue_season_recap_key(uuid, uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.season_recap_image(uuid, uuid, text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.season_recap_image(uuid, uuid, text)', 'EXECUTE'),
  'season_image_functions_not_granted_to_authenticated');

select ok(
  has_function_privilege('service_role', 'public.issue_season_recap_key(uuid, uuid)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.season_recap_image(uuid, uuid, text)', 'EXECUTE'),
  'season_image_functions_granted_to_service_role');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c602", "role": "authenticated"}';
select throws_ok(
  $$select public.season_recap_image('5ea50000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-00000000c602', null)$$,
  '42501', null, 'authenticated_cannot_call_season_recap_image');
select throws_ok(
  $$select public.issue_season_recap_key('5ea50000-0000-0000-0000-0000000006a1', '00000000-0000-0000-0000-00000000c602')$$,
  '42501', null, 'authenticated_cannot_issue_season_key');
reset role;

select * from finish();
rollback;
