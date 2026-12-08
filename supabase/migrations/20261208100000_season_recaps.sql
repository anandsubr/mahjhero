/*
 * Pivot batch 4c-2: the season recap.
 *
 * At 9am in a group's own timezone on Mar 20, Jun 21, Sep 22 and Dec 21 (the
 * season that just ended) and on April 1 (the twelve months before it), every
 * group that played gets one frozen snapshot of its stats and every active
 * member gets one `season_recap` alert, which deliver-notifications emails.
 * The Games tab shows the newest snapshot for 14 days.
 *
 *   season_recaps              the snapshots. No client reads the table;
 *                              season_recap_latest is the only way in.
 *   season_boundary_due        the boundary whose local 9am fell in
 *                              (at - 2 days, at], or no rows.
 *   season_recap_stats         the stats for one group over [from, to).
 *   create_season_recaps_at    the job's work against a given instant, so
 *                              tests can run it at a fixed boundary.
 *   create_season_recaps       the job: create_season_recaps_at(now()).
 *   season_recap_latest        the card's data, members only, or null.
 *
 * Same shape as queue_game_recaps (20261207120000): the job asks "is a
 * boundary due", never "did it pass in the last hour", so a missed run is
 * caught up by the next. The unique (club_id, kind, period_end) makes a
 * repeated run free, and the 2-day window keeps a deploy, or a group that
 * turns recaps on later, from back-filling old seasons.
 */

create table public.season_recaps (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references public.clubs(id) on delete cascade,
  kind         text not null check (kind in ('season', 'year')),
  label        text not null,
  period_start timestamptz not null,
  period_end   timestamptz not null,
  stats        jsonb not null,
  created_at   timestamptz not null default now(),
  unique (club_id, kind, period_end)
);

alter table public.season_recaps enable row level security;
revoke all on public.season_recaps from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

/*
 * Every candidate boundary in the local year of `at` and the year before
 * (so a window that straddles New Year can't miss one), turned into an
 * instant at 9am local, then kept only if it fell in (at - 2 days, at].
 * Boundaries are at least 12 days apart, so at most one row comes back.
 *
 * Labels name the season that ended, with the boundary's local year:
 * Dec 21 -> "Fall <Y>", Mar 20 -> "Winter <Y>", Jun 21 -> "Spring <Y>",
 * Sep 22 -> "Summer <Y>". A season runs from the previous boundary's 9am;
 * the year runs from 9am on the April 1 before.
 *
 * 9am exists on every date in every zone (DST changes happen overnight), so
 * the local-to-instant conversion is never ambiguous.
 */
create function public.season_boundary_due(tz text, at timestamptz)
returns table (kind text, label text, period_start timestamptz, period_end timestamptz)
language sql
stable
set search_path = public
as $$
  with local_year as (
    select extract(year from ($2 at time zone $1))::int as y
  ),
  boundaries (kind, season, m, d, start_m, start_d, start_year_offset) as (
    values ('season', 'Winter',  3, 20, 12, 21, -1),
           ('season', 'Spring',  6, 21,  3, 20,  0),
           ('season', 'Summer',  9, 22,  6, 21,  0),
           ('season', 'Fall',   12, 21,  9, 22,  0),
           ('year',   null,      4,  1,  4,  1, -1)
  ),
  candidates as (
    select b.kind,
           case when b.kind = 'year' then 'Your year of mahj'
                else b.season || ' ' || yr.y end as label,
           make_timestamp(yr.y + b.start_year_offset, b.start_m, b.start_d, 9, 0, 0)
             at time zone $1 as period_start,
           make_timestamp(yr.y, b.m, b.d, 9, 0, 0) at time zone $1 as period_end
      from boundaries b
      cross join local_year ly
      cross join lateral (values (ly.y), (ly.y - 1)) as yr (y)
  )
  select c.kind, c.label, c.period_start, c.period_end
    from candidates c
   where c.period_end > $2 - interval '2 days'
     and c.period_end <= $2;
$$;
revoke execute on function public.season_boundary_due(text, timestamptz)
  from public, anon, authenticated;

/*
 * games        published games of the group (any type) that ended in the
 *              period
 * winners      distinct people who won a round at those games
 * new_members  active members who joined in the period
 * most_hosted  the top events.host_id count over those games that are open
 *              play, ties up to two first names in name order; null when no
 *              such game had a host
 * photos       up to 4, newest first: group photos (club_media, kind photo)
 *              added in the period
 *
 * Every active member reads the snapshot, so it holds nothing a member
 * couldn't already see. games and winners are bare counts. most_hosted
 * names people, so it skips invite-only games: events RLS hides those from
 * members who aren't on them. Game-thread images are left out on purpose:
 * only the game's players and the organizers can read a game thread.
 */
create function public.season_recap_stats(target_club uuid, from_ts timestamptz, to_ts timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with games as (
    select e.id, e.host_id, e.game_mode
      from public.events e
     where e.club_id = target_club
       and e.status = 'published'
       and e.ends_at >= from_ts
       and e.ends_at < to_ts
  ),
  hosts as (
    select public.first_name(p.display_name) as name, count(*)::int as n
      from games g
      join public.profiles p on p.id = g.host_id
     where g.game_mode = 'open_play'
     group by p.id, p.display_name
    having public.first_name(p.display_name) <> ''
  ),
  top_hosts as (
    select h.name, h.n
      from hosts h
     where h.n = (select max(n) from hosts)
     order by h.name
     limit 2
  ),
  photos as (
    select cm.storage_path as path, cm.created_at
      from public.club_media cm
     where cm.club_id = target_club
       and cm.kind = 'photo'
       and cm.created_at >= from_ts
       and cm.created_at < to_ts
     order by cm.created_at desc, cm.storage_path
     limit 4
  )
  select jsonb_build_object(
    'games', (select count(*)::int from games),
    'winners', (
      select count(distinct tr.winner_profile_id)::int
        from public.table_rounds tr
        join games g on g.id = tr.event_id),
    'new_members', (
      select count(*)::int
        from public.club_members m
       where m.club_id = target_club
         and m.status = 'active'
         and m.joined_at >= from_ts
         and m.joined_at < to_ts),
    'most_hosted', (
      select jsonb_build_object('names', jsonb_agg(t.name order by t.name), 'count', max(t.n))
        from top_hosts t
      having count(*) > 0),
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object('bucket', 'club-media', 'path', p.path)
                       order by p.created_at desc, p.path)
        from photos p), '[]'::jsonb)
  );
$$;
revoke execute on function public.season_recap_stats(uuid, timestamptz, timestamptz)
  from public, anon, authenticated;

/*
 * Returns the number of snapshots created. A group with no games in the
 * period gets no snapshot and no alert. Alerts are queued only when this
 * run's insert actually created the snapshot, so a second run (or a
 * concurrent one) queues nothing; the dedupe_key backs that up.
 *
 * The rows are left `sent_at` null so deliver-notifications emails them.
 * outbox_expires_at gives an event-less row 24 hours, and outbox_quiet_class
 * puts this kind in its `never_held` default, so a member's quiet hours
 * never hold it past that; the drain runs every minute.
 *
 * A period that already has its snapshot (one of the same kind ending
 * within 3 days, so a timezone change mid-window doesn't count as a new
 * period) is skipped before any stats are computed, so the hourly runs
 * after the first in each 2-day window are cheap.
 *
 * Each club's work runs in its own exception block: a club that fails (for
 * example a stored timezone the server no longer recognizes -- tzdata does
 * retire zones) is skipped with a warning and rolled back on its own, and
 * every other group still gets its recap.
 */
create function public.create_season_recaps_at(at timestamptz)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  at_ts timestamptz := $1;
  c record;
  b record;
  st jsonb;
  rid uuid;
  made int := 0;
begin
  for c in
    select cl.id, cl.timezone
      from public.clubs cl
     where cl.kind = 'group' and cl.recaps_enabled
     order by cl.id
  loop
    begin
      for b in select * from public.season_boundary_due(c.timezone, at_ts) loop
        -- Within 3 days, not equal: a host who changes the group's
        -- timezone inside the window moves 9am, and so period_end, and
        -- must not get a second snapshot and a second round of alerts.
        -- Boundaries of one kind are months apart, so this never hides a
        -- real one.
        continue when exists (
          select 1 from public.season_recaps r
           where r.club_id = c.id and r.kind = b.kind
             and r.period_end between b.period_end - interval '3 days'
                                  and b.period_end + interval '3 days');

        st := public.season_recap_stats(c.id, b.period_start, b.period_end);
        continue when coalesce((st->>'games')::int, 0) = 0;

        rid := null;
        insert into public.season_recaps (club_id, kind, label, period_start, period_end, stats)
        values (c.id, b.kind, b.label, b.period_start, b.period_end, st)
        on conflict (club_id, kind, period_end) do nothing
        returning id into rid;

        continue when rid is null;

        insert into public.notification_outbox
          (recipient_id, club_id, event_id, kind, payload, dedupe_key)
        select m.profile_id,
               c.id,
               null,
               'season_recap',
               jsonb_build_object(
                 'season_recap_id', rid,
                 'kind',            b.kind,
                 'label',           b.label,
                 'games',           st->'games',
                 'winners',         st->'winners'),
               'season_recap:' || rid::text || ':' || m.profile_id::text
          from public.club_members m
         where m.club_id = c.id
           and m.status = 'active'
        on conflict (dedupe_key) do nothing;

        made := made + 1;
      end loop;
    exception when others then
      raise warning 'create_season_recaps: club % skipped: % (%)', c.id, sqlerrm, sqlstate;
    end;
  end loop;

  return made;
end;
$$;
revoke execute on function public.create_season_recaps_at(timestamptz)
  from public, anon, authenticated;

create function public.create_season_recaps()
returns integer
language sql
security definer
set search_path = public
as $$
  select public.create_season_recaps_at(now());
$$;
revoke execute on function public.create_season_recaps()
  from public, anon, authenticated;

-- Hourly at :07. Guarded unschedule so `db reset` and re-runs are not an error.
do $$
begin
  perform cron.unschedule('create-season-recaps');
exception
  when others then
    null;
end;
$$;

select cron.schedule(
  'create-season-recaps',
  '7 * * * *',
  $$select public.create_season_recaps()$$
);

-- ---------------------------------------------------------------------------
-- The reader
-- ---------------------------------------------------------------------------

/*
 * The newest snapshot of the group made in the last 14 days, for an active
 * member, or null. Null too while the group has recaps off: the one switch
 * covers both recaps, and off hides the card.
 *
 * stats.photos is rebuilt at read time from the frozen list, in its stored
 * order, keeping only entries whose club_media row still exists (same
 * storage_path, the snapshot's group, kind photo) and whose uploader the
 * caller hasn't blocked. A photo removed by resolve_report then leaves the
 * card at once, and the snapshot honors blocks as club_media_select_member
 * does. The block check is inline against user_blocks with
 * (select auth.uid()), as the definer readers in 20261122110000 do
 * (fetch_thread_messages and friends); auth.uid() reads the request's JWT
 * claims, so it is the caller even inside security definer.
 */
create function public.season_recap_latest(target_club uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'id',      r.id,
           'club_id', r.club_id,
           'kind',    r.kind,
           'label',   r.label,
           'stats',   jsonb_set(r.stats, '{photos}', coalesce((
             select jsonb_agg(ph.value order by ph.ord)
               from jsonb_array_elements(coalesce(r.stats->'photos', '[]'::jsonb))
                    with ordinality as ph (value, ord)
              where exists (
                select 1 from public.club_media cm
                 where cm.storage_path = ph.value->>'path'
                   and cm.club_id = r.club_id
                   and cm.kind = 'photo'
                   and not exists (
                     select 1 from public.user_blocks ub
                      where ub.blocker_id = (select auth.uid())
                        and ub.blocked_id = cm.uploaded_by))), '[]'::jsonb)))
    from public.season_recaps r
    join public.clubs c on c.id = r.club_id
   where r.club_id = target_club
     and c.recaps_enabled
     and r.created_at > now() - interval '14 days'
     and exists (
       select 1 from public.club_members m
        where m.club_id = target_club
          and m.profile_id = auth.uid()
          and m.status = 'active')
   order by r.created_at desc, r.period_end desc
   limit 1;
$$;
revoke execute on function public.season_recap_latest(uuid) from public, anon;
grant execute on function public.season_recap_latest(uuid) to authenticated;
