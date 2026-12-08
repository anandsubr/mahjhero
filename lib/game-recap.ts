import { getSignedUrls } from './attachments';
import { getMediaUrls } from './club-media';
import { optionDateLabel } from './date-poll';
import { supabase } from './supabase';

/**
 * The in-app recap on a finished group game (batch 4c-1;
 * supabase/migrations/20261207130000_game_recap_image.sql). The RPC returns
 * null until the morning after, when recaps are off, or for someone who
 * wasn't there -- and the card then shows nothing.
 */

export type RecapPhoto = { bucket: 'message-images' | 'club-media'; path: string };

export type GameRecap = {
  eventId: string;
  clubId: string;
  timezone: string;
  milestones: string[];
  winners: { name: string; wins: number }[];
  photo: RecapPhoto | null;
  nextGame: { id: string; startsAt: string; hostName: string | null } | null;
};

type GameRecapRow = {
  event_id: string;
  club_id: string;
  timezone: string;
  milestones: string[] | null;
  winners: { name: string; wins: number }[] | null;
  photo: RecapPhoto | null;
  next_game: { id: string; starts_at: string; host_name: string | null } | null;
};

/** The recap, null when there is none to show, 'error' when it could not be read. */
export async function fetchGameRecap(eventId: string): Promise<GameRecap | null | 'error'> {
  try {
    const { data, error } = await supabase.rpc('game_recap', { target_event: eventId });
    if (error) {
      console.error('fetchGameRecap failed', error);
      return 'error';
    }
    const row = data as GameRecapRow | null;
    if (!row) return null;
    return {
      eventId: row.event_id,
      clubId: row.club_id,
      timezone: row.timezone,
      milestones: row.milestones ?? [],
      winners: row.winners ?? [],
      photo: row.photo ?? null,
      nextGame: row.next_game
        ? {
            id: row.next_game.id,
            startsAt: row.next_game.starts_at,
            hostName: row.next_game.host_name ?? null,
          }
        : null,
    };
  } catch (cause) {
    console.error('fetchGameRecap failed', cause);
    return 'error';
  }
}

/** "Priya · 1 win" / "Priya · 3 wins". */
export function winLine(name: string, wins: number): string {
  return `${name} · ${wins} ${wins === 1 ? 'win' : 'wins'}`;
}

/** "Sat, Dec 13 · Bea's hosting" / "Sat, Dec 13 · No host yet". */
export function nextGameLine(startsAt: string, timezone: string, hostName: string | null): string {
  const date = optionDateLabel(startsAt, timezone);
  return `${date} · ${hostName ? `${hostName}'s hosting` : 'No host yet'}`;
}

/**
 * A signed URL for the recap's photo, through the same helper the app uses
 * for that bucket (message attachments, or the group's Photos). Null when
 * signing fails -- the card then just leaves the photo out.
 */
export async function recapPhotoUrl(photo: RecapPhoto): Promise<string | null> {
  try {
    const urls =
      photo.bucket === 'message-images'
        ? await getSignedUrls([photo.path])
        : await getMediaUrls([photo.path]);
    return urls[photo.path] ?? null;
  } catch (cause) {
    console.error('recapPhotoUrl failed', cause);
    return null;
  }
}
