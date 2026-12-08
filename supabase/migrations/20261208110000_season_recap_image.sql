/*
 * Pivot batch 4c-2: the season recap's share image.
 *
 * A story-sized picture of a group's season (or year) recap, drawn by
 * api/recap/season/[id].ts from the night-recap edge function, the way the
 * game recap image is (20261207130000). An <img> can't send a session, so a
 * signed-in member first gets a short-lived key scoped to the one snapshot.
 *
 *   recap_keys.season_recap_id  a season key's snapshot. Night and game keys
 *                               keep it null and open no season image.
 *   issue_season_recap_key      service role: a 1-hour key for an active
 *                               member of the snapshot's group, while the
 *                               group has recaps on.
 *   season_recap_image          service role: the image's data, for an
 *                               active member or a live key for this very
 *                               snapshot, while recaps are on; null
 *                               otherwise. Photos stay
 *                               storage paths inside `stats` for the edge
 *                               function to sign.
 *   night_recap                 redefined: a season key never opens a Mahj
 *                               Night recap.
 *
 * game_recap_image needs no change: its key check is
 * `k.event_id = target_event`, and a season key's event_id is null.
 */

alter table public.recap_keys
  add column season_recap_id uuid null references public.season_recaps(id) on delete cascade;

-- ---------------------------------------------------------------------------
-- The share image (service role only)
-- ---------------------------------------------------------------------------

/*
 * A 1-hour key for the image, scoped to the snapshot. Null unless `viewer`
 * is an active member of its group and the group has recaps on. The edge function verifies `viewer`
 * from the caller's JWT first.
 */
create function public.issue_season_recap_key(target uuid, viewer uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  k text;
begin
  if viewer is null or not exists (
    select 1 from public.season_recaps r
      join public.clubs c on c.id = r.club_id
      join public.club_members m on m.club_id = r.club_id
     where r.id = target and c.recaps_enabled
       and m.profile_id = viewer and m.status = 'active') then
    return null;
  end if;
  delete from public.recap_keys where expires_at < now();
  insert into public.recap_keys (club_id, season_recap_id)
  select r.club_id, r.id from public.season_recaps r where r.id = target
  returning key into k;
  return k;
end;
$$;
revoke execute on function public.issue_season_recap_key(uuid, uuid) from public, anon, authenticated;
grant execute on function public.issue_season_recap_key(uuid, uuid) to service_role;

/*
 * What the share image shows, or null. Null while the group has recaps
 * off (as game_recap_image is, through game_recap_due_at). Otherwise
 * allowed for an active member of the snapshot's group, or a live key issued for this very snapshot (a night's
 * club-wide key and a game's key have no season_recap_id and never match).
 * The stats are the frozen snapshot, so the image matches the card, less
 * any photo whose club_media row has since been removed.
 */
create function public.season_recap_image(target uuid, viewer uuid, recap_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r public.season_recaps%rowtype;
  c public.clubs%rowtype;
begin
  select * into r from public.season_recaps where id = target;
  if r.id is null then
    return null;
  end if;
  select * into c from public.clubs where id = r.club_id;
  -- The Recaps switch closes the image too, keys already issued included.
  if not c.recaps_enabled then
    return null;
  end if;
  if not (
    (viewer is not null and exists (
      select 1 from public.club_members m
       where m.club_id = r.club_id and m.profile_id = viewer and m.status = 'active'))
    or (recap_key is not null and exists (
      select 1 from public.recap_keys k
       where k.key = recap_key and k.season_recap_id = target and k.expires_at > now()))) then
    return null;
  end if;

  -- Photos whose club_media row is gone (resolve_report deletes it) drop
  -- out, stored order kept, as in season_recap_latest. No block check: on
  -- the key path the viewer isn't known.
  return jsonb_build_object(
    'kind',       r.kind,
    'label',      r.label,
    'group_name', c.name,
    'theme_id',   c.theme_id,
    'stats',      jsonb_set(r.stats, '{photos}', coalesce((
      select jsonb_agg(ph.value order by ph.ord)
        from jsonb_array_elements(coalesce(r.stats->'photos', '[]'::jsonb))
             with ordinality as ph (value, ord)
       where exists (
         select 1 from public.club_media cm
          where cm.storage_path = ph.value->>'path'
            and cm.club_id = r.club_id
            and cm.kind = 'photo')), '[]'::jsonb))
  );
end;
$$;
revoke execute on function public.season_recap_image(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.season_recap_image(uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- night_recap: a season key never opens a Mahj Night recap
-- ---------------------------------------------------------------------------

/*
 * As in 20261207130000, with one change: the key check also requires
 * `k.season_recap_id is null`, so only a club-wide key from issue_recap_key
 * is accepted. A group made from a Mahj Night keeps its link_token, so
 * without this a key issued for one of its season recaps would open the
 * night's recap too.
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
       and k.season_recap_id is null and k.expires_at > now()) then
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
