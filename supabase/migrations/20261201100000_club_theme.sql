/*
 * Pivot batch 4a: a group's theme. clubs.theme_id has existed since batch 1
 * (Mahj Nights set it at creation); this lets a host choose one for a group
 * from Group settings. The id is checked for shape here (the column's own
 * constraint); which themes exist is the app's list (lib/themes.ts). An
 * empty value clears it, which means "no theme" (no header art).
 */
create function public.set_club_theme(target_club uuid, theme text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_club_organizer(target_club);
  update public.clubs set theme_id = nullif(trim(coalesce(theme, '')), '')
   where id = target_club;
end;
$$;
revoke execute on function public.set_club_theme(uuid, text) from public, anon;
grant execute on function public.set_club_theme(uuid, text) to authenticated;
