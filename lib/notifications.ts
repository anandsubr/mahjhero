import { formatEventDate, formatEventWhen } from './events';
import { supabase } from './supabase';

/** Mirrors supabase/functions/deliver-notifications/types.ts's OutboxKind
 *  exactly -- can't be imported across the Deno/Node boundary, so this is
 *  a deliberate, parallel redeclaration, not a drift risk in practice: the
 *  enum is stable schema, not something either side edits casually. */
export type OutboxKind =
  | 'booked_by_friend'
  | 'booking_declined'
  | 'booking_cancelled_by_host'
  | 'waitlist_promoted'
  | 'promotion_offer'
  | 'promotion_offer_expired'
  | 'unseated'
  | 'event_cancelled'
  | 'need_a_fourth'
  | 'event_reminder'
  | 'broadcast'
  | 'attendance_declined'
  | 'booking_invited'
  | 'booking_invite_accepted'
  | 'booking_invite_withdrawn'
  | 'booking_cancelled_by_member'
  | 'night_interest'
  | 'join_request'
  | 'host_turn'
  | 'event_date_moved'
  | 'game_recap'
  | 'season_recap';

/** One row of fetch_my_notifications() -- the RPC's own returns table (...)
 *  shape, column for column. */
export type NotificationRow = {
  id: string;
  kind: OutboxKind;
  payload: Record<string, unknown>;
  club_id: string;
  club_name: string;
  event_id: string | null;
  event_title: string | null;
  event_starts_at: string | null;
  club_timezone: string;
  table_label: string | null;
  actor_name: string | null;
  broadcast_subject: string | null;
  broadcast_body: string | null;
  created_at: string;
};

export async function fetchMyNotifications(): Promise<NotificationRow[] | null> {
  try {
    const { data, error } = await supabase.rpc('fetch_my_notifications');
    if (error) {
      console.error('fetchMyNotifications failed', error);
      return null;
    }
    return (data ?? []) as NotificationRow[];
  } catch (cause) {
    console.error('fetchMyNotifications failed', cause);
    return null;
  }
}

export async function markNotificationsRead(): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('mark_notifications_read');
    if (error) {
      console.error('markNotificationsRead failed', error);
      return { error: error.message };
    }
    return { error: null };
  } catch (cause) {
    console.error('markNotificationsRead failed', cause);
    return { error: 'Something went wrong. Try again.' };
  }
}

export async function fetchNotificationUnreadCount(): Promise<number> {
  try {
    const { data, error } = await supabase.rpc('my_notification_unread_count');
    if (error) {
      console.error('fetchNotificationUnreadCount failed', error);
      return 0;
    }
    return typeof data === 'number' ? data : 0;
  } catch (cause) {
    console.error('fetchNotificationUnreadCount failed', cause);
    return 0;
  }
}

/**
 * A ported, condensed twin of supabase/functions/deliver-notifications/
 * templates/bodies.ts's bodyFor -- same cases, same voice, collapsed
 * from email's headline+multi-paragraph+cta+footer shape into a single
 * headline + one detail line + a destination route, since a list row has
 * one line of space, not an email's. Every headline below is bodyFor's own
 * headline string verbatim, so a member sees the same words here they may
 * already have seen in a push/email.
 */
function game(row: NotificationRow): string {
  const title = row.event_title ?? 'the game';
  if (!row.event_starts_at) return title;
  return `${title} · ${formatEventWhen(row.event_starts_at, row.club_timezone)}`;
}

function at(row: NotificationRow): string {
  return row.table_label ? ` at ${row.table_label}` : '';
}

function actor(row: NotificationRow, fallback: string): string {
  return row.actor_name ?? fallback;
}

function href(row: NotificationRow): string {
  return row.event_id
    ? `/clubs/${row.club_id}/events/${row.event_id}`
    : `/clubs/${row.club_id}/games`;
}

function payloadText(row: NotificationRow, key: string): string {
  const value = row.payload[key];
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * A kind this build doesn't know. Installed iOS builds can't be updated over
 * the air, so the server will keep sending kinds added after a build shipped;
 * the Alerts screen must show something generic rather than throw.
 *
 * The `never` parameter keeps the compile-time exhaustiveness check: a kind
 * added to OutboxKind without a case above fails `tsc` here.
 */
function unknownKind(
  row: NotificationRow,
  _kind: never,
): { headline: string; detail: string; href: string } {
  return { headline: 'Update', detail: row.club_name ?? '', href: '/alerts' };
}

/** "Fall 2026" becomes "Your fall recap"; the year recap keeps its own label. */
function seasonRecapHeadline(payload: Record<string, unknown>): string {
  if (payload.kind === 'year') return 'Your year of mahj';
  const label = typeof payload.label === 'string' ? payload.label.trim() : '';
  if (label.startsWith('Your ')) return label;
  const season = label.split(/\s+/)[0]?.toLowerCase();
  return season ? `Your ${season} recap` : 'Your recap';
}

export function describeNotification(
  row: NotificationRow,
): { headline: string; detail: string; href: string } {
  switch (row.kind) {
    case 'booked_by_friend':
      return {
        headline: 'You have a seat',
        detail: `${actor(row, 'Someone')} booked you in for ${game(row)}${at(row)}.`,
        href: href(row),
      };

    case 'booking_declined':
      return {
        headline: 'Invite declined',
        detail: `${actor(row, 'The person you invited')} declined your invite to ${game(row)}.`,
        href: href(row),
      };

    case 'booking_cancelled_by_host':
      return {
        headline: 'Your seat was cancelled',
        detail: `${actor(row, 'A host')} cancelled your seat at ${game(row)}.`,
        href: href(row),
      };

    case 'waitlist_promoted':
      return {
        headline: 'You have a seat',
        detail: `A seat opened up at ${game(row)} and you were next on the waitlist${at(row)}.`,
        href: href(row),
      };

    case 'promotion_offer':
      return {
        headline: 'A seat is yours if you want it',
        detail: `Room came free at ${game(row)}, and you were next. Held for two hours.`,
        href: href(row),
      };

    case 'promotion_offer_expired':
      return {
        headline: 'That seat has gone',
        detail: `The seat held for you at ${game(row)} wasn't taken in time. You're still on the waitlist.`,
        href: href(row),
      };

    case 'unseated':
      return {
        headline: 'You lost your seat',
        detail: `Your seat at ${game(row)} is no longer yours.`,
        href: href(row),
      };

    case 'event_cancelled':
      // Always the club, never the event -- matches bodyFor's own cta for
      // this kind (the occurrence is usually gone by the time this renders).
      return {
        headline: 'The game is off',
        detail: `${game(row)} has been cancelled. Your seat went with it.`,
        href: `/clubs/${row.club_id}/games`,
      };

    case 'need_a_fourth':
      return {
        headline: 'They need a fourth',
        detail: `${row.table_label ?? 'A table'} at ${game(row)} is three of four. Take the seat and they have a game.`,
        href: href(row),
      };

    case 'event_reminder': {
      const minutes = Number(row.payload.offset_minutes ?? 0);
      const dayAhead = minutes >= 1440;
      return {
        headline: dayAhead ? 'Tomorrow' : 'Starting soon',
        detail: `You have a seat at ${game(row)}${at(row)}.`,
        href: href(row),
      };
    }

    case 'broadcast': {
      const firstParagraph = (row.broadcast_body ?? '')
        .split(/\n{2,}/)
        .map((part) => part.trim())
        .find((part) => part.length > 0);
      return {
        headline: row.broadcast_subject ?? `A message from ${row.club_name}`,
        detail: firstParagraph ?? 'Open it to read more.',
        href: href(row),
      };
    }

    case 'attendance_declined':
      return {
        headline: 'Someone is not coming',
        detail: `${actor(row, 'A member')} says they can't make ${game(row)}. Their seat is still theirs.`,
        href: href(row),
      };

    case 'booking_invited':
      return {
        headline: "You're invited",
        detail:
          row.payload.holds_seat === false
            ? `${actor(row, 'A member')} invited you to ${game(row)}. It's full — accepting puts you on the waitlist.`
            : `${actor(row, 'A member')} invited you to ${game(row)}${at(row)}. Your seat is held until you answer.`,
        href: href(row),
      };

    case 'booking_invite_accepted':
      return {
        headline: 'Invite accepted',
        detail: `${actor(row, 'The person you invited')} is in for ${game(row)}${at(row)}.`,
        href: href(row),
      };

    case 'booking_invite_withdrawn':
      return {
        headline: 'Invite withdrawn',
        detail: `${actor(row, 'The host')} withdrew your invite to ${game(row)}.`,
        // The game may no longer be visible to them (invite-only).
        href: `/clubs/${row.club_id}/games`,
      };

    case 'booking_cancelled_by_member':
      return {
        headline: 'A seat opened up',
        detail: `${actor(row, 'The person you invited')} can't make ${game(row)} anymore — their seat is open.`,
        href: href(row),
      };

    case 'night_interest': {
      const guest = payloadText(row, 'guest_name') || 'A guest';
      const night = payloadText(row, 'night_title') || row.event_title || 'your Mahj Night';
      const token = payloadText(row, 'link_token');
      return {
        headline: `${guest} wants a regular game`,
        detail: `${guest} came to ${night} and would like to keep playing.`,
        href: token ? `/e/${encodeURIComponent(token)}` : href(row),
      };
    }

    case 'join_request': {
      const who = payloadText(row, 'requester_name') || 'Someone';
      const group = payloadText(row, 'club_name') || row.club_name;
      return {
        headline: 'Someone asked to join',
        detail: `${who} asked to join ${group} through its link.`,
        href: `/clubs/${row.club_id}/members`,
      };
    }

    case 'host_turn': {
      // Written by the host-rotation refresh (20261205110000): it is this
      // person's turn to host the group's next unhosted game.
      const title = row.event_title ?? 'the game';
      const startsAt = row.event_starts_at ?? payloadText(row, 'starts_at');
      const on = startsAt ? ` on ${formatEventDate(startsAt, row.club_timezone)}` : '';
      return {
        headline: 'Your turn to host',
        detail: `Your turn to host ${title}${on}. Can you have it at your place?`,
        href: href(row),
      };
    }

    case 'event_date_moved': {
      // Written by choose_event_date (20261206100000): the host moved the
      // game. The payload carries the new date.
      const title = row.event_title ?? 'The game';
      const startsAt = payloadText(row, 'starts_at') || row.event_starts_at;
      const now = startsAt ? `Now ${formatEventWhen(startsAt, row.club_timezone)}. ` : '';
      return {
        headline: `${title} has moved`,
        detail: `${now}Your booking stands.`,
        href: href(row),
      };
    }

    case 'game_recap': {
      // Written by queue_game_recaps (20261207120000): the morning after a
      // group game. In-app only; the row is never emailed.
      return {
        headline: 'Your game recap',
        detail: `${row.club_name}: who won and what's next.`,
        href: href(row),
      };
    }

    case 'season_recap': {
      // Written by the season-recap job (20261208090000): a season or the
      // year has ended. The payload carries the label and the two counts.
      const games = Number(row.payload.games) || 0;
      const winners = Number(row.payload.winners) || 0;
      const gamesText = `${games} ${games === 1 ? 'game' : 'games'}`;
      const winnersText =
        winners > 0 ? `, ${winners} different ${winners === 1 ? 'winner' : 'winners'}` : '';
      return {
        headline: seasonRecapHeadline(row.payload),
        detail: `${row.club_name}: ${gamesText}${winnersText}.`,
        href: `/clubs/${row.club_id}/games`,
      };
    }

    default:
      return unknownKind(row, row.kind);
  }
}
