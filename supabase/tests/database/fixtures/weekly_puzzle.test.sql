begin;
set local search_path to extensions, public;
select plan(29);

insert into auth.users (id, email, email_confirmed_at) values
  ('aaaaaaaa-0000-0000-0000-00000000f501', 'pz-admin@example.com', now()),
  ('bbbbbbbb-0000-0000-0000-00000000f502', 'pz-host@example.com', now()),
  ('cccccccc-0000-0000-0000-00000000f503', 'pz-outsider@example.com', now());
insert into public.profiles (id, display_name, is_admin) values
  ('aaaaaaaa-0000-0000-0000-00000000f501', 'Ada Admin', true),
  ('bbbbbbbb-0000-0000-0000-00000000f502', 'Hal Host', false),
  ('cccccccc-0000-0000-0000-00000000f503', 'Oz Outsider', false)
on conflict (id) do update set is_admin = excluded.is_admin;

create temp table night (club_id uuid, event_id uuid, link_token text) on commit drop;
grant all on night to authenticated, service_role;

-- ---- Admin writes ---------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000f501", "role": "authenticated"}';
select lives_ok($$
  insert into public.puzzles (tiles, question, answer, explanation, author, publish_on) values
    (array['2B','2B','J','5D'], 'Old puzzle?', 0, 'Old.', 'Ada', current_date - 30),
    (array['F'], 'Future puzzle?', 0, 'Later.', 'Ada', current_date + 60)
$$, 'an admin can write puzzles, title optional');
select lives_ok($$
  insert into public.puzzles (title, tiles, question, answer, explanation, author, publish_on) values
    ('Missing wind', array['N','E','W','S','GD'], 'Which tile is not a wind?', 4, 'Green is a dragon.', 'Ada', current_date - 2)
$$, 'with a title');
select is(
  (select title from public.puzzles where question = 'Old puzzle?'), '',
  'a puzzle without a title has an empty one');
select throws_ok($$
  insert into public.puzzles (tiles, question, answer, publish_on)
  values (array['10B'], 'Bad tile', 0, current_date)
$$, '23514', null, 'tile codes are checked');
select throws_ok($$
  insert into public.puzzles (tiles, question, answer, publish_on)
  values (array['1B','2B'], 'Bad answer', 2, current_date)
$$, '23514', null, 'the answer must be one of the tiles');
select throws_ok($$
  insert into public.puzzles (tiles, question, answer, publish_on)
  values (array['1B'], 'Negative answer', -1, current_date)
$$, '23514', null, 'and not before the first');
select throws_ok($$
  insert into public.puzzles (title, tiles, question, answer, publish_on)
  values (repeat('x', 41), array['1B'], 'Long title', 0, current_date)
$$, '23514', null, 'a title is at most 40 characters');
select hasnt_column('public', 'puzzles', 'options', 'puzzles have no written options');

-- ---- Nobody else reads the table -------------------------------------------
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000f502", "role": "authenticated"}';
select is((select count(*)::int from public.puzzles), 0, 'a non-admin cannot read puzzles (or their answers)');
delete from public.puzzles;
reset role;
select is((select count(*)::int from public.puzzles), 3, 'or delete them');
set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000f502", "role": "authenticated"}';

-- ---- A night's warm-up ------------------------------------------------------
insert into night
select (r->>'club_id')::uuid, (r->>'event_id')::uuid, r->>'link_token'
from public.create_mahj_night('Puzzle Night', current_date + 7, '19:00', 180, '1 Elm St', '', 1, 'jade', false,
  '', 'America/New_York') r;

select is(
  public.warm_up_for_event((select event_id from night)) ->> 'question',
  'Which tile is not a wind?', 'the game gets the newest puzzle published by its date');
select is(
  public.warm_up_for_event((select event_id from night)) ->> 'title',
  'Missing wind', 'with its title');
select is(
  public.warm_up_for_event((select event_id from night)) -> 'tiles',
  '["N", "E", "W", "S", "GD"]'::jsonb, 'and its tiles');
select ok(
  not (public.warm_up_for_event((select event_id from night)) ? 'options'),
  'and no options');
select ok(
  not (public.warm_up_for_event((select event_id from night)) ?| array['answer', 'explanation']),
  'before the game the answer and explanation are hidden');
select is(
  public.warm_up_for_event((select event_id from night)) ->> 'revealed',
  'false', 'and it says so');

set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f503", "role": "authenticated"}';
select is(
  public.warm_up_for_event((select event_id from night)), null,
  'someone outside the group gets nothing');

set local role service_role;
select is(
  public.night_warm_up((select link_token from night)) ->> 'question',
  'Which tile is not a wind?', 'the public night page gets it through the service role');

reset role;
update public.events set starts_at = now() - interval '1 hour', ends_at = now() + interval '2 hours'
 where id = (select event_id from night);
set local role service_role;
select is(
  public.event_warm_up((select event_id from night)) ->> 'answer',
  '4', 'once the game starts, the answer (a tile index) is revealed');
select is(
  public.event_warm_up((select event_id from night)) ->> 'explanation',
  'Green is a dragon.', 'with its explanation');
select is(
  public.event_warm_up((select event_id from night)) ->> 'revealed',
  'true', 'and it says so');

reset role;
update public.events set status = 'cancelled' where id = (select event_id from night);
set local role service_role;
select is(
  public.event_warm_up((select event_id from night)), null,
  'a cancelled game has no warm-up');
reset role;
update public.events set status = 'published' where id = (select event_id from night);

-- ---- Groups can turn it off ---------------------------------------------------
reset role;
update public.clubs set kind = 'group' where id = (select club_id from night);
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f503", "role": "authenticated"}';
select throws_ok(
  $$select public.set_club_puzzle_enabled((select club_id from night), false)$$,
  '42501', null, 'only a host can turn it off');
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000f502", "role": "authenticated"}';
select public.set_club_puzzle_enabled((select club_id from night), false);
select is(
  public.warm_up_for_event((select event_id from night)), null,
  'a group that turned it off shows no warm-up');

-- ---- A group's theme (set_club_theme, same migration batch) ----------------
select public.set_club_theme((select club_id from night), 'dottie');
reset role;
select is((select theme_id from public.clubs where id = (select club_id from night)), 'dottie', 'a host can set the group theme');
set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000f502", "role": "authenticated"}';
select public.set_club_theme((select club_id from night), '  ');
reset role;
select is((select theme_id from public.clubs where id = (select club_id from night)), null, 'an empty theme clears it');
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f503", "role": "authenticated"}';
select throws_ok($$select public.set_club_theme((select club_id from night), 'jade')$$, '42501', null, 'only a host can set it');

-- ---- my_event_rsvp_is_beginner (cue cards) -----------------------------------
reset role;
insert into public.event_rsvps (event_id, name, email, status, is_beginner, profile_id)
values ((select event_id from night), 'Oz', 'pz-outsider@example.com', 'going', true, 'cccccccc-0000-0000-0000-00000000f503');
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000f503", "role": "authenticated"}';
select ok(public.my_event_rsvp_is_beginner((select event_id from night)), 'a guest who ticked I''m new is a beginner for that night');
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000f502", "role": "authenticated"}';
select ok(not public.my_event_rsvp_is_beginner((select event_id from night)), 'someone without that RSVP is not');

select * from finish();
rollback;
