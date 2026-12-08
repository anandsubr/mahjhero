/*
 * Pivot batch 4c-1: the game recap's share image.
 *
 * A story-sized picture of a regular group game, drawn by
 * api/recap/game/[eventId].ts from the night-recap edge function, the way
 * the Mahj Night recap image is. An <img> can't send a session, so a
 * signed-in player first gets a short-lived key scoped to the one game.
 *
 *   recap_keys.event_id   a game key's game. A Mahj Night's key (from
 *                         issue_recap_key) keeps it null and opens no game.
 *   game_recap_photo      \
 *   game_recap_winners     > game_recap's picks, pulled out so the image
 *   game_recap_next       /  shows the same thing. game_recap is redefined
 *                            to call them; its output is unchanged.
 *   issue_game_recap_key  service role: a 1-hour key for a viewer
 *                         game_recap_allowed lets in, once the recap is due.
 *   game_recap_image      service role: the image's data, for an allowed
 *                         viewer or a live key for this game; null otherwise.
 *                         Photos are storage paths for the edge function to
 *                         sign. With a key alone there is no viewer, so an
 *                         invite-only next game is left out.
 */

alter table public.recap_keys
  add column event_id uuid null references public.events(id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

/*
 * The game's photo: the newest image in its message thread, else the newest
 * group photo added between the start and the morning after. Null if none.
 */
create function public.game_recap_photo(target_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select jsonb_build_object('bucket', 'message-images', 'path', a.storage_path)
       from public.message_attachments a
       join public.message_threads t on t.id = a.thread_id
      where t.event_id = e.id
      order by a.created_at desc, a.sort_order desc
      limit 1),
    (select jsonb_build_object('bucket', 'club-media', 'path', cm.storage_path)
       from public.club_media cm
      where cm.club_id = e.club_id and cm.kind = 'photo'
        and cm.created_at between e.starts_at and public.game_recap_due_at(e.id)
      order by cm.created_at desc
      limit 1))
    from public.events e
   where e.id = target_event;
$$;
revoke execute on function public.game_recap_photo(uuid) from public, anon, authenticated;

/* The top three winners by wins: [{name, wins}]. Never points. */
create function public.game_recap_winners(target_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', w.name, 'wins', w.wins)
                            order by w.wins desc, w.name, w.id), '[]'::jsonb)
    from (
      select p.id, public.first_name(p.display_name) as name, count(*) as wins
        from public.table_rounds tr
        join public.profiles p on p.id = tr.winner_profile_id
       where tr.event_id = target_event
       group by p.id, p.display_name
       order by count(*) desc, public.first_name(p.display_name), p.id
       limit 3
    ) w;
$$;
revoke execute on function public.game_recap_winners(uuid) from public, anon, authenticated;

/*
 * The group's earliest published game after this one that hasn't started
 * yet and that `viewer` could see anyway: an open game, or any game for an
 * organizer or someone with an active booking on it (as events RLS reads it,
 * through is_club_organizer and event_has_my_active_booking). A null viewer
 * sees open games only. {id, starts_at, host_name} or null.
 */
create function public.game_recap_next(target_event uuid, viewer uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'id',        nx.id,
           'starts_at', nx.starts_at,
           'host_name', nullif(public.first_name(h.display_name), ''))
    from public.events e
    join public.events nx on nx.club_id = e.club_id
    left join public.profiles h on h.id = nx.host_id
   where e.id = target_event
     and nx.status = 'published'
     and nx.starts_at > e.starts_at
     and nx.starts_at > now()
     and (nx.game_mode = 'open_play'
          or public.is_club_organizer_of(e.club_id, viewer)
          or exists (
            select 1 from public.bookings b
             where b.event_id = nx.id and b.profile_id = viewer
               and b.status in ('confirmed', 'waitlisted', 'invited')))
   order by nx.starts_at
   limit 1;
$$;
revoke execute on function public.game_recap_next(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The in-app recap, now built on the helpers (same output as 20261207110000)
-- ---------------------------------------------------------------------------

create or replace function public.game_recap(target_event uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  e public.events%rowtype;
  c public.clubs%rowtype;
  due timestamptz;
begin
  due := public.game_recap_due_at(target_event);
  if due is null or now() < due
     or not public.game_recap_allowed(target_event, auth.uid()) then
    return null;
  end if;

  select * into e from public.events where id = target_event;
  select * into c from public.clubs where id = e.club_id;

  return jsonb_build_object(
    'event_id',   e.id,
    'club_id',    c.id,
    'timezone',   c.timezone,
    'milestones', to_jsonb(public.game_milestones(e.id)),
    'winners',    public.game_recap_winners(e.id),
    'photo',      public.game_recap_photo(e.id),
    'next_game',  public.game_recap_next(e.id, auth.uid())
  );
end;
$$;
revoke execute on function public.game_recap(uuid) from public, anon;
grant execute on function public.game_recap(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The share image (service role only)
-- ---------------------------------------------------------------------------

/*
 * A 1-hour key for the image, scoped to the game. Null unless the recap is
 * due and `viewer` may see it. The edge function verifies `viewer` from the
 * caller's JWT first.
 */
create function public.issue_game_recap_key(target_event uuid, viewer uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  due timestamptz;
  k text;
begin
  due := public.game_recap_due_at(target_event);
  if due is null or now() < due
     or not public.game_recap_allowed(target_event, viewer) then
    return null;
  end if;
  delete from public.recap_keys where expires_at < now();
  insert into public.recap_keys (club_id, event_id)
  select e.club_id, e.id from public.events e where e.id = target_event
  returning key into k;
  return k;
end;
$$;
revoke execute on function public.issue_game_recap_key(uuid, uuid) from public, anon, authenticated;
grant execute on function public.issue_game_recap_key(uuid, uuid) to service_role;

/*
 * What the share image shows, or null. Allowed for a viewer
 * game_recap_allowed lets in, or a live key issued for this very game (a
 * Mahj Night's club-wide key has no event and never matches).
 */
create function public.game_recap_image(target_event uuid, viewer uuid, recap_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  e public.events%rowtype;
  c public.clubs%rowtype;
  due timestamptz;
  viewer_allowed boolean;
  nx jsonb;
  photo jsonb;
begin
  due := public.game_recap_due_at(target_event);
  if due is null or now() < due then
    return null;
  end if;
  viewer_allowed := public.game_recap_allowed(target_event, viewer);
  if not viewer_allowed and not (recap_key is not null and exists (
    select 1 from public.recap_keys k
     where k.key = recap_key and k.event_id = target_event and k.expires_at > now())) then
    return null;
  end if;

  select * into e from public.events where id = target_event;
  select * into c from public.clubs where id = e.club_id;
  nx := public.game_recap_next(e.id, case when viewer_allowed then viewer end);
  photo := public.game_recap_photo(e.id);

  return jsonb_build_object(
    'group_name', c.name,
    'starts_at',  e.starts_at,
    'timezone',   c.timezone,
    'theme_id',   c.theme_id,
    'milestones', to_jsonb(public.game_milestones(e.id)),
    'winners',    public.game_recap_winners(e.id),
    'photos',     case when photo is null then '[]'::jsonb else jsonb_build_array(photo) end,
    'next_game',  case when nx is null then null
                       else jsonb_build_object('starts_at', nx->'starts_at', 'host_name', nx->'host_name') end
  );
end;
$$;
revoke execute on function public.game_recap_image(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.game_recap_image(uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- night_recap: a game key never opens a Mahj Night recap
-- ---------------------------------------------------------------------------

/*
 * As in 20261130100000, with one change: only a club-wide key (event_id
 * null, from issue_recap_key) is accepted. A group made from a Mahj Night
 * keeps its link_token, so without this a key issued for one of its games
 * would open the night's recap too.
 */
create or replace function public.night_recap(token text, secret text, viewer uuid, recap_key text)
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
     where k.key = recap_key and k.club_id = n.club_id and k.event_id is null
       and k.expires_at > now()) then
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
