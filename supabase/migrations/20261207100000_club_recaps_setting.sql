/*
 * Pivot batch 4c-1: groups can switch the game recap off.
 *
 * clubs.recaps_enabled defaults to on. set_club_recaps_enabled is the
 * organizer-only switch, shaped like set_club_puzzle_enabled.
 */
alter table public.clubs
  add column recaps_enabled boolean not null default true;

create function public.set_club_recaps_enabled(target_club uuid, enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_club_organizer(target_club);
  update public.clubs set recaps_enabled = coalesce(enabled, true) where id = target_club;
end;
$$;
revoke execute on function public.set_club_recaps_enabled(uuid, boolean) from public, anon;
grant execute on function public.set_club_recaps_enabled(uuid, boolean) to authenticated;
