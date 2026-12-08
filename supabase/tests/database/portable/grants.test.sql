begin;
-- pgTAP lives in the `extensions` schema, which is not on the runner's
-- search_path. Every test file needs this line or plan() will not resolve.
set local search_path to extensions, public;

select plan(142);

/*
 * Guards the privileges themselves, not the policies.
 *
 * Supabase grants ALL on every table in `public` to `authenticated` by
 * default, and a later `grant select` only adds to that. ALL includes
 * TRUNCATE — which is **not subject to row-level security**, so a member
 * could empty any of these tables no matter how the policies read.
 *
 * Every RLS assertion elsewhere passed while that was true, because they all
 * test row filtering and TRUNCATE never consults a policy. These assertions
 * are the only thing standing between a future `create table` and the same
 * hole reopening.
 */

select ok(
  not has_table_privilege('authenticated', 'public.profiles', 'TRUNCATE'),
  'authenticated cannot TRUNCATE profiles'
);
select ok(
  not has_table_privilege('authenticated', 'public.clubs', 'TRUNCATE'),
  'authenticated cannot TRUNCATE clubs'
);
select ok(
  not has_table_privilege('authenticated', 'public.club_members', 'TRUNCATE'),
  'authenticated cannot TRUNCATE club_members'
);
select ok(
  not has_table_privilege('authenticated', 'public.club_invites', 'TRUNCATE'),
  'authenticated cannot TRUNCATE club_invites'
);

-- An organizer can revoke a pending invite (20260905000000). Row filtering
-- is club_invites_delete_organizer's job; this only guards the privilege
-- itself exists, same reasoning as the TRUNCATE guards above.
select ok(
  has_table_privilege('authenticated', 'public.club_invites', 'DELETE'),
  'authenticated can DELETE from club_invites'
);

-- Invites are created only through create_club_invite (20260923020000),
-- which checks the caller organizes the club and stamps the target email
-- itself. A direct INSERT privilege here would let any member forge an
-- invite for an arbitrary email, bypassing that check entirely --
-- create_club_invite's own migration revoked this grant from authenticated
-- once the RPC existed.
select ok(
  not has_table_privilege('authenticated', 'public.club_invites', 'INSERT'),
  'authenticated cannot INSERT into club_invites'
);

-- Memberships are created only by security definer functions. An insert
-- privilege here would let a client write its own role.
select ok(
  not has_table_privilege('authenticated', 'public.club_members', 'INSERT'),
  'authenticated cannot INSERT into club_members'
);
select ok(
  not has_table_privilege('authenticated', 'public.clubs', 'INSERT'),
  'authenticated cannot INSERT into clubs'
);

-- No table here has an anon policy, so anon should reach none of them.
select ok(
  not has_table_privilege('anon', 'public.profiles', 'SELECT'),
  'anon cannot read profiles'
);
select ok(
  not has_table_privilege('anon', 'public.clubs', 'SELECT'),
  'anon cannot read clubs'
);

-- The positive case, so this file cannot pass by revoking everything.
select ok(
  has_table_privilege('authenticated', 'public.profiles', 'SELECT'),
  'authenticated can still read profiles'
);

-- ---------------------------------------------------------------------------
-- Table-level catch-all.
--
-- Everything above enumerates specific tables by name, which means a new
-- `create table` in `public` is invisible to this file until someone
-- remembers to come back and add it here. Proven: `create table
-- public.new_thing(id uuid primary key); grant all on public.new_thing to
-- authenticated, anon;` left the suite green before these two assertions
-- existed. Supabase's hosted bootstrap grants ALL — including TRUNCATE,
-- which RLS never filters — to `authenticated` on every new table in
-- `public`, and no table in this schema has an `anon` policy. These two
-- assertions catch a relation that inherits either default, the same way the
-- function catch-all further down catches an unguarded function.
--
-- `relkind in ('r','p','v','m','f')` — ordinary, partitioned and foreign
-- tables, views and materialized views. A prior version restricted this to
-- `relkind = 'r'` on the theory that views only add noise; that was false
-- and the false rationale hid a live hole. `public` has no views today, so
-- the restriction filtered nothing, and `has_table_privilege` already
-- returns false for an index (the only other relkind actually present) — the
-- filter bought nothing. What it cost: `create view public.leaky_v as select
-- * from public.profiles; grant select on public.leaky_v to anon;` left this
-- suite green while `set local role anon; select * from public.leaky_v`
-- returned every row. A postgres-owned view without `security_invoker`
-- bypasses both the grant on the underlying table and its RLS, so the view
-- case is not theoretical noise-avoidance, it is the exact shape of the
-- profiles leak this file exists to catch. Matviews and partitioned tables
-- have the identical blind spot. The relkind is appended to each offending
-- name in the diagnostic so a failure says which kind of relation it found,
-- e.g. `have: leaky_v [v]`.
--
-- The anon probe checks the full privilege list, not just SELECT — the
-- comma-separated form of `has_table_privilege` is OR, not AND. A previous
-- version checked SELECT alone, which the hosted bootstrap's default ALL
-- grant always trips, so it happened to catch every real case seen so far —
-- but `grant insert, update, delete on public.events to anon;` (no SELECT)
-- passed clean, and a hand-written migration that grants a specific verb
-- instead of relying on ALL is exactly the shape that slips through a
-- SELECT-only probe.
-- ---------------------------------------------------------------------------

select is(
  (select coalesce(
     string_agg(
       c.relname || ' [' || c.relkind::text || ']', ', ' order by c.relname),
     '')
   from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind in ('r', 'p', 'v', 'm', 'f')
     and has_table_privilege('authenticated', c.oid, 'TRUNCATE')),
  '',
  'no table in schema public is TRUNCATE-able by authenticated'
);

select is(
  (select coalesce(
     string_agg(
       c.relname || ' [' || c.relkind::text || ']', ', ' order by c.relname),
     '')
   from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind in ('r', 'p', 'v', 'm', 'f')
     and has_table_privilege(
       'anon', c.oid,
       'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')),
  '',
  'no table in schema public is reachable by anon'
);

-- ---------------------------------------------------------------------------
-- Function EXECUTE ACLs.
--
-- This file's blind spot, and the reason a review found `create_club` and
-- `is_club_member` still callable by `anon` after a migration had supposedly
-- closed that: it only ever looked at tables. Functions have the same problem
-- in a nastier form, because there are two independent default grants and
-- neither is visible in the migration that creates the function.
--
--   1. PostgreSQL grants EXECUTE on every new function to the PUBLIC
--      pseudo-role. A `proacl` of NULL means exactly this, and reads as
--      "no grants" to anyone skimming.
--   2. Supabase's hosted bootstrap additionally grants EXECUTE *directly* to
--      anon, authenticated and service_role. `revoke ... from public` does not
--      touch a direct grant, so the obvious fix silently only half-works —
--      which is how 20260822045809 came to exist.
--
-- Every function in this schema is `security definer`, so an EXECUTE grant to
-- anon is a grant to the entire internet. Today each one guards itself with a
-- `caller is null` check; that is one refactor from being the only thing
-- standing between anon and the tenant boundary.
-- ---------------------------------------------------------------------------

select ok(
  not has_function_privilege('anon', 'public.create_club(text, text, text)', 'EXECUTE'),
  'anon cannot execute create_club'
);
select ok(
  not has_function_privilege('anon', 'public.is_club_member(uuid)', 'EXECUTE'),
  'anon cannot execute is_club_member'
);
select ok(
  not has_function_privilege('anon', 'public.accept_club_invite(uuid)', 'EXECUTE'),
  'anon cannot execute accept_club_invite'
);
select ok(
  not has_function_privilege('anon', 'public.club_roster(uuid)', 'EXECUTE'),
  'anon cannot execute club_roster'
);

-- The catch-all, and the assertion that actually earns its keep: it fails for
-- any function added from here on that inherits either default. A future
-- function that genuinely needs anon has to change this line deliberately,
-- which is the whole point. Trigger functions are included — they are never
-- called directly, so nobody needs EXECUTE on them either.
select is(
  (select coalesce(string_agg(p.proname, ', ' order by p.proname), '')
   from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and has_function_privilege('anon', p.oid, 'EXECUTE')),
  '',
  'no function in schema public is executable by anon'
);

-- The positive cases, so the block above cannot pass by revoking everything.
-- is_club_member in particular is called from inside RLS policies on clubs
-- and club_members, which evaluate as the querying role: revoking it from
-- authenticated breaks every club read in the app.
select ok(
  has_function_privilege('authenticated', 'public.is_club_member(uuid)', 'EXECUTE'),
  'authenticated can still execute is_club_member'
);
select ok(
  has_function_privilege('authenticated', 'public.club_roster(uuid)', 'EXECUTE'),
  'authenticated can still execute club_roster'
);
select ok(
  has_function_privilege('authenticated', 'public.create_club(text, text, text)', 'EXECUTE'),
  'authenticated can still execute create_club'
);
select ok(
  has_function_privilege('authenticated', 'public.accept_club_invite(uuid)', 'EXECUTE'),
  'authenticated can still execute accept_club_invite'
);

-- ---------------------------------------------------------------------------
-- Invite mutation ACLs (email-targeted invite redesign, 20260923020000 /
-- 20260923030000).
--
-- create_club_invite, decline_club_invite and fetch_my_pending_invites are
-- new alongside accept_club_invite's text->uuid signature change above, and
-- get the same dedicated positive/negative pair set_payment_status and
-- event_payment_status have below -- the bidirectional allowlist further
-- down already lists all four, but that check only proves the grant is
-- documented somewhere, not that each function specifically is reachable by
-- authenticated and closed to anon.
-- ---------------------------------------------------------------------------

select ok(
  has_function_privilege(
    'authenticated',
    'public.create_club_invite(uuid, text, text, uuid)', 'EXECUTE'),
  'authenticated can still execute create_club_invite'
);
select ok(
  not has_function_privilege(
    'anon', 'public.create_club_invite(uuid, text, text, uuid)', 'EXECUTE'),
  'anon cannot execute create_club_invite'
);
select ok(
  has_function_privilege(
    'authenticated', 'public.decline_club_invite(uuid)', 'EXECUTE'),
  'authenticated can still execute decline_club_invite'
);
select ok(
  not has_function_privilege(
    'anon', 'public.decline_club_invite(uuid)', 'EXECUTE'),
  'anon cannot execute decline_club_invite'
);
select ok(
  has_function_privilege(
    'authenticated', 'public.fetch_my_pending_invites()', 'EXECUTE'),
  'authenticated can still execute fetch_my_pending_invites'
);
select ok(
  not has_function_privilege(
    'anon', 'public.fetch_my_pending_invites()', 'EXECUTE'),
  'anon cannot execute fetch_my_pending_invites'
);

-- ---------------------------------------------------------------------------
-- Event/table mutation ACLs (fix pass 1).
--
-- Only observable against hosted: this suite runs with --linked, and the
-- local stack grants nothing to authenticated by default, which is exactly
-- why local passed even before assert_venue_available's revoke was added.
-- Supabase's hosted bootstrap grants EXECUTE directly to authenticated at
-- function-creation time, and `revoke ... from public` never clears a
-- direct grant, so the negative assertions below are the only thing that
-- actually proves the hardening took.
-- ---------------------------------------------------------------------------

select ok(
  not has_function_privilege(
    'authenticated', 'public.assert_venue_available(uuid, uuid)', 'EXECUTE'),
  'authenticated cannot execute assert_venue_available'
);
select ok(
  not has_function_privilege(
    'authenticated', 'public.assert_club_organizer(uuid)', 'EXECUTE'),
  'authenticated cannot execute assert_club_organizer'
);

-- The positive cases, so the two assertions above cannot pass by revoking
-- everything: the six client-facing event/table mutations must still be
-- reachable.
select ok(
  has_function_privilege(
    'authenticated',
    'public.create_event(uuid, text, uuid, text, date, time, int, int, boolean, int, int, public.game_mode, public.seating_mode, int)',
    'EXECUTE'),
  'authenticated can still execute create_event'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.update_event(uuid, text, uuid, text, date, time, int, boolean, int, int, public.game_mode, public.seating_mode, int, boolean)',
    'EXECUTE'),
  'authenticated can still execute update_event'
);
select ok(
  has_function_privilege(
    'authenticated', 'public.cancel_event(uuid)', 'EXECUTE'),
  'authenticated can still execute cancel_event'
);
select ok(
  has_function_privilege(
    'authenticated', 'public.add_event_table(uuid)', 'EXECUTE'),
  'authenticated can still execute add_event_table'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.update_event_table(uuid, text, public.skill_tier)',
    'EXECUTE'),
  'authenticated can still execute update_event_table'
);
select ok(
  has_function_privilege(
    'authenticated', 'public.remove_event_table(uuid)', 'EXECUTE'),
  'authenticated can still execute remove_event_table'
);

-- ---------------------------------------------------------------------------
-- service_role table grants.
--
-- 20260822045809's comment asserted that "every table grant in this schema
-- already gives service_role full access by design". It did not. After
-- 20260822041836's `revoke all ... from anon, authenticated`, service_role
-- was left holding only what Supabase's default privileges gave it —
-- `Dxtm`, i.e. TRUNCATE, REFERENCES, TRIGGER, MAINTAIN — and no DML at all.
--
-- service_role has BYPASSRLS, which skips policies. Grants are a separate
-- gate and BYPASSRLS does nothing for them, so the first Edge Function the
-- notifications plan writes would have hit `permission denied for table
-- profiles` while every policy looked correct.
-- ---------------------------------------------------------------------------

select ok(
  has_table_privilege('service_role', 'public.profiles', 'SELECT, INSERT, UPDATE, DELETE'),
  'service_role has DML on profiles'
);
select ok(
  has_table_privilege('service_role', 'public.clubs', 'SELECT, INSERT, UPDATE, DELETE'),
  'service_role has DML on clubs'
);
select ok(
  has_table_privilege('service_role', 'public.club_members', 'SELECT, INSERT, UPDATE, DELETE'),
  'service_role has DML on club_members'
);
select ok(
  has_table_privilege('service_role', 'public.club_invites', 'SELECT, INSERT, UPDATE, DELETE'),
  'service_role has DML on club_invites'
);

-- ---------------------------------------------------------------------------
-- Series mutation ACLs (Task 6).
--
-- Same blind spot as the event/table block above, and the same fix: hosted's
-- bootstrap grants EXECUTE directly to `authenticated`, so the trigger
-- function's negative assertion here is the only thing that actually proves
-- it was revoked from `authenticated` and not just from `public, anon`.
-- ---------------------------------------------------------------------------

select ok(
  has_function_privilege(
    'authenticated',
    'public.create_event_series(uuid, text, uuid, text, public.series_frequency, smallint, smallint, time, int, int, date, date, boolean, int, int, public.game_mode, public.seating_mode, int)',
    'EXECUTE'),
  'authenticated can still execute create_event_series'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.update_event_series(uuid, text, uuid, text, time, int, int, date, boolean, boolean, boolean, int, int, public.game_mode, public.seating_mode, int, boolean)',
    'EXECUTE'),
  'authenticated can still execute update_event_series'
);
select ok(
  has_function_privilege(
    'authenticated', 'public.end_event_series(uuid, boolean)', 'EXECUTE'),
  'authenticated can still execute end_event_series'
);
select ok(
  not has_function_privilege(
    'authenticated', 'public.reflow_events_for_timezone()', 'EXECUTE'),
  'authenticated cannot execute reflow_events_for_timezone'
);

-- Task 14 puts a "Reset to the series" button on the event screen, so this
-- one is called by a signed-in host directly, not by a trigger.
select ok(
  has_function_privilege(
    'authenticated', 'public.reset_event_to_series(uuid)', 'EXECUTE'),
  'authenticated can still execute reset_event_to_series'
);

-- ---------------------------------------------------------------------------
-- Scheduling ACLs (Task 7).
--
-- The four tables plan 3 adds. Same reasoning as the four above: ALL is the
-- Supabase bootstrap default and includes TRUNCATE, which RLS does not
-- filter.
-- ---------------------------------------------------------------------------

select ok(
  not has_table_privilege('authenticated', 'public.venues', 'TRUNCATE'),
  'authenticated cannot TRUNCATE venues'
);
select ok(
  not has_table_privilege('authenticated', 'public.event_series', 'TRUNCATE'),
  'authenticated cannot TRUNCATE event_series'
);
select ok(
  not has_table_privilege('authenticated', 'public.events', 'TRUNCATE'),
  'authenticated cannot TRUNCATE events'
);
select ok(
  not has_table_privilege('authenticated', 'public.event_tables', 'TRUNCATE'),
  'authenticated cannot TRUNCATE event_tables'
);

-- ---------------------------------------------------------------------------
-- Booking ACLs (this plan's Task 7). The four tables Tasks 1-6 added. Same
-- reasoning as every TRUNCATE block above: ALL is the Supabase bootstrap
-- default and includes TRUNCATE, which RLS does not filter.
-- ---------------------------------------------------------------------------

select ok(
  not has_table_privilege('authenticated', 'public.booking_groups', 'TRUNCATE'),
  'authenticated cannot TRUNCATE booking_groups'
);
select ok(
  not has_table_privilege('authenticated', 'public.bookings', 'TRUNCATE'),
  'authenticated cannot TRUNCATE bookings'
);
select ok(
  not has_table_privilege('authenticated', 'public.promotion_offers', 'TRUNCATE'),
  'authenticated cannot TRUNCATE promotion_offers'
);
select ok(
  not has_table_privilege('authenticated', 'public.notification_outbox', 'TRUNCATE'),
  'authenticated cannot TRUNCATE notification_outbox'
);

select ok(
  not has_table_privilege('authenticated', 'public.check_ins', 'TRUNCATE'),
  'authenticated cannot TRUNCATE check_ins'
);

-- ---------------------------------------------------------------------------
-- Attendance mutation ACLs (Task 4).
--
-- record_attendance and clear_attendance are the check_ins table's only
-- writers, and both must be reachable by authenticated and closed to anon.
-- assert_attendance_writable and attendance_window_open are the internal
-- ladder both share; they are granted to nobody, the same treatment
-- 20260825061000 gave the rest of plan 4's internal helpers, so they get
-- named negative assertions here rather than a place in the allowlist below.
-- ---------------------------------------------------------------------------

select ok(
  has_function_privilege(
    'authenticated',
    'public.record_attendance(uuid, uuid, public.attendance_state, timestamptz)',
    'EXECUTE'),
  'authenticated can still execute record_attendance'
);
select ok(
  has_function_privilege(
    'authenticated', 'public.clear_attendance(uuid, uuid)', 'EXECUTE'),
  'authenticated can still execute clear_attendance'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.record_attendance(uuid, uuid, public.attendance_state, timestamptz)',
    'EXECUTE'),
  'anon cannot execute record_attendance'
);
select ok(
  not has_function_privilege(
    'anon', 'public.clear_attendance(uuid, uuid)', 'EXECUTE'),
  'anon cannot execute clear_attendance'
);
select ok(
  not has_function_privilege(
    'authenticated', 'public.assert_attendance_writable(uuid)', 'EXECUTE'),
  'authenticated cannot execute assert_attendance_writable'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.attendance_window_open(timestamptz, timestamptz, boolean)',
    'EXECUTE'),
  'authenticated cannot execute attendance_window_open'
);

-- ---------------------------------------------------------------------------
-- Payment mutation ACLs (Task 6).
--
-- set_payment_status and event_payment_status are the event_payments
-- table's only writer and only reader, and both must be reachable by
-- authenticated and closed to anon. TRUNCATE is not subject to row-level
-- security, so it gets a named negative here even though the table already
-- carries an organizer-only select policy.
-- ---------------------------------------------------------------------------

select ok(
  not has_table_privilege(
    'authenticated', 'public.event_payments', 'TRUNCATE'),
  'authenticated cannot TRUNCATE event_payments'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.set_payment_status(uuid, uuid, boolean)', 'EXECUTE'),
  'authenticated can execute set_payment_status'
);
select ok(
  has_function_privilege(
    'authenticated', 'public.event_payment_status(uuid)', 'EXECUTE'),
  'authenticated can execute event_payment_status'
);
select ok(
  not has_function_privilege(
    'anon', 'public.set_payment_status(uuid, uuid, boolean)', 'EXECUTE'),
  'anon cannot execute set_payment_status'
);
select ok(
  not has_function_privilege(
    'anon', 'public.event_payment_status(uuid)', 'EXECUTE'),
  'anon cannot execute event_payment_status'
);

-- The outbox is plan 6's queue and nobody else's. RLS is on with no policy,
-- so even a mistaken grant would return nothing — but a grant that exists
-- is a grant somebody will eventually write a policy for.
select ok(
  not has_table_privilege('authenticated', 'public.notification_outbox',
    'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'),
  'authenticated holds no privilege of any kind on notification_outbox'
);

select ok(
  has_function_privilege('authenticated',
    'public.commit_booking(uuid, uuid[], uuid, boolean)', 'EXECUTE'),
  'authenticated can still execute commit_booking'
);

select ok(
  has_function_privilege('authenticated', 'public.event_seating(uuid)',
    'EXECUTE'),
  'authenticated can still execute event_seating'
);

-- The door list (Task 7). Same shape as record_attendance/clear_attendance
-- above: a positive assertion so the catch-all below cannot pass by
-- revoking everything, and a named anon assertion even though the dynamic
-- anon catch-all already covers it — this one is `security definer` over
-- profiles.display_name, so an anon EXECUTE grant here is worth calling out
-- by name rather than leaving it to a single combined scan.
select ok(
  has_function_privilege('authenticated', 'public.event_attendance(uuid)',
    'EXECUTE'),
  'authenticated can still execute event_attendance'
);
select ok(
  not has_function_privilege('anon', 'public.event_attendance(uuid)',
    'EXECUTE'),
  'anon cannot execute event_attendance'
);

-- sweep_promotion_offers and announce_need_a_fourth are the two functions
-- 20260825060000 schedules to run as `postgres`. Neither takes a caller
-- argument nor checks membership, so authenticated must not reach either —
-- and unlike the eleven client-facing functions above, their migrations
-- (20260825010000, 20260825050000) only revoke from `public, anon`, the
-- same gap that let reflow_events_for_timezone, assert_club_organizer and
-- event_series_detach_occurrences stay reachable on hosted after a `revoke
-- ... from public` that looked complete locally. 20260825060000 closes it
-- explicitly for these two with `revoke ... from authenticated`.
select ok(
  not has_function_privilege(
    'authenticated', 'public.sweep_promotion_offers()', 'EXECUTE'),
  'authenticated cannot execute sweep_promotion_offers'
);
select ok(
  not has_function_privilege(
    'authenticated', 'public.announce_need_a_fourth()', 'EXECUTE'),
  'authenticated cannot execute announce_need_a_fourth'
);

-- close_started_invites (20260924103000) runs as postgres from the
-- close-started-invites cron job and sweeps every event in the system.
select ok(
  not has_function_privilege(
    'authenticated', 'public.close_started_invites()', 'EXECUTE'),
  'authenticated cannot execute close_started_invites'
);

-- Clients read these tables and never write them. Every mutation is a
-- security definer function that checks the caller's role against the row's
-- own club.
select ok(
  not has_table_privilege('authenticated', 'public.venues', 'INSERT'),
  'authenticated cannot insert venues'
);
select ok(
  not has_table_privilege('authenticated', 'public.events', 'INSERT'),
  'authenticated cannot insert events'
);
select ok(
  not has_table_privilege('authenticated', 'public.events', 'UPDATE'),
  'authenticated cannot update events'
);
select ok(
  not has_table_privilege('authenticated', 'public.events', 'DELETE'),
  'authenticated cannot delete events'
);
select ok(
  not has_table_privilege('authenticated', 'public.event_tables', 'INSERT'),
  'authenticated cannot insert event_tables'
);
select ok(
  not has_table_privilege('authenticated', 'public.event_series', 'INSERT'),
  'authenticated cannot insert event_series'
);

-- service_role needs DML, because Edge Functions and scheduled jobs run as
-- it and BYPASSRLS skips policies, not grants.
select ok(
  has_table_privilege('service_role', 'public.events', 'INSERT'),
  'service_role can insert events'
);
select ok(
  has_table_privilege('service_role', 'public.venues', 'SELECT'),
  'service_role can select venues'
);

-- Function ACLs. A null proacl is EXECUTE to PUBLIC, so "nobody granted it"
-- and "everybody has it" look identical until you assert.
select ok(
  not has_function_privilege('anon',
    'public.create_event(uuid, text, uuid, text, date, time, int, int, boolean, int, int, public.game_mode, public.seating_mode, int)',
    'EXECUTE'),
  'anon cannot execute create_event'
);
select ok(
  not has_function_privilege('anon',
    'public.create_venue(text, text, text, text, text, uuid, boolean)',
    'EXECUTE'),
  'anon cannot execute create_venue'
);
select ok(
  not has_function_privilege('anon', 'public.search_venues(uuid, text)',
    'EXECUTE'),
  'anon cannot execute search_venues'
);
select ok(
  not has_function_privilege('authenticated',
    'public.assert_club_organizer(uuid)', 'EXECUTE'),
  'authenticated cannot execute assert_club_organizer'
);

-- The sweep function takes no club argument and checks no membership,
-- because it is maintenance across every series in the system. That is
-- exactly why authenticated must not reach it.
select ok(
  not has_function_privilege('authenticated',
    'public.materialize_event_series(int)', 'EXECUTE'),
  'authenticated cannot execute materialize_event_series'
);
select ok(
  not has_function_privilege('authenticated',
    'public.materialize_one_series(uuid, int)', 'EXECUTE'),
  'authenticated cannot execute materialize_one_series'
);

-- ---------------------------------------------------------------------------
-- Notifications & broadcasts ACLs (Task 15).
--
-- The three tables this plan added (broadcasts, push_tokens, app_config) and
-- the five internal functions (claim_notification_batch,
-- mark_notifications_sent, mark_notifications_failed, queue_event_reminders,
-- broadcast_recipients) are already covered WITHOUT being named here:
--
--   - TRUNCATE-by-authenticated on all three tables, and full-privilege
--     reachability by anon, are both caught by the schema-wide dynamic scans
--     above (the `pg_class` / `has_table_privilege` queries) — they iterate
--     every relation in `public`, not a hardcoded list, so a new `create
--     table` is covered the moment it exists.
--   - EXECUTE-by-authenticated on the five internal functions is caught by
--     Direction 2 of the bidirectional function allowlist below: none of the
--     five appear in the expected array, so if hosted's bootstrap grant ever
--     reached one of them, that scan would name it as unexpected.
--   - send_broadcast and broadcast_recipient_count's positive EXECUTE case
--     is already covered by Direction 1 of that same allowlist, which Task 3
--     added them to.
--
-- What is NOT covered by any dynamic scan: a specific VERB other than
-- TRUNCATE on a specific table, and SELECT-by-authenticated specifically
-- (only SELECT-by-anon is scanned dynamically, via the full-privilege-list
-- check). Both gaps below are real, so they get named assertions.

-- Broadcasts are written only through send_broadcast, which checks the
-- caller is an organizer. An insert privilege here would let any member
-- mail the whole club, bypassing that check entirely.
select ok(
  not has_table_privilege('authenticated', 'public.broadcasts', 'INSERT'),
  'authenticated cannot INSERT broadcasts'
);

-- app_config holds the drain secret. Nothing but the postgres role that
-- runs the cron job has any business reading it. The dynamic anon scan
-- above already proves anon cannot reach it; authenticated needs its own
-- assertion because that scan only ever checks TRUNCATE for authenticated.
select ok(
  not has_table_privilege('authenticated', 'public.app_config', 'SELECT'),
  'authenticated cannot read app_config'
);

/*
 * The catch-all above this block enumerates functions reachable by `anon`.
 * This is the mirror for `authenticated`, because the hosted project
 * bootstraps every new function with EXECUTE granted DIRECTLY to anon,
 * authenticated and service_role — and `revoke ... from public` does not
 * clear a direct grant (see 20260822045809). An anon-only catch-all
 * therefore cannot see an unintended authenticated grant, which is how
 * series_occurrence_dates shipped reachable on hosted while local looked
 * clean.
 *
 * Asserts equality, not "nothing extra beyond this list" — split into two
 * directional assertions rather than one combined array comparison. A
 * `not in (...)` check only ever proves half of "equality": it stays green
 * if a name is silently revoked, which is exactly the shape of bug it
 * should also catch — revoking `is_club_organizer` breaks
 * `events_select_member` for every organizer, a live outage a subset check
 * would wave through. List every function `authenticated` is SUPPOSED to
 * reach; the reachable set must equal this list exactly, in both
 * directions. `reset_event_to_series` belongs in it — Task 6 already grants
 * it and asserts the positive case above.
 *
 * The single-array-comparison form that used to do this bidirectionally
 * printed two ~900-character arrays of 19 quoted signatures each, differing
 * by one element buried in the middle — technically correct, but nobody
 * reading `not ok` could find the offender by eye. Splitting into "every
 * EXPECTED function is still reachable" and "no UNEXPECTED function is
 * reachable" means each failure names only the one signature that changed.
 *
 * Compares by regprocedure, not `p.proname`: a same-named overload (e.g. a
 * future `create_event()` alongside `create_event(uuid, ...)`) has a
 * different signature and so is not silently absorbed into the allowed set
 * the way a name-only comparison would absorb it.
 *
 * The expected list is resolved with `to_regprocedure(...)`, not a bare
 * `::regprocedure` cast. The cast raises a hard error — and aborts the
 * whole transaction, losing every assertion after it — the moment any one
 * signature in the list stops resolving, which is exactly what a rename
 * does: `alter function public.search_venues(uuid,text) rename to
 * search_venues_v2` turned this file's only drift-reporting assertion into
 * the thing that kills the run instead. `to_regprocedure` returns NULL for
 * a signature that no longer exists rather than erroring, so a rename
 * reports cleanly in both directions: the old name shows up as
 * unexpectedly-missing, the new one shows up as unexpectedly-present.
 */

-- Direction 1: nothing on the allowlist has quietly lost EXECUTE.
select is(
  (select coalesce(
     string_agg(expected.label, ', ' order by expected.label), '')
   from (
     select f as label, to_regprocedure(f) as sig
     from unnest(array[
       'public.is_club_member(uuid)',
       'public.is_club_organizer(uuid)',
       'public.event_has_my_active_booking(uuid)',
       'public.event_has_my_placed_seat(uuid)',
       'public.create_club(text, text, text)',
       'public.join_club_by_code(text)',
       'public.set_club_code(uuid, text)',
       'public.set_club_cover(uuid, text)',
       'public.set_club_cover_color(uuid, text)',
       'public.set_club_advanced(uuid, boolean)',
       'public.reset_club_link(uuid)',
       'public.set_club_link_enabled(uuid, boolean)',
       'public.set_hosts_rotate(uuid, boolean)',
       'public.join_host_rotation(uuid, text, text, text)',
       'public.update_my_home_place(uuid, text, text, text)',
       'public.leave_host_rotation(uuid)',
       'public.remove_from_host_rotation(uuid, uuid)',
       'public.move_in_host_rotation(uuid, uuid, int)',
       'public.answer_host_turn(uuid, boolean)',
       'public.assign_host_ask(uuid, uuid)',
       'public.host_ask_target(uuid)',
       'public.claim_standing_seat(uuid)',
       'public.release_standing_seat(uuid, uuid)',
       'public.standing_seat_limit(uuid)',
       'public.apply_table_plan(uuid, jsonb)',
       'public.offer_event_dates(uuid, jsonb)',
       'public.vote_event_dates(uuid, boolean, uuid[])',
       'public.event_date_poll(uuid)',
       'public.choose_event_date(uuid, uuid)',
       'public.create_mahj_night(text, date, time, int, text, text, int, text, boolean, text, text, int, public.mahj_money, text, text)',
       'public.set_mahj_night_details(uuid, text, boolean, int, public.mahj_money, text)',
         'public.set_rsvp_table(uuid, int)',
         'public.my_mahj_nights()',
         'public.convert_night_to_group(uuid, text, text)',
         'public.set_club_area(uuid, text)',
         'public.set_club_link_requires_approval(uuid, boolean)',
         'public.join_group_by_link(text)',
         'public.pending_join_requests(uuid)',
         'public.answer_join_request(uuid, uuid, boolean)',
         'public.warm_up_for_event(uuid)',
         'public.set_club_puzzle_enabled(uuid, boolean)',
         'public.set_club_recaps_enabled(uuid, boolean)',
         'public.game_recap(uuid)',
         'public.season_recap_latest(uuid)',
         'public.set_club_theme(uuid, text)',
         'public.my_event_rsvp_is_beginner(uuid)',
       'public.claim_my_rsvps()',
       'public.create_club_invite(uuid, text, text, uuid)',
       'public.accept_club_invite(uuid)',
       'public.decline_club_invite(uuid)',
       'public.fetch_my_pending_invites()',
       'public.club_roster(uuid)',
       'public.club_leaderboard(uuid)',
       'public.set_default_game_mode(uuid, public.game_mode)',
       'public.record_round(uuid, uuid, int)',
       'public.delete_round(uuid)',
       'public.create_venue(text, text, text, text, text, uuid, boolean)',
       'public.update_venue(uuid, text, text, text, text, text)',
       'public.archive_venue(uuid)',
       'public.search_venues(uuid, text)',
       'public.create_event(uuid, text, uuid, text, date, time, int, int, boolean, int, int, public.game_mode, public.seating_mode, int)',
       'public.update_event(uuid, text, uuid, text, date, time, int, boolean, int, int, public.game_mode, public.seating_mode, int, boolean)',
       'public.cancel_event(uuid)',
       'public.add_event_table(uuid)',
       'public.update_event_table(uuid, text, public.skill_tier)',
       'public.remove_event_table(uuid)',
       'public.create_event_series(uuid, text, uuid, text, public.series_frequency, smallint, smallint, time, int, int, date, date, boolean, int, int, public.game_mode, public.seating_mode, int)',
       'public.update_event_series(uuid, text, uuid, text, time, int, int, date, boolean, boolean, boolean, int, int, public.game_mode, public.seating_mode, int, boolean)',
       'public.end_event_series(uuid, boolean)',
       'public.reset_event_to_series(uuid)',
       'public.is_booking_group_member(uuid)',
       'public.accept_promotion_offer(uuid)',
       'public.decline_promotion_offer(uuid)',
       'public.propose_booking(uuid, uuid[], uuid, boolean)',
       'public.commit_booking(uuid, uuid[], uuid, boolean)',
       'public.booking_result(uuid)',
       'public.cancel_booking(uuid)',
       'public.decline_booking(uuid)',
       'public.accept_booking_invite(uuid)',
       'public.withdraw_booking_invite(uuid)',
       'public.cancel_booking_group(uuid)',
       'public.place_booking(uuid, uuid)',
       'public.call_for_a_fourth(uuid)',
       'public.event_seating(uuid)',
       'public.event_accepted_count(uuid)',
       'public.my_upcoming_bookings()',
       'public.my_games(timestamptz, timestamptz)',
       'public.my_clubs_next_game()',
       'public.club_games(uuid, timestamptz, timestamptz)',
       'public.mark_event_seen(uuid)',
       'public.broadcast_recipient_count(uuid, uuid)',
       'public.send_broadcast(uuid, uuid, text, text)',
       'public.record_attendance(uuid, uuid, public.attendance_state, timestamptz)',
       'public.clear_attendance(uuid, uuid)',
       'public.event_attendance(uuid)',
       'public.add_friend(uuid)',
       'public.remove_friend(uuid)',
       'public.fetch_friends()',
       'public.fetch_addable_people()',
       'public.can_read_thread(uuid)',
       'public.can_post_thread(uuid)',
       'public.open_thread_for_club(uuid)',
       'public.open_thread_for_event(uuid)',
       'public.create_group_thread(text, uuid[])',
       'public.add_to_group_thread(uuid, uuid[])',
       'public.leave_group_thread(uuid)',
       'public.post_message(uuid, text, boolean, uuid, uuid, jsonb)',
       'public.mark_thread_read(uuid)',
       'public.fetch_my_threads()',
       'public.my_unread_counts()',
       'public.fetch_thread_messages(uuid)',
       'public.thread_roster(uuid)',
       'public.fetch_club_posts(uuid, integer, timestamp with time zone)',
       'public.fetch_club_feed(uuid, integer, timestamp with time zone, uuid, text)',
       'public.toggle_post_heart(uuid)',
       'public.fetch_post_messages(uuid)',
       'public.mark_post_read(uuid)',
       'public.fetch_my_notifications()',
       'public.mark_notifications_read()',
       'public.my_notification_unread_count()',
       'public.set_payment_status(uuid, uuid, boolean)',
       'public.event_payment_status(uuid)',
       'public.my_calendar_feed_token()',
       'public.reset_calendar_feed_token()',
       'public.add_club_media(uuid, text, text, text, text, int, int, int)',
       'public.remove_club_media(uuid)',
       'public.fetch_club_media(uuid, text, timestamptz, int)',
       'public.is_blocked_by_me(uuid)',
       'public.report_content(text, uuid, text, text)',
       'public.block_user(uuid)',
       'public.unblock_user(uuid)',
       'public.fetch_my_blocks()',
       'public.fetch_reports(text)',
       'public.resolve_report(uuid, text)'
     ]) as f
   ) expected
   where not exists (
     select 1
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and has_function_privilege('authenticated', p.oid, 'EXECUTE')
       and p.oid::regprocedure = expected.sig
   )),
  '',
  'every EXPECTED function is still reachable by authenticated'
);

-- Direction 2: nothing beyond the allowlist has picked up EXECUTE.
select is(
  (select coalesce(
     string_agg(
       p.oid::regprocedure::text, ', ' order by p.oid::regprocedure::text),
     '')
   from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and has_function_privilege('authenticated', p.oid, 'EXECUTE')
     and not exists (
       select 1
       from unnest(array[
         'public.is_club_member(uuid)',
         'public.is_club_organizer(uuid)',
         'public.event_has_my_active_booking(uuid)',
         'public.event_has_my_placed_seat(uuid)',
         'public.create_club(text, text, text)',
         'public.join_club_by_code(text)',
         'public.set_club_code(uuid, text)',
         'public.set_club_cover(uuid, text)',
         'public.set_club_cover_color(uuid, text)',
         'public.set_club_advanced(uuid, boolean)',
         'public.reset_club_link(uuid)',
         'public.set_club_link_enabled(uuid, boolean)',
         'public.set_hosts_rotate(uuid, boolean)',
         'public.join_host_rotation(uuid, text, text, text)',
         'public.update_my_home_place(uuid, text, text, text)',
         'public.leave_host_rotation(uuid)',
         'public.remove_from_host_rotation(uuid, uuid)',
         'public.move_in_host_rotation(uuid, uuid, int)',
         'public.answer_host_turn(uuid, boolean)',
         'public.assign_host_ask(uuid, uuid)',
         'public.host_ask_target(uuid)',
         'public.claim_standing_seat(uuid)',
         'public.release_standing_seat(uuid, uuid)',
         'public.standing_seat_limit(uuid)',
         'public.apply_table_plan(uuid, jsonb)',
         'public.offer_event_dates(uuid, jsonb)',
         'public.vote_event_dates(uuid, boolean, uuid[])',
         'public.event_date_poll(uuid)',
         'public.choose_event_date(uuid, uuid)',
         'public.create_mahj_night(text, date, time, int, text, text, int, text, boolean, text, text, int, public.mahj_money, text, text)',
         'public.set_mahj_night_details(uuid, text, boolean, int, public.mahj_money, text)',
         'public.set_rsvp_table(uuid, int)',
         'public.my_mahj_nights()',
         'public.convert_night_to_group(uuid, text, text)',
         'public.set_club_area(uuid, text)',
         'public.set_club_link_requires_approval(uuid, boolean)',
         'public.join_group_by_link(text)',
         'public.pending_join_requests(uuid)',
         'public.answer_join_request(uuid, uuid, boolean)',
         'public.warm_up_for_event(uuid)',
         'public.set_club_puzzle_enabled(uuid, boolean)',
         'public.set_club_recaps_enabled(uuid, boolean)',
         'public.game_recap(uuid)',
         'public.season_recap_latest(uuid)',
         'public.set_club_theme(uuid, text)',
         'public.my_event_rsvp_is_beginner(uuid)',
         'public.claim_my_rsvps()',
         'public.create_club_invite(uuid, text, text, uuid)',
         'public.accept_club_invite(uuid)',
         'public.decline_club_invite(uuid)',
         'public.fetch_my_pending_invites()',
         'public.club_roster(uuid)',
         'public.club_leaderboard(uuid)',
         'public.set_default_game_mode(uuid, public.game_mode)',
         'public.record_round(uuid, uuid, int)',
         'public.delete_round(uuid)',
         'public.create_venue(text, text, text, text, text, uuid, boolean)',
         'public.update_venue(uuid, text, text, text, text, text)',
         'public.archive_venue(uuid)',
         'public.search_venues(uuid, text)',
         'public.create_event(uuid, text, uuid, text, date, time, int, int, boolean, int, int, public.game_mode, public.seating_mode, int)',
         'public.update_event(uuid, text, uuid, text, date, time, int, boolean, int, int, public.game_mode, public.seating_mode, int, boolean)',
         'public.cancel_event(uuid)',
         'public.add_event_table(uuid)',
         'public.update_event_table(uuid, text, public.skill_tier)',
         'public.remove_event_table(uuid)',
         'public.create_event_series(uuid, text, uuid, text, public.series_frequency, smallint, smallint, time, int, int, date, date, boolean, int, int, public.game_mode, public.seating_mode, int)',
         'public.update_event_series(uuid, text, uuid, text, time, int, int, date, boolean, boolean, boolean, int, int, public.game_mode, public.seating_mode, int, boolean)',
         'public.end_event_series(uuid, boolean)',
         'public.reset_event_to_series(uuid)',
         'public.is_booking_group_member(uuid)',
         'public.accept_promotion_offer(uuid)',
         'public.decline_promotion_offer(uuid)',
         'public.propose_booking(uuid, uuid[], uuid, boolean)',
         'public.commit_booking(uuid, uuid[], uuid, boolean)',
         'public.booking_result(uuid)',
         'public.cancel_booking(uuid)',
         'public.decline_booking(uuid)',
         'public.accept_booking_invite(uuid)',
         'public.withdraw_booking_invite(uuid)',
         'public.cancel_booking_group(uuid)',
         'public.place_booking(uuid, uuid)',
         'public.call_for_a_fourth(uuid)',
         'public.event_seating(uuid)',
         'public.event_accepted_count(uuid)',
         'public.my_upcoming_bookings()',
         'public.my_games(timestamptz, timestamptz)',
         'public.my_clubs_next_game()',
         'public.club_games(uuid, timestamptz, timestamptz)',
         'public.mark_event_seen(uuid)',
         'public.broadcast_recipient_count(uuid, uuid)',
         'public.send_broadcast(uuid, uuid, text, text)',
         'public.record_attendance(uuid, uuid, public.attendance_state, timestamptz)',
         'public.clear_attendance(uuid, uuid)',
         'public.event_attendance(uuid)',
         'public.add_friend(uuid)',
         'public.remove_friend(uuid)',
         'public.fetch_friends()',
         'public.fetch_addable_people()',
         'public.can_read_thread(uuid)',
         'public.can_post_thread(uuid)',
         'public.open_thread_for_club(uuid)',
         'public.open_thread_for_event(uuid)',
         'public.create_group_thread(text, uuid[])',
         'public.add_to_group_thread(uuid, uuid[])',
         'public.leave_group_thread(uuid)',
         'public.post_message(uuid, text, boolean, uuid, uuid, jsonb)',
         'public.mark_thread_read(uuid)',
         'public.fetch_my_threads()',
         'public.my_unread_counts()',
         'public.fetch_thread_messages(uuid)',
         'public.thread_roster(uuid)',
         'public.fetch_club_posts(uuid, integer, timestamp with time zone)',
         'public.fetch_club_feed(uuid, integer, timestamp with time zone, uuid, text)',
         'public.toggle_post_heart(uuid)',
         'public.fetch_post_messages(uuid)',
         'public.mark_post_read(uuid)',
         'public.fetch_my_notifications()',
         'public.mark_notifications_read()',
         'public.my_notification_unread_count()',
         'public.set_payment_status(uuid, uuid, boolean)',
         'public.event_payment_status(uuid)',
         'public.my_calendar_feed_token()',
         'public.reset_calendar_feed_token()',
         'public.add_club_media(uuid, text, text, text, text, int, int, int)',
         'public.remove_club_media(uuid)',
         'public.fetch_club_media(uuid, text, timestamptz, int)',
         'public.is_blocked_by_me(uuid)',
         'public.report_content(text, uuid, text, text)',
         'public.block_user(uuid)',
         'public.unblock_user(uuid)',
         'public.fetch_my_blocks()',
         'public.fetch_reports(text)',
         'public.resolve_report(uuid, text)'
       ]) as f
       where to_regprocedure(f) = p.oid::regprocedure
     )),
  '',
  'no UNEXPECTED function is reachable by authenticated'
);

-- ---------------------------------------------------------------------
-- Friends (20260828000000, 20260828010000).
-- ---------------------------------------------------------------------

select ok(
  not has_table_privilege('authenticated', 'public.friendships', 'TRUNCATE'),
  'authenticated cannot TRUNCATE friendships'
);

-- Edges are written only by add_friend/remove_friend. Direct DML here would
-- let a client write an edge for somebody else's profile_id, which the
-- select policy would then hide from the person it was written about.
select ok(
  not has_table_privilege('authenticated', 'public.friendships', 'INSERT'),
  'authenticated cannot INSERT a friendship directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.friendships', 'DELETE'),
  'authenticated cannot DELETE a friendship directly'
);
select ok(
  has_table_privilege('authenticated', 'public.friendships', 'SELECT'),
  'authenticated can SELECT friendships, scoped by the own-rows policy'
);

-- can_reach is internal. This assertion is the one that catches Supabase's
-- hosted bootstrap grant, which `revoke … from public` does not clear and
-- which the local stack never creates.
select ok(
  not has_function_privilege(
    'authenticated', 'public.can_reach(uuid, uuid)', 'EXECUTE'),
  'can_reach is revoked from authenticated'
);

select ok(
  has_function_privilege('authenticated', 'public.add_friend(uuid)', 'EXECUTE'),
  'authenticated can execute add_friend'
);
select ok(
  has_function_privilege('authenticated', 'public.fetch_friends()', 'EXECUTE'),
  'authenticated can execute fetch_friends'
);
select ok(
  not has_function_privilege('anon', 'public.add_friend(uuid)', 'EXECUTE'),
  'anon cannot execute add_friend'
);

-- ---------------------------------------------------------------------
-- Messages (20260829000000, 20260829010000).
-- ---------------------------------------------------------------------

-- TRUNCATE is not subject to RLS, so a bare `revoke all ... grant select`
-- (20260829000000) leaves every one of these four tables open to it unless
-- revoked explicitly. Same reasoning as every TRUNCATE block above.
select ok(
  not has_table_privilege('authenticated', 'public.message_threads', 'TRUNCATE'),
  'authenticated cannot TRUNCATE message_threads'
);
select ok(
  not has_table_privilege('authenticated', 'public.thread_members', 'TRUNCATE'),
  'authenticated cannot TRUNCATE thread_members'
);
select ok(
  not has_table_privilege('authenticated', 'public.messages', 'TRUNCATE'),
  'authenticated cannot TRUNCATE messages'
);
select ok(
  not has_table_privilege('authenticated', 'public.thread_reads', 'TRUNCATE'),
  'authenticated cannot TRUNCATE thread_reads'
);
select ok(
  not has_table_privilege('authenticated', 'public.post_reads', 'TRUNCATE'),
  'authenticated cannot TRUNCATE post_reads'
);
select ok(
  not has_table_privilege('authenticated', 'public.post_reads', 'UPDATE'),
  'authenticated cannot UPDATE post_reads directly'
);

-- No messaging table takes direct DML. A client that could INSERT into
-- messages could forge an author_id, and the select policy would then show
-- it to the thread as somebody else's words. thread_reads is written only
-- through mark_thread_read, so a direct UPDATE would let a member move their
-- own read marker without the can_read_thread check that RPC applies.
select ok(
  not has_table_privilege('authenticated', 'public.messages', 'INSERT'),
  'authenticated cannot INSERT a message directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.thread_members', 'INSERT'),
  'authenticated cannot add themselves to a thread directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.message_threads', 'INSERT'),
  'authenticated cannot create a thread directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.thread_reads', 'UPDATE'),
  'authenticated cannot move their own read marker directly'
);

-- can_read_thread is invoked directly inside the USING clause of the
-- select policies on message_threads/thread_members/messages, and that
-- invocation runs under the querying role's own EXECUTE privilege, not
-- the table owner's — SECURITY DEFINER only changes whose privileges
-- apply inside the function body, not who may call it. It needs the same
-- grant is_booking_group_member has above, or every plain `select` an
-- authenticated client issues against those tables fails outright.
select ok(
  has_function_privilege(
    'authenticated', 'public.can_read_thread(uuid)', 'EXECUTE'),
  'authenticated can execute can_read_thread'
);
select ok(
  not has_function_privilege(
    'anon', 'public.can_read_thread(uuid)', 'EXECUTE'),
  'anon cannot execute can_read_thread'
);

-- can_post_thread is referenced by the message_images_insert RLS policy
-- (20260905030000), so it is granted to authenticated. is_club_organizer_of
-- is not referenced by any policy — every write goes through an RPC — so it
-- stays fully internal.
select ok(
  has_function_privilege(
    'authenticated', 'public.can_post_thread(uuid)', 'EXECUTE'),
  'authenticated can execute can_post_thread'
);
select ok(
  not has_function_privilege(
    'anon', 'public.can_post_thread(uuid)', 'EXECUTE'),
  'anon cannot execute can_post_thread'
);
select ok(
  not has_function_privilege(
    'authenticated', 'public.is_club_organizer_of(uuid, uuid)', 'EXECUTE'),
  'is_club_organizer_of is revoked from authenticated'
);

-- backfill_broadcasts_into_threads (20260829060000) is a one-shot data
-- migration: the migration calls it once at creation time, and the
-- thread_lists fixture calls it again as the table owner to exercise it.
-- Neither caller is a client session, so it stays fully internal, the same
-- as is_club_organizer_of above (NOT the same as can_post_thread just
-- above it, which IS granted to authenticated -- see its own comment).
select ok(
  not has_function_privilege(
    'authenticated', 'public.backfill_broadcasts_into_threads()', 'EXECUTE'),
  'backfill_broadcasts_into_threads is revoked from authenticated'
);

-- The client's actual API. Already proven reachable via Direction 1 of the
-- bidirectional allowlist above, but named here too — the same treatment
-- commit_booking and event_seating get — because these are the two RPCs the
-- compose and inbox screens call directly.
select ok(
  has_function_privilege(
    'authenticated', 'public.post_message(uuid, text, boolean, uuid, uuid, jsonb)', 'EXECUTE'),
  'authenticated can execute post_message'
);
select ok(
  has_function_privilege(
    'authenticated', 'public.fetch_my_threads()', 'EXECUTE'),
  'authenticated can execute fetch_my_threads'
);

-- The two RPCs (20260829080000) that close the profiles-RLS gap Task 10
-- found: a plain PostgREST embed of profiles(display_name) resolves to
-- NULL for anyone but the caller, so fetchThreadMessages and fetchThread's
-- roster now go through these instead. Already proven reachable via
-- Direction 1 of the bidirectional allowlist above; named here too, same
-- treatment as post_message and fetch_my_threads, because these are the
-- two RPCs the thread screen calls directly.
select ok(
  has_function_privilege(
    'authenticated', 'public.fetch_thread_messages(uuid)', 'EXECUTE'),
  'authenticated can execute fetch_thread_messages'
);
select ok(
  has_function_privilege(
    'authenticated', 'public.thread_roster(uuid)', 'EXECUTE'),
  'authenticated can execute thread_roster'
);


-- ---------------------------------------------------------------------------
-- Table rounds (2026-09-02 spec). table_rounds is select-only for
-- authenticated; the two write functions are asserted in the mutations
-- migration's own task.
-- ---------------------------------------------------------------------------

select ok(
  not has_table_privilege('authenticated', 'public.table_rounds', 'TRUNCATE'),
  'authenticated cannot TRUNCATE table_rounds'
);

-- record_round and delete_round are table_rounds' only writers.
-- assert_round_writable is the internal ladder rung both would otherwise
-- duplicate for record_round's own tenancy/state check; it is granted to
-- nobody and gets a named negative assertion here, the same treatment
-- assert_attendance_writable already got.

select ok(
  has_function_privilege(
    'authenticated', 'public.record_round(uuid, uuid, int)', 'EXECUTE'),
  'authenticated can execute record_round'
);
select ok(
  has_function_privilege(
    'authenticated', 'public.delete_round(uuid)', 'EXECUTE'),
  'authenticated can execute delete_round'
);
select ok(
  not has_function_privilege(
    'anon', 'public.record_round(uuid, uuid, int)', 'EXECUTE'),
  'anon cannot execute record_round'
);
select ok(
  not has_function_privilege(
    'anon', 'public.delete_round(uuid)', 'EXECUTE'),
  'anon cannot execute delete_round'
);
select ok(
  not has_function_privilege(
    'authenticated', 'public.assert_round_writable(uuid)', 'EXECUTE'),
  'authenticated cannot execute assert_round_writable directly'
);

-- ---------------------------------------------------------------------------
-- profiles column-level UPDATE grant (20260903160000).
--
-- profiles_update_own (20260801221252) only checks WHO can update a row --
-- its own owner -- not WHICH columns. The table-wide `grant update` that
-- shipped alongside it therefore let any member PATCH their own is_admin to
-- true and defeat every RLS policy gated on it (greetings_admin_write,
-- 20260903090000). 20260903160000 revoked that table-wide grant and
-- re-granted UPDATE on an explicit column list that excludes is_admin.
--
-- has_table_privilege cannot see this narrowing: Postgres reports a
-- column-restricted grant as a plain table-level UPDATE privilege, so
-- `has_table_privilege('authenticated', 'public.profiles', 'UPDATE')` stays
-- true either way -- whether is_admin is in the column list or not.
-- has_column_privilege is the granularity that actually distinguishes them,
-- and is the only thing that would catch a future migration re-broadening
-- the grant back to the whole table.
-- ---------------------------------------------------------------------------

select ok(
  not has_column_privilege('authenticated', 'public.profiles', 'is_admin', 'UPDATE'),
  'authenticated cannot UPDATE profiles.is_admin'
);
select ok(
  has_column_privilege('authenticated', 'public.profiles', 'display_name', 'UPDATE'),
  'authenticated can still UPDATE profiles.display_name'
);

-- ---------------------------------------------------------------------------
-- delete_account_data (20261122100000) is the only service-role-only
-- function: the delete-account edge function resolves the target from the
-- caller's JWT, so no client may name an account to delete. Direction 2 of
-- the allowlist above already catches an authenticated grant; named here
-- too, alongside the positive service_role case nothing else asserts.
-- ---------------------------------------------------------------------------

select ok(
  not has_function_privilege(
    'authenticated', 'public.delete_account_data(uuid)', 'EXECUTE'),
  'authenticated cannot execute delete_account_data'
);
select ok(
  not has_function_privilege(
    'anon', 'public.delete_account_data(uuid)', 'EXECUTE'),
  'anon cannot execute delete_account_data'
);
select ok(
  has_function_privilege(
    'service_role', 'public.delete_account_data(uuid)', 'EXECUTE'),
  'service_role can execute delete_account_data'
);

-- ---------------------------------------------------------------------------
-- The guest date-poll functions (20261206100000) are service-role only: the
-- mahj-night function calls them for guests, nobody else.
-- ---------------------------------------------------------------------------

select ok(
  not has_function_privilege(
    'anon', 'public.event_date_poll_public(text, text, uuid)', 'EXECUTE'),
  'anon cannot execute event_date_poll_public'
);
select ok(
  not has_function_privilege(
    'authenticated', 'public.event_date_poll_public(text, text, uuid)', 'EXECUTE'),
  'authenticated cannot execute event_date_poll_public'
);
select ok(
  has_function_privilege(
    'service_role', 'public.event_date_poll_public(text, text, uuid)', 'EXECUTE'),
  'service_role can execute event_date_poll_public'
);
select ok(
  not has_function_privilege(
    'anon', 'public.vote_event_dates_public(text, boolean, uuid[], text, text, uuid, text)', 'EXECUTE'),
  'anon cannot execute vote_event_dates_public'
);
select ok(
  not has_function_privilege(
    'authenticated', 'public.vote_event_dates_public(text, boolean, uuid[], text, text, uuid, text)', 'EXECUTE'),
  'authenticated cannot execute vote_event_dates_public'
);
select ok(
  has_function_privilege(
    'service_role', 'public.vote_event_dates_public(text, boolean, uuid[], text, text, uuid, text)', 'EXECUTE'),
  'service_role can execute vote_event_dates_public'
);


-- ---------------------------------------------------------------------------
-- The season recap image functions (20261208110000) are service-role only:
-- the night-recap edge function calls them, nobody else.
-- ---------------------------------------------------------------------------

select ok(
  not has_function_privilege(
    'anon', 'public.issue_season_recap_key(uuid, uuid)', 'EXECUTE'),
  'anon cannot execute issue_season_recap_key'
);
select ok(
  not has_function_privilege(
    'authenticated', 'public.issue_season_recap_key(uuid, uuid)', 'EXECUTE'),
  'authenticated cannot execute issue_season_recap_key'
);
select ok(
  has_function_privilege(
    'service_role', 'public.issue_season_recap_key(uuid, uuid)', 'EXECUTE'),
  'service_role can execute issue_season_recap_key'
);
select ok(
  not has_function_privilege(
    'anon', 'public.season_recap_image(uuid, uuid, text)', 'EXECUTE'),
  'anon cannot execute season_recap_image'
);
select ok(
  not has_function_privilege(
    'authenticated', 'public.season_recap_image(uuid, uuid, text)', 'EXECUTE'),
  'authenticated cannot execute season_recap_image'
);
select ok(
  has_function_privilege(
    'service_role', 'public.season_recap_image(uuid, uuid, text)', 'EXECUTE'),
  'service_role can execute season_recap_image'
);

select * from finish();
rollback;
