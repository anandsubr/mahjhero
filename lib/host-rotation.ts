import { GENERIC_ERROR } from './constants';
import { supabase } from './supabase';
import { firstName } from './game-page';
import { fetchRoster } from './clubs';

/**
 * Host rotation (pivot batch 4b-1;
 * supabase/migrations/20261205100000_host_rotation.sql): the members of a
 * group who take turns hosting, each with a saved place. Every wrapper
 * returns `{ error }` and never rejects.
 */

export type RotationEntry = {
  profileId: string;
  name: string;
  position: number;
  venueId: string;
  placeName: string;
  locality: string | null;
  /** The street address, readable by group members only. */
  addressLine?: string | null;
};

export type HomePlace = { name: string; address: string; locality: string };

const ERROR_MESSAGES: Record<string, string> = {
  '42501': "You can't change the rotation here.",
  '23505': "You're already in the rotation.",
  '22023': 'Check your place details. The name, address or town is too long, or the position is out of range.',
  P0002: "That person isn't in the rotation any more.",
};

/** Host-ask errors share SQLSTATEs with the rotation ones, so they match on the raised text. */
const ASK_MESSAGES: { contains: string; message: string }[] = [
  { contains: 'you are not being asked to host this game', message: "It isn't your turn to host this game any more." },
  { contains: 'this game has already started', message: 'This game has already started.' },
  { contains: 'hosts do not rotate in this group', message: "Hosts don't rotate in this group." },
  { contains: 'only the next game without a host can be asked', message: 'Only the next game without a host can be asked.' },
];

function readableError(error: { code?: string; message?: string } | null | undefined): string {
  const text = error?.message ?? '';
  const ask = ASK_MESSAGES.find((candidate) => text.includes(candidate.contains));
  if (ask) return ask.message;
  return (error?.code && ERROR_MESSAGES[error.code]) || GENERIC_ERROR;
}

async function call(
  label: string,
  fn: string,
  args: Record<string, unknown>,
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc(fn, args);
    if (error) {
      console.error(`${label} failed`, error);
      return { error: readableError(error) };
    }
    return { error: null };
  } catch (cause) {
    console.error(`${label} failed`, cause);
    return { error: GENERIC_ERROR };
  }
}

/** "Carol's place" from "Carol Smith"; "My place" with no name. */
export function defaultPlaceName(name: string | null): string {
  const first = firstName(name);
  return first ? `${first}'s place` : 'My place';
}

type RotationRow = {
  profile_id: string;
  position: number;
  venue_id: string;
  venues: { name: string; locality: string | null; address_line?: string | null } | null;
};

/**
 * The rotation in turn order, or null if it could not be read.
 *
 * Names come from the roster (`club_roster`), not a `profiles(...)` embed:
 * `profiles` is readable only by its owner (see fetchRoster in lib/clubs.ts).
 */
export async function fetchHostRotation(clubId: string): Promise<RotationEntry[] | null> {
  try {
    const [{ data, error }, roster] = await Promise.all([
      supabase
        .from('host_rotation')
        .select('profile_id, position, venue_id, venues(name, locality, address_line)')
        .eq('club_id', clubId)
        .order('position'),
      fetchRoster(clubId),
    ]);
    if (error) {
      console.error('fetchHostRotation failed', error);
      return null;
    }
    const names = new Map((roster ?? []).map((m) => [m.profile_id, m.display_name]));
    return ((data ?? []) as unknown as RotationRow[]).map((row) => ({
      profileId: row.profile_id,
      name: names.get(row.profile_id) || 'Member',
      position: row.position,
      venueId: row.venue_id,
      placeName: row.venues?.name ?? '',
      locality: row.venues?.locality ?? null,
      addressLine: row.venues?.address_line ?? null,
    }));
  } catch (cause) {
    console.error('fetchHostRotation failed', cause);
    return null;
  }
}

/**
 * The one game of the group that can carry a host ask (its soonest upcoming
 * published game without a host; `host_ask_target`), or null when there is
 * none or it could not be read.
 */
export async function fetchHostAskTarget(clubId: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc('host_ask_target', { target_club: clubId });
    if (error) {
      console.error('fetchHostAskTarget failed', error);
      return null;
    }
    return typeof data === 'string' ? data : null;
  } catch (cause) {
    console.error('fetchHostAskTarget failed', cause);
    return null;
  }
}

/** Organizer-only. */
export function setHostsRotate(clubId: string, enabled: boolean) {
  return call('setHostsRotate', 'set_hosts_rotate', { target_club: clubId, enabled });
}

export function joinHostRotation(clubId: string, place: HomePlace) {
  return call('joinHostRotation', 'join_host_rotation', {
    target_club: clubId,
    place_name: place.name,
    address_line: place.address,
    locality: place.locality,
  });
}

export function updateMyHomePlace(clubId: string, place: HomePlace) {
  return call('updateMyHomePlace', 'update_my_home_place', {
    target_club: clubId,
    place_name: place.name,
    address_line: place.address,
    locality: place.locality,
  });
}

export function leaveHostRotation(clubId: string) {
  return call('leaveHostRotation', 'leave_host_rotation', { target_club: clubId });
}

/** Organizer-only. */
export function removeFromHostRotation(clubId: string, profileId: string) {
  return call('removeFromHostRotation', 'remove_from_host_rotation', {
    target_club: clubId,
    target_profile: profileId,
  });
}

/** Organizer-only. `newPosition` is 1-based. */
export function moveInHostRotation(clubId: string, profileId: string, newPosition: number) {
  return call('moveInHostRotation', 'move_in_host_rotation', {
    target_club: clubId,
    target_profile: profileId,
    new_position: newPosition,
  });
}

/** The asked member answers: accept to host this game, or pass. */
export function answerHostTurn(eventId: string, accept: boolean) {
  return call('answerHostTurn', 'answer_host_turn', { target_event: eventId, accept });
}

/** Organizer-only: ask a rotation member to host the next game without a host. */
export function assignHostAsk(eventId: string, profileId: string) {
  return call('assignHostAsk', 'assign_host_ask', { target_event: eventId, target_profile: profileId });
}
