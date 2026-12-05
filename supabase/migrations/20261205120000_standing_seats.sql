/*
 * Pivot batch 4b-1: standing seats on repeating games (docs/superpowers/
 * specs/2026-12-05-batch-4b-group-rhythm-design.md, §2).
 *
 * A member claims a standing seat on a series once and is booked into every
 * future game of it -- the ones that exist now, and each one the series
 * creates later. Giving it up cancels only the bookings it made. Everything
 * runs through the normal booking machinery (plan_seating, booking_groups,
 * bookings, promote_waitlist, cancel_booking), so seat counts and the
 * waitlist behave exactly as for a member booking by hand.
 *
 * Tables / columns
 * - standing_seats (series_id, profile_id, claimed_at): one row per holder.
 *   Readable by members of the series' group; written only by the definer
 *   functions and triggers below.
 * - bookings.source: 'manual' (default, every booking until now) or
 *   'standing' (made by book_standing_seat). Release finds its bookings by
 *   it, and the game screen can show it.
 *
 * Limit: standing_seat_limit(series) is as many places as one of its games
 * has: table_count * 4 for assigned tables, capacity for open seating (null
 * = no limit). Invite-only series take no standing seats ('invite_only'):
 * members cannot book themselves into those, and a standing seat would go
 * around the host's invites.
 *
 * book_standing_seat(game, holder) -- internal. commit_booking's
 * single-player path without auth.uid(): lock the game, plan one seat, a
 * booking group of one created and booked by the holder, waitlisted when
 * there is no seat (then promote_waitlist, as commit_booking does), stamped
 * with clock_timestamp() so holders waitlisted together keep claim order. It
 * quietly skips a game that is not published, has started, is invite-only,
 * where the holder already has a live booking (confirmed, waitlisted or
 * invited -- the same set assert_players_bookable refuses), or whose holder
 * is no longer an active member of the group.
 *
 * New games: an AFTER INSERT trigger on events books the series' holders in
 * claimed_at order. It is a constraint trigger, DEFERRABLE INITIALLY
 * DEFERRED, because materialize_one_series inserts the event row first and
 * its event_tables only afterwards: a plain row trigger would run before the
 * game has any tables, see zero seats on an assigned-tables game, and put
 * every holder on the waitlist. Deferred, it runs at the end of the same
 * transaction (or at SET CONSTRAINTS ... IMMEDIATE), once the tables exist
 * and before the game is visible to anyone else. Because it runs at commit,
 * outside materialize_event_series's per-series exception blocks, each
 * holder's booking is wrapped in its own exception block: a failure is a
 * WARNING and skips that holder for that game, never aborting the commit
 * (and with it the whole nightly materialization). It is independent of the
 * host-ask insert trigger (20261205110000): that one writes only
 * events.host_asked_id and the outbox; this one writes only bookings.
 *
 * Leaving: ending a series (ended_at set) deletes its standing seats; so
 * does leaving the group (club_members row deleted, or status no longer
 * 'active'), the same way 20261205100000 drops a rotation row. Bookings
 * already made are left alone in both cases, as for any other booking.
 */

create table public.standing_seats (
  series_id  uuid not null references public.event_series(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  claimed_at timestamptz not null default now(),
  primary key (series_id, profile_id)
);

create index standing_seats_profile_id_idx on public.standing_seats (profile_id);

alter table public.standing_seats enable row level security;

create policy standing_seats_select_member on public.standing_seats
  for select using (
    exists (select 1 from public.event_series es
             where es.id = series_id and public.is_club_member(es.club_id)));

-- Read-only for signed-in members (RLS narrows it to their groups); written
-- only by the definer functions below.
revoke all on public.standing_seats from anon, authenticated;
grant select on public.standing_seats to authenticated;

alter table public.bookings
  add column source text not null default 'manual'
    check (source in ('manual', 'standing'));

-- ---------------------------------------------------------------------------
-- standing_seat_limit. Invoker: a caller outside the group reads no series
-- row through RLS and gets null.
-- ---------------------------------------------------------------------------
create function public.standing_seat_limit(target_series uuid)
returns int
language sql
stable
set search_path = public
as $$
  select case when es.seating_mode = 'open_seating' then es.capacity
              else es.table_count * 4 end
    from public.event_series es
   where es.id = target_series;
$$;

revoke execute on function public.standing_seat_limit(uuid) from public, anon;
grant execute on function public.standing_seat_limit(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- book_standing_seat: internal.
-- ---------------------------------------------------------------------------
create function public.book_standing_seat(target_event uuid, holder uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ev        record;
  seating   jsonb;
  seated    boolean;
  new_group uuid;
begin
  -- The same lock commit_booking takes: holders and members racing for the
  -- last seat serialize here.
  select id, club_id, status, starts_at, game_mode into ev
    from public.events where id = target_event for update;

  if ev.id is null
     or ev.status <> 'published'
     or ev.starts_at <= now()
     or ev.game_mode = 'invite_only' then
    return;
  end if;

  if not exists (
    select 1 from public.club_members
     where club_id = ev.club_id and profile_id = holder and status = 'active')
  then
    return;
  end if;

  if exists (
    select 1 from public.bookings
     where event_id = target_event and profile_id = holder
       and status in ('confirmed', 'waitlisted', 'invited'))
  then
    return;
  end if;

  seating := public.plan_seating(target_event, array[holder], null, true);
  seated := seating->>'outcome' = 'seated';

  insert into public.booking_groups
    (event_id, club_id, created_by, preferred_table_id, allow_split,
     status, waitlisted_at)
  values (
    target_event, ev.club_id, holder, null, true,
    case when seated then 'confirmed'::public.booking_group_status
         else 'waitlisted'::public.booking_group_status end,
    -- clock_timestamp(), not now(): the deferred trigger books every holder
    -- of a new game in one transaction, where now() is the same for all of
    -- them and the waitlist (ordered by waitlisted_at first) would fall back
    -- to random ids. Each holder's own time keeps them in claim order.
    case when seated then null else clock_timestamp() end)
  returning id into new_group;

  if seated then
    insert into public.bookings
      (group_id, event_id, club_id, event_table_id, profile_id, booked_by,
       source)
    values (new_group, target_event, ev.club_id,
            (seating->'placements'->0->>'event_table_id')::uuid,
            holder, holder, 'standing');
  else
    insert into public.bookings
      (group_id, event_id, club_id, profile_id, booked_by, status, source)
    values (new_group, target_event, ev.club_id, holder, holder,
            'waitlisted', 'standing');

    perform public.promote_waitlist(target_event);
  end if;
end;
$$;

revoke execute on function public.book_standing_seat(uuid, uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- claim_standing_seat
-- ---------------------------------------------------------------------------
create function public.claim_standing_seat(target_series uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller     uuid := auth.uid();
  s          record;
  seat_limit int;
  occ        record;
  st         public.booking_status;
  booked     int := 0;
  waitlisted int := 0;
begin
  if caller is null then
    raise exception 'not a member of this club' using errcode = '42501';
  end if;

  -- Locked: two members racing for the last standing seat serialize here.
  select id, club_id, ended_at, game_mode into s
    from public.event_series where id = target_series for update;

  if s.id is null or not public.is_club_member(s.club_id) then
    raise exception 'not a member of this club' using errcode = '42501';
  end if;
  if s.ended_at is not null then
    raise exception 'this series has ended' using errcode = '23514';
  end if;
  if s.game_mode = 'invite_only' then
    raise exception 'invite_only' using errcode = '23514';
  end if;

  if exists (select 1 from public.standing_seats
              where series_id = target_series and profile_id = caller) then
    return jsonb_build_object('booked', 0, 'waitlisted', 0);
  end if;

  seat_limit := public.standing_seat_limit(target_series);
  if seat_limit is not null
     and (select count(*) from public.standing_seats
           where series_id = target_series) >= seat_limit then
    raise exception 'standing seats full' using errcode = '23514';
  end if;

  insert into public.standing_seats (series_id, profile_id)
  values (target_series, caller);

  for occ in
    select id from public.events
     where series_id = target_series
       and status = 'published'
       and starts_at > now()
     order by starts_at, id
  loop
    perform public.book_standing_seat(occ.id, caller);

    st := null;
    select status into st from public.bookings
     where event_id = occ.id and profile_id = caller and source = 'standing'
       and status in ('confirmed', 'waitlisted');

    if st = 'confirmed' then
      booked := booked + 1;
    elsif st = 'waitlisted' then
      waitlisted := waitlisted + 1;
    end if;
  end loop;

  return jsonb_build_object('booked', booked, 'waitlisted', waitlisted);
end;
$$;

revoke execute on function public.claim_standing_seat(uuid) from public, anon;
grant execute on function public.claim_standing_seat(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- release_standing_seat. target_profile null = the caller; anyone else's
-- needs the group's host or a co-organizer. Each cancellation goes through
-- cancel_booking, so the waitlist moves up (and someone released by the host
-- hears about it) exactly as for any other cancelled booking. The loop runs
-- even when there is no row, so the host can tidy up after someone who has
-- already left the group.
-- ---------------------------------------------------------------------------
create function public.release_standing_seat(
  target_series  uuid,
  target_profile uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller    uuid := auth.uid();
  who       uuid;
  club      uuid;
  bk        record;
  cancelled int := 0;
begin
  if caller is null then
    raise exception 'not a member of this club' using errcode = '42501';
  end if;

  select club_id into club from public.event_series
   where id = target_series for update;

  if club is null or not public.is_club_member(club) then
    raise exception 'not a member of this club' using errcode = '42501';
  end if;

  who := coalesce(target_profile, caller);
  if who <> caller then
    perform public.assert_club_organizer(club);
  end if;

  delete from public.standing_seats
   where series_id = target_series and profile_id = who;

  for bk in
    select b.id from public.bookings b
      join public.events e on e.id = b.event_id
     where e.series_id = target_series
       and e.starts_at > now()
       and b.profile_id = who
       and b.source = 'standing'
       and b.status in ('confirmed', 'waitlisted')
     order by e.starts_at, b.id
  loop
    perform public.cancel_booking(bk.id);
    cancelled := cancelled + 1;
  end loop;

  return jsonb_build_object('cancelled', cancelled);
end;
$$;

revoke execute on function public.release_standing_seat(uuid, uuid) from public, anon;
grant execute on function public.release_standing_seat(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- New games: book the holders (see the header for why this is deferred).
-- ---------------------------------------------------------------------------
create function public.events_book_standing_seats()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  h record;
begin
  for h in
    select profile_id from public.standing_seats
     where series_id = new.series_id
     order by claimed_at, profile_id
  loop
    -- This runs at commit, outside materialize_event_series's per-series
    -- exception blocks: an error here would abort the whole nightly
    -- materialization. One holder's failure skips that holder only; they
    -- keep their standing seat and can still book this game by hand.
    begin
      perform public.book_standing_seat(new.id, h.profile_id);
    exception when others then
      raise warning 'standing seat booking skipped for % on game %: %',
        h.profile_id, new.id, sqlerrm
        using detail = sqlstate;
    end;
  end loop;
  return null;
end;
$$;

revoke execute on function public.events_book_standing_seats()
  from public, anon, authenticated;

create constraint trigger events_book_standing_seats
  after insert on public.events
  deferrable initially deferred
  for each row when (new.series_id is not null)
  execute function public.events_book_standing_seats();

-- ---------------------------------------------------------------------------
-- Ending a series clears its standing seats.
-- ---------------------------------------------------------------------------
create function public.event_series_drop_standing_seats()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.standing_seats where series_id = new.id;
  return null;
end;
$$;

revoke execute on function public.event_series_drop_standing_seats()
  from public, anon, authenticated;

create trigger event_series_drop_standing_seats
  after update of ended_at on public.event_series
  for each row when (new.ended_at is not null and old.ended_at is null)
  execute function public.event_series_drop_standing_seats();

-- ---------------------------------------------------------------------------
-- Leaving the group drops the member's standing seats on its series.
-- ---------------------------------------------------------------------------
create function public.club_members_drop_standing_seats()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' or new.status <> 'active' then
    delete from public.standing_seats ss
     using public.event_series es
     where es.id = ss.series_id
       and es.club_id = old.club_id
       and ss.profile_id = old.profile_id;
  end if;
  return null;
end;
$$;

revoke execute on function public.club_members_drop_standing_seats()
  from public, anon, authenticated;

create trigger club_members_drop_standing_seats_delete
  after delete on public.club_members
  for each row execute function public.club_members_drop_standing_seats();

create trigger club_members_drop_standing_seats_update
  after update of status on public.club_members
  for each row when (new.status is distinct from old.status)
  execute function public.club_members_drop_standing_seats();
