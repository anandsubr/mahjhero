/*
 * Pivot batch 4a: the cue-card drawer opens by itself for players who
 * ticked "I'm new" when they RSVP'd to a Mahj Night. event_rsvps is closed
 * to signed-in users (everything goes through definer functions), so this
 * answers just that one question about the caller's own RSVP. An RSVP is
 * linked to the account by claim_my_rsvps at sign-in.
 */
create function public.my_event_rsvp_is_beginner(target_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select r.is_beginner from public.event_rsvps r
     where r.event_id = target_event and r.profile_id = auth.uid() and r.status <> 'no'
  ), false);
$$;
revoke execute on function public.my_event_rsvp_is_beginner(uuid) from public, anon;
grant execute on function public.my_event_rsvp_is_beginner(uuid) to authenticated;
