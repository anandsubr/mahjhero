begin;
set local search_path to extensions, public;
select plan(10);

/*
 * queue_game_recaps (batch 4c-1). Club timezone is UTC so "the morning
 * after" is easy to place: a game that ended 36 hours ago is due between 4
 * and 28 hours ago, inside the 2-day window; one that ended 5 days ago is
 * not. Players: Pia and Quin confirmed, Walt waitlisted, Rhea confirmed but
 * since removed from the group.
 */

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000c301', 'gra-pia@example.com', now()),
  ('00000000-0000-0000-0000-00000000c302', 'gra-quin@example.com', now()),
  ('00000000-0000-0000-0000-00000000c303', 'gra-walt@example.com', now()),
  ('00000000-0000-0000-0000-00000000c304', 'gra-rhea@example.com', now());
insert into public.profiles (id, display_name) values
  ('00000000-0000-0000-0000-00000000c301', 'Pia Player'),
  ('00000000-0000-0000-0000-00000000c302', 'Quin Player'),
  ('00000000-0000-0000-0000-00000000c303', 'Walt Wait'),
  ('00000000-0000-0000-0000-00000000c304', 'Rhea Removed')
on conflict (id) do nothing;

insert into public.clubs (id, name, slug, timezone, created_by, kind) values
  ('c3c3c3c3-0000-0000-0000-0000000000a1', 'Alert Group', 'alert-group',
   'UTC', '00000000-0000-0000-0000-00000000c301', 'group');
insert into public.club_members (club_id, profile_id, role) values
  ('c3c3c3c3-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c301', 'host'),
  ('c3c3c3c3-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c302', 'member'),
  ('c3c3c3c3-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c303', 'member');
insert into public.club_members (club_id, profile_id, role, status) values
  ('c3c3c3c3-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c304', 'member', 'removed');
insert into public.venues (id, name, added_by_club_id, created_by) values
  ('5e000000-0000-0000-0000-0000000003a1', 'Pia''s place',
   'c3c3c3c3-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c301');

-- r1 ended 36 hours ago (recap due); r2 ended 5 days ago (long past).
insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, created_by) values
  ('9e000000-0000-0000-0000-0000000003a1', 'c3c3c3c3-0000-0000-0000-0000000000a1', 'Recent',
   '5e000000-0000-0000-0000-0000000003a1',
   now() - interval '39 hours', now() - interval '36 hours',
   '00000000-0000-0000-0000-00000000c301'),
  ('9e000000-0000-0000-0000-0000000003a2', 'c3c3c3c3-0000-0000-0000-0000000000a1', 'Old',
   '5e000000-0000-0000-0000-0000000003a1',
   now() - interval '5 days 3 hours', now() - interval '5 days',
   '00000000-0000-0000-0000-00000000c301');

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

select pg_temp.book('9e000000-0000-0000-0000-0000000003a1', '00000000-0000-0000-0000-00000000c301');
select pg_temp.book('9e000000-0000-0000-0000-0000000003a1', '00000000-0000-0000-0000-00000000c302');
select pg_temp.book('9e000000-0000-0000-0000-0000000003a1', '00000000-0000-0000-0000-00000000c303', 'waitlisted');
select pg_temp.book('9e000000-0000-0000-0000-0000000003a1', '00000000-0000-0000-0000-00000000c304');
select pg_temp.book('9e000000-0000-0000-0000-0000000003a2', '00000000-0000-0000-0000-00000000c301');

select is(public.queue_game_recaps(), 2, 'queue_game_recaps_returns_rows_inserted');

select results_eq(
  $$select recipient_id from public.notification_outbox
     where kind = 'game_recap' order by recipient_id$$,
  $$values ('00000000-0000-0000-0000-00000000c301'::uuid),
           ('00000000-0000-0000-0000-00000000c302'::uuid)$$,
  'only_confirmed_players_get_alerts');

select is(
  (select count(*)::int from public.notification_outbox
    where kind = 'game_recap'
      and event_id = '9e000000-0000-0000-0000-0000000003a2'),
  0, 'old_games_not_backfilled');

select is(
  (select count(*)::int from public.notification_outbox
    where kind = 'game_recap'
      and recipient_id = '00000000-0000-0000-0000-00000000c304'),
  0, 'removed_member_gets_no_alert');

select is(public.queue_game_recaps(), 0, 'queue_is_idempotent');

select is(
  (select count(*)::int from public.notification_outbox
    where kind = 'game_recap' and sent_at is not null),
  2, 'alerts_are_in_app_only_sent_at_is_set');

select is(
  (select count(*)::int from public.claim_notification_batch(50) c
    where c.kind = 'game_recap'),
  0, 'rows_are_never_claimed_for_email');

-- Recaps off: nothing new is queued for a game that has not been alerted.
delete from public.notification_outbox where kind = 'game_recap';
update public.clubs set recaps_enabled = false
 where id = 'c3c3c3c3-0000-0000-0000-0000000000a1';
select is(public.queue_game_recaps(), 0, 'recaps_off_queues_nothing');
update public.clubs set recaps_enabled = true
 where id = 'c3c3c3c3-0000-0000-0000-0000000000a1';
select public.queue_game_recaps();

set local role authenticated;
set local request.jwt.claims =
  '{"sub": "00000000-0000-0000-0000-00000000c302", "role": "authenticated"}';
select is(
  (select count(*)::int from public.fetch_my_notifications() n
    where n.kind = 'game_recap'
      and n.event_id = '9e000000-0000-0000-0000-0000000003a1'
      and n.club_name = 'Alert Group'),
  1, 'alert_appears_in_fetch_my_notifications');
reset role;

select is(
  (select count(*)::int from cron.job
    where jobname = 'queue-game-recaps' and schedule = '*/15 * * * *'
      and command like '%queue_game_recaps()%'),
  1, 'cron_job_scheduled');

select * from finish();
rollback;
