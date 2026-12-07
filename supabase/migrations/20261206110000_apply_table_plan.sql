/*
 * Mix tables: apply a whole seating plan at once.
 *
 * place_booking moves one booking at a time and refuses a full table, so
 * two full tables could never swap a player each. This takes the whole
 * plan -- [{"booking": uuid, "from": uuid, "to": uuid}, ...] -- checks it
 * against the seating as it stands under a lock on the event, and moves
 * everyone in one statement.
 *
 * The plan must name exactly the game's confirmed bookings that sit at a
 * table (unplaced "any table" bookings are not part of it and are left
 * alone), each with `from` equal to where it is now; otherwise somebody
 * changed the seating after the plan was made and the host starts again
 * ('seating_changed', 40001). A held invite fills its table seat exactly
 * as in table_free_seats, so it counts against capacity here too.
 *
 * Group games only: a Mahj Night has no tables, and open seating has none
 * to mix.
 */
create or replace function public.apply_table_plan(target_event uuid, moves jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ev       record;
  uuid_re  constant text :=
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  item     jsonb;
  key      text;
begin
  -- Lock the event first, so the plan is checked against seating that
  -- cannot move underneath it.
  select id, club_id, event_type, seating_mode, status, ends_at into ev
    from public.events where id = target_event for update;
  if ev.id is null then
    raise exception 'no such game' using errcode = '42501';
  end if;

  perform public.assert_club_organizer(ev.club_id);

  if ev.event_type = 'mahj_night' then
    raise exception 'not a group game' using errcode = '42501';
  end if;
  if ev.status = 'cancelled' then
    raise exception 'this game was cancelled' using errcode = '23514';
  end if;
  if ev.ends_at <= now() then
    raise exception 'this game has already ended' using errcode = '23514';
  end if;
  if ev.seating_mode <> 'assigned_tables' then
    raise exception 'this game has no tables' using errcode = '23514';
  end if;

  -- Shape: an array of objects, each with three uuid strings, no booking
  -- twice. Checked in full before anything is read against the seating.
  if moves is null or jsonb_typeof(moves) <> 'array' then
    raise exception 'invalid plan' using errcode = '22023';
  end if;
  for item in select value from jsonb_array_elements(moves) loop
    if jsonb_typeof(item) <> 'object' then
      raise exception 'invalid plan' using errcode = '22023';
    end if;
    foreach key in array array['booking', 'from', 'to'] loop
      if jsonb_typeof(item -> key) is distinct from 'string'
         or (item ->> key) !~ uuid_re then
        raise exception 'invalid plan' using errcode = '22023';
      end if;
    end loop;
  end loop;
  if (select count(distinct (value ->> 'booking')::uuid)
        from jsonb_array_elements(moves))
     <> jsonb_array_length(moves) then
    raise exception 'invalid plan' using errcode = '22023';
  end if;

  -- The plan covers exactly the seated confirmed bookings, from where
  -- they are now.
  if exists (
    select 1
      from jsonb_to_recordset(moves)
             as p(booking uuid, "from" uuid, "to" uuid)
      full join (
        select id, event_table_id from public.bookings
         where event_id = target_event and status = 'confirmed'
           and event_table_id is not null
      ) b on b.id = p.booking
     where b.id is null or p.booking is null
        or p."from" is distinct from b.event_table_id
  ) then
    raise exception 'seating_changed' using errcode = '40001';
  end if;

  if exists (
    select 1
      from jsonb_to_recordset(moves) as p(booking uuid, "from" uuid, "to" uuid)
     where not exists (select 1 from public.event_tables t
                        where t.id = p."to" and t.event_id = target_event)
  ) then
    raise exception 'no such table' using errcode = '42501';
  end if;

  -- Final headcount per table: the plan's players plus held invites.
  if exists (
    select 1
      from public.event_tables t
     where t.event_id = target_event
       and (select count(*) from jsonb_to_recordset(moves)
              as p(booking uuid, "from" uuid, "to" uuid) where p."to" = t.id)
         + (select count(*) from public.bookings b
             where b.event_table_id = t.id and b.status = 'invited'
               and b.invite_holds_seat)
         > t.capacity
  ) then
    raise exception 'table full' using errcode = '23514';
  end if;

  update public.bookings b
     set event_table_id = p."to"
    from jsonb_to_recordset(moves) as p(booking uuid, "from" uuid, "to" uuid)
   where b.id = p.booking
     and b.event_table_id is distinct from p."to";

  perform public.promote_waitlist(target_event);
end;
$$;

revoke execute on function public.apply_table_plan(uuid, jsonb) from public, anon;
grant execute on function public.apply_table_plan(uuid, jsonb) to authenticated;
