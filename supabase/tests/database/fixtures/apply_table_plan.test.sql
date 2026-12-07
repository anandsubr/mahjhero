begin;
set local search_path to extensions, public;
select plan(21);

/*
 * apply_table_plan (20261206110000_apply_table_plan.sql). Alice hosts a
 * group; p1 ... p10 are members.
 *
 *   EV1 mix game: tables A and B (4 seats each), full. p1-p4 sit at A,
 *       p5-p8 at B; p9 is confirmed but unplaced ("any table").
 *   EV5 capacity game: table C holds p1, p2, p3 and a held invite for p10;
 *       table D holds p4.
 *   EV2 Mahj Night, EV3 open seating, EV4 already ended, EV6 cancelled:
 *       each one has a table and one placed booking, so the only reason to
 *       refuse is the game itself.
 *
 * Plans are built as superuser (settings pl.*) so the RPC calls made as
 * `authenticated` can name them.
 */

insert into auth.users (id, email)
select ('00000000-0000-0000-0000-0000000fa0' || lpad(n::text, 2, '0'))::uuid,
       'plan-' || n || '@example.com'
  from generate_series(0, 10) n;
-- n = 0 is Alice.

insert into public.clubs (id, name, slug, visibility, timezone, created_by) values
  ('c1c1c1c1-0000-0000-0000-0000000fa001', 'Plan Group', 'plan-group',
   'private', 'America/New_York', '00000000-0000-0000-0000-0000000fa000');

insert into public.club_members (club_id, profile_id, role)
select 'c1c1c1c1-0000-0000-0000-0000000fa001',
       ('00000000-0000-0000-0000-0000000fa0' || lpad(n::text, 2, '0'))::uuid,
       case when n = 0 then 'host' else 'member' end::public.club_role
  from generate_series(0, 10) n;

insert into public.venues (id, name, added_by_club_id, created_by) values
  ('11111111-0000-0000-0000-0000000fa001', 'The Hall',
   'c1c1c1c1-0000-0000-0000-0000000fa001', '00000000-0000-0000-0000-0000000fa000');

insert into public.events
  (id, club_id, title, venue_id, starts_at, ends_at, seating_mode, event_type,
   status, created_by) values
  ('e0e0e0e0-0000-0000-0000-0000000fa001', 'c1c1c1c1-0000-0000-0000-0000000fa001',
   'Mix game', '11111111-0000-0000-0000-0000000fa001',
   now() + interval '3 days', now() + interval '3 days 3 hours',
   'assigned_tables', 'regular', 'published', '00000000-0000-0000-0000-0000000fa000'),
  ('e0e0e0e0-0000-0000-0000-0000000fa002', 'c1c1c1c1-0000-0000-0000-0000000fa001',
   'Mahj Night', '11111111-0000-0000-0000-0000000fa001',
   now() + interval '3 days', now() + interval '3 days 3 hours',
   'assigned_tables', 'mahj_night', 'published', '00000000-0000-0000-0000-0000000fa000'),
  ('e0e0e0e0-0000-0000-0000-0000000fa003', 'c1c1c1c1-0000-0000-0000-0000000fa001',
   'Open seating', '11111111-0000-0000-0000-0000000fa001',
   now() + interval '3 days', now() + interval '3 days 3 hours',
   'open_seating', 'regular', 'published', '00000000-0000-0000-0000-0000000fa000'),
  ('e0e0e0e0-0000-0000-0000-0000000fa004', 'c1c1c1c1-0000-0000-0000-0000000fa001',
   'Ended game', '11111111-0000-0000-0000-0000000fa001',
   now() - interval '4 hours', now() - interval '1 hour',
   'assigned_tables', 'regular', 'published', '00000000-0000-0000-0000-0000000fa000'),
  ('e0e0e0e0-0000-0000-0000-0000000fa005', 'c1c1c1c1-0000-0000-0000-0000000fa001',
   'Capacity game', '11111111-0000-0000-0000-0000000fa001',
   now() + interval '3 days', now() + interval '3 days 3 hours',
   'assigned_tables', 'regular', 'published', '00000000-0000-0000-0000-0000000fa000'),
  ('e0e0e0e0-0000-0000-0000-0000000fa006', 'c1c1c1c1-0000-0000-0000-0000000fa001',
   'Cancelled game', '11111111-0000-0000-0000-0000000fa001',
   now() + interval '3 days', now() + interval '3 days 3 hours',
   'assigned_tables', 'regular', 'cancelled', '00000000-0000-0000-0000-0000000fa000');

insert into public.event_tables (id, event_id, club_id, label, position) values
  ('7ab1e000-0000-0000-0000-0000000fa00a', 'e0e0e0e0-0000-0000-0000-0000000fa001', 'c1c1c1c1-0000-0000-0000-0000000fa001', 'Table A', 1),
  ('7ab1e000-0000-0000-0000-0000000fa00b', 'e0e0e0e0-0000-0000-0000-0000000fa001', 'c1c1c1c1-0000-0000-0000-0000000fa001', 'Table B', 2),
  ('7ab1e000-0000-0000-0000-0000000fa002', 'e0e0e0e0-0000-0000-0000-0000000fa002', 'c1c1c1c1-0000-0000-0000-0000000fa001', 'Table 1', 1),
  ('7ab1e000-0000-0000-0000-0000000fa003', 'e0e0e0e0-0000-0000-0000-0000000fa003', 'c1c1c1c1-0000-0000-0000-0000000fa001', 'Table 1', 1),
  ('7ab1e000-0000-0000-0000-0000000fa004', 'e0e0e0e0-0000-0000-0000-0000000fa004', 'c1c1c1c1-0000-0000-0000-0000000fa001', 'Table 1', 1),
  ('7ab1e000-0000-0000-0000-0000000fa00c', 'e0e0e0e0-0000-0000-0000-0000000fa005', 'c1c1c1c1-0000-0000-0000-0000000fa001', 'Table C', 1),
  ('7ab1e000-0000-0000-0000-0000000fa00d', 'e0e0e0e0-0000-0000-0000-0000000fa005', 'c1c1c1c1-0000-0000-0000-0000000fa001', 'Table D', 2),
  ('7ab1e000-0000-0000-0000-0000000fa006', 'e0e0e0e0-0000-0000-0000-0000000fa006', 'c1c1c1c1-0000-0000-0000-0000000fa001', 'Table 1', 1);

-- One booking per (game, member). Each gets its own booking group.
create temp table seed (ev text, who int, tbl text, st text, holds boolean);
insert into seed values
  ('001', 1, '00a', 'confirmed', null), ('001', 2, '00a', 'confirmed', null),
  ('001', 3, '00a', 'confirmed', null), ('001', 4, '00a', 'confirmed', null),
  ('001', 5, '00b', 'confirmed', null), ('001', 6, '00b', 'confirmed', null),
  ('001', 7, '00b', 'confirmed', null), ('001', 8, '00b', 'confirmed', null),
  ('001', 9, null,  'confirmed', null),
  ('002', 1, '002', 'confirmed', null),
  ('003', 1, '003', 'confirmed', null),
  ('004', 1, '004', 'confirmed', null),
  ('005', 1, '00c', 'confirmed', null), ('005', 2, '00c', 'confirmed', null),
  ('005', 3, '00c', 'confirmed', null), ('005', 10, '00c', 'invited', true),
  ('005', 4, '00d', 'confirmed', null),
  ('006', 1, '006', 'confirmed', null);

insert into public.booking_groups (id, event_id, club_id, created_by)
select ('9909aaaa-0000-0000-0' || s.ev || '-0000000fa0' || lpad(s.who::text, 2, '0'))::uuid,
       ('e0e0e0e0-0000-0000-0000-0000000fa' || s.ev)::uuid,
       'c1c1c1c1-0000-0000-0000-0000000fa001',
       ('00000000-0000-0000-0000-0000000fa0' || lpad(s.who::text, 2, '0'))::uuid
  from seed s;

insert into public.bookings
  (id, group_id, event_id, club_id, event_table_id, profile_id, booked_by,
   status, invite_holds_seat)
select ('b00c0000-0000-0000-0' || s.ev || '-0000000fa0' || lpad(s.who::text, 2, '0'))::uuid,
       ('9909aaaa-0000-0000-0' || s.ev || '-0000000fa0' || lpad(s.who::text, 2, '0'))::uuid,
       ('e0e0e0e0-0000-0000-0000-0000000fa' || s.ev)::uuid,
       'c1c1c1c1-0000-0000-0000-0000000fa001',
       case when s.tbl is null then null
            else ('7ab1e000-0000-0000-0000-0000000fa' || s.tbl)::uuid end,
       ('00000000-0000-0000-0000-0000000fa0' || lpad(s.who::text, 2, '0'))::uuid,
       ('00000000-0000-0000-0000-0000000fa0' || lpad(s.who::text, 2, '0'))::uuid,
       s.st::public.booking_status, s.holds
  from seed s;

-- Plan builders. Identity plan for EV1 (everyone stays), then variants.
create function pg_temp.bk(ev text, who int) returns uuid language sql as
$$ select ('b00c0000-0000-0000-0' || ev || '-0000000fa0' || lpad(who::text, 2, '0'))::uuid $$;

-- The full EV1 plan with p1 and p5 swapped.
select set_config('pl.swap', (
  select jsonb_agg(jsonb_build_object('booking', b.id, 'from', b.event_table_id,
    'to', case b.id
      when pg_temp.bk('001', 1) then '7ab1e000-0000-0000-0000-0000000fa00b'::uuid
      when pg_temp.bk('001', 5) then '7ab1e000-0000-0000-0000-0000000fa00a'::uuid
      else b.event_table_id end))::text
    from public.bookings b
   where b.event_id = 'e0e0e0e0-0000-0000-0000-0000000fa001'
     and b.status = 'confirmed' and b.event_table_id is not null), true);

-- Same, minus p8 (a missing booking).
select set_config('pl.missing', (
  select jsonb_agg(e)::text from jsonb_array_elements(current_setting('pl.swap')::jsonb) e
   where e->>'booking' <> pg_temp.bk('001', 8)::text), true);
-- Same, plus p9 (an unplaced booking is not part of the plan).
select set_config('pl.extra', (
  select (current_setting('pl.swap')::jsonb
     || jsonb_build_array(jsonb_build_object('booking', pg_temp.bk('001', 9),
          'from', '7ab1e000-0000-0000-0000-0000000fa00a'::uuid,
          'to', '7ab1e000-0000-0000-0000-0000000fa00a'::uuid)))::text), true);
-- Same, but p1 claims to come from table B.
select set_config('pl.wrongfrom', (
  select jsonb_agg(case when e->>'booking' = pg_temp.bk('001', 1)::text
           then jsonb_set(e, '{from}', to_jsonb('7ab1e000-0000-0000-0000-0000000fa00b'::text))
           else e end)::text
    from jsonb_array_elements(current_setting('pl.swap')::jsonb) e), true);
-- Same, but p1 goes to a table of another game.
select set_config('pl.foreign', (
  select jsonb_agg(case when e->>'booking' = pg_temp.bk('001', 1)::text
           then jsonb_set(e, '{to}', to_jsonb('7ab1e000-0000-0000-0000-0000000fa002'::text))
           else e end)::text
    from jsonb_array_elements(current_setting('pl.swap')::jsonb) e), true);
-- Same, but p1 listed twice.
select set_config('pl.dupe', (
  select (current_setting('pl.swap')::jsonb
     || jsonb_build_array(current_setting('pl.swap')::jsonb->0))::text), true);

-- Same, but p1 listed twice, the second time in upper case.
select set_config('pl.dupecase', (
  select (current_setting('pl.swap')::jsonb
     || jsonb_build_array(jsonb_set(current_setting('pl.swap')::jsonb->0, '{booking}',
          to_jsonb(upper(current_setting('pl.swap')::jsonb->0->>'booking')))))::text), true);

-- One-booking plans for the games that must be refused outright.
select set_config('pl.n' || ev, jsonb_build_array(jsonb_build_object(
    'booking', pg_temp.bk(ev, 1),
    'from', ('7ab1e000-0000-0000-0000-0000000fa' || ev)::uuid,
    'to', ('7ab1e000-0000-0000-0000-0000000fa' || ev)::uuid))::text, true)
  from unnest(array['002', '003', '004', '006']) ev;

-- EV5: p4 moves from D into C (full once the held invite counts), the
-- rest stay.
select set_config('pl.held', (
  select jsonb_agg(jsonb_build_object('booking', b.id, 'from', b.event_table_id,
    'to', case when b.id = pg_temp.bk('005', 4)
          then '7ab1e000-0000-0000-0000-0000000fa00c'::uuid
          else b.event_table_id end))::text
    from public.bookings b
   where b.event_id = 'e0e0e0e0-0000-0000-0000-0000000fa005'
     and b.status = 'confirmed' and b.event_table_id is not null), true);

-- ---------------------------------------------------------------------
-- organizer_only
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000fa001", "role": "authenticated"}';
select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa001', current_setting('pl.swap')::jsonb)$$,
  '42501', null, 'organizer_only: a plain member cannot apply a plan');

-- ---------------------------------------------------------------------
-- plan_refused_when_seating_changed / invalid plan: nothing moves
-- ---------------------------------------------------------------------
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000fa000", "role": "authenticated"}';
select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa001', current_setting('pl.missing')::jsonb)$$,
  '40001', 'seating_changed', 'plan_refused_when_seating_changed: a missing booking');
select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa001', current_setting('pl.extra')::jsonb)$$,
  '40001', 'seating_changed', 'plan_refused_when_seating_changed: an extra booking');
select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa001', current_setting('pl.wrongfrom')::jsonb)$$,
  '40001', 'seating_changed', 'plan_refused_when_seating_changed: a wrong from');
select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa001', current_setting('pl.foreign')::jsonb)$$,
  '42501', 'no such table', 'foreign_table_refused: a table of another game');

select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa001', '{"booking": 1}'::jsonb)$$,
  '22023', 'invalid plan', 'invalid_plan: not an array');
select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa001', '[{"booking": "b00c0000-0000-0000-0001-0000000fa001", "from": "7ab1e000-0000-0000-0000-0000000fa00a"}]'::jsonb)$$,
  '22023', 'invalid plan', 'invalid_plan: a missing key');
select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa001', '[{"booking": "nope", "from": "7ab1e000-0000-0000-0000-0000000fa00a", "to": "7ab1e000-0000-0000-0000-0000000fa00a"}]'::jsonb)$$,
  '22023', 'invalid plan', 'invalid_plan: a bad uuid');
select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa001', current_setting('pl.dupe')::jsonb)$$,
  '22023', 'invalid plan', 'invalid_plan: a booking listed twice');
select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa001', current_setting('pl.dupecase')::jsonb)$$,
  '22023', 'invalid plan', 'invalid_plan: a booking listed twice in different case');

reset role;
select is(
  (select count(*)::int from public.bookings
    where event_id = 'e0e0e0e0-0000-0000-0000-0000000fa001'
      and event_table_id = '7ab1e000-0000-0000-0000-0000000fa00a'
      and profile_id = '00000000-0000-0000-0000-0000000fa001'),
  1, 'plan_refused_when_seating_changed: nothing moved after the refusals');

-- ---------------------------------------------------------------------
-- held_invite_counts_against_capacity
-- ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000fa000", "role": "authenticated"}';
select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa005', current_setting('pl.held')::jsonb)$$,
  '23514', 'table full', 'held_invite_counts_against_capacity: three players and a held invite fill the table');

-- ---------------------------------------------------------------------
-- refused_on_mahj_night_and_open_seating_and_ended_game (and cancelled)
-- ---------------------------------------------------------------------
select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa002', current_setting('pl.n002')::jsonb)$$,
  '42501', 'not a group game', 'refused: a Mahj Night');
select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa003', current_setting('pl.n003')::jsonb)$$,
  '23514', null, 'refused: open seating');
select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa004', current_setting('pl.n004')::jsonb)$$,
  '23514', 'this game has already ended', 'refused: an ended game');
select throws_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa006', current_setting('pl.n006')::jsonb)$$,
  '23514', null, 'refused: a cancelled game');

-- ---------------------------------------------------------------------
-- full_tables_swap_applies / unplaced_bookings_untouched
-- ---------------------------------------------------------------------
select lives_ok(
  $$select public.apply_table_plan('e0e0e0e0-0000-0000-0000-0000000fa001', current_setting('pl.swap')::jsonb)$$,
  'full_tables_swap_applies: two full tables swap a player each');
reset role;
select is(
  (select event_table_id from public.bookings where id = pg_temp.bk('001', 1)),
  '7ab1e000-0000-0000-0000-0000000fa00b'::uuid,
  'full_tables_swap_applies: p1 is now at table B');
select is(
  (select event_table_id from public.bookings where id = pg_temp.bk('001', 5)),
  '7ab1e000-0000-0000-0000-0000000fa00a'::uuid,
  'full_tables_swap_applies: p5 is now at table A');
select is(
  (select count(*)::int from public.bookings
    where event_id = 'e0e0e0e0-0000-0000-0000-0000000fa001'
      and event_table_id is not null
    group by event_table_id order by 1 desc limit 1),
  4, 'full_tables_swap_applies: no table is over four');
select is(
  (select event_table_id from public.bookings where id = pg_temp.bk('001', 9)),
  null::uuid, 'unplaced_bookings_untouched: p9 is still unplaced');

select * from finish();
rollback;
