/*
 * Pivot batch 3: activation tracking, as plain SQL views (no new SDK).
 *
 * They live in their own `analytics` schema, which is not exposed through
 * the API and is granted to nobody: read them from the SQL editor (or any
 * postgres connection). Every view counts; none lists a person's email.
 *
 *   analytics.nights              one row per Mahj Night, with its numbers
 *   analytics.nights_weekly       created / 4+ attendees / RSVP rate / converted, per week
 *   analytics.active_groups       groups with a game in the last 14 days
 *   analytics.guest_to_host       hosts whose first record was an RSVP
 *   analytics.summary             the headline numbers in one row
 */
create schema if not exists analytics;
revoke all on schema analytics from public, anon, authenticated;

/*
 * One row per Mahj Night (events.event_type = 'mahj_night', not cancelled).
 *   attendees  the host plus yes RSVPs
 *   page_views distinct viewers per day, logged server-side by mahj-night
 *   converted  the night's group had a second game within 30 days
 *              (a night that only became a group, with no game yet, isn't counted)
 */
create view analytics.nights as
select
  e.id                        as event_id,
  c.id                        as club_id,
  e.created_at,
  e.starts_at,
  c.kind = 'group'            as became_group,
  1 + (select count(*) from public.event_rsvps r
        where r.event_id = e.id and r.status = 'going')::int as attendees,
  (select count(*) from public.event_rsvps r
    where r.event_id = e.id and r.status = 'going')::int     as yes_rsvps,
  (select count(*) from public.night_page_views v
    where v.club_id = c.id)::int                            as page_views,
  exists (
    select 1 from public.events g
     where g.club_id = c.id and g.id <> e.id and g.status <> 'cancelled'
       and g.starts_at > e.starts_at
       and g.starts_at <= e.starts_at + interval '30 days') as converted
from public.events e
join public.clubs c on c.id = e.club_id
where e.event_type = 'mahj_night' and e.status <> 'cancelled';

create view analytics.nights_weekly as
select
  date_trunc('week', created_at)::date                         as week,
  count(*)                                                     as nights_created,
  count(*) filter (where attendees >= 4)                       as nights_with_4_plus,
  sum(yes_rsvps)                                               as yes_rsvps,
  sum(page_views)                                              as page_views,
  round(sum(yes_rsvps)::numeric / nullif(sum(page_views), 0), 3) as rsvp_rate,
  count(*) filter (where converted)                            as converted_to_group
from analytics.nights
group by 1
order by 1 desc;

create view analytics.active_groups as
select c.id as club_id, c.created_at, max(e.starts_at) as last_game_at
from public.clubs c
join public.events e on e.club_id = c.id
where c.kind = 'group' and e.status <> 'cancelled'
  and e.starts_at <= now() and e.starts_at > now() - interval '14 days'
group by c.id, c.created_at;

/*
 * People who host something, and whether the first thing they ever did was
 * RSVP to someone else's night (their earliest RSVP comes before they first
 * held a host role).
 */
create view analytics.guest_to_host as
with first_rsvp as (
  select profile_id, min(created_at) as at
    from public.event_rsvps where profile_id is not null group by profile_id
), first_host as (
  select profile_id, min(joined_at) as at
    from public.club_members where role = 'host' group by profile_id
)
select h.profile_id, h.at as first_hosted_at, r.at as first_rsvp_at,
       r.at is not null and r.at < h.at as started_as_guest
  from first_host h left join first_rsvp r using (profile_id);

create view analytics.summary as
select
  (select count(*) from analytics.nights)                              as nights_created,
  (select count(*) from analytics.nights where attendees >= 4)         as nights_with_4_plus,
  (select round(sum(yes_rsvps)::numeric / nullif(sum(page_views), 0), 3)
     from analytics.nights)                                            as rsvp_rate,
  (select count(*) from analytics.nights where converted)              as nights_converted,
  (select round(count(*) filter (where converted)::numeric / nullif(count(*) filter (where starts_at < now()), 0), 3)
     from analytics.nights)                                            as conversion_rate,
  (select count(*) from analytics.active_groups)                       as active_groups,
  (select count(*) from analytics.guest_to_host where started_as_guest) as guest_to_host;

revoke all on all tables in schema analytics from public, anon, authenticated;
