begin;
set local search_path to extensions, public;
select plan(29);

/*
 * Guests (and signed-in members) vote on the public night page
 * (20261206100000_date_poll.sql, section 6). Alice hosts Night N and offers
 * two other dates (O1, O2); Bob is a member of N's group. Night M belongs to
 * Alice too but has no poll. Every call below is the service role's, as the
 * mahj-night function makes them.
 */

insert into auth.users (id, email, email_confirmed_at) values
  ('aaaaaaaa-0000-0000-0000-00000000d301', 'pp-alice@example.com', now()),
  ('bbbbbbbb-0000-0000-0000-00000000d302', 'pp-bob@example.com', now());

create temp table night (kind text, club_id uuid, event_id uuid, link_token text) on commit drop;
grant all on night to authenticated, service_role;
create temp table got (k text, v text) on commit drop;
grant all on got to authenticated, service_role;

set local role authenticated;
set local request.jwt.claims =
  '{"sub": "aaaaaaaa-0000-0000-0000-00000000d301", "role": "authenticated"}';
insert into night
select 'N', (r->>'club_id')::uuid, (r->>'event_id')::uuid, r->>'link_token'
from public.create_mahj_night(
  'Poll Night', current_date + 7, '19:00', 180, '1 Elm St', 'Suwanee', 1, 'jade', false,
  '', 'America/New_York') r;
insert into night
select 'M', (r->>'club_id')::uuid, (r->>'event_id')::uuid, r->>'link_token'
from public.create_mahj_night(
  'Quiet Night', current_date + 8, '19:00', 180, '2 Elm St', 'Suwanee', 1, 'jade', false,
  '', 'America/New_York') r;
select public.offer_event_dates((select event_id from night where kind = 'N'),
  jsonb_build_array(
    jsonb_build_object('date', (current_date + 9)::text, 'time', '19:00'),
    jsonb_build_object('date', (current_date + 10)::text, 'time', '19:00')));
reset role;

insert into public.club_members (club_id, profile_id, role)
values ((select club_id from night where kind = 'N'),
        'bbbbbbbb-0000-0000-0000-00000000d302', 'member');

-- The ids of the two offered dates, soonest first.
select set_config('pp.o1', (select id::text from public.event_date_options
  where event_id = (select event_id from night where kind = 'N') order by starts_at limit 1), true);
select set_config('pp.o2', (select id::text from public.event_date_options
  where event_id = (select event_id from night where kind = 'N') order by starts_at desc limit 1), true);
select set_config('pp.tok', (select link_token from night where kind = 'N'), true);

-- Count on one option (null = the game's current date) in a poll json.
create function pg_temp.cnt(poll jsonb, opt text) returns int
language sql immutable as $$
  select (o->>'count')::int from jsonb_array_elements(poll->'options') o
   where (opt is null and o->>'id' is null) or o->>'id' = opt
$$;
create function pg_temp.mine(poll jsonb, opt text) returns boolean
language sql immutable as $$
  select (o->>'mine')::boolean from jsonb_array_elements(poll->'options') o
   where (opt is null and o->>'id' is null) or o->>'id' = opt
$$;
grant execute on function pg_temp.cnt(jsonb, text), pg_temp.mine(jsonb, text) to service_role;

set local role service_role;

-- ---- guest_vote_creates_secret_and_counts -----------------------------
insert into got select 'gia', public.vote_event_dates_public(
  current_setting('pp.tok'), true, array[current_setting('pp.o1')::uuid],
  '  Gia Guest ', null, null, '5.5.5.1')->>'secret';
select ok(
  (select length(v) >= 20 from got where k = 'gia'),
  'guest_vote_creates_secret_and_counts: a secret comes back');
select is(
  (select count(*)::int from public.event_date_votes
    where voter_secret = (select v from got where k = 'gia')),
  2, 'guest_vote_creates_secret_and_counts: two ticks stored');
select is(
  (select voter_name from public.event_date_votes
    where voter_secret = (select v from got where k = 'gia') limit 1),
  'Gia Guest', 'guest_vote_creates_secret_and_counts: the name is trimmed');
select is(
  pg_temp.cnt(public.event_date_poll_public(current_setting('pp.tok'), (select v from got where k = 'gia'), null), null)
  || '/' ||
  pg_temp.cnt(public.event_date_poll_public(current_setting('pp.tok'), null, null), current_setting('pp.o1')),
  '1/1', 'guest_vote_creates_secret_and_counts: counts show');
select ok(
  pg_temp.mine(public.event_date_poll_public(current_setting('pp.tok'), (select v from got where k = 'gia'), null), null)
  and pg_temp.mine(public.event_date_poll_public(current_setting('pp.tok'), (select v from got where k = 'gia'), null), current_setting('pp.o1'))
  and not pg_temp.mine(public.event_date_poll_public(current_setting('pp.tok'), (select v from got where k = 'gia'), null), current_setting('pp.o2')),
  'guest_vote_creates_secret_and_counts: mine follows the secret');
select ok(
  not pg_temp.mine(public.event_date_poll_public(current_setting('pp.tok'), null, null), null),
  'guest_vote_creates_secret_and_counts: nothing is mine without the secret');
select ok(
  not pg_temp.mine(public.event_date_poll_public(current_setting('pp.tok'), 'not-a-real-secret-at-all-xx', null), null),
  'guest_vote_creates_secret_and_counts: a wrong secret holds nothing');

-- ---- guest_revote_with_secret_replaces_ticks --------------------------
select public.vote_event_dates_public(
  current_setting('pp.tok'), false, array[current_setting('pp.o2')::uuid],
  '', (select v from got where k = 'gia'), null, '5.5.5.1');
select is(
  pg_temp.cnt(public.event_date_poll_public(current_setting('pp.tok'), null, null), null)
  || '/' || pg_temp.cnt(public.event_date_poll_public(current_setting('pp.tok'), null, null), current_setting('pp.o1'))
  || '/' || pg_temp.cnt(public.event_date_poll_public(current_setting('pp.tok'), null, null), current_setting('pp.o2')),
  '0/0/1', 'guest_revote_with_secret_replaces_ticks: the old ticks are replaced');
select is(
  (select voter_name from public.event_date_votes
    where voter_secret = (select v from got where k = 'gia') limit 1),
  'Gia Guest', 'guest_revote_with_secret_replaces_ticks: a blank name keeps the stored one');
select public.vote_event_dates_public(
  current_setting('pp.tok'), false, array[current_setting('pp.o2')::uuid],
  'Gia G', (select v from got where k = 'gia'), null, '5.5.5.1');
select is(
  (select voter_name from public.event_date_votes
    where voter_secret = (select v from got where k = 'gia') limit 1),
  'Gia G', 'guest_revote_with_secret_replaces_ticks: a new name updates it');
select is(
  public.vote_event_dates_public(
    current_setting('pp.tok'), false, array[current_setting('pp.o1')::uuid],
    'Gia G', (select v from got where k = 'gia'), null, '5.5.5.1')->>'secret',
  (select v from got where k = 'gia'),
  'guest_revote_with_secret_replaces_ticks: the secret stays the same');
select throws_ok(
  format($$select public.vote_event_dates_public(%L, false, array[%L::uuid],
    'Gia G', %L, null, '5.5.5.1')$$,
    current_setting('pp.tok'), 'f0f0f0f0-0000-0000-0000-000000000000',
    (select v from got where k = 'gia')),
  'P0001', 'no such option', 'an option of another game is refused');
select is(
  pg_temp.cnt(public.event_date_poll_public(current_setting('pp.tok'), null, null), current_setting('pp.o1')),
  1, 'a refused vote leaves the old ticks alone');

-- ---- guest_without_secret_is_a_new_voter ------------------------------
insert into got select 'hal', public.vote_event_dates_public(
  current_setting('pp.tok'), true, array[current_setting('pp.o1')::uuid],
  'Hal Guest', null, null, '5.5.5.2')->>'secret';
select isnt(
  (select v from got where k = 'hal'), (select v from got where k = 'gia'),
  'guest_without_secret_is_a_new_voter: a different secret');
select is(
  pg_temp.cnt(public.event_date_poll_public(current_setting('pp.tok'), null, null), current_setting('pp.o1')),
  2, 'guest_without_secret_is_a_new_voter: both guests count');
select throws_ok(
  format($$select public.vote_event_dates_public(%L, true, '{}', '   ', null, null, '5.5.5.3')$$,
    current_setting('pp.tok')),
  '22023', 'invalid_name', 'a new guest needs a name');

-- ---- signed_in_member_votes_as_profile --------------------------------
insert into got select 'bob', public.vote_event_dates_public(
  current_setting('pp.tok'), true, '{}', 'Ignored Name', null,
  'bbbbbbbb-0000-0000-0000-00000000d302', '5.5.5.4')::text;
select is((select v from got where k = 'bob'), '{"secret": null}',
  'signed_in_member_votes_as_profile: no secret for a member');
select is(
  (select count(*)::int from public.event_date_votes
    where voter_profile_id = 'bbbbbbbb-0000-0000-0000-00000000d302'
      and event_id = (select event_id from night where kind = 'N')),
  1, 'signed_in_member_votes_as_profile: stored under the profile');
select is(
  (select count(*)::int from public.event_date_votes where voter_name = 'Ignored Name'),
  0, 'signed_in_member_votes_as_profile: the typed name is ignored');
select ok(
  pg_temp.mine(public.event_date_poll_public(current_setting('pp.tok'), null,
    'bbbbbbbb-0000-0000-0000-00000000d302'), null),
  'signed_in_member_votes_as_profile: the member sees their own tick');

-- ---- public_read_hides_voter_names ------------------------------------
select ok(
  public.event_date_poll_public(current_setting('pp.tok'), (select v from got where k = 'gia'), null)::text
    !~ 'voter_name|Gia|Hal'
  and public.event_date_poll_public(current_setting('pp.tok'), null,
        'bbbbbbbb-0000-0000-0000-00000000d302')::text !~ 'voter_name|Gia|Hal',
  'public_read_hides_voter_names: no names anywhere in the json');

-- ---- closed and missing -----------------------------------------------
select is(
  public.event_date_poll_public((select link_token from night where kind = 'M'), null, null),
  null, 'a night with no poll reads as null');
select throws_ok(
  format($$select public.vote_event_dates_public(%L, true, '{}', 'Ida', null, null, '5.5.5.5')$$,
    (select link_token from night where kind = 'M')),
  'P0001', 'poll_closed', 'a night with no open poll refuses votes');
select throws_ok(
  $$select public.vote_event_dates_public('nope-nope-nope-nope-nope', true, '{}', 'Ida', null, null, '5.5.5.5')$$,
  'P0001', 'not_found', 'an unknown link is not found');

-- ---- disabled_link_refuses --------------------------------------------
update public.clubs set link_enabled = false
 where id = (select club_id from night where kind = 'N');
select throws_ok(
  format($$select public.vote_event_dates_public(%L, true, '{}', 'Ida', null, null, '5.5.5.5')$$,
    current_setting('pp.tok')),
  'P0001', 'not_found', 'disabled_link_refuses: voting');
select is(
  public.event_date_poll_public(current_setting('pp.tok'), null, null), null,
  'disabled_link_refuses: reading');
select isnt(
  public.event_date_poll_public(current_setting('pp.tok'), null,
    'aaaaaaaa-0000-0000-0000-00000000d301'), null,
  'disabled_link_refuses: the host still reads it');
update public.clubs set link_enabled = true
 where id = (select club_id from night where kind = 'N');

-- ---- rate_limit_shared_with_rsvp --------------------------------------
select is(
  (select count(*)::int from public.rsvp_attempts
    where club_id = (select club_id from night where kind = 'N') and client_ip = '5.5.5.1'),
  4, 'each vote logs an attempt (reads do not)');
insert into public.rsvp_attempts (club_id, client_ip)
select (select club_id from night where kind = 'N'), '9.9.9.9' from generate_series(1, 20);
select throws_ok(
  format($$select public.vote_event_dates_public(%L, true, '{}', 'Ida', null, null, '9.9.9.9')$$,
    current_setting('pp.tok')),
  'P0001', 'rate_limited', 'rate_limit_shared_with_rsvp: 20 attempts from one address stops a vote');

select * from finish();
rollback;
