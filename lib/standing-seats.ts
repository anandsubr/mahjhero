import { GENERIC_ERROR } from './constants';
import { supabase } from './supabase';
import { fetchRoster } from './clubs';
import type { SeriesFrequency } from './events';

/**
 * Standing seats (pivot batch 4b-1;
 * supabase/migrations/20261205120000_standing_seats.sql): a member holds a
 * seat in every game of a repeating series. Every wrapper returns `{ error }`
 * and never rejects.
 */

export type StandingSeats = {
  holders: { profileId: string; name: string }[];
  /** null = unlimited. */
  limit: number | null;
};

const ERROR_MESSAGES: Record<string, string> = {
  '42501': "You can't change standing seats here.",
};

/** These share SQLSTATE 23514, so they match on the raised text. */
const REFUSALS: { contains: string; message: string }[] = [
  { contains: 'standing seats full', message: 'Standing seats are full.' },
  { contains: 'invite_only', message: "This game is invite-only, so seats can't be held." },
  { contains: 'this series has ended', message: 'This series has ended.' },
];

function readableError(error: { code?: string; message?: string } | null | undefined): string {
  const text = error?.message ?? '';
  const refusal = REFUSALS.find((candidate) => text.includes(candidate.contains));
  if (refusal) return refusal.message;
  return (error?.code && ERROR_MESSAGES[error.code]) || GENERIC_ERROR;
}

/** The button copy for a series' frequency. */
export function standingSeatLabel(frequency: SeriesFrequency): string {
  if (frequency === 'weekly') return 'Hold my seat every week';
  if (frequency === 'biweekly') return 'Hold my seat every other week';
  return 'Hold my seat every month';
}

/**
 * Who holds a standing seat in the series, and how many may. Names come from
 * the roster (`club_roster`): `profiles` is readable only by its owner.
 * Null if it could not be read.
 */
export async function fetchStandingSeats(
  seriesId: string,
  clubId: string,
): Promise<StandingSeats | null> {
  try {
    const [{ data, error }, roster, limitResult] = await Promise.all([
      supabase
        .from('standing_seats')
        .select('profile_id')
        .eq('series_id', seriesId)
        .order('claimed_at'),
      fetchRoster(clubId),
      supabase.rpc('standing_seat_limit', { target_series: seriesId }),
    ]);
    if (error || limitResult.error) {
      console.error('fetchStandingSeats failed', error ?? limitResult.error);
      return null;
    }
    const names = new Map((roster ?? []).map((m) => [m.profile_id, m.display_name]));
    return {
      holders: ((data ?? []) as { profile_id: string }[]).map((row) => ({
        profileId: row.profile_id,
        name: names.get(row.profile_id) || 'Member',
      })),
      limit: typeof limitResult.data === 'number' ? limitResult.data : null,
    };
  } catch (cause) {
    console.error('fetchStandingSeats failed', cause);
    return null;
  }
}

/** Hold a seat in every game of the series; books the games already scheduled. */
export async function claimStandingSeat(
  seriesId: string,
): Promise<{ error: string | null; booked: number; waitlisted: number }> {
  try {
    const { data, error } = await supabase.rpc('claim_standing_seat', { target_series: seriesId });
    if (error) {
      console.error('claimStandingSeat failed', error);
      return { error: readableError(error), booked: 0, waitlisted: 0 };
    }
    const result = (data ?? {}) as { booked?: number; waitlisted?: number };
    return { error: null, booked: result.booked ?? 0, waitlisted: result.waitlisted ?? 0 };
  } catch (cause) {
    console.error('claimStandingSeat failed', cause);
    return { error: GENERIC_ERROR, booked: 0, waitlisted: 0 };
  }
}

/** Give up my standing seat, or (organizer) someone else's. */
export async function releaseStandingSeat(
  seriesId: string,
  profileId?: string,
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('release_standing_seat', {
      target_series: seriesId,
      target_profile: profileId ?? null,
    });
    if (error) {
      console.error('releaseStandingSeat failed', error);
      return { error: readableError(error) };
    }
    return { error: null };
  } catch (cause) {
    console.error('releaseStandingSeat failed', cause);
    return { error: GENERIC_ERROR };
  }
}
