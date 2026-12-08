begin;
set local search_path to extensions, public;
select plan(39);

/*
 * game_recap and its helpers (batch 4c-1).
 *
 * Group A plays ten games a week apart, the last (g10) ending two days ago;
 * game 1 was the Mahj Night that started the group. Group B has a game more
 * than a year ago, two recent ones and one that ended an hour ago. Group C
 * is a one-off (kind 'event'). Group D has 25 games; its last three bring
 * in one, two and three newcomers.
 *
 *   Hana   host of A (organizer), not booked on g10
 *   Priya  member; wins once on g9, three times on g10
 *   Bea    member, skill_level beginner; first booking and first wins on g10
 *   Fran   founding member; first booking on g10
 *   Faye   founding member; first booking on g9
 *   Gina   came to the Mahj Night (going, "I'm new"), joined later, played g2
 *   Wendy  member, waitlisted on g10
 *   Faye   also has an unanswered invite to g10
 *   Cleo   member, booked on g10 then cancelled
 *   Otto   not a member
 *   Anna, Beth, Cara, Dana, Erin   joined recently; first game is g10
 *   Yara   host of B, C and D
 */

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000c201', 'gr2-hana@example.com', now()),
  ('00000000-0000-0000-0000-00000000c202', 'gr2-priya@example.com', now()),
  ('00000000-0000-0000-0000-00000000c203', 'gr2-bea@example.com', now()),
  ('00000000-0000-0000-0000-00000000c204', 'gr2-fran@example.com', now()),
  ('00000000-0000-0000-0000-00000000c205', 'gr2-gina@example.com', now()),
  ('00000000-0000-0000-0000-00000000c206', 'gr2-wendy@example.com', now()),
  ('00000000-0000-0000-0000-00000000c207', 'gr2-otto@example.com', now()),
  ('00000000-0000-0000-0000-00000000c208', 'gr2-faye@example.com', now()),
  ('00000000-0000-0000-0000-00000000c209', 'gr2-cleo@example.com', now()),
  ('00000000-0000-0000-0000-00000000c211', 'gr2-anna@example.com', now()),
  ('00000000-0000-0000-0000-00000000c212', 'gr2-beth@example.com', now()),
  ('00000000-0000-0000-0000-00000000c213', 'gr2-cara@example.com', now()),
  ('00000000-0000-0000-0000-00000000c214', 'gr2-dana@example.com', now()),
  ('00000000-0000-0000-0000-00000000c215', 'gr2-erin@example.com', now()),
  ('00000000-0000-0000-0000-00000000c220', 'gr2-yara@example.com', now());
insert into public.profiles (id, display_name, skill_level) values
  ('00000000-0000-0000-0000-00000000c201', 'Hana Host', null),
  ('00000000-0000-0000-0000-00000000c202', 'Priya Patel', 'advanced'),
  ('00000000-0000-0000-0000-00000000c203', 'Bea Brown', 'beginner'),
  ('00000000-0000-0000-0000-00000000c204', 'Fran Founder', null),
  ('00000000-0000-0000-0000-00000000c205', 'Gina Guest', null),
  ('00000000-0000-0000-0000-00000000c206', 'Wendy Wait', null),
  ('00000000-0000-0000-0000-00000000c207', 'Otto Outsider', null),
  ('00000000-0000-0000-0000-00000000c208', 'Faye Founder', null),
  ('00000000-0000-0000-0000-00000000c209', 'Cleo Cancel', null),
  ('00000000-0000-0000-0000-00000000c211', 'Anna Adams', 'intermediate'),
  ('00000000-0000-0000-0000-00000000c212', 'Beth Baker', null),
  ('00000000-0000-0000-0000-00000000c213', 'Cara Cole', null),
  ('00000000-0000-0000-0000-00000000c214', 'Dana Dunn', null),
  ('00000000-0000-0000-0000-00000000c215', 'Erin Eve', null),
  ('00000000-0000-0000-0000-00000000c220', 'Yara Year', null)
on conflict (id) do update
  set display_name = excluded.display_name, skill_level = excluded.skill_level;

insert into public.clubs (id, name, slug, timezone, created_by, kind) values
  ('c2c2c2c2-0000-0000-0000-0000000000a1', 'Recap Group A', 'recap-group-a',
   'America/New_York', '00000000-0000-0000-0000-00000000c201', 'group'),
  ('c2c2c2c2-0000-0000-0000-0000000000b1', 'Recap Group B', 'recap-group-b',
   'America/New_York', '00000000-0000-0000-0000-00000000c220', 'group'),
  ('c2c2c2c2-0000-0000-0000-0000000000c1', 'Recap Night C', 'recap-night-c',
   'America/New_York', '00000000-0000-0000-0000-00000000c220', 'event'),
  ('c2c2c2c2-0000-0000-0000-0000000000d1', 'Recap Group D', 'recap-group-d',
   'America/New_York', '00000000-0000-0000-0000-00000000c220', 'group');

insert into public.club_members (club_id, profile_id, role, joined_at) values
  ('c2c2c2c2-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c201', 'host',   now() - interval '100 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c202', 'member', now() - interval '100 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c203', 'member', now() - interval '100 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c204', 'member', now() - interval '100 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c208', 'member', now() - interval '100 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c205', 'member', now() - interval '60 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c206', 'member', now() - interval '100 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c209', 'member', now() - interval '100 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c211', 'member', now() - interval '20 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c212', 'member', now() - interval '20 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c213', 'member', now() - interval '20 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c214', 'member', now() - interval '20 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c215', 'member', now() - interval '20 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000c220', 'host',   now() - interval '500 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000c220', 'host',   now() - interval '500 days'),
  ('c2c2c2c2-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000c220', 'host',   now() - interval '500 days');
-- D's newcomers joined recently; Gina joined too but was removed.
insert into public.club_members (club_id, profile_id, role, status, joined_at)
select 'c2c2c2c2-0000-0000-0000-0000000000d1', p::uuid, 'member',
       (case when p like '%c205' then 'removed' else 'active' end)::public.member_status,
       now() - interval '30 days'
  from unnest(array[
    '00000000-0000-0000-0000-00000000c211', '00000000-0000-0000-0000-00000000c212',
    '00000000-0000-0000-0000-00000000c213', '00000000-0000-0000-0000-00000000c214',
    '00000000-0000-0000-0000-00000000c215', '00000000-0000-0000-0000-00000000c204',
    '00000000-0000-0000-0000-00000000c205']) p;

insert into public.venues (id, name, added_by_club_id, created_by) values
  ('5e000000-0000-0000-0000-0000000000a1', 'Hana''s place',
   'c2c2c2c2-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c201'),
  ('5e000000-0000-0000-0000-0000000000b1', 'Yara''s place',
   'c2c2c2c2-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000c220'),
  ('5e000000-0000-0000-0000-0000000000c1', 'Yara''s other place',
   'c2c2c2c2-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000c220'),
  ('5e000000-0000-0000-0000-0000000000d1', 'Yara''s third place',
   'c2c2c2c2-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000c220');

-- Group D, games d1..d25 a week apart, d25 ending a week ago.
insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, created_by)
select ('9e000000-0000-0000-0000-0000000d00' || lpad(k::text, 2, '0'))::uuid,
       'c2c2c2c2-0000-0000-0000-0000000000d1', 'D' || k,
       '5e000000-0000-0000-0000-0000000000d1',
       t.ends - interval '3 hours', t.ends, '00000000-0000-0000-0000-00000000c220'
  from generate_series(1, 25) k,
       lateral (select now() - (26 - k) * interval '7 days' as ends) t;

-- Group A, games g1..g10: g10 ended two days ago, one game a week before it.
insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, event_type, created_by)
select ('9e000000-0000-0000-0000-0000000000' || lpad(k::text, 2, '0'))::uuid,
       'c2c2c2c2-0000-0000-0000-0000000000a1', 'Game ' || k,
       '5e000000-0000-0000-0000-0000000000a1',
       t.ends - interval '3 hours', t.ends,
       (case when k = 1 then 'mahj_night' else 'regular' end)::public.event_type,
       '00000000-0000-0000-0000-00000000c201'
  from generate_series(1, 10) k,
       lateral (select now() - interval '2 days' - (10 - k) * interval '7 days' as ends) t;

insert into public.events (id, club_id, title, venue_id, starts_at, ends_at, status, game_mode, host_id, created_by) values
  -- A: cancelled between g9 and g10 (not counted, no recap)
  ('9e000000-0000-0000-0000-000000000021', 'c2c2c2c2-0000-0000-0000-0000000000a1', 'Called off',
   '5e000000-0000-0000-0000-0000000000a1', now() - interval '5 days 3 hours', now() - interval '5 days',
   'cancelled', 'open_play', null, '00000000-0000-0000-0000-00000000c201'),
  -- A: cancelled, upcoming
  ('9e000000-0000-0000-0000-000000000022', 'c2c2c2c2-0000-0000-0000-0000000000a1', 'Called off too',
   '5e000000-0000-0000-0000-0000000000a1', now() + interval '3 days', now() + interval '3 days 3 hours',
   'cancelled', 'open_play', null, '00000000-0000-0000-0000-00000000c201'),
  -- A: invite-only, upcoming; only organizers and its own players can see it
  ('9e000000-0000-0000-0000-000000000025', 'c2c2c2c2-0000-0000-0000-0000000000a1', 'Private four',
   '5e000000-0000-0000-0000-0000000000a1', now() + interval '5 days', now() + interval '5 days 3 hours',
   'published', 'invite_only', null, '00000000-0000-0000-0000-00000000c201'),
  -- A: the next open game, Bea hosting
  ('9e000000-0000-0000-0000-000000000023', 'c2c2c2c2-0000-0000-0000-0000000000a1', 'Next week',
   '5e000000-0000-0000-0000-0000000000a1', now() + interval '10 days', now() + interval '10 days 3 hours',
   'published', 'open_play', '00000000-0000-0000-0000-00000000c203', '00000000-0000-0000-0000-00000000c201'),
  -- B: first game over a year ago, then two recent ones, then one that just ended
  ('9e000000-0000-0000-0000-0000000000b1', 'c2c2c2c2-0000-0000-0000-0000000000b1', 'B1',
   '5e000000-0000-0000-0000-0000000000b1', now() - interval '420 days', now() - interval '420 days' + interval '3 hours',
   'published', 'open_play', null, '00000000-0000-0000-0000-00000000c220'),
  ('9e000000-0000-0000-0000-0000000000b2', 'c2c2c2c2-0000-0000-0000-0000000000b1', 'B2',
   '5e000000-0000-0000-0000-0000000000b1', now() - interval '40 days', now() - interval '40 days' + interval '3 hours',
   'published', 'open_play', null, '00000000-0000-0000-0000-00000000c220'),
  ('9e000000-0000-0000-0000-0000000000b3', 'c2c2c2c2-0000-0000-0000-0000000000b1', 'B3',
   '5e000000-0000-0000-0000-0000000000b1', now() - interval '30 days', now() - interval '30 days' + interval '3 hours',
   'published', 'open_play', null, '00000000-0000-0000-0000-00000000c220'),
  ('9e000000-0000-0000-0000-0000000000b4', 'c2c2c2c2-0000-0000-0000-0000000000b1', 'B4',
   '5e000000-0000-0000-0000-0000000000b1', now() - interval '4 hours', now() - interval '1 hour',
   'published', 'open_play', null, '00000000-0000-0000-0000-00000000c220'),
  ('9e000000-0000-0000-0000-0000000000b5', 'c2c2c2c2-0000-0000-0000-0000000000b1', 'B5',
   '5e000000-0000-0000-0000-0000000000b1', now() - interval '3 days 3 hours', now() - interval '3 days',
   'published', 'open_play', null, '00000000-0000-0000-0000-00000000c220'),
  -- B: upcoming, no host yet
  ('9e000000-0000-0000-0000-0000000000b6', 'c2c2c2c2-0000-0000-0000-0000000000b1', 'B6',
   '5e000000-0000-0000-0000-0000000000b1', now() + interval '7 days', now() + interval '7 days 3 hours',
   'published', 'open_play', null, '00000000-0000-0000-0000-00000000c220'),
  -- C: a one-off's regular game
  ('9e000000-0000-0000-0000-0000000000c1', 'c2c2c2c2-0000-0000-0000-0000000000c1', 'C1',
   '5e000000-0000-0000-0000-0000000000c1', now() - interval '3 days 3 hours', now() - interval '3 days',
   'published', 'open_play', null, '00000000-0000-0000-0000-00000000c220');

-- Gina came to the Mahj Night (g1) and ticked "I'm new".
insert into public.event_rsvps (event_id, name, email, status, is_beginner, profile_id) values
  ('9e000000-0000-0000-0000-000000000001', 'Gina Guest', 'gr2-gina@example.com', 'going', true,
   '00000000-0000-0000-0000-00000000c205');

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

create function pg_temp.win(ev uuid, who uuid, times int)
returns void language plpgsql as $$
declare
  tbl uuid;
  club uuid;
begin
  select club_id into club from public.events where id = ev;
  select id into tbl from public.event_tables where event_id = ev and position = 1;
  if tbl is null then
    insert into public.event_tables (event_id, club_id, label, position)
    values (ev, club, 'Table 1', 1) returning id into tbl;
  end if;
  insert into public.table_rounds (event_table_id, event_id, club_id, winner_profile_id, points)
  select tbl, ev, club, who, 25 from generate_series(1, times);
end;
$$;

-- game_recap reads auth.uid(); as postgres this only sets who is asking.
create function pg_temp.recap_as(ev uuid, who uuid)
returns jsonb language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', who, 'role', 'authenticated')::text, true);
  return public.game_recap(ev);
end;
$$;

select pg_temp.book('9e000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000c201');
select pg_temp.book('9e000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000c205');
select pg_temp.book('9e000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-00000000c202');
select pg_temp.book('9e000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000c202');
select pg_temp.book('9e000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000c208');
select pg_temp.book('9e000000-0000-0000-0000-000000000010', p::uuid)
  from unnest(array[
    '00000000-0000-0000-0000-00000000c202', '00000000-0000-0000-0000-00000000c203',
    '00000000-0000-0000-0000-00000000c204', '00000000-0000-0000-0000-00000000c205',
    '00000000-0000-0000-0000-00000000c211', '00000000-0000-0000-0000-00000000c212',
    '00000000-0000-0000-0000-00000000c213', '00000000-0000-0000-0000-00000000c214',
    '00000000-0000-0000-0000-00000000c215']) p;
select pg_temp.book('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c206', 'waitlisted');
-- Faye has an unanswered invite to g10 (no seat held); Cleo booked and cancelled.
with g as (
  insert into public.booking_groups (event_id, club_id, created_by)
  values ('9e000000-0000-0000-0000-000000000010', 'c2c2c2c2-0000-0000-0000-0000000000a1',
          '00000000-0000-0000-0000-00000000c201')
  returning id)
insert into public.bookings (group_id, event_id, club_id, profile_id, booked_by, status, invite_holds_seat)
select g.id, '9e000000-0000-0000-0000-000000000010', 'c2c2c2c2-0000-0000-0000-0000000000a1',
       '00000000-0000-0000-0000-00000000c208', '00000000-0000-0000-0000-00000000c201', 'invited', false
  from g;
with g as (
  insert into public.booking_groups (event_id, club_id, created_by, status)
  values ('9e000000-0000-0000-0000-000000000010', 'c2c2c2c2-0000-0000-0000-0000000000a1',
          '00000000-0000-0000-0000-00000000c209', 'cancelled')
  returning id)
insert into public.bookings (group_id, event_id, club_id, profile_id, status, cancelled_at)
select g.id, '9e000000-0000-0000-0000-000000000010', 'c2c2c2c2-0000-0000-0000-0000000000a1',
       '00000000-0000-0000-0000-00000000c209', 'cancelled', now() - interval '3 days'
  from g;
select pg_temp.book('9e000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-00000000c202');
select pg_temp.book('9e000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-00000000c220');
select pg_temp.book('9e000000-0000-0000-0000-0000000000b4', '00000000-0000-0000-0000-00000000c220');
-- D: Anna on d23; Beth and Cara on d24; Dana, Erin, Fran and removed Gina on d25.
select pg_temp.book(('9e000000-0000-0000-0000-0000000d00' || g)::uuid, p::uuid)
  from (values
    ('23', '00000000-0000-0000-0000-00000000c211'),
    ('24', '00000000-0000-0000-0000-00000000c212'),
    ('24', '00000000-0000-0000-0000-00000000c213'),
    ('25', '00000000-0000-0000-0000-00000000c214'),
    ('25', '00000000-0000-0000-0000-00000000c215'),
    ('25', '00000000-0000-0000-0000-00000000c204'),
    ('25', '00000000-0000-0000-0000-00000000c205')) as b(g, p);
select pg_temp.book('9e000000-0000-0000-0000-0000000000b5', '00000000-0000-0000-0000-00000000c220', 'waitlisted');
select pg_temp.book('9e000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000c220');

select pg_temp.win('9e000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000c202', 1);
select pg_temp.win('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c202', 3);
select pg_temp.win('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c203', 2);
select pg_temp.win('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c205', 1);
select pg_temp.win('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c211', 1);

-- g10's thread has two images; a group photo was also added during g10.
insert into public.message_threads (id, club_id, event_id, created_by) values
  ('7e000000-0000-0000-0000-000000000010', 'c2c2c2c2-0000-0000-0000-0000000000a1',
   '9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c201');
insert into public.messages (id, thread_id, author_id, body, created_at) values
  ('3e000000-0000-0000-0000-000000000001', '7e000000-0000-0000-0000-000000000010',
   '00000000-0000-0000-0000-00000000c202', 'Table shot', now() - interval '36 hours'),
  ('3e000000-0000-0000-0000-000000000002', '7e000000-0000-0000-0000-000000000010',
   '00000000-0000-0000-0000-00000000c202', 'Another', now() - interval '30 hours');
insert into public.message_attachments (message_id, thread_id, storage_path, width, height, sort_order, created_at) values
  ('3e000000-0000-0000-0000-000000000001', '7e000000-0000-0000-0000-000000000010',
   'g10/old.jpg', 800, 600, 0, now() - interval '36 hours'),
  ('3e000000-0000-0000-0000-000000000002', '7e000000-0000-0000-0000-000000000010',
   'g10/new.jpg', 800, 600, 0, now() - interval '30 hours');

insert into public.club_media (club_id, kind, storage_path, file_name, mime_type, size_bytes, uploaded_by, created_at)
select 'c2c2c2c2-0000-0000-0000-0000000000a1', 'photo', x.path, 'p.jpg', 'image/jpeg', 1,
       '00000000-0000-0000-0000-00000000c201', x.at
  from public.events g9,
       lateral (values
         ('club/g9-before.jpg', g9.starts_at - interval '1 day'),
         ('club/g9-early.jpg',  g9.starts_at + interval '1 hour'),
         ('club/g9-late.jpg',   g9.starts_at + interval '5 hours'),
         ('club/g9-after.jpg',  public.night_morning_after(g9.ends_at, 'America/New_York') + interval '1 hour')
       ) as x(path, at)
 where g9.id = '9e000000-0000-0000-0000-000000000009';
insert into public.club_media (club_id, kind, storage_path, file_name, mime_type, size_bytes, uploaded_by, created_at)
select 'c2c2c2c2-0000-0000-0000-0000000000a1', 'photo', 'club/g10-window.jpg', 'p.jpg', 'image/jpeg', 1,
       '00000000-0000-0000-0000-00000000c201', g10.starts_at + interval '1 hour'
  from public.events g10 where g10.id = '9e000000-0000-0000-0000-000000000010';

-- ---- When, and who --------------------------------------------------------
select is(
  pg_temp.recap_as('9e000000-0000-0000-0000-0000000000b4', '00000000-0000-0000-0000-00000000c220'),
  null, 'recap_null_before_morning_after');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000c202", "role": "authenticated"}';
select ok(
  (select r->>'event_id' = '9e000000-0000-0000-0000-000000000010'
      and r->>'club_id' = 'c2c2c2c2-0000-0000-0000-0000000000a1'
      and r->>'timezone' = 'America/New_York'
     from public.game_recap('9e000000-0000-0000-0000-000000000010') r),
  'recap_shown_after_morning_after');
reset role;

select is(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c206'),
  null, 'waitlisted_member_gets_null');
select is(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c208'),
  null, 'invited_member_gets_null');
select is(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c209'),
  null, 'cancelled_booking_gets_null');
select isnt(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c201'),
  null, 'organizer_without_booking_sees_recap');
select is(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c207'),
  null, 'non_member_gets_null');
select ok(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000c201') is null
  and pg_temp.recap_as('9e000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-00000000c201') is null,
  'mahj_night_and_cancelled_get_null');
select is(
  public.game_recap_due_at('9e000000-0000-0000-0000-0000000000c1'),
  null, 'one_off_club_game_has_no_recap');
select is(
  public.game_recap_due_at('9e000000-0000-0000-0000-0000000000b5'),
  null, 'game_without_confirmed_booking_has_no_recap');

-- ---- Winners and photo ----------------------------------------------------
select ok(
  (select r->'winners' = '[]'::jsonb and r->'photo' = 'null'::jsonb
     from pg_temp.recap_as('9e000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-00000000c202') r),
  'recap_without_rounds_has_empty_winners');
select is(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c202')->'winners',
  '[{"name": "Priya", "wins": 3}, {"name": "Bea", "wins": 2}, {"name": "Anna", "wins": 1}]'::jsonb,
  'winners_top_three_by_wins_without_points');
select is(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c202')->'photo',
  '{"bucket": "message-images", "path": "g10/new.jpg"}'::jsonb,
  'photo_prefers_game_thread_image');
select is(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000c202')->'photo',
  '{"bucket": "club-media", "path": "club/g9-late.jpg"}'::jsonb,
  'photo_falls_back_to_group_photo_in_window');

-- ---- Next game ------------------------------------------------------------
select is(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c202')->'next_game'->>'id',
  '9e000000-0000-0000-0000-000000000023', 'next_game_skips_cancelled');
select is(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c202')->'next_game'->>'host_name',
  'Bea', 'next_game_host_name');
select ok(
  (select r->'next_game'->>'id' = '9e000000-0000-0000-0000-0000000000b6'
      and r->'next_game'->'host_name' = 'null'::jsonb
     from pg_temp.recap_as('9e000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-00000000c220') r),
  'next_game_without_host_has_null_host_name');
-- g10 started after g9 but is over; the next game is the upcoming one.
select is(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000c202')->'next_game'->>'id',
  '9e000000-0000-0000-0000-000000000023', 'next_game_ignores_past_games');
select is(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c201')->'next_game'->>'id',
  '9e000000-0000-0000-0000-000000000025', 'organizer_next_game_includes_invite_only_game');
-- Group D has nothing coming up.
select ok(
  (select r is not null and r->'next_game' = 'null'::jsonb
     from pg_temp.recap_as('9e000000-0000-0000-0000-0000000d0025', '00000000-0000-0000-0000-00000000c220') r),
  'next_game_null_without_upcoming_game');

-- ---- Milestones -----------------------------------------------------------
select ok(
  public.game_milestones('9e000000-0000-0000-0000-000000000010') @> array['The group''s 10th game!'],
  'tenth_game_milestone');
select ok(
  not exists (select 1 from unnest(public.game_milestones('9e000000-0000-0000-0000-000000000009')) l
               where l like 'The group''s %'),
  'ninth_game_has_no_count_milestone');
select ok(
  public.game_milestones('9e000000-0000-0000-0000-0000000000b2') = array['One year of games together!']
  and public.game_milestones('9e000000-0000-0000-0000-0000000000b3') = '{}'::text[]
  and public.game_milestones('9e000000-0000-0000-0000-0000000000b1') = '{}'::text[],
  'one_year_milestone_only_on_first_game_past_a_year');
select ok(
  public.game_milestones('9e000000-0000-0000-0000-000000000010') @> array['First win for Anna!'],
  'first_win_line');
select ok(
  public.game_milestones('9e000000-0000-0000-0000-000000000010')
    @> array['First win for Bea, who joined as a new player!'],
  'first_win_new_player_line');
select ok(
  public.game_milestones('9e000000-0000-0000-0000-000000000010')
    @> array['First win for Gina, who joined as a new player!'],
  'first_win_new_player_from_mahj_night_rsvp');
select ok(
  not exists (select 1 from unnest(public.game_milestones('9e000000-0000-0000-0000-000000000010')) l
               where l like 'First win for Priya%')
  and public.game_milestones('9e000000-0000-0000-0000-000000000009') @> array['First win for Priya!'],
  'second_win_has_no_line');
select ok(
  public.game_milestones('9e000000-0000-0000-0000-000000000010')
    @> array['First game with the group: Anna, Beth, Cara and 2 more. Welcome!'],
  'newcomer_line_lists_three_and_more');
select ok(
  not exists (select 1 from unnest(public.game_milestones('9e000000-0000-0000-0000-000000000009')) l
               where l like 'First game with the group%'),
  'founding_members_are_not_newcomers');
select is(
  public.game_milestones('9e000000-0000-0000-0000-000000000002'),
  '{}'::text[], 'night_guest_not_newcomer_at_game_two');
select is(
  public.game_milestones('9e000000-0000-0000-0000-0000000d0023'),
  array['First game with the group: Anna. Welcome!'], 'newcomer_line_one_name');
select is(
  public.game_milestones('9e000000-0000-0000-0000-0000000d0024'),
  array['First game with the group: Beth and Cara. Welcome!'], 'newcomer_line_two_names');
select ok(
  public.game_milestones('9e000000-0000-0000-0000-0000000d0025')
    @> array['First game with the group: Dana, Erin and Fran. Welcome!'],
  'newcomer_line_three_names');
select ok(
  public.game_milestones('9e000000-0000-0000-0000-0000000d0025') @> array['The group''s 25th game!'],
  'twenty_fifth_game_milestone');
-- Counted, removed Gina would turn the line into "Dana, Erin, Fran and 1 more".
select is(
  public.game_milestones('9e000000-0000-0000-0000-0000000d0025'),
  array['The group''s 25th game!', 'First game with the group: Dana, Erin and Fran. Welcome!'],
  'removed_member_is_not_newcomer');
select is(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c202')->'milestones',
  to_jsonb(array[
    'The group''s 10th game!',
    'First win for Bea, who joined as a new player!',
    'First win for Anna!',
    'First win for Gina, who joined as a new player!',
    'First game with the group: Anna, Beth, Cara and 2 more. Welcome!']),
  'milestones_in_order');

-- ---- Privileges -----------------------------------------------------------
set local role anon;
select throws_ok(
  $$select public.game_recap('9e000000-0000-0000-0000-000000000010')$$,
  '42501', null, 'anon_cannot_execute_game_recap');
reset role;
select ok(
  not has_function_privilege('authenticated', 'public.game_recap_due_at(uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.game_recap_allowed(uuid, uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.game_milestones(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.game_recap_due_at(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.game_recap_allowed(uuid, uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.game_milestones(uuid)', 'EXECUTE'),
  'internal_helpers_not_executable_by_authenticated');

-- ---- The setting (last: it switches A's recaps off) -----------------------
update public.clubs set recaps_enabled = false where id = 'c2c2c2c2-0000-0000-0000-0000000000a1';
select is(
  pg_temp.recap_as('9e000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-00000000c202'),
  null, 'recaps_off_gets_null');

select * from finish();
rollback;
