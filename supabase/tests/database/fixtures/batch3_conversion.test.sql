begin;
set local search_path to extensions, public;
select plan(36);

insert into auth.users (id, email, email_confirmed_at) values
  ('aaaaaaaa-0000-0000-0000-00000000e401', 'conv-host@example.com', now()),
  ('bbbbbbbb-0000-0000-0000-00000000e402', 'conv-maybe@example.com', now()),
  ('cccccccc-0000-0000-0000-00000000e403', 'conv-yes@example.com', now()),
  ('dddddddd-0000-0000-0000-00000000e404', 'conv-joiner@example.com', now()),
  ('eeeeeeee-0000-0000-0000-00000000e405', 'conv-asker@example.com', now());

create temp table night (club_id uuid, event_id uuid, link_token text) on commit drop;
grant all on night to authenticated, service_role;
create temp table secrets (email text, secret text) on commit drop;
grant all on secrets to service_role;
create temp table got (v jsonb) on commit drop;
grant all on got to authenticated, service_role;

set local role authenticated;
set local request.jwt.claims =
  '{"sub": "aaaaaaaa-0000-0000-0000-00000000e401", "role": "authenticated"}';
insert into night
select (r->>'club_id')::uuid, (r->>'event_id')::uuid, r->>'link_token'
from public.create_mahj_night(
  'Conv Night', current_date + 7, '19:00', 180, '1 Elm St', 'Suwanee', 1, 'jade', false,
  '', 'America/New_York') r;

-- Guests: two yes (one signs in later), one maybe (signs in), one no.
set local role service_role;
select public.submit_rsvp((select link_token from night), 'Yara Yes', 'conv-yes@example.com', 'going', false, false, false, false, '4.4.4.1');
select public.submit_rsvp((select link_token from night), 'Gus Guest', 'gus@example.com', 'going', false, false, false, false, '4.4.4.2');
select public.submit_rsvp((select link_token from night), 'May Maybe', 'conv-maybe@example.com', 'maybe', false, false, false, false, '4.4.4.3');
select public.submit_rsvp((select link_token from night), 'Ned No', 'ned@example.com', 'no', false, false, false, false, '4.4.4.4');
insert into secrets select email, rsvp_secret from public.event_rsvps where event_id = (select event_id from night);

set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000e402", "role": "authenticated"}';
select public.claim_my_rsvps();
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000e403", "role": "authenticated"}';
select public.claim_my_rsvps();

-- ---- Before the night: no Keep playing, no converting -----------------
set local role service_role;
select is(
  public.event_page((select link_token from night), null, 'aaaaaaaa-0000-0000-0000-00000000e401') ->> 'keep_playing',
  'false', 'no Keep playing? before the night');
select is(
  public.event_page((select link_token from night)) ->> 'converted',
  'false', 'a night is not a group yet');

set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000e401", "role": "authenticated"}';
select throws_ok(
  $$select public.convert_night_to_group((select club_id from night), 'Tuesday Mahj', 'Tuesdays')$$,
  '23514', 'the night has not ended yet', 'a night cannot become a group before it ends');

-- ---- Want a regular game? ---------------------------------------------
set local role service_role;
select ok(
  public.rsvp_wants_more((select link_token from night), (select secret from secrets where email = 'gus@example.com'), null),
  'a guest can say they want a regular game, by their RSVP secret');
select ok(
  public.rsvp_wants_more((select link_token from night), null, 'cccccccc-0000-0000-0000-00000000e403'),
  'or signed in');
select lives_ok(
  $$select public.rsvp_wants_more((select link_token from night), (select secret from secrets where email = 'gus@example.com'), null)$$,
  'saying it twice is fine');
select is(
  (select count(*)::int from public.notification_outbox
    where kind = 'night_interest' and recipient_id = 'aaaaaaaa-0000-0000-0000-00000000e401'),
  2, 'the host is told once per guest');
select throws_ok(
  $$select public.rsvp_wants_more((select link_token from night), 'not-a-real-secret-at-all-xx', null)$$,
  'P0001', 'not_found', 'a wrong secret is refused');
select is(
  (select string_agg(n, ',' order by n) from jsonb_array_elements_text(
     public.event_page((select link_token from night), null, 'aaaaaaaa-0000-0000-0000-00000000e401') -> 'wants_more_names') n),
  'Gus,Yara', 'the host sees who wants more');
select is(
  public.event_page((select link_token from night), (select secret from secrets where email = 'gus@example.com')) -> 'my_rsvp' ->> 'wants_more',
  'true', 'the guest sees their own answer');

-- ---- After the night ----------------------------------------------------
reset role;
update public.events
   set starts_at = now() - interval '2 days', ends_at = now() - interval '2 days' + interval '3 hours'
 where id = (select event_id from night);

set local role service_role;
select is(
  public.event_page((select link_token from night), null, 'aaaaaaaa-0000-0000-0000-00000000e401') ->> 'keep_playing',
  'true', 'the morning after, the host is asked Keep playing?');
select is(
  public.event_page((select link_token from night)) ->> 'keep_playing',
  null, 'guests are not');

-- Morning-after follow-up.
select is(
  (select count(*)::int from jsonb_array_elements(public.due_night_followups()) f
    where f ->> 'link_token' = (select link_token from night)),
  1, 'the night is due its follow-up email');
select is(
  (select jsonb_array_length(f -> 'guests') from jsonb_array_elements(public.due_night_followups()) f
    where f ->> 'link_token' = (select link_token from night)),
  2, 'which goes to the guests who said yes');
select public.mark_night_followup_sent((select club_id from night));
select is(
  (select count(*)::int from jsonb_array_elements(public.due_night_followups()) f
    where f ->> 'link_token' = (select link_token from night)),
  0, 'and only once');

-- Recap.
select is(
  public.night_recap((select link_token from night), null, null, null),
  null, 'the recap needs a key');
select is(
  public.night_recap((select link_token from night), (select secret from secrets where email = 'ned@example.com'), null, null),
  null, 'a guest who said no does not get the recap');
select is(
  public.night_recap((select link_token from night), (select secret from secrets where email = 'gus@example.com'), null, null) ->> 'title',
  'Conv Night', 'a guest who said yes does');
insert into got select to_jsonb(public.issue_recap_key((select link_token from night), 'aaaaaaaa-0000-0000-0000-00000000e401'));
select is(
  public.night_recap((select link_token from night), null, null, (select v #>> '{}' from got)) ->> 'title',
  'Conv Night', 'a recap key from a member opens the recap');
select is(
  public.issue_recap_key((select link_token from night), 'dddddddd-0000-0000-0000-00000000e404'),
  null, 'someone outside the night gets no key');

-- Page views: one per viewer per day.
select public.log_night_view((select link_token from night), 'viewer-hash-0000000001');
select public.log_night_view((select link_token from night), 'viewer-hash-0000000001');
select public.log_night_view((select link_token from night), 'viewer-hash-0000000002');
select is(
  (select count(*)::int from public.night_page_views where club_id = (select club_id from night)),
  2, 'page views count each viewer once a day');

-- ---- Keep playing: convert ---------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "cccccccc-0000-0000-0000-00000000e403", "role": "authenticated"}';
select throws_ok(
  $$select public.convert_night_to_group((select club_id from night), 'Tuesday Mahj', 'Tuesdays')$$,
  '42501', null, 'only the host can make the night a group');

set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000e401", "role": "authenticated"}';
insert into got select public.convert_night_to_group((select club_id from night), '  Tuesday Mahj ', 'Tuesdays');

reset role;
select is(
  (select kind::text || '|' || name || '|' || rhythm || '|' || area from public.clubs where id = (select club_id from night)),
  'group|Tuesday Mahj|Tuesdays|Suwanee', 'the night becomes a group with its name, day and area');
select is(
  (select string_agg(u.email, ',' order by u.email) from public.club_members m join auth.users u on u.id = m.profile_id
    where m.club_id = (select club_id from night) and m.status = 'active'),
  'conv-host@example.com,conv-yes@example.com', 'the host and signed-in yes guests stay; the maybe is removed');
select is(
  (select string_agg(email, ',' order by email) from public.club_invites where club_id = (select club_id from night)),
  'gus@example.com', 'a yes guest who never signed in is invited by email');
select is(
  (select jsonb_array_length(v -> 'invite_ids') from got where v ? 'invite_ids'),
  1, 'and the invite id comes back for the email');

set local role service_role;
select is(
  public.event_page((select link_token from night)) ->> 'converted',
  'true', 'the night page knows it became a group');

-- ---- Join link ------------------------------------------------------------
select is(
  public.group_link_preview((select link_token from night)) ->> 'member_count',
  '2', 'the join-link preview shows the group');

set local role authenticated;
set local request.jwt.claims = '{"sub": "dddddddd-0000-0000-0000-00000000e404", "role": "authenticated"}';
select is(
  public.join_group_by_link((select link_token from night)) ->> 'status',
  'active', 'anyone with the link joins straight away');

set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000e401", "role": "authenticated"}';
select public.set_club_link_requires_approval((select club_id from night), true);

set local request.jwt.claims = '{"sub": "eeeeeeee-0000-0000-0000-00000000e405", "role": "authenticated"}';
select is(
  public.join_group_by_link((select link_token from night)) ->> 'status',
  'pending', 'with approval on, joining asks the host');
select ok(
  not public.is_club_member((select club_id from night)), 'a pending member is not a member yet');

set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000e401", "role": "authenticated"}';
select is(
  (select count(*)::int from public.pending_join_requests((select club_id from night))),
  1, 'the host sees the request');
select public.answer_join_request((select club_id from night), 'eeeeeeee-0000-0000-0000-00000000e405', true);

reset role;
select is(
  (select status::text from public.club_members
    where club_id = (select club_id from night) and profile_id = 'eeeeeeee-0000-0000-0000-00000000e405'),
  'active', 'approving makes them a member');
select is(
  (select count(*)::int from public.notification_outbox where kind = 'join_request'),
  1, 'the host was told about the request');

-- The group code asks too, while approval is on.
reset role;
insert into auth.users (id, email, email_confirmed_at) values
  ('ffffffff-0000-0000-0000-00000000e406', 'conv-coder@example.com', now());
update public.clubs set code = 'CONVB3' where id = (select club_id from night);
set local role authenticated;
set local request.jwt.claims = '{"sub": "ffffffff-0000-0000-0000-00000000e406", "role": "authenticated"}';
select is(
  public.join_club_by_code('convb3') ->> 'pending',
  'true', 'joining by code waits for the host too');
select is(
  public.join_club_by_code('CONVB3') ->> 'already_member',
  'false', 'and asking again does not open the group');

select * from finish();
rollback;
