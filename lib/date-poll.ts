import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { GENERIC_ERROR } from './constants';
import { supabase } from './supabase';

/**
 * Date poll (pivot batch 4b-2; supabase/migrations/20261206100000_date_poll.sql):
 * a host offers other dates for a game, members vote, the host moves or keeps.
 * Every wrapper returns `{ error }` (or `'error'` for the read) and never
 * rejects.
 */

/** `id` is null for the game's current date. */
export type DatePollOption = { id: string | null; starts_at: string; count: number; mine: boolean };
export type DatePoll = { options: DatePollOption[] };

/** Shown when a tick points at a date that was removed since the poll loaded. */
export const POLL_CHANGED_MESSAGE = "The dates changed. Here's the latest poll.";

const MESSAGES: { contains: string; message: string }[] = [
  { contains: 'poll_open', message: "There's already a date poll on this game." },
  {
    contains: 'invalid_options',
    message: 'Pick dates in the future that differ from each other and from the current date.',
  },
  { contains: 'no such option', message: POLL_CHANGED_MESSAGE },
  { contains: 'poll_closed', message: 'This poll has closed.' },
  { contains: 'too_many_moves', message: "You've moved this game 3 times today. Try again tomorrow." },
];

/** The server raises these as the error text; match it by substring. */
export function datePollErrorMessage(code: string): string {
  return MESSAGES.find((candidate) => code.includes(candidate.contains))?.message ?? GENERIC_ERROR;
}

/** "Sat, Dec 13" in the group's timezone. */
export function optionDateLabel(startsAt: string, timezone: string): string {
  const when = new Date(startsAt);
  if (Number.isNaN(when.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: timezone,
  }).format(when);
}

/** "Sat, Dec 13 · 7:00 pm" in the group's timezone. */
export function optionLabel(startsAt: string, timezone: string): string {
  const when = new Date(startsAt);
  if (Number.isNaN(when.getTime())) return 'Date unavailable';
  const time = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timezone,
  })
    .format(when)
    .toLowerCase();
  return `${optionDateLabel(startsAt, timezone)} · ${time}`;
}

function failure(name: string, error: { message?: string }): { error: string } {
  console.error(`${name} failed`, error);
  return { error: datePollErrorMessage(error.message ?? '') };
}

/** The open poll, null when there is none, 'error' when it could not be read. */
export async function fetchDatePoll(eventId: string): Promise<DatePoll | null | 'error'> {
  try {
    const { data, error } = await supabase.rpc('event_date_poll', { target_event: eventId });
    if (error) {
      console.error('fetchDatePoll failed', error);
      return 'error';
    }
    return (data as DatePoll | null) ?? null;
  } catch (cause) {
    console.error('fetchDatePoll failed', cause);
    return 'error';
  }
}

/** Organizer: open a poll with other dates (club-local date + wall time). */
export async function offerEventDates(
  eventId: string,
  options: { date: string; time: string }[],
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('offer_event_dates', { target_event: eventId, options });
    return error ? failure('offerEventDates', error) : { error: null };
  } catch (cause) {
    console.error('offerEventDates failed', cause);
    return { error: GENERIC_ERROR };
  }
}

/** Replace my votes: whether the current date works, and which options do. */
export async function voteEventDates(
  eventId: string,
  currentWorks: boolean,
  optionIds: string[],
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('vote_event_dates', {
      target_event: eventId,
      current_works: currentWorks,
      option_ids: optionIds,
    });
    return error ? failure('voteEventDates', error) : { error: null };
  } catch (cause) {
    console.error('voteEventDates failed', cause);
    return { error: GENERIC_ERROR };
  }
}

/** Organizer: move the game to an option, or null to keep the current date. */
export async function chooseEventDate(
  eventId: string,
  optionId: string | null,
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('choose_event_date', {
      target_event: eventId,
      target_option: optionId,
    });
    return error ? failure('chooseEventDate', error) : { error: null };
  } catch (cause) {
    console.error('chooseEventDate failed', cause);
    return { error: GENERIC_ERROR };
  }
}

// ---------------------------------------------------------------------------
// This browser's vote secret (a guest's date-poll votes on the night page)
// ---------------------------------------------------------------------------

const voteKey = (token: string) => `mahj-night-vote:${token}`;

export async function loadVoteSecret(token: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(voteKey(token)) ?? null;
    return await AsyncStorage.getItem(voteKey(token));
  } catch {
    return null;
  }
}

export async function saveVoteSecret(token: string, secret: string): Promise<void> {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(voteKey(token), secret);
    else await AsyncStorage.setItem(voteKey(token), secret);
  } catch {
    // Not fatal: the guest can vote again by name.
  }
}
