begin;
set local search_path to extensions, public;
select plan(4);

insert into auth.users (id, email, email_confirmed_at) values
  ('aaaaaaaa-0000-0000-0000-00000000c101', 'gr-host@example.com', now()),
  ('bbbbbbbb-0000-0000-0000-00000000c102', 'gr-member@example.com', now());
insert into public.profiles (id, display_name) values
  ('aaaaaaaa-0000-0000-0000-00000000c101', 'Hal Host'),
  ('bbbbbbbb-0000-0000-0000-00000000c102', 'Mia Member')
on conflict (id) do nothing;

create temp table night (club_id uuid, event_id uuid, link_token text) on commit drop;
grant all on night to authenticated, service_role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000c101", "role": "authenticated"}';
insert into night
select (r->>'club_id')::uuid, (r->>'event_id')::uuid, r->>'link_token'
from public.create_mahj_night('Recap Night', current_date + 7, '19:00', 180, '1 Elm St', '', 1, 'jade', false,
  '', 'America/New_York') r;
reset role;
update public.clubs set kind = 'group' where id = (select club_id from night);
insert into public.club_members (club_id, profile_id, role)
values ((select club_id from night), 'bbbbbbbb-0000-0000-0000-00000000c102', 'member');

-- ---- The recaps setting -----------------------------------------------------
select is(
  (select recaps_enabled from public.clubs where id = (select club_id from night)),
  true, 'recaps_enabled_defaults_true');

set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000c102", "role": "authenticated"}';
select throws_ok(
  $$select public.set_club_recaps_enabled((select club_id from night), false)$$,
  '42501', null, 'member_cannot_set_recaps');

set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000c101", "role": "authenticated"}';
select public.set_club_recaps_enabled((select club_id from night), false);
reset role;
select is(
  (select recaps_enabled from public.clubs where id = (select club_id from night)),
  false, 'organizer_can_turn_recaps_off');

set local role anon;
select throws_ok(
  $$select public.set_club_recaps_enabled((select club_id from night), true)$$,
  '42501', null, 'anon_cannot_execute_set_club_recaps_enabled');
reset role;

select * from finish();
rollback;
