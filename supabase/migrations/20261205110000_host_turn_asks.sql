/*
 * Pivot batch 4b-1: asking the next host (docs/superpowers/specs/
 * 2026-12-05-batch-4b-group-rhythm-design.md, §1 "Asking" / "Answering").
 *
 * One ask at a time
 * Only a group's soonest upcoming game that has no host yet (published,
 * starts_at > now(), host_id null; host_ask_target(club), also read by the
 * game screen) carries an ask. Series materialization creates several games
 * at once, so asking on every insert would send one person several alerts;
 * instead refresh_host_ask(club) recomputes the ask whenever that game, or
 * the rotation behind it, may have changed:
 *   - events: AFTER INSERT; AFTER UPDATE OF status, starts_at, host_id,
 *     host_passed_ids (a game is created, cancelled, moved, accepted, passed);
 *     AFTER DELETE (shortening a series deletes its later games outright,
 *     update_event_series in 20261021100000)
 *   - host_rotation: AFTER INSERT / UPDATE / DELETE (join, reorder, leave,
 *     and leaving the group, through club_members_drop_rotation)
 *   - clubs: AFTER UPDATE OF hosts_rotate (switched on or off)
 *   - time: a game that starts while still asked never fires a trigger, so
 *     the 'refresh-host-asks' cron job (every 15 minutes) calls
 *     refresh_due_host_asks(), which clears asks on started games in every
 *     rotating group and refreshes it, moving the ask to the next game.
 *
 * refresh_host_ask(target_club)
 *   1. Hosts rotate off, or nobody in the rotation: clear host_asked_id on
 *      the group's future games; done.
 *   2. g := host_ask_target(club), the soonest unhosted game (above). Clear
 *      host_asked_id on every other future game of the group.
 *   3. If g's current ask is still valid -- that person is still in the
 *      rotation and not in g.host_passed_ids -- keep it. This is what makes a
 *      hand-picked ask (assign_host_ask) stick through later refreshes.
 *   4. Otherwise: last := host_id of the group's game with the latest
 *      starts_at among games with a host (past or future), ignoring
 *      cancelled games -- a host whose game is cancelled keeps their turn.
 *      Walk the rotation in position order from the member after last
 *      (wrapping; the first member if there is no such game or last has
 *      left the rotation), skipping anyone in g.host_passed_ids. First hit
 *      is asked; nobody left means no ask.
 *   5. A new non-null ask queues a 'host_turn' alert, deduped on
 *      'host_turn:<game>:<person>', so the same person is never alerted twice
 *      for the same game however often the ask is recomputed.
 *
 * Positions: the walk ranks the rotation with row_number() over (order by
 * position), so it only relies on the order of positions, never on them
 * being exactly 1..n. A gap is harmless: host_rotation_remove deletes and
 * then closes the gap in a second statement, and a row removed by the
 * profiles FK cascade (account deletion) may never have its gap closed at
 * all. Do not reintroduce a 1..n assumption -- it would stall such a group
 * for good. The one state refresh skips is duplicate positions: only
 * move_in_host_rotation's middle statement (the unique constraint is
 * deferred) produces them, and its final statement restores a strict order
 * and refreshes again.
 *
 * Recursion: refresh writes only events.host_asked_id, which is in no
 * trigger's column list, so it never re-fires itself. A transaction-scoped
 * advisory lock per group serialises concurrent refreshes so two writers
 * cannot ask two different people.
 *
 * The write guard (events_guard_host_turn, 20261205100000): every write to
 * the host-turn columns here sets mahjhero.host_turn_write = 'on' first and
 * puts the previous value back straight after. "Transaction-local" lasts the
 * whole transaction, so leaving it on would quietly switch the guard off for
 * anything later in the same transaction.
 *
 * answer_host_turn(target_event, accept) -- only the asked person.
 *   Accept: host_id := caller, host_asked_id := null, venue_id := the
 *   caller's saved place, details_changed_at := now(), and on a series
 *   occurrence 'venue_id' joins overrides so later series edits leave the
 *   place alone -- the same details bookkeeping as update_event
 *   (20261018100000_event_updated_tag.sql), including the editor's own
 *   event_views row so the caller doesn't get the "Updated" tag for it.
 *   Pass: caller joins host_passed_ids; the refresh asks the next person.
 *
 * assign_host_ask(target_event, target_profile) -- host or co-organizer.
 *   Hand-picks who is asked on the group's current unhosted game (the only
 *   game that can carry an ask). The person must be in the rotation. If they
 *   had passed on this game their pass is withdrawn, so the ask is valid and
 *   survives refreshes. Queues the same deduped 'host_turn' alert.
 *
 * Account deletion: events.host_asked_id / host_id now hold real profile
 * ids, so their foreign keys become ON DELETE SET NULL, like every other
 * actor column (20261122100000_account_deletion.sql); otherwise deleting
 * anyone who ever hosted would fail. (host_passed_ids is an array with no FK;
 * a stale id there is harmless.)
 */

alter table public.events
  drop constraint events_host_asked_id_fkey,
  add constraint events_host_asked_id_fkey foreign key (host_asked_id)
    references public.profiles(id) on delete set null,
  drop constraint events_host_id_fkey,
  add constraint events_host_id_fkey foreign key (host_id)
    references public.profiles(id) on delete set null;

-- ---------------------------------------------------------------------------
-- host_ask_target: the one game of a group that may carry an ask. Shared by
-- refresh_host_ask and assign_host_ask (definers, so they see every game)
-- and called by the game screen, which shows the host-turn card's "Nobody's
-- hosting yet" state only on this game. Invoker: a member reads it through
-- events RLS, so it reveals nothing they could not select themselves.
-- Organizers, the only ones the empty state is for, see every published
-- game, so for them it is always the same game the engine uses.
-- ---------------------------------------------------------------------------
create function public.host_ask_target(target_club uuid)
returns uuid
language sql
stable
set search_path = public
as $$
  select e.id
    from public.events e
   where e.club_id = target_club
     and e.status = 'published'
     and e.starts_at > now()
     and e.host_id is null
   order by e.starts_at, e.id
   limit 1;
$$;

revoke execute on function public.host_ask_target(uuid) from public, anon;
grant execute on function public.host_ask_target(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- refresh_host_ask: internal, called by the triggers below.
-- ---------------------------------------------------------------------------
create function public.refresh_host_ask(target_club uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  rotating     boolean;
  total        int;
  distinct_pos int;
  g            record;
  last_host    uuid;
  last_rank    int;
  start_rank   int;
  asked        uuid;
  prior        text := current_setting('mahjhero.host_turn_write', true);
begin
  select hosts_rotate into rotating from public.clubs where id = target_club;
  if not found then
    -- The group is being deleted; its games go with it.
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('host_ask:' || target_club::text, 0));
  perform set_config('mahjhero.host_turn_write', 'on', true);

  <<body>>
  begin
    select count(*), count(distinct position)
      into total, distinct_pos
      from public.host_rotation where club_id = target_club;

    -- 1. Off, or nobody to ask.
    if not rotating or total = 0 then
      update public.events set host_asked_id = null
       where club_id = target_club and starts_at > now() and host_asked_id is not null;
      exit body;
    end if;

    -- Mid-reorder: move_in_host_rotation is between its statements (a
    -- deferred duplicate position). Its last statement restores a strict
    -- order and refreshes again; asking from the half-done list could pick,
    -- and keep, the wrong person. Gaps are fine (see the header).
    if distinct_pos <> total then
      exit body;
    end if;

    -- 2. The one game that may carry an ask.
    select e.id, e.starts_at, e.host_asked_id, e.host_passed_ids into g
      from public.events e
     where e.id = public.host_ask_target(target_club);

    update public.events set host_asked_id = null
     where club_id = target_club and starts_at > now() and host_asked_id is not null
       and id is distinct from g.id;

    if g.id is null then
      exit body;
    end if;

    -- 3. A still-valid ask stays (hand-picked asks included).
    if g.host_asked_id is not null
       and not (g.host_asked_id = any(g.host_passed_ids))
       and exists (select 1 from public.host_rotation
                    where club_id = target_club and profile_id = g.host_asked_id) then
      exit body;
    end if;

    -- 4. The person after the most recent accepted host (cancelled games
    -- don't count), skipping passes. Ranks, not raw positions: see header.
    select e.host_id into last_host
      from public.events e
     where e.club_id = target_club and e.host_id is not null
       and e.status <> 'cancelled'
     order by e.starts_at desc, e.id desc
     limit 1;

    select r.rank into last_rank
      from (select profile_id, row_number() over (order by position) as rank
              from public.host_rotation where club_id = target_club) r
     where r.profile_id = last_host;

    start_rank := case when last_rank is null or last_rank >= total then 1
                       else last_rank + 1 end;

    select r.profile_id into asked
      from (select profile_id, row_number() over (order by position) as rank
              from public.host_rotation where club_id = target_club) r
     where not (r.profile_id = any(g.host_passed_ids))
     order by (r.rank - start_rank + total) % total
     limit 1;

    if asked is distinct from g.host_asked_id then
      update public.events set host_asked_id = asked where id = g.id;

      -- 5. Tell them.
      if asked is not null then
        insert into public.notification_outbox
          (recipient_id, club_id, event_id, kind, payload, dedupe_key)
        values (asked, target_club, g.id, 'host_turn',
                jsonb_build_object('event_id', g.id, 'starts_at', g.starts_at),
                'host_turn:' || g.id::text || ':' || asked::text)
        on conflict (dedupe_key) do nothing;
      end if;
    end if;
  end body;

  -- Transaction-local is still the whole transaction: put it back so the
  -- guard applies again to anything that follows.
  perform set_config('mahjhero.host_turn_write', coalesce(prior, ''), true);
end;
$$;

revoke execute on function public.refresh_host_ask(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Triggers. Row-level; definer so a client-initiated write can reach the
-- internal refresh.
-- ---------------------------------------------------------------------------
create function public.refresh_host_ask_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'clubs' then
    perform public.refresh_host_ask(new.id);
  elsif tg_op = 'DELETE' then
    perform public.refresh_host_ask(old.club_id);
  else
    perform public.refresh_host_ask(new.club_id);
  end if;
  return null;
end;
$$;

revoke execute on function public.refresh_host_ask_trigger() from public, anon, authenticated;

create trigger events_refresh_host_ask_insert
  after insert on public.events
  for each row execute function public.refresh_host_ask_trigger();

create trigger events_refresh_host_ask_update
  after update of status, starts_at, host_id, host_passed_ids on public.events
  for each row execute function public.refresh_host_ask_trigger();

create trigger events_refresh_host_ask_delete
  after delete on public.events
  for each row execute function public.refresh_host_ask_trigger();

create trigger host_rotation_refresh_host_ask
  after insert or update or delete on public.host_rotation
  for each row execute function public.refresh_host_ask_trigger();

create trigger clubs_refresh_host_ask
  after update of hosts_rotate on public.clubs
  for each row when (new.hosts_rotate is distinct from old.hosts_rotate)
  execute function public.refresh_host_ask_trigger();

-- ---------------------------------------------------------------------------
-- answer_host_turn
-- ---------------------------------------------------------------------------
create function public.answer_host_turn(target_event uuid, accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  ev     public.events;
  home   uuid;
  prior  text := current_setting('mahjhero.host_turn_write', true);
begin
  select * into ev from public.events where id = target_event for update;

  -- A missing game and someone else's ask are the same refusal.
  if caller is null or ev.id is null or ev.host_asked_id is distinct from caller then
    raise exception 'you are not being asked to host this game' using errcode = '42501';
  end if;
  if ev.starts_at <= now() then
    raise exception 'this game has already started' using errcode = '23514';
  end if;

  if not coalesce(accept, false) then
    perform set_config('mahjhero.host_turn_write', 'on', true);
    update public.events
       set host_passed_ids = array_append(array_remove(host_passed_ids, caller), caller)
     where id = target_event;
    perform set_config('mahjhero.host_turn_write', coalesce(prior, ''), true);
    return;
  end if;

  select venue_id into home from public.host_rotation
   where club_id = ev.club_id and profile_id = caller;
  home := coalesce(home, ev.venue_id);

  perform set_config('mahjhero.host_turn_write', 'on', true);
  update public.events set
    host_id            = caller,
    host_asked_id      = null,
    venue_id           = home,
    details_changed_at = now(),
    overrides          = case
      when series_id is null then overrides
      else (select coalesce(array_agg(distinct k order by k), '{}')
              from unnest(array_append(overrides, 'venue_id')) k)
    end
  where id = target_event;
  perform set_config('mahjhero.host_turn_write', coalesce(prior, ''), true);

  -- The new host has seen their own change (as update_event does).
  insert into public.event_views (profile_id, event_id, seen_at)
  values (caller, target_event, now())
  on conflict (profile_id, event_id) do update set seen_at = excluded.seen_at;
end;
$$;

revoke execute on function public.answer_host_turn(uuid, boolean) from public, anon;
grant execute on function public.answer_host_turn(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- assign_host_ask
-- ---------------------------------------------------------------------------
create function public.assign_host_ask(target_event uuid, target_profile uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ev       public.events;
  rotating boolean;
  next_id  uuid;
  prior    text := current_setting('mahjhero.host_turn_write', true);
begin
  select * into ev from public.events where id = target_event;
  if ev.id is null then
    raise exception 'no such event' using errcode = 'P0002';
  end if;
  perform public.assert_club_organizer(ev.club_id);

  select hosts_rotate into rotating from public.clubs where id = ev.club_id;
  if not rotating then
    raise exception 'hosts do not rotate in this group' using errcode = '23514';
  end if;

  if not exists (select 1 from public.host_rotation
                  where club_id = ev.club_id and profile_id = target_profile) then
    raise exception 'not in the rotation' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('host_ask:' || ev.club_id::text, 0));

  -- Only the soonest unhosted game carries an ask; an ask anywhere else
  -- would be cleared by the next refresh.
  next_id := public.host_ask_target(ev.club_id);
  if next_id is distinct from target_event then
    raise exception 'only the next game without a host can be asked'
      using errcode = '23514';
  end if;

  perform set_config('mahjhero.host_turn_write', 'on', true);
  update public.events
     set host_asked_id = target_profile,
         host_passed_ids = array_remove(host_passed_ids, target_profile)
   where id = target_event;
  perform set_config('mahjhero.host_turn_write', coalesce(prior, ''), true);

  insert into public.notification_outbox
    (recipient_id, club_id, event_id, kind, payload, dedupe_key)
  values (target_profile, ev.club_id, target_event, 'host_turn',
          jsonb_build_object('event_id', target_event, 'starts_at', ev.starts_at),
          'host_turn:' || target_event::text || ':' || target_profile::text)
  on conflict (dedupe_key) do nothing;
end;
$$;

revoke execute on function public.assign_host_ask(uuid, uuid) from public, anon;
grant execute on function public.assign_host_ask(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- refresh_due_host_asks: the cron sweep. An ask on a game that has started
-- unanswered is dropped and the group refreshed, so the rotation moves on to
-- the next game instead of stalling until some other write. Internal.
-- ---------------------------------------------------------------------------
create function public.refresh_due_host_asks()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  club  uuid;
  prior text := current_setting('mahjhero.host_turn_write', true);
begin
  for club in
    select id from public.clubs where hosts_rotate order by id
  loop
    perform set_config('mahjhero.host_turn_write', 'on', true);
    update public.events set host_asked_id = null
     where club_id = club and starts_at <= now() and host_asked_id is not null;
    perform set_config('mahjhero.host_turn_write', coalesce(prior, ''), true);

    perform public.refresh_host_ask(club);
  end loop;
end;
$$;

revoke execute on function public.refresh_due_host_asks() from public, anon, authenticated;

/*
 * Every 15 minutes, as postgres (see 20260823060000 for why no grant on
 * `cron` is needed). Unscheduled first so a re-run is not an error.
 */
do $$
begin
  perform cron.unschedule('refresh-host-asks');
exception
  when others then
    -- No such job. Nothing to clean up.
    null;
end;
$$;

select cron.schedule(
  'refresh-host-asks',
  '*/15 * * * *',
  $$select public.refresh_due_host_asks()$$
);
