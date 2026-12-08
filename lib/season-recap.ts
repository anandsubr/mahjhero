import { supabase } from './supabase';
import { seasonHeading, seasonStatLines, type SeasonLineStats } from './season-recap-lines';
import type { RecapPhoto } from './game-recap';

/**
 * The season recap on a group's Games tab (batch 4c-2). The reader RPC
 * `season_recap_latest` returns null for non-members, after 14 days, and
 * when the group's Recaps setting is off -- the card then shows nothing.
 * The copy comes from season-recap-lines.ts, shared with the share image.
 */

export type SeasonRecapStats = SeasonLineStats & {
  photos: RecapPhoto[];
};

export type SeasonRecap = {
  id: string;
  clubId: string;
  kind: 'season' | 'year';
  label: string;
  stats: SeasonRecapStats;
};

type SeasonRecapRow = {
  id: string;
  club_id: string;
  kind: 'season' | 'year';
  label: string;
  stats: {
    games?: number | null;
    winners?: number | null;
    new_members?: number | null;
    most_hosted?: { names: string[]; count: number } | null;
    photos?: RecapPhoto[] | null;
  } | null;
};

/** The latest recap, null when there is none to show, 'error' when it could not be read. */
export async function fetchSeasonRecap(clubId: string): Promise<SeasonRecap | null | 'error'> {
  try {
    const { data, error } = await supabase.rpc('season_recap_latest', { target_club: clubId });
    if (error) {
      console.error('fetchSeasonRecap failed', error);
      return 'error';
    }
    const row = data as SeasonRecapRow | null;
    if (!row) return null;
    const stats = row.stats ?? {};
    return {
      id: row.id,
      clubId: row.club_id,
      kind: row.kind,
      label: row.label,
      stats: {
        games: stats.games ?? 0,
        winners: stats.winners ?? 0,
        newMembers: stats.new_members ?? 0,
        mostHosted: stats.most_hosted ?? null,
        photos: stats.photos ?? [],
      },
    };
  } catch (cause) {
    console.error('fetchSeasonRecap failed', cause);
    return 'error';
  }
}

/** The card's stat lines: the shared copy, so card and image never drift. */
export function statLines(stats: SeasonLineStats): string[] {
  return seasonStatLines(stats);
}

/** The card's title, and the year recap's subline. */
export function recapHeading(recap: Pick<SeasonRecap, 'kind' | 'label'>): {
  title: string;
  subline: string | null;
} {
  return seasonHeading(recap.kind, recap.label);
}
