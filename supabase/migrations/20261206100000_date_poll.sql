/*
 * Pivot batch 4b-2: the date poll (docs/superpowers/specs/
 * 2026-12-05-batch-4b-group-rhythm-design.md, §3).
 *
 * A host who has trouble finding a date offers up to three other dates for a
 * game. Members (and, through the public page, guests) tick every date that
 * works for them, the current date included; the host later moves the game to
 * the winner or keeps it.
 *
 * Tables (RLS on, every privilege revoked; reached only through the definer
 * functions below, and through service-role calls from mahj-night for guests)
 * - event_date_options: one row per offered date. The game's own current date
 *   is not a row: it is the vote with option_id null.
 * - event_date_votes: one row per ticked date per voter. Exactly one of
 *   voter_profile_id (a member) or voter_secret (a guest, with voter_name).
 *
 * Sections
 *   1. tables
 *   2. date_poll_open  (internal: is the poll still open?)
 *   3. date_poll_json  (internal: the poll as jsonb for a member or guest)
 *   4. offer_event_dates, vote_event_dates, event_date_poll
 *   5. choosing: event_date_moves, date_move_emails, choose_event_date,
 *      due_date_move_emails, mark_date_move_email_sent
 *   6. guests on the public night page: date_poll_night (internal),
 *      event_date_poll_public, vote_event_dates_public (service role only,
 *      called by the mahj-night function)
 */

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table public.event_date_options (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events(id) on delete cascade,
  starts_at  timestamptz not null,
  created_at timestamptz not null default now(),
  unique (event_id, starts_at)
);

create table public.event_date_votes (
  id               uuid primary key default gen_random_uuid(),
  event_id         uuid not null references public.events(id) on delete cascade,
  option_id        uuid references public.event_date_options(id) on delete cascade,
  voter_profile_id uuid references public.profiles(id) on delete cascade,
  voter_name       text check (voter_name is null
                               or char_length(btrim(voter_name)) between 1 and 80),
  voter_secret     text,
  created_at       timestamptz not null default now(),
  -- A member or a guest, never both or neither; a guest always has a name.
  check ((voter_profile_id is null) <> (voter_secret is null)),
  check ((voter_name is null) = (voter_secret is null))
);

-- One tick per voter per date. option_id null (the game's current date) is
-- folded to a sentinel uuid so it takes part in uniqueness.
create unique index event_date_votes_one_tick_idx
  on public.event_date_votes (
    event_id,
    coalesce(option_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce('p:' || voter_profile_id::text, 's:' || voter_secret));

create index event_date_votes_option_idx on public.event_date_votes (option_id);

alter table public.event_date_options enable row level security;
alter table public.event_date_votes enable row level security;
revoke all on public.event_date_options from public, anon, authenticated;
revoke all on public.event_date_votes from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. date_poll_open: internal. The one "is the poll closed?" rule, reused by
-- the vote RPCs for members and guests. Open means: the game is not
-- cancelled, it has at least one option, and the earliest of {the game's
-- current start, the options' starts} is still in the future.
-- ---------------------------------------------------------------------------
create function public.date_poll_open(target_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select e.status <> 'cancelled'
            and exists (select 1 from public.event_date_options o
                         where o.event_id = e.id)
            and least(e.starts_at,
                      (select min(o.starts_at) from public.event_date_options o
                        where o.event_id = e.id)) > now()
       from public.events e
      where e.id = target_event),
    false);
$$;

revoke execute on function public.date_poll_open(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. date_poll_json: internal. The poll as the screens read it, or null when
-- it is closed. `mine` marks the ticks of the member `me` and/or the guest
-- holding `my_secret`. Counts include members and guests; names are never
-- returned.
-- ---------------------------------------------------------------------------
create function public.date_poll_json(target_event uuid, me uuid, my_secret text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if not public.date_poll_open(target_event) then
    return null;
  end if;

  select jsonb_build_object('options', coalesce(jsonb_agg(
           jsonb_build_object(
             'id', t.option_id,
             'starts_at', t.starts_at,
             'count', t.n,
             'mine', t.mine)
           order by t.sort_rank, t.starts_at), '[]'::jsonb))
    into result
    from (
      select null::uuid as option_id, e.starts_at, 0 as sort_rank,
             (select count(*) from public.event_date_votes v
               where v.event_id = e.id and v.option_id is null) as n,
             exists (select 1 from public.event_date_votes v
                      where v.event_id = e.id and v.option_id is null
                        and ((me is not null and v.voter_profile_id = me)
                          or (my_secret is not null and v.voter_secret = my_secret))) as mine
        from public.events e
       where e.id = target_event
      union all
      select o.id, o.starts_at, 1,
             (select count(*) from public.event_date_votes v
               where v.option_id = o.id),
             exists (select 1 from public.event_date_votes v
                      where v.option_id = o.id
                        and ((me is not null and v.voter_profile_id = me)
                          or (my_secret is not null and v.voter_secret = my_secret)))
        from public.event_date_options o
       where o.event_id = target_event
    ) t;

  return result;
end;
$$;

revoke execute on function public.date_poll_json(uuid, uuid, text)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. The member-facing RPCs
-- ---------------------------------------------------------------------------

-- date_poll_can_see: internal. Whether the caller may see the game at all:
-- the same visibility test as events_select_member (and event_seating),
-- re-asked because the definer RPCs below bypass RLS. Callers have already
-- checked that the caller is a member of the game's group.
create function public.date_poll_can_see(target_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select (e.status <> 'draft' or public.is_club_organizer(e.club_id))
       and (e.game_mode = 'open_play'
            or public.is_club_organizer(e.club_id)
            or public.event_has_my_active_booking(e.id))
      from public.events e where e.id = target_event), false);
$$;

revoke execute on function public.date_poll_can_see(uuid)
  from public, anon, authenticated;

-- offer_event_dates: the host offers 1-3 other dates for a game.
-- options is [{"date": "YYYY-MM-DD", "time": "HH:MM"}, ...] in club time.
create function public.offer_event_dates(target_event uuid, options jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ev       record;
  club_tz  text;
  starts   timestamptz[] := '{}';
  one      jsonb;
  s        timestamptz;
begin
  select * into ev from public.events where id = target_event for update;
  if ev.id is null then
    raise exception 'no such event' using errcode = 'P0002';
  end if;
  perform public.assert_club_organizer(ev.club_id);
  if ev.status = 'cancelled' then
    raise exception 'a cancelled event cannot be edited'
      using errcode = '42501';
  end if;
  if ev.starts_at <= now() then
    raise exception 'this game has already started';
  end if;
  if public.date_poll_open(ev.id) then
    raise exception 'poll_open';
  end if;
  -- An expired poll (an option has passed) leaves its options and ticks
  -- behind; a new offer starts from a clean slate.
  delete from public.event_date_votes where event_id = ev.id;
  delete from public.event_date_options where event_id = ev.id;

  if options is null or jsonb_typeof(options) <> 'array'
     or jsonb_array_length(options) not between 1 and 3 then
    raise exception 'invalid_options';
  end if;

  select c.timezone into club_tz from public.clubs c where c.id = ev.club_id;

  for one in select * from jsonb_array_elements(options) loop
    begin
      s := ((one->>'date')::date + (one->>'time')::time) at time zone club_tz;
    exception when others then
      raise exception 'invalid_options';
    end;
    if s is null or not isfinite(s) or s <= now()
       or s >= now() + interval '2 years'
       or s = ev.starts_at or s = any (starts) then
      raise exception 'invalid_options';
    end if;
    starts := starts || s;
  end loop;

  insert into public.event_date_options (event_id, starts_at)
  select ev.id, x from unnest(starts) as x;
end;
$$;

-- vote_event_dates: a member ticks the dates that work for them. Replaces
-- all of the caller's ticks for the game. current_works is the tick on the
-- game's present date; option_ids are the ticked offered dates.
create function public.vote_event_dates(
  target_event  uuid,
  current_works boolean,
  option_ids    uuid[]
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ev      record;
  me      uuid := auth.uid();
  wanted  uuid[];
begin
  select id, club_id into ev from public.events where id = target_event for update;
  if ev.id is null then
    raise exception 'no such event' using errcode = 'P0002';
  end if;
  if me is null or not public.is_club_member(ev.club_id)
     or not public.date_poll_can_see(ev.id) then
    raise exception 'not a member of this group' using errcode = '42501';
  end if;
  if not public.date_poll_open(ev.id) then
    raise exception 'poll_closed';
  end if;

  select coalesce(array_agg(distinct x), '{}') into wanted
    from unnest(coalesce(option_ids, '{}')) as x;
  if (select count(*) from public.event_date_options o
       where o.event_id = ev.id and o.id = any (wanted))
     <> coalesce(array_length(wanted, 1), 0) then
    raise exception 'no such option';
  end if;

  delete from public.event_date_votes
   where event_id = ev.id and voter_profile_id = me;

  if coalesce(current_works, false) then
    insert into public.event_date_votes (event_id, option_id, voter_profile_id)
    values (ev.id, null, me);
  end if;
  insert into public.event_date_votes (event_id, option_id, voter_profile_id)
  select ev.id, x, me from unnest(wanted) as x;
end;
$$;

-- event_date_poll: the poll for a member, or null (not a member, no options,
-- cancelled, or the earliest date has passed).
create function public.event_date_poll(target_event uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  club uuid;
begin
  select club_id into club from public.events where id = target_event;
  if club is null or auth.uid() is null or not public.is_club_member(club)
     or not public.date_poll_can_see(target_event) then
    return null;
  end if;
  return public.date_poll_json(target_event, auth.uid(), null);
end;
$$;

revoke execute on function public.offer_event_dates(uuid, jsonb) from public, anon;
grant  execute on function public.offer_event_dates(uuid, jsonb) to authenticated;
revoke execute on function public.vote_event_dates(uuid, boolean, uuid[]) from public, anon;
grant  execute on function public.vote_event_dates(uuid, boolean, uuid[]) to authenticated;
revoke execute on function public.event_date_poll(uuid) from public, anon;
grant  execute on function public.event_date_poll(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Choosing a date
-- ---------------------------------------------------------------------------

-- One row per move, so a host cannot churn a game's date (three a day) and
-- so each alert and email can point at the move it belongs to.
create table public.event_date_moves (
  id               bigint generated always as identity primary key,
  event_id         uuid not null references public.events(id) on delete cascade,
  moved_by         uuid references public.profiles(id) on delete set null,
  from_starts_at   timestamptz not null,
  to_starts_at     timestamptz not null,
  moved_at         timestamptz not null default now()
);
create index event_date_moves_event_idx on public.event_date_moves (event_id, moved_at);

-- The guest email queue: one unsent row per RSVP (a later move replaces an
-- unsent one, so a guest gets a single email naming the final date).
create table public.date_move_emails (
  id       bigint generated always as identity primary key,
  rsvp_id  uuid not null references public.event_rsvps(id) on delete cascade,
  move_id  bigint not null references public.event_date_moves(id) on delete cascade,
  sent_at  timestamptz,
  unique (rsvp_id, move_id)
);

alter table public.event_date_moves enable row level security;
alter table public.date_move_emails enable row level security;
revoke all on public.event_date_moves from public, anon, authenticated;
revoke all on public.date_move_emails from public, anon, authenticated;

-- choose_event_date: the host moves the game to an offered date, or keeps
-- the current one (target_option null). Either way the poll closes. A move
-- goes through update_event, so series overrides, host-ask refresh and
-- standing seats behave as for any other edit; bookings are untouched.
create function public.choose_event_date(target_event uuid, target_option uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ev        record;
  opt       record;
  club_tz   text;
  club_kind public.event_type;
  move_id   bigint;
begin
  select * into ev from public.events where id = target_event for update;
  if ev.id is null then
    raise exception 'no such event' using errcode = 'P0002';
  end if;
  perform public.assert_club_organizer(ev.club_id);

  if target_option is null then
    delete from public.event_date_votes where event_id = ev.id;
    delete from public.event_date_options where event_id = ev.id;
    return;
  end if;

  if not public.date_poll_open(ev.id) then
    raise exception 'poll_closed';
  end if;
  select * into opt from public.event_date_options o
   where o.id = target_option and o.event_id = ev.id;
  if opt.id is null then
    raise exception 'no such option';
  end if;
  if (select count(*) from public.event_date_moves m
       where m.event_id = ev.id and m.moved_at > now() - interval '1 day') >= 3 then
    raise exception 'too_many_moves';
  end if;

  select c.timezone into club_tz from public.clubs c where c.id = ev.club_id;
  perform public.update_event(
    ev.id,
    new_date       => (opt.starts_at at time zone club_tz)::date,
    new_start_time => (opt.starts_at at time zone club_tz)::time);

  insert into public.event_date_moves (event_id, moved_by, from_starts_at, to_starts_at)
  values (ev.id, auth.uid(), ev.starts_at, opt.starts_at)
  returning id into move_id;

  delete from public.event_date_votes where event_id = ev.id;
  delete from public.event_date_options where event_id = ev.id;

  insert into public.notification_outbox
    (recipient_id, club_id, event_id, kind, payload, dedupe_key)
  select distinct on (b.profile_id)
         b.profile_id, ev.club_id, ev.id, 'event_date_moved',
         jsonb_build_object('event_id', ev.id, 'starts_at', opt.starts_at,
                            'from_starts_at', ev.starts_at),
         'event_date_moved:' || ev.id::text || ':' || move_id::text || ':' || b.profile_id::text
    from public.bookings b
   where b.event_id = ev.id
     and b.status in ('confirmed', 'waitlisted', 'invited')
     and b.profile_id is distinct from auth.uid()
  on conflict (dedupe_key) do nothing;

  if ev.event_type = 'mahj_night' then
    delete from public.date_move_emails d
     using public.event_rsvps r
     where d.rsvp_id = r.id and r.event_id = ev.id and d.sent_at is null;
    insert into public.date_move_emails (rsvp_id, move_id)
    select r.id, move_id from public.event_rsvps r
     where r.event_id = ev.id and r.status in ('going', 'maybe');
  end if;
end;
$$;

-- due_date_move_emails: the unsent guest emails, for the mahj-night function.
create function public.due_date_move_emails()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  -- Drop what is no longer true: the game was cancelled or has started, or
  -- the guest is no longer going or maybe. Marked sent, so the 15-minute
  -- drain does not read them again.
  update public.date_move_emails d set sent_at = now()
    from public.event_rsvps r join public.events e on e.id = r.event_id
   where d.rsvp_id = r.id and d.sent_at is null
     and (e.status = 'cancelled' or e.starts_at <= now()
          or r.status not in ('going', 'maybe'));

  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id', d.id,
    'name', r.name,
    'email', r.email,
    'secret', r.rsvp_secret,
    'token', c.link_token,
    'title', coalesce(e.title, c.name),
    'host_first_name', coalesce((
      select public.first_name(p.display_name)
        from public.club_members m join public.profiles p on p.id = m.profile_id
       where m.club_id = c.id and m.role = 'host' and m.status = 'active'
       order by m.joined_at limit 1), ''),
    'starts_at', e.starts_at,
    'timezone', c.timezone,
    'area', e.public_area) order by d.id), '[]'::jsonb)
    from public.date_move_emails d
    join public.event_rsvps r on r.id = d.rsvp_id
    join public.events e on e.id = r.event_id
    join public.clubs c on c.id = e.club_id
   where d.sent_at is null);
end;
$$;

create function public.mark_date_move_email_sent(email_id bigint)
returns void
language sql
security definer
set search_path = public
as $$
  update public.date_move_emails set sent_at = now()
   where id = email_id and sent_at is null;
$$;

revoke execute on function public.choose_event_date(uuid, uuid) from public, anon;
grant  execute on function public.choose_event_date(uuid, uuid) to authenticated;
revoke execute on function public.due_date_move_emails() from public, anon, authenticated;
grant  execute on function public.due_date_move_emails() to service_role;
revoke execute on function public.mark_date_move_email_sent(bigint) from public, anon, authenticated;
grant  execute on function public.mark_date_move_email_sent(bigint) to service_role;

-- ---------------------------------------------------------------------------
-- 6. Guests vote on the public night page
-- ---------------------------------------------------------------------------

-- date_poll_night: internal. The night a public link points at, resolved as
-- event_page resolves it: the group holding this link token that has a Mahj
-- Night, that night (earliest first), refused when the link is switched off
-- unless the viewer is that group's active host or co-host. Returns the
-- event id, or null.
create function public.date_poll_night(token text, viewer uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c public.clubs%rowtype;
  e uuid;
begin
  if token is null or length(token) < 20 then
    return null;
  end if;
  select * into c from public.clubs cl
   where cl.link_token = token
     and exists (select 1 from public.events ev
                  where ev.club_id = cl.id and ev.event_type = 'mahj_night');
  if not found then
    return null;
  end if;
  select ev.id into e from public.events ev
   where ev.club_id = c.id and ev.event_type = 'mahj_night'
   order by ev.starts_at limit 1;
  if e is null then
    return null;
  end if;
  if not c.link_enabled and not (
       viewer is not null and exists (
         select 1 from public.club_members m
          where m.club_id = c.id and m.profile_id = viewer and m.status = 'active'
            and m.role in ('host', 'co_organizer'))) then
    return null;
  end if;
  return e;
end;
$$;

revoke execute on function public.date_poll_night(text, uuid)
  from public, anon, authenticated;

-- event_date_poll_public: the poll for the public night page, or null (no
-- such night, link off, no open poll). An active member of the night's group
-- sees their own ticks; a guest sees the ticks held by vote_secret. Counts
-- only: voter names never leave the database.
create function public.event_date_poll_public(
  token       text,
  vote_secret text,
  viewer      uuid
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  e      uuid := public.date_poll_night(token, viewer);
  member boolean;
begin
  if e is null then
    return null;
  end if;
  member := viewer is not null and exists (
    select 1 from public.events ev
      join public.club_members m on m.club_id = ev.club_id
     where ev.id = e and m.profile_id = viewer and m.status = 'active');
  if member then
    return public.date_poll_json(e, viewer, null);
  end if;
  return public.date_poll_json(
    e, null,
    case when vote_secret is not null and length(vote_secret) >= 20
         then vote_secret end);
end;
$$;

-- vote_event_dates_public: a guest (or a signed-in member) ticks the dates
-- that work for them. Returns {"secret": ...}: the guest's vote secret (the
-- browser keeps it to change the vote later), or null for a member.
create function public.vote_event_dates_public(
  token         text,
  current_works boolean,
  option_ids    uuid[],
  voter_name    text,
  vote_secret   text,
  viewer        uuid,
  client_ip     text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  e          uuid := public.date_poll_night(token, viewer);
  ev         record;
  ip         text := coalesce(nullif(trim(client_ip), ''), 'unknown');
  clean_name text := trim(coalesce(voter_name, ''));
  wanted     uuid[];
  member     boolean;
  secret     text;
  stored     text;
begin
  if e is null then
    raise exception 'not_found';
  end if;
  select id, club_id into ev from public.events where id = e for update;

  -- Same limits as submit_rsvp, on the same log.
  if (select count(*) from public.rsvp_attempts a
       where a.club_id = ev.club_id and a.client_ip = ip
         and a.attempted_at > now() - interval '1 hour') >= 20
     or (select count(*) from public.rsvp_attempts a
          where a.club_id = ev.club_id and a.attempted_at > now() - interval '1 hour') >= 300 then
    raise exception 'rate_limited';
  end if;
  insert into public.rsvp_attempts (club_id, client_ip) values (ev.club_id, ip);

  if not public.date_poll_open(ev.id) then
    raise exception 'poll_closed';
  end if;

  select coalesce(array_agg(distinct x), '{}') into wanted
    from unnest(coalesce(option_ids, '{}')) as x;
  if (select count(*) from public.event_date_options o
       where o.event_id = ev.id and o.id = any (wanted))
     <> coalesce(array_length(wanted, 1), 0) then
    raise exception 'no such option';
  end if;

  member := viewer is not null and exists (
    select 1 from public.club_members m
     where m.club_id = ev.club_id and m.profile_id = viewer and m.status = 'active');

  if member then
    delete from public.event_date_votes
     where event_id = ev.id and voter_profile_id = viewer;
    if coalesce(current_works, false) then
      insert into public.event_date_votes (event_id, option_id, voter_profile_id)
      values (ev.id, null, viewer);
    end if;
    insert into public.event_date_votes (event_id, option_id, voter_profile_id)
    select ev.id, x, viewer from unnest(wanted) as x;
    return jsonb_build_object('secret', null);
  end if;

  -- A guest. A secret that already holds ticks on this game is theirs.
  if vote_secret is not null and length(vote_secret) >= 20 then
    select v.voter_secret, v.voter_name into secret, stored
      from public.event_date_votes v
     where v.event_id = ev.id and v.voter_secret = vote_secret
     limit 1;
  end if;
  if secret is null then
    secret := rtrim(translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_'), '=');
  else
    delete from public.event_date_votes
     where event_id = ev.id and voter_secret = secret;
  end if;

  if coalesce(current_works, false) or coalesce(array_length(wanted, 1), 0) > 0 then
    if clean_name = '' then
      clean_name := coalesce(stored, '');
    end if;
    if length(clean_name) not between 1 and 80 then
      raise exception 'invalid_name' using errcode = '22023';
    end if;
    if coalesce(current_works, false) then
      insert into public.event_date_votes (event_id, option_id, voter_secret, voter_name)
      values (ev.id, null, secret, clean_name);
    end if;
    insert into public.event_date_votes (event_id, option_id, voter_secret, voter_name)
    select ev.id, x, secret, clean_name from unnest(wanted) as x;
  end if;
  return jsonb_build_object('secret', secret);
end;
$$;

revoke execute on function public.event_date_poll_public(text, text, uuid)
  from public, anon, authenticated;
grant  execute on function public.event_date_poll_public(text, text, uuid) to service_role;
revoke execute on function public.vote_event_dates_public(
  text, boolean, uuid[], text, text, uuid, text) from public, anon, authenticated;
grant  execute on function public.vote_event_dates_public(
  text, boolean, uuid[], text, text, uuid, text) to service_role;
