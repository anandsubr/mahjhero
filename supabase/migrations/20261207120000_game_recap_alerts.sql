/*
 * The morning-after alert for a group game (batch 4c-1).
 *
 * Every 15 minutes this looks for games whose recap has come due (see
 * game_recap_due_at) and gives each confirmed player one `game_recap` row in
 * notification_outbox. The row is in-app only: it is inserted already
 * `sent_at = now()`, and claim_notification_batch only claims rows where
 * sent_at is null, so nothing is ever emailed or pushed. fetch_my_notifications
 * does not look at sent_at, so the alert shows in the Alerts feed.
 *
 * Same shape as queue_event_reminders (20260826080000): the job asks "is the
 * recap due", never "did it come due in the last 15 minutes", and the
 * dedupe_key makes a repeated or catching-up run free. The two-day cap keeps
 * a game that ended long ago, or a group that turns recaps on later, from
 * being backfilled with stale alerts.
 *
 * Only games that ended in the last four days are looked at (the morning
 * after is at most about a day and a half after the end, plus the two-day
 * window), so a run never scans every event; events_regular_ends_idx serves
 * that filter. Only players who are still active members get the alert.
 */
create index events_regular_ends_idx on public.events (ends_at)
  where event_type = 'regular' and status = 'published';

create function public.queue_game_recaps()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  queued int;
begin
  insert into public.notification_outbox
    (recipient_id, club_id, event_id, kind, payload, dedupe_key, sent_at)
  select b.profile_id,
         e.club_id,
         e.id,
         'game_recap',
         '{}'::jsonb,
         'game_recap:' || e.id::text || ':' || b.profile_id::text,
         now()
    from public.events e
    cross join lateral (select public.game_recap_due_at(e.id) as due_at) d
    join public.bookings b
      on b.event_id = e.id
     and b.status = 'confirmed'
    join public.club_members m
      on m.club_id = e.club_id
     and m.profile_id = b.profile_id
     and m.status = 'active'
   where e.event_type = 'regular'
     and e.status = 'published'
     and e.ends_at <= now()
     and e.ends_at > now() - interval '4 days'
     and d.due_at is not null
     and now() >= d.due_at
     and now() < d.due_at + interval '2 days'
  on conflict (dedupe_key) do nothing;

  get diagnostics queued = row_count;
  return queued;
end;
$$;

revoke execute on function public.queue_game_recaps()
  from public, anon, authenticated;

-- Guarded unschedule so `db reset` and re-runs are not an error.
do $$
begin
  perform cron.unschedule('queue-game-recaps');
exception
  when others then
    null;
end;
$$;

select cron.schedule(
  'queue-game-recaps',
  '*/15 * * * *',
  $$select public.queue_game_recaps()$$
);
