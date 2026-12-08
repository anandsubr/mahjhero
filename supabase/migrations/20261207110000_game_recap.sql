/*
 * Pivot batch 4c-1: the game recap.
 *
 * The morning after a regular group game, the people who played (and the
 * group's organizers) see who won, a photo, what's next and a few milestone
 * lines. game_recap is the members-only read; the rest are internal helpers
 * the alert job and the share image build on.
 *
 *   game_recap_due_at    when the recap appears, or null if the game never
 *                        gets one (not a regular published game of a group
 *                        with recaps on, or nobody confirmed).
 *   game_recap_allowed   active member with a confirmed booking on the game,
 *                        or an organizer of its group (is_club_organizer_of).
 *                        Takes the viewer so a service-role caller can ask
 *                        on someone's behalf.
 *   game_milestones      the celebration lines, in display order: game
 *                        count, one year, first wins, newcomers. Never a
 *                        rank, a points total or a streak.
 *   game_recap           the card's data, or null.
 */

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

create function public.game_recap_due_at(target_event uuid)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select public.night_morning_after(e.ends_at, c.timezone)
    from public.events e
    join public.clubs c on c.id = e.club_id
   where e.id = target_event
     and e.event_type = 'regular'
     and e.status = 'published'
     and c.kind = 'group'
     and c.recaps_enabled
     and exists (
       select 1 from public.bookings b
        where b.event_id = e.id and b.status = 'confirmed');
$$;
revoke execute on function public.game_recap_due_at(uuid) from public, anon, authenticated;

/* Asked of a given viewer, not auth.uid(), so the alert job can ask too. */
create function public.game_recap_allowed(target_event uuid, viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select viewer is not null and exists (
    select 1
      from public.events e
     where e.id = target_event
       and (public.is_club_organizer_of(e.club_id, viewer)
            or exists (
              select 1
                from public.club_members m
                join public.bookings b
                  on b.event_id = e.id and b.profile_id = m.profile_id
               where m.club_id = e.club_id and m.profile_id = viewer
                 and m.status = 'active' and b.status = 'confirmed')));
$$;
revoke execute on function public.game_recap_allowed(uuid, uuid) from public, anon, authenticated;

/* game_milestones asks "has this person won in this group before" per winner. */
create index table_rounds_club_winner_idx on public.table_rounds (club_id, winner_profile_id);

create function public.game_milestones(target_event uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  e public.events%rowtype;
  first_start timestamptz;
  game_count int;
  lines text[] := '{}';
  names text[];
  n int;
begin
  select * into e from public.events where id = target_event;
  if e.id is null then
    return lines;
  end if;

  select min(x.starts_at) into first_start
    from public.events x
   where x.club_id = e.club_id and x.status = 'published';

  -- The group's 10th, 25th or 50th game (any type: a converted night is game 1).
  select count(*) into game_count
    from public.events x
   where x.club_id = e.club_id and x.status = 'published' and x.ends_at <= e.ends_at;
  if game_count in (10, 25, 50) then
    lines := lines || format('The group''s %sth game!', game_count);
  end if;

  -- The first game at least a year after the group's first game.
  if e.starts_at >= first_start + interval '1 year' and not exists (
    select 1 from public.events x
     where x.club_id = e.club_id and x.status = 'published'
       and x.starts_at < e.starts_at
       and x.starts_at >= first_start + interval '1 year') then
    lines := lines || 'One year of games together!'::text;
  end if;

  -- A first win in this group, at most three, most wins first.
  lines := lines || array(
    select case when w.new_player
                then format('First win for %s, who joined as a new player!', w.name)
                else format('First win for %s!', w.name) end
      from (
        select public.first_name(p.display_name) as name,
               count(*) as wins,
               p.id,
               coalesce(p.skill_level = 'beginner', false) or exists (
                 select 1 from public.event_rsvps r
                   join public.events ne on ne.id = r.event_id
                  where r.profile_id = p.id and r.is_beginner
                    and ne.club_id = e.club_id and ne.event_type = 'mahj_night') as new_player
          from public.table_rounds tr
          join public.profiles p on p.id = tr.winner_profile_id
         where tr.event_id = e.id
           and not exists (
             select 1 from public.table_rounds pr
               join public.events pe on pe.id = pr.event_id
              where pr.club_id = e.club_id
                and pr.winner_profile_id = tr.winner_profile_id
                and pe.starts_at < e.starts_at)
         group by p.id, p.display_name, p.skill_level
        having public.first_name(p.display_name) <> ''
         order by count(*) desc, public.first_name(p.display_name), p.id
         limit 3
      ) w
     order by w.wins desc, w.name, w.id);

  -- Confirmed players, still active members, whose first game with the group
  -- this is. Founding members (joined by the first game) and anyone who
  -- already came to an earlier event, Mahj Night guests included, are not new.
  select array_agg(x.name order by x.name, x.id) into names
    from (
      select distinct p.id, public.first_name(p.display_name) as name
        from public.bookings b
        join public.profiles p on p.id = b.profile_id
        join public.club_members m
          on m.club_id = e.club_id and m.profile_id = b.profile_id and m.status = 'active'
       where b.event_id = e.id and b.status = 'confirmed'
         and m.joined_at > first_start
         and not exists (
           select 1 from public.bookings pb
             join public.events pe on pe.id = pb.event_id
            where pb.club_id = e.club_id and pb.profile_id = b.profile_id
              and pb.status = 'confirmed' and pe.status = 'published'
              and pe.starts_at < e.starts_at)
         and not exists (
           select 1 from public.event_rsvps r
             join public.events re on re.id = r.event_id
            where re.club_id = e.club_id and r.profile_id = b.profile_id
              and r.status = 'going' and re.starts_at < e.starts_at)
    ) x
   where x.name <> '';

  n := coalesce(cardinality(names), 0);
  if n > 0 then
    lines := lines || format('First game with the group: %s. Welcome!',
      case
        when n = 1 then names[1]
        when n = 2 then names[1] || ' and ' || names[2]
        when n = 3 then names[1] || ', ' || names[2] || ' and ' || names[3]
        else names[1] || ', ' || names[2] || ', ' || names[3] || ' and ' || (n - 3) || ' more'
      end);
  end if;

  return lines;
end;
$$;
revoke execute on function public.game_milestones(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The recap
-- ---------------------------------------------------------------------------

/*
 * Null until the morning after, and for anyone game_recap_allowed refuses.
 * The next game is the group's earliest published game after this one that
 * hasn't started yet and that the caller could see anyway (events RLS hides
 * an invite-only game from members who aren't on it).
 */
create function public.game_recap(target_event uuid)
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
    'winners', (
      select coalesce(jsonb_agg(jsonb_build_object('name', w.name, 'wins', w.wins)
                                order by w.wins desc, w.name, w.id), '[]'::jsonb)
        from (
          select p.id, public.first_name(p.display_name) as name, count(*) as wins
            from public.table_rounds tr
            join public.profiles p on p.id = tr.winner_profile_id
           where tr.event_id = e.id
           group by p.id, p.display_name
           order by count(*) desc, public.first_name(p.display_name), p.id
           limit 3
        ) w
    ),
    'photo', coalesce(
      (select jsonb_build_object('bucket', 'message-images', 'path', a.storage_path)
         from public.message_attachments a
         join public.message_threads t on t.id = a.thread_id
        where t.event_id = e.id
        order by a.created_at desc, a.sort_order desc
        limit 1),
      (select jsonb_build_object('bucket', 'club-media', 'path', cm.storage_path)
         from public.club_media cm
        where cm.club_id = c.id and cm.kind = 'photo'
          and cm.created_at between e.starts_at and due
        order by cm.created_at desc
        limit 1)
    ),
    'next_game', (
      select jsonb_build_object(
               'id',        nx.id,
               'starts_at', nx.starts_at,
               'host_name', nullif(public.first_name(h.display_name), ''))
        from public.events nx
        left join public.profiles h on h.id = nx.host_id
       where nx.club_id = c.id and nx.status = 'published'
         and nx.starts_at > e.starts_at
         and nx.starts_at > now()
         and (nx.game_mode = 'open_play'
              or public.is_club_organizer(c.id)
              or public.event_has_my_active_booking(nx.id))
       order by nx.starts_at
       limit 1
    )
  );
end;
$$;
revoke execute on function public.game_recap(uuid) from public, anon;
grant execute on function public.game_recap(uuid) to authenticated;
