/*
 * Pivot batch 4b-1: rotating host.
 *
 * A group can switch on "Hosts rotate". Members who are happy to host add
 * themselves to an ordered rotation with a saved place (a normal `venues` row,
 * visibility 'club', so the address is only ever visible to the group). The
 * "ask the next host" engine (a later migration) walks this list.
 *
 * Tables / columns
 * - clubs.hosts_rotate: the switch. Written only by set_hosts_rotate.
 * - host_rotation: one row per member in the rotation, `position` 1..n
 *   contiguous. Members of the group can read it; nobody can write it
 *   directly. Every change goes through the definer functions below, which
 *   keep the positions gapless. The (club_id, position) unique constraint is
 *   deferrable initially deferred so a reorder can shuffle rows within one
 *   transaction.
 * - events.host_asked_id / host_id / host_passed_ids: who is currently being
 *   asked to host a game, who accepted, and who passed. Written only by the
 *   rotation engine (see the guard below).
 *
 * The host-turn write guard (for the next task)
 * events_guard_host_turn() rejects a change to host_asked_id, host_id or
 * host_passed_ids unless the transaction-local setting
 *     mahjhero.host_turn_write = 'on'
 * is set. Definer functions that legitimately write those columns must run
 *     perform set_config('mahjhero.host_turn_write', 'on', true);
 * first (the `true` makes it local to the transaction, so it can never leak
 * to a later statement or request). Inserts are not guarded, nor are updates
 * that leave all three columns unchanged. postgres, supabase_admin and
 * service_role are exempt, as for the clubs guard.
 *
 * Leaving the group
 * A member leaves by having their club_members row deleted, or by the row's
 * status moving off 'active' (removed / pending). Either removes their
 * rotation row and closes the gap.
 *
 * Leaving the rotation archives the home
 * However a rotation row goes -- leave_host_rotation, an organizer's
 * remove_from_host_rotation, leaving the group, or the profiles FK cascade
 * when an account is deleted -- the AFTER DELETE trigger
 * host_rotation_archive_home sets archived_at on its saved place, as
 * archive_venue does. Archived venues drop out of the group's Venues list
 * and the game form's typeahead, so nobody can keep scheduling at a former
 * member's address; games already set there keep their venue_id. A trigger
 * rather than a step in host_rotation_remove, so the cascade path is covered
 * too.
 */

alter table public.clubs
  add column hosts_rotate boolean not null default false;

create table public.host_rotation (
  club_id    uuid not null references public.clubs(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  position   int not null check (position >= 1),
  venue_id   uuid not null references public.venues(id),
  added_at   timestamptz not null default now(),
  primary key (club_id, profile_id),
  constraint host_rotation_position_key
    unique (club_id, position) deferrable initially deferred
);

alter table public.host_rotation enable row level security;

create policy host_rotation_select_member on public.host_rotation
  for select using (public.is_club_member(club_id));

-- Read-only for signed-in members (RLS narrows it to their groups); written
-- only by the definer functions below.
revoke all on public.host_rotation from anon, authenticated;
grant select on public.host_rotation to authenticated;

alter table public.events
  add column host_asked_id uuid references public.profiles(id),
  add column host_id uuid references public.profiles(id),
  add column host_passed_ids uuid[] not null default '{}';

create function public.events_guard_host_turn()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('postgres', 'supabase_admin', 'service_role') then
    return new;
  end if;

  if (new.host_asked_id is distinct from old.host_asked_id
      or new.host_id is distinct from old.host_id
      or new.host_passed_ids is distinct from old.host_passed_ids)
     and coalesce(current_setting('mahjhero.host_turn_write', true), '') <> 'on' then
    raise exception 'event host turn cannot be changed directly' using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger events_guard_host_turn
  before update on public.events
  for each row execute function public.events_guard_host_turn();

revoke execute on function public.events_guard_host_turn() from public, anon, authenticated;

/* The switch. Host or co-host. */
create function public.set_hosts_rotate(target_club uuid, enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_club_organizer(target_club);

  update public.clubs set hosts_rotate = coalesce(enabled, false)
   where id = target_club;
end;
$$;

revoke execute on function public.set_hosts_rotate(uuid, boolean) from public, anon;
grant execute on function public.set_hosts_rotate(uuid, boolean) to authenticated;

/* Validates and normalises a place; shared by join and update. */
create function public.host_place_clean(place_name text, address_line text, locality text)
returns text[]
language plpgsql
immutable
set search_path = public
as $$
declare
  n text := trim(coalesce(place_name, ''));
  a text := trim(coalesce(address_line, ''));
  l text := trim(coalesce(locality, ''));
begin
  if length(n) < 1 or length(n) > 80 then
    raise exception 'place name must be 1 to 80 characters' using errcode = '22023';
  end if;
  if length(a) > 200 then
    raise exception 'address must be at most 200 characters' using errcode = '22023';
  end if;
  if length(l) > 80 then
    raise exception 'town must be at most 80 characters' using errcode = '22023';
  end if;
  return array[n, a, l];
end;
$$;

revoke execute on function public.host_place_clean(text, text, text) from public, anon, authenticated;

/* A member adds themself to the end of the rotation with their place. */
create function public.join_host_rotation(
  target_club uuid, place_name text, address_line text, locality text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  clean  text[];
  venue  uuid;
  next_position int;
begin
  if caller is null or not public.is_club_member(target_club) then
    raise exception 'not a member of this club' using errcode = '42501';
  end if;

  clean := public.host_place_clean(place_name, address_line, locality);

  -- Serialise rotation changes within a group so positions stay contiguous.
  perform 1 from public.clubs where id = target_club for update;

  if exists (
    select 1 from public.host_rotation
     where club_id = target_club and profile_id = caller
  ) then
    raise exception 'already in the rotation' using errcode = '23505';
  end if;

  insert into public.venues (name, address_line, locality, visibility, added_by_club_id, created_by)
  values (clean[1], nullif(clean[2], ''), nullif(clean[3], ''), 'club', target_club, caller)
  returning id into venue;

  select coalesce(max(position), 0) + 1 into next_position
    from public.host_rotation where club_id = target_club;

  insert into public.host_rotation (club_id, profile_id, position, venue_id)
  values (target_club, caller, next_position, venue);

  return venue;
end;
$$;

revoke execute on function public.join_host_rotation(uuid, text, text, text) from public, anon;
grant execute on function public.join_host_rotation(uuid, text, text, text) to authenticated;

/* Changes the caller's saved place in place; their rotation spot is kept. */
create function public.update_my_home_place(
  target_club uuid, place_name text, address_line text, locality text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  clean  text[];
  venue  uuid;
begin
  if caller is null or not public.is_club_member(target_club) then
    raise exception 'not a member of this club' using errcode = '42501';
  end if;

  clean := public.host_place_clean(place_name, address_line, locality);

  select venue_id into venue from public.host_rotation
   where club_id = target_club and profile_id = caller;
  if venue is null then
    raise exception 'not in the rotation' using errcode = 'P0002';
  end if;

  update public.venues
     set name = clean[1],
         address_line = nullif(clean[2], ''),
         locality = nullif(clean[3], '')
   where id = venue;
end;
$$;

revoke execute on function public.update_my_home_place(uuid, text, text, text) from public, anon;
grant execute on function public.update_my_home_place(uuid, text, text, text) to authenticated;

/* Removes one row and closes the gap. Caller must already hold the club lock. */
create function public.host_rotation_remove(target_club uuid, target_profile uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  gone int;
begin
  delete from public.host_rotation
   where club_id = target_club and profile_id = target_profile
  returning position into gone;

  if gone is not null then
    update public.host_rotation set position = position - 1
     where club_id = target_club and position > gone;
  end if;
end;
$$;

revoke execute on function public.host_rotation_remove(uuid, uuid) from public, anon, authenticated;

create function public.leave_host_rotation(target_club uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  perform 1 from public.clubs where id = target_club for update;
  perform public.host_rotation_remove(target_club, caller);
end;
$$;

revoke execute on function public.leave_host_rotation(uuid) from public, anon;
grant execute on function public.leave_host_rotation(uuid) to authenticated;

create function public.remove_from_host_rotation(target_club uuid, target_profile uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_club_organizer(target_club);

  perform 1 from public.clubs where id = target_club for update;
  perform public.host_rotation_remove(target_club, target_profile);
end;
$$;

revoke execute on function public.remove_from_host_rotation(uuid, uuid) from public, anon;
grant execute on function public.remove_from_host_rotation(uuid, uuid) to authenticated;

/* Moves one member to new_position; the others shift to stay 1..n. */
create function public.move_in_host_rotation(
  target_club uuid, target_profile uuid, new_position int)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  old_position int;
  total int;
begin
  perform public.assert_club_organizer(target_club);

  perform 1 from public.clubs where id = target_club for update;

  select position into old_position from public.host_rotation
   where club_id = target_club and profile_id = target_profile;
  if old_position is null then
    raise exception 'not in the rotation' using errcode = 'P0002';
  end if;

  select count(*) into total from public.host_rotation where club_id = target_club;
  if new_position is null or new_position < 1 or new_position > total then
    raise exception 'position out of range' using errcode = '22023';
  end if;

  if new_position = old_position then
    return;
  end if;

  -- The unique constraint is deferred, so the interim duplicates are fine.
  if new_position > old_position then
    update public.host_rotation set position = position - 1
     where club_id = target_club
       and position > old_position and position <= new_position;
  else
    update public.host_rotation set position = position + 1
     where club_id = target_club
       and position >= new_position and position < old_position;
  end if;

  update public.host_rotation set position = new_position
   where club_id = target_club and profile_id = target_profile;
end;
$$;

revoke execute on function public.move_in_host_rotation(uuid, uuid, int) from public, anon;
grant execute on function public.move_in_host_rotation(uuid, uuid, int) to authenticated;

/*
 * Leaving the group (membership deleted, or no longer active) drops the
 * rotation row. AFTER trigger, definer so it can write the locked table.
 */
create function public.club_members_drop_rotation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' or new.status <> 'active' then
    perform public.host_rotation_remove(old.club_id, old.profile_id);
  end if;
  return null;
end;
$$;

create trigger club_members_drop_rotation_delete
  after delete on public.club_members
  for each row execute function public.club_members_drop_rotation();

create trigger club_members_drop_rotation_update
  after update of status on public.club_members
  for each row when (new.status is distinct from old.status)
  execute function public.club_members_drop_rotation();

revoke execute on function public.club_members_drop_rotation() from public, anon, authenticated;

/* Whatever removed the rotation row, its home stops being a live venue. */
create function public.host_rotation_archive_home()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.venues set archived_at = now()
   where id = old.venue_id and archived_at is null;
  return null;
end;
$$;

create trigger host_rotation_archive_home
  after delete on public.host_rotation
  for each row execute function public.host_rotation_archive_home();

revoke execute on function public.host_rotation_archive_home() from public, anon, authenticated;
