/*
 * Pivot batch 3: conversion.
 *
 *   Keep playing?   convert_night_to_group turns a night's hidden group into
 *                   a real group (kind -> 'group'). The host and everyone who
 *                   said yes stay members; other yes guests get a club invite
 *                   by email; maybes and everyone else are dropped (they get
 *                   the invite email only if they said yes). Guests can tap
 *                   "Want a regular game?" (rsvp_wants_more), which tells the
 *                   host (outbox 'night_interest').
 *   Recap           night_recap / issue_recap_key feed the recap image: only
 *                   for people at the night (a guest's RSVP secret, a member,
 *                   the host, or a short-lived recap key).
 *   Follow-up       due_night_followups / mark_night_followup_sent drive the
 *                   morning-after email (the night-followup edge function).
 *   Group link      group_link_preview, join_group_by_link and the approval
 *                   RPCs: the same link token, pointed at a group. Auto-join
 *                   unless the host requires approval, then status 'pending'.
 *   Page views      log_night_view records one visit per viewer per day,
 *                   with only a hash of who, for the RSVP-rate report.
 *
 * Everything reached without an account (previews, the recap, RSVPs, page
 * views) is service-role only, called from edge functions; nothing here is
 * granted to anon.
 */

-- ---------------------------------------------------------------------------
-- Columns and tables
-- ---------------------------------------------------------------------------

-- A group's area, for its join-link preview ("Suwanee"). Copied from the
-- night's public area when a night becomes a group.
alter table public.clubs
  add column area text not null default ''
    constraint clubs_area_length check (length(area) <= 40);

alter table public.event_rsvps
  add column wants_more boolean not null default false,
  add column wants_more_at timestamptz;

create table public.night_page_views (
  club_id     uuid not null references public.clubs(id) on delete cascade,
  viewed_on   date not null default current_date,
  -- A hash of the viewer (IP + user agent, salted per day by the edge
  -- function). Never the IP itself.
  viewer_hash text not null,
  primary key (club_id, viewed_on, viewer_hash)
);
alter table public.night_page_views enable row level security;
revoke all on public.night_page_views from public, anon, authenticated;

create table public.recap_keys (
  key        text primary key
    default rtrim(translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_'), '='),
  club_id    uuid not null references public.clubs(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '1 hour'
);
alter table public.recap_keys enable row level security;
revoke all on public.recap_keys from public, anon, authenticated;

create table public.night_followups (
  club_id uuid primary key references public.clubs(id) on delete cascade,
  sent_at timestamptz not null default now()
);
alter table public.night_followups enable row level security;
revoke all on public.night_followups from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

/* 8am the morning after a night ends, in the night's own timezone. */
create function public.night_morning_after(ends timestamptz, tz text)
returns timestamptz
language sql
immutable
set search_path = public
as $$
  select (((ends at time zone tz)::date + 1) + time '08:00') at time zone tz;
$$;
revoke execute on function public.night_morning_after(timestamptz, text) from public, anon, authenticated;

/* The night (its club and its one mahj_night game) behind a link token. */
create function public.night_by_token(token text)
returns table (club_id uuid, event_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, e.id
    from public.clubs c
    join lateral (
      select ev.id from public.events ev
       where ev.club_id = c.id and ev.event_type = 'mahj_night'
       order by ev.starts_at limit 1
    ) e on true
   where c.link_token = token;
$$;
revoke execute on function public.night_by_token(text) from public, anon, authenticated;

/* Host or co-host of a club, for a viewer id the edge function verified. */
create function public.is_organizer_of(target_club uuid, viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select viewer is not null and exists (
    select 1 from public.club_members m
     where m.club_id = target_club and m.profile_id = viewer
       and m.status = 'active' and m.role in ('host', 'co_organizer'));
$$;
revoke execute on function public.is_organizer_of(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- event_page / submit_rsvp: a night stays a night after becoming a group
-- ---------------------------------------------------------------------------
create or replace function public.event_page(
  token       text,
  secret      text default null,
  viewer      uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c       public.clubs%rowtype;
  e       public.events%rowtype;
  v       public.venues%rowtype;
  mine    public.event_rsvps%rowtype;
  tier    text := 'public';
  host_name text;
  result  jsonb;
begin
  if token is null or length(token) < 20 then
    return null;
  end if;

  -- Batch 3: a night's page outlives the night becoming a group (Keep
  -- playing?), so this is "a group that has a Mahj Night", not kind = 'event'.
  select * into c from public.clubs cl
   where cl.link_token = token
     and exists (select 1 from public.events ev
                  where ev.club_id = cl.id and ev.event_type = 'mahj_night');
  if not found then
    return null;
  end if;

  select * into e from public.events
   where club_id = c.id and event_type = 'mahj_night'
   order by starts_at limit 1;
  if not found then
    return null;
  end if;

  if viewer is not null and exists (
    select 1 from public.club_members m
     where m.club_id = c.id and m.profile_id = viewer and m.status = 'active'
       and m.role in ('host', 'co_organizer')
  ) then
    tier := 'host';
  end if;

  if tier <> 'host' and not c.link_enabled then
    return null;
  end if;

  if secret is not null and length(secret) >= 20 then
    select * into mine from public.event_rsvps
     where event_id = e.id and rsvp_secret = secret;
  end if;
  if mine.id is null and viewer is not null then
    select * into mine from public.event_rsvps
     where event_id = e.id and profile_id = viewer;
  end if;

  if tier = 'public' and (
       mine.status = 'going'
       or (viewer is not null and exists (
             select 1 from public.club_members m
              where m.club_id = c.id and m.profile_id = viewer and m.status = 'active')))
  then
    tier := 'guest';
  end if;

  select public.first_name(p.display_name) into host_name
    from public.club_members m join public.profiles p on p.id = m.profile_id
   where m.club_id = c.id and m.role = 'host' and m.status = 'active'
   order by m.joined_at limit 1;

  result := jsonb_build_object(
    'tier',              tier,
    'title',             coalesce(e.title, c.name),
    'host_first_name',   coalesce(host_name, ''),
    'starts_at',         e.starts_at,
    'ends_at',           e.ends_at,
    'timezone',          c.timezone,
    'area',              e.public_area,
    'status',            e.status,
    'theme_id',          c.theme_id,
    'beginners_welcome', e.beginners_welcome,
    'tables',            (select count(*) from public.event_tables t where t.event_id = e.id),
    'seats',             public.mahj_night_seats(e.id),
    'going_count',       public.mahj_night_going(e.id),
    'money_norm',        e.money_norm,
    'money_note',        e.money_note,
    'night_over',        e.ends_at < now(),
    'converted',         c.kind = 'group',
    'group_name',        case when c.kind = 'group' then c.name end,
    'my_rsvp',           case when mine.id is null then null else jsonb_build_object(
                           'name', mine.name, 'email', mine.email, 'status', mine.status,
                           'is_beginner', mine.is_beginner, 'can_teach', mine.can_teach,
                           'brings_set', mine.brings_set, 'has_card', mine.has_card,
                           'wants_more', mine.wants_more) end,
    '_my_rsvp_id',       mine.id,
    '_seating', jsonb_build_object(
      'capacities', (select coalesce(jsonb_agg(t.capacity order by t.position), '[]'::jsonb)
                       from public.event_tables t where t.event_id = e.id),
      'guests', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', r.id,
                   'level', case when r.is_beginner then 'new'
                                 when r.can_teach then 'teach' else 'played' end,
                   'pinned', r.table_number) order by r.created_at), '[]'::jsonb)
                   from public.event_rsvps r where r.event_id = e.id and r.status = 'going')
    )
  );

  if tier in ('guest', 'host') then
    select * into v from public.venues where id = e.venue_id;
    result := result || jsonb_build_object(
      'club_id',  c.id,
      'event_id', e.id,
      'note',     e.notes,
      'address',  concat_ws(', ', nullif(v.address_line, ''), nullif(v.locality, ''),
                            nullif(v.region, ''), nullif(v.postal_code, '')),
      'going_names', (
        select coalesce(jsonb_agg(n order by n), '[]'::jsonb) from (
          select public.first_name(r.name) as n from public.event_rsvps r
           where r.event_id = e.id and r.status = 'going'
        ) names where n <> ''
      )
    );
  end if;

  if tier = 'host' then
    result := result || jsonb_build_object(
      'link_token',     c.link_token,
      'link_enabled',   c.link_enabled,
      'host_sets',      e.host_sets,
      'guest_sets',     (select count(*) from public.event_rsvps r
                          where r.event_id = e.id and r.status = 'going' and r.brings_set),
      'card_count',     (select count(*) from public.event_rsvps r
                          where r.event_id = e.id and r.status = 'going' and r.has_card),
      'beginner_count', (select count(*) from public.event_rsvps r
                          where r.event_id = e.id and r.status = 'going' and r.is_beginner),
      'teacher_count',  (select count(*) from public.event_rsvps r
                          where r.event_id = e.id and r.status = 'going' and r.can_teach),
      -- Keep playing? (batch 3): from 8am the morning after, for 14 days,
      -- while the night is still a night.
      'keep_playing',   c.kind = 'event'
                        and now() >= public.night_morning_after(e.ends_at, c.timezone)
                        and now() <  public.night_morning_after(e.ends_at, c.timezone) + interval '14 days',
      'wants_more_names', (
        select coalesce(jsonb_agg(public.first_name(r.name) order by r.wants_more_at, r.created_at), '[]'::jsonb)
          from public.event_rsvps r where r.event_id = e.id and r.wants_more
      ),
      'rsvps', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'id', r.id, 'name', r.name, 'email', r.email, 'status', r.status,
                 'is_beginner', r.is_beginner, 'can_teach', r.can_teach,
                 'brings_set', r.brings_set, 'has_card', r.has_card,
                 'table_number', r.table_number,
                 'signed_in', r.profile_id is not null,
                 'created_at', r.created_at) order by r.created_at), '[]'::jsonb)
          from public.event_rsvps r where r.event_id = e.id
      )
    );
  end if;

  return result;
end;
$$;
revoke execute on function public.event_page(text, text, uuid) from public, anon, authenticated;
grant execute on function public.event_page(text, text, uuid) to service_role;

create or replace function public.submit_rsvp(
  token        text,
  rsvp_name    text,
  rsvp_email   text,
  rsvp_status  public.rsvp_status,
  beginner     boolean,
  teacher      boolean,
  bringing_set boolean,
  card         boolean,
  client_ip    text,
  secret       text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c        public.clubs%rowtype;
  e        public.events%rowtype;
  existing public.event_rsvps%rowtype;
  clean_name  text := trim(coalesce(rsvp_name, ''));
  clean_email text := lower(trim(coalesce(rsvp_email, '')));
  ip          text := coalesce(nullif(trim(client_ip), ''), 'unknown');
  wanted   public.rsvp_status;
  final    public.rsvp_status;
  outcome  text;
  row_id   uuid;
  row_secret text;
  host_name text;
begin
  select * into c from public.clubs cl
   where cl.link_token = token and cl.link_enabled
     and exists (select 1 from public.events ev
                  where ev.club_id = cl.id and ev.event_type = 'mahj_night');
  if not found then
    raise exception 'not_found';
  end if;
  select * into e from public.events
   where club_id = c.id and event_type = 'mahj_night'
   order by starts_at limit 1;
  if not found or e.status <> 'published' or e.ends_at < now() then
    raise exception 'not_found';
  end if;

  if (select count(*) from public.rsvp_attempts a
       where a.club_id = c.id and a.client_ip = ip
         and a.attempted_at > now() - interval '1 hour') >= 20
     or (select count(*) from public.rsvp_attempts a
          where a.club_id = c.id and a.attempted_at > now() - interval '1 hour') >= 300 then
    raise exception 'rate_limited';
  end if;
  insert into public.rsvp_attempts (club_id, client_ip) values (c.id, ip);

  if length(clean_name) not between 1 and 80 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if length(clean_email) > 254 or clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if rsvp_status is null then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  -- Asking for the waitlist is asking for a seat.
  wanted := case when rsvp_status = 'waitlist' then 'going'::public.rsvp_status else rsvp_status end;

  select * into existing from public.event_rsvps
   where event_id = e.id and lower(email) = clean_email
   for update;

  if found and (secret is null or secret <> existing.rsvp_secret) then
    outcome := 'exists';
    row_id := existing.id;
    row_secret := existing.rsvp_secret;
    final := existing.status;
  else
    final := wanted;
    -- A new yes past the seats (host included) joins the waitlist. Someone
    -- already going keeps their seat whatever else they change.
    if wanted = 'going' and (existing.id is null or existing.status <> 'going')
       and public.mahj_night_going(e.id) + 1 > public.mahj_night_seats(e.id) then
      final := 'waitlist';
    end if;

    if existing.id is null then
      insert into public.event_rsvps (
        event_id, name, email, status, is_beginner, can_teach, brings_set, has_card)
      values (
        e.id, clean_name, clean_email, final,
        coalesce(beginner, false) and not coalesce(teacher, false),
        coalesce(teacher, false), coalesce(bringing_set, false), coalesce(card, false))
      returning id, rsvp_secret into row_id, row_secret;
      outcome := 'created';
    else
      update public.event_rsvps
         set name = clean_name, status = final,
             is_beginner = coalesce(beginner, false) and not coalesce(teacher, false),
             can_teach = coalesce(teacher, false),
             brings_set = coalesce(bringing_set, false),
             has_card = coalesce(card, false),
             -- A table the host chose only means something while going.
             table_number = case when final = 'going' then existing.table_number end,
             updated_at = now()
       where id = existing.id
      returning id, rsvp_secret into row_id, row_secret;
      outcome := 'updated';
    end if;
  end if;

  select public.first_name(p.display_name) into host_name
    from public.club_members m join public.profiles p on p.id = m.profile_id
   where m.club_id = c.id and m.role = 'host' and m.status = 'active'
   order by m.joined_at limit 1;

  return jsonb_build_object(
    'outcome',   outcome,
    'rsvp_id',   row_id,
    'secret',    row_secret,
    'email',     clean_email,
    'name',      clean_name,
    'status',    final,
    'title',     coalesce(e.title, c.name),
    'host_first_name', coalesce(host_name, ''),
    'starts_at', e.starts_at,
    'timezone',  c.timezone,
    'area',      e.public_area
  );
end;
$$;
revoke execute on function public.submit_rsvp(
  text, text, text, public.rsvp_status, boolean, boolean, boolean, boolean, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_rsvp(
  text, text, text, public.rsvp_status, boolean, boolean, boolean, boolean, text, text)
  to service_role;
-- ---------------------------------------------------------------------------
-- Keep playing?
-- ---------------------------------------------------------------------------

/*
 * "Want a regular game?" from a guest (by RSVP secret, or signed in). Marks
 * the RSVP and tells each host once (outbox 'night_interest'). Service role.
 */
create function public.rsvp_wants_more(token text, secret text, viewer uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  n record;
  r public.event_rsvps%rowtype;
  night_title text;
begin
  select * into n from public.night_by_token(token);
  if n.club_id is null then
    raise exception 'not_found';
  end if;
  if secret is not null and length(secret) >= 20 then
    select * into r from public.event_rsvps where event_id = n.event_id and rsvp_secret = secret;
  end if;
  if r.id is null and viewer is not null then
    select * into r from public.event_rsvps where event_id = n.event_id and profile_id = viewer;
  end if;
  if r.id is null then
    raise exception 'not_found';
  end if;

  update public.event_rsvps
     set wants_more = true, wants_more_at = coalesce(wants_more_at, now())
   where id = r.id;

  select coalesce(e.title, c.name) into night_title
    from public.events e join public.clubs c on c.id = e.club_id where e.id = n.event_id;

  insert into public.notification_outbox (recipient_id, club_id, event_id, kind, payload, dedupe_key)
  select m.profile_id, n.club_id, n.event_id, 'night_interest',
         jsonb_build_object('guest_name', r.name, 'night_title', night_title, 'link_token', token),
         'night_interest:' || r.id || ':' || m.profile_id
    from public.club_members m
   where m.club_id = n.club_id and m.status = 'active' and m.role in ('host', 'co_organizer')
  on conflict (dedupe_key) do nothing;

  return true;
end;
$$;
revoke execute on function public.rsvp_wants_more(text, text, uuid) from public, anon, authenticated;
grant execute on function public.rsvp_wants_more(text, text, uuid) to service_role;

/*
 * Keep playing: the night's hidden group becomes a real group. Host or
 * co-host, once the night has ended. The group keeps its id, link and night
 * page; it takes the new name, usual day and the night's area.
 *
 * Members: hosts and everyone who said yes stay; anyone else in the night's
 * group (maybes, waitlisted, people who signed in but said no) is removed --
 * deleted, not marked 'removed', so they can still join later. Yes guests who
 * aren't members yet (never signed in) get a club invite by email; the app
 * sends those emails with send-club-invite, using the returned ids.
 */
create function public.convert_night_to_group(
  target_club  uuid,
  group_name   text,
  group_rhythm text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.clubs%rowtype;
  e public.events%rowtype;
  invite_ids uuid[] := '{}';
  r record;
  new_invite uuid;
begin
  perform public.assert_club_organizer(target_club);
  select * into c from public.clubs where id = target_club;
  if c.kind <> 'event' then
    raise exception 'already a group' using errcode = '23514';
  end if;
  select * into e from public.events
   where club_id = target_club and event_type = 'mahj_night' order by starts_at limit 1;
  if e.id is null then
    raise exception 'not a mahj night' using errcode = '23514';
  end if;
  if e.ends_at > now() then
    raise exception 'the night has not ended yet' using errcode = '23514';
  end if;
  if length(trim(coalesce(group_name, ''))) = 0 then
    raise exception 'club name is required' using errcode = '22023';
  end if;

  update public.clubs
     set kind = 'group',
         name = trim(group_name),
         rhythm = trim(coalesce(group_rhythm, '')),
         area = e.public_area
   where id = target_club;

  delete from public.club_members m
   where m.club_id = target_club
     and m.role = 'member'
     and not exists (
       select 1 from public.event_rsvps rv
        where rv.event_id = e.id and rv.profile_id = m.profile_id and rv.status = 'going');

  for r in
    select rv.email, rv.name from public.event_rsvps rv
     where rv.event_id = e.id and rv.status = 'going'
       and not exists (
         select 1 from public.club_members m
          join auth.users u on u.id = m.profile_id
          where m.club_id = target_club and m.status = 'active' and lower(u.email) = lower(rv.email))
  loop
    begin
      new_invite := public.create_club_invite(target_club, r.email, r.name, null);
      invite_ids := invite_ids || new_invite;
    exception when others then
      -- One bad address must not stop the group being made.
      raise warning 'convert_night_to_group: could not invite %: %', r.email, sqlerrm;
    end;
  end loop;

  return jsonb_build_object('club_id', target_club, 'invite_ids', to_jsonb(invite_ids));
end;
$$;
revoke execute on function public.convert_night_to_group(uuid, text, text) from public, anon;
grant execute on function public.convert_night_to_group(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Recap
-- ---------------------------------------------------------------------------

/*
 * A short-lived key that lets a host or signed-in member open the recap
 * image (an <img> can't send their session). Service role; the edge
 * function verifies `viewer` from the caller's JWT first.
 */
create function public.issue_recap_key(token text, viewer uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  n record;
  k text;
begin
  select * into n from public.night_by_token(token);
  if n.club_id is null or viewer is null or not exists (
    select 1 from public.club_members m
     where m.club_id = n.club_id and m.profile_id = viewer and m.status = 'active') then
    return null;
  end if;
  delete from public.recap_keys where expires_at < now();
  insert into public.recap_keys (club_id) values (n.club_id) returning key into k;
  return k;
end;
$$;
revoke execute on function public.issue_recap_key(text, uuid) from public, anon, authenticated;
grant execute on function public.issue_recap_key(text, uuid) to service_role;

/*
 * What the recap image shows. Null unless the caller was at the night: an
 * RSVP secret for a yes, a member/host `viewer`, or a live recap key. Photos
 * come back as storage paths (bucket + path) for the edge function to sign:
 * the night group's Photos first, then images posted on its Board; the 3
 * newest.
 */
create function public.night_recap(token text, secret text, viewer uuid, recap_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  n record;
  c public.clubs%rowtype;
  e public.events%rowtype;
  allowed boolean := false;
  host_name text;
begin
  select * into n from public.night_by_token(token);
  if n.club_id is null then
    return null;
  end if;
  if secret is not null and length(secret) >= 20 and exists (
    select 1 from public.event_rsvps r
     where r.event_id = n.event_id and r.rsvp_secret = secret and r.status = 'going') then
    allowed := true;
  elsif viewer is not null and exists (
    select 1 from public.club_members m
     where m.club_id = n.club_id and m.profile_id = viewer and m.status = 'active') then
    allowed := true;
  elsif recap_key is not null and exists (
    select 1 from public.recap_keys k
     where k.key = recap_key and k.club_id = n.club_id and k.expires_at > now()) then
    allowed := true;
  end if;
  if not allowed then
    return null;
  end if;

  select * into c from public.clubs where id = n.club_id;
  select * into e from public.events where id = n.event_id;
  select public.first_name(p.display_name) into host_name
    from public.club_members m join public.profiles p on p.id = m.profile_id
   where m.club_id = c.id and m.role = 'host' and m.status = 'active'
   order by m.joined_at limit 1;

  return jsonb_build_object(
    'title',       coalesce(e.title, c.name),
    'starts_at',   e.starts_at,
    'timezone',    c.timezone,
    'theme_id',    c.theme_id,
    'host_first_name', coalesce(host_name, ''),
    'group_name',  case when c.kind = 'group' then c.name end,
    'winners', (
      select coalesce(jsonb_agg(w order by w->>'wins' desc, w->>'points' desc), '[]'::jsonb) from (
        select jsonb_build_object(
                 'name', public.first_name(p.display_name),
                 'wins', count(*),
                 'points', sum(tr.points)) as w
          from public.table_rounds tr
          join public.profiles p on p.id = tr.winner_profile_id
         where tr.event_id = e.id
         group by p.id, p.display_name
         order by count(*) desc, sum(tr.points) desc
         limit 3
      ) ws
    ),
    'photos', (
      select coalesce(jsonb_agg(jsonb_build_object('bucket', bucket, 'path', path) order by created_at desc), '[]'::jsonb)
        from (
          (select 'club-media' as bucket, cm.storage_path as path, cm.created_at
             from public.club_media cm
            where cm.club_id = c.id and cm.kind = 'photo'
            order by cm.created_at desc limit 3)
          union all
          (select 'message-images', a.storage_path, a.created_at
             from public.message_attachments a
             join public.message_threads t on t.id = a.thread_id
            where t.club_id = c.id and t.event_id is null
            order by a.created_at desc limit 3)
        ) ph
       where ph.path is not null
       limit 3
    )
  );
end;
$$;
revoke execute on function public.night_recap(text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.night_recap(text, text, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- The morning-after follow-up email
-- ---------------------------------------------------------------------------

/*
 * Nights whose morning after (8am, their own timezone) has come within the
 * last two days and that haven't had their follow-up yet: the yes guests to
 * thank (with their own recap link) and the hosts to ask "Keep playing?".
 */
create function public.due_night_followups()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'club_id', c.id,
    'link_token', c.link_token,
    'title', coalesce(e.title, c.name),
    'starts_at', e.starts_at,
    'timezone', c.timezone,
    'converted', c.kind = 'group',
    'hosts', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'email', u.email, 'name', public.first_name(p.display_name))), '[]'::jsonb)
        from public.club_members m
        join public.profiles p on p.id = m.profile_id
        join auth.users u on u.id = m.profile_id
       where m.club_id = c.id and m.status = 'active' and m.role in ('host', 'co_organizer')),
    'guests', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'email', r.email, 'name', public.first_name(r.name), 'secret', r.rsvp_secret)), '[]'::jsonb)
        from public.event_rsvps r
       where r.event_id = e.id and r.status = 'going')
  )), '[]'::jsonb)
    from public.clubs c
    join public.events e on e.club_id = c.id and e.event_type = 'mahj_night'
   where e.status = 'published'
     and now() >= public.night_morning_after(e.ends_at, c.timezone)
     and now() <  public.night_morning_after(e.ends_at, c.timezone) + interval '2 days'
     and not exists (select 1 from public.night_followups f where f.club_id = c.id);
$$;
revoke execute on function public.due_night_followups() from public, anon, authenticated;
grant execute on function public.due_night_followups() to service_role;

create function public.mark_night_followup_sent(target_club uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.night_followups (club_id) values (target_club) on conflict do nothing;
$$;
revoke execute on function public.mark_night_followup_sent(uuid) from public, anon, authenticated;
grant execute on function public.mark_night_followup_sent(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Page views (activation tracking)
-- ---------------------------------------------------------------------------

create function public.log_night_view(token text, viewer_hash text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  n record;
begin
  if viewer_hash is null or length(viewer_hash) < 16 or length(viewer_hash) > 128 then
    return;
  end if;
  select * into n from public.night_by_token(token);
  if n.club_id is null then
    return;
  end if;
  insert into public.night_page_views (club_id, viewer_hash)
  values (n.club_id, viewer_hash)
  on conflict do nothing;
end;
$$;
revoke execute on function public.log_night_view(text, text) from public, anon, authenticated;
grant execute on function public.log_night_view(text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Group join link
-- ---------------------------------------------------------------------------

create function public.set_club_area(target_club uuid, area_label text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_club_organizer(target_club);
  if length(trim(coalesce(area_label, ''))) > 40 then
    raise exception 'area label too long' using errcode = '23514';
  end if;
  update public.clubs set area = trim(coalesce(area_label, '')) where id = target_club;
end;
$$;
revoke execute on function public.set_club_area(uuid, text) from public, anon;
grant execute on function public.set_club_area(uuid, text) to authenticated;

create function public.set_club_link_requires_approval(target_club uuid, required boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_club_organizer(target_club);
  update public.clubs set link_requires_approval = coalesce(required, false) where id = target_club;
end;
$$;
revoke execute on function public.set_club_link_requires_approval(uuid, boolean) from public, anon;
grant execute on function public.set_club_link_requires_approval(uuid, boolean) to authenticated;

/*
 * The join-link preview (/j/<token>), for anyone holding the link. Service
 * role, through the group-link edge function. Null for an unknown or
 * switched-off link, or a night that hasn't become a group.
 */
create function public.group_link_preview(token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'name', c.name,
    'host_first_name', coalesce((
      select public.first_name(p.display_name)
        from public.club_members m join public.profiles p on p.id = m.profile_id
       where m.club_id = c.id and m.role = 'host' and m.status = 'active'
       order by m.joined_at limit 1), ''),
    'rhythm', c.rhythm,
    'area', c.area,
    'member_count', (select count(*) from public.club_members m
                      where m.club_id = c.id and m.status = 'active'),
    'requires_approval', c.link_requires_approval)
    from public.clubs c
   where c.link_token = token and c.kind = 'group' and c.link_enabled;
$$;
revoke execute on function public.group_link_preview(text) from public, anon, authenticated;
grant execute on function public.group_link_preview(text) to service_role;

/*
 * Join through the link. Signed in. Auto-joins unless the host requires
 * approval; then the membership is 'pending' and each host is told
 * (outbox 'join_request'). A removed member stays removed.
 */
create function public.join_group_by_link(token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.clubs%rowtype;
  existing public.club_members%rowtype;
  new_status public.member_status;
  caller_name text;
begin
  if caller is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into c from public.clubs
   where link_token = token and kind = 'group' and link_enabled;
  if not found then
    raise exception 'not_found';
  end if;

  insert into public.profiles (id, display_name) values (caller, '') on conflict (id) do nothing;

  select * into existing from public.club_members where club_id = c.id and profile_id = caller;
  if found then
    if existing.status = 'removed' then
      raise exception 'removed_member';
    end if;
    return jsonb_build_object('club_id', c.id, 'status', existing.status, 'already', true);
  end if;

  new_status := case when c.link_requires_approval then 'pending' else 'active' end;
  insert into public.club_members (club_id, profile_id, role, status)
  values (c.id, caller, 'member', new_status)
  on conflict (club_id, profile_id) do nothing;

  if new_status = 'pending' then
    select coalesce(nullif(p.display_name, ''), u.email) into caller_name
      from public.profiles p join auth.users u on u.id = p.id where p.id = caller;
    insert into public.notification_outbox (recipient_id, club_id, kind, payload, dedupe_key)
    select m.profile_id, c.id, 'join_request',
           jsonb_build_object('requester_name', caller_name, 'club_name', c.name),
           'join_request:' || c.id || ':' || caller || ':' || m.profile_id
      from public.club_members m
     where m.club_id = c.id and m.status = 'active' and m.role in ('host', 'co_organizer')
    on conflict (dedupe_key) do nothing;
  end if;

  return jsonb_build_object('club_id', c.id, 'status', new_status, 'already', false);
end;
$$;
revoke execute on function public.join_group_by_link(text) from public, anon;
grant execute on function public.join_group_by_link(text) to authenticated;

create function public.pending_join_requests(target_club uuid)
returns table (profile_id uuid, display_name text, requested_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_club_organizer(target_club);
  return query
    select m.profile_id, coalesce(nullif(p.display_name, ''), 'Someone'), m.joined_at
      from public.club_members m join public.profiles p on p.id = m.profile_id
     where m.club_id = target_club and m.status = 'pending'
     order by m.joined_at;
end;
$$;
revoke execute on function public.pending_join_requests(uuid) from public, anon;
grant execute on function public.pending_join_requests(uuid) to authenticated;

create function public.answer_join_request(target_club uuid, member uuid, approve boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_club_organizer(target_club);
  if approve then
    update public.club_members set status = 'active', joined_at = now()
     where club_id = target_club and profile_id = member and status = 'pending';
  else
    delete from public.club_members
     where club_id = target_club and profile_id = member and status = 'pending';
  end if;
  if not found then
    raise exception 'no such request' using errcode = '23514';
  end if;
end;
$$;
revoke execute on function public.answer_join_request(uuid, uuid, boolean) from public, anon;
grant execute on function public.answer_join_request(uuid, uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- my_mahj_nights: hosts keep a night through its Keep playing window
-- ---------------------------------------------------------------------------
create or replace function public.my_mahj_nights()
returns table (
  club_id      uuid,
  event_id     uuid,
  title        text,
  starts_at    timestamptz,
  ends_at      timestamptz,
  timezone     text,
  area         text,
  link_token   text,
  theme_id     text,
  cancelled    boolean,
  is_host      boolean,
  rsvp_status  text,
  going_count  int,
  seats        int
)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, e.id, coalesce(e.title, c.name), e.starts_at, e.ends_at, c.timezone,
         e.public_area, c.link_token, c.theme_id, e.status = 'cancelled',
         coalesce(m.role in ('host', 'co_organizer'), false),
         r.status::text,
         public.mahj_night_going(e.id), public.mahj_night_seats(e.id)
    from public.clubs c
    join public.events e on e.club_id = c.id and e.event_type = 'mahj_night'
    left join public.club_members m
      on m.club_id = c.id and m.profile_id = auth.uid() and m.status = 'active'
    left join public.event_rsvps r
      on r.event_id = e.id and r.profile_id = auth.uid()
   where c.kind = 'event'
     and auth.uid() is not null
     -- Batch 3: a host keeps a past night through its Keep playing window
     -- (the Home card); everyone else only sees nights still to come.
     and (e.ends_at > now()
          or (m.role in ('host', 'co_organizer') and e.status = 'published'
              and now() < public.night_morning_after(e.ends_at, c.timezone) + interval '14 days'))
     and (m.role in ('host', 'co_organizer')
          or (r.id is not null and r.status <> 'no'))
   order by e.starts_at;
$$;


-- ---------------------------------------------------------------------------
-- join_club_by_code: "Ask me before people join" covers the group code too
-- ---------------------------------------------------------------------------
create or replace function public.join_club_by_code(club_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller     uuid := auth.uid();
  normalized text := upper(regexp_replace(coalesce(club_code, ''), '\s', '', 'g'));
  target     uuid;
  needs_ok   boolean;
  caller_name text;
  membership public.club_members%rowtype;
begin
  if caller is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  -- Before recording the attempt: club_code_attempts.profile_id references
  -- profiles(id), and a caller who has never joined anything yet may have no
  -- profile row at all.
  insert into public.profiles (id, display_name)
  values (caller, '')
  on conflict (id) do nothing;

  perform public.record_club_code_attempt(caller);

  select id, link_requires_approval into target, needs_ok from public.clubs
   where code = normalized and kind = 'group';
  if target is null then
    return null;
  end if;

  select * into membership from public.club_members
   where club_id = target and profile_id = caller;
  if found then
    if membership.status = 'removed' then
      raise exception 'removed_member';
    end if;
    return jsonb_build_object('club_id', target, 'already_member', membership.status = 'active',
                              'pending', membership.status = 'pending');
  end if;

  -- A concurrent second join (double tap) can pass the check above before
  -- the first commits; report it as already_member rather than a raw 23505.
  begin
    insert into public.club_members (club_id, profile_id, role, status)
    values (target, caller, 'member', case when needs_ok then 'pending' else 'active' end::public.member_status);
  exception when unique_violation then
    return jsonb_build_object('club_id', target, 'already_member', true);
  end;

  if needs_ok then
    select coalesce(nullif(p.display_name, ''), u.email) into caller_name
      from public.profiles p join auth.users u on u.id = p.id where p.id = caller;
    insert into public.notification_outbox (recipient_id, club_id, kind, payload, dedupe_key)
    select m.profile_id, target, 'join_request',
           jsonb_build_object('requester_name', caller_name,
                              'club_name', (select name from public.clubs where id = target)),
           'join_request:' || target || ':' || caller || ':' || m.profile_id
      from public.club_members m
     where m.club_id = target and m.status = 'active' and m.role in ('host', 'co_organizer')
    on conflict (dedupe_key) do nothing;
  end if;

  return jsonb_build_object('club_id', target, 'already_member', false, 'pending', needs_ok);
end;
$$;
revoke execute on function public.join_club_by_code(text) from public, anon;
grant execute on function public.join_club_by_code(text) to authenticated;

