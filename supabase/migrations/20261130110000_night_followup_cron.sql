/*
 * Pivot batch 3: the morning-after email (supabase/functions/night-followup).
 *
 * The same pattern as 20260826090000_schedule_notification_drain.sql: the
 * function URL and the shared secret come from public.app_config, which
 * ships empty, so an unconfigured environment (a fresh local reset) makes
 * no outbound HTTP at all. night-followup checks the x-drain-secret header
 * itself (verify_jwt = false in config.toml).
 *
 * Every 15 minutes: a night's follow-up is due from 8am the morning after
 * in its own timezone, so a quarter hour is close enough to "breakfast"
 * for every timezone, and due_night_followups / mark_night_followup_sent
 * make a repeat run a no-op.
 */
do $$
begin
  perform cron.unschedule('night-followup');
exception
  when others then
    null;
end;
$$;

select cron.schedule(
  'night-followup',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := (select value from public.app_config where key = 'functions_url')
           || '/night-followup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-drain-secret',
      (select value from public.app_config where key = 'drain_secret')),
    body := '{}'::jsonb
  )
  where exists (select 1 from public.app_config where key = 'functions_url')
    and exists (select 1 from public.app_config where key = 'drain_secret')
  $$
);
