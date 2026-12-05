import { supabase } from './supabase';
import { findTheme } from './themes';

/**
 * A group's theme (pivot batch 4a): `clubs.theme_id`, which Mahj Nights
 * have set since batch 2. A group with a theme shows its art band in the
 * header; one without shows none. Organizers choose it in Group settings
 * through `set_club_theme` (supabase/migrations/20261201100000_club_theme.sql),
 * which also clears it when given ''.
 */

/** The group's theme id, or null for none, unknown, or a failed read. */
export async function fetchClubTheme(clubId: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.from('clubs').select('theme_id').eq('id', clubId).single();
    if (error) {
      console.error('fetchClubTheme failed', error);
      return null;
    }
    const id = (data as { theme_id?: string | null } | null)?.theme_id ?? null;
    // An id this build doesn't know draws nothing rather than a fallback.
    return findTheme(id) ? id : null;
  } catch (cause) {
    console.error('fetchClubTheme failed', cause);
    return null;
  }
}

/** Sets the group's theme; null clears it. Organizers only (the RPC checks). */
export async function setClubTheme(clubId: string, themeId: string | null): Promise<boolean> {
  const { error } = await supabase.rpc('set_club_theme', { target_club: clubId, theme: themeId ?? '' });
  if (error) {
    console.error('setClubTheme failed', error);
    return false;
  }
  return true;
}
