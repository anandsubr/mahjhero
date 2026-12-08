import type { Body, RenderRow } from '../types.ts';
import { warmUpParagraphs, type EmailWarmUp } from '../warm-up.ts';

/**
 * In the CLUB's timezone, not the recipient's. A game happens where the
 * club is; telling a member who travelled that Tuesday night starts at
 * 20:00 their time would be true and useless.
 */
function formatWhen(row: RenderRow): string {
  if (!row.event_starts_at) return '';
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: row.club_timezone,
  }).format(new Date(row.event_starts_at));
}

/** "Tuesday night on Tuesday, September 8 at 7:00 PM" — the whole phrase. */
function game(row: RenderRow): string {
  const title = row.event_title ?? 'the game';
  const when = formatWhen(row);
  return when ? `${title} on ${when}` : title;
}

function at(row: RenderRow): string {
  return row.table_label ? ` at ${row.table_label}` : '';
}

/**
 * `actor_name` is null whenever nobody did it — a waitlist promotion is
 * the system's doing, and a host who deleted their account leaves a
 * cancellation with no name on it. Every use goes through this so no email
 * ever reads "undefined cancelled your seat".
 */
function actor(row: RenderRow, fallback: string): string {
  return row.actor_name ?? fallback;
}

function eventUrl(row: RenderRow, appUrl: string): string {
  return row.event_id
    ? `${appUrl}/clubs/${row.club_id}/events/${row.event_id}`
    : `${appUrl}/clubs/${row.club_id}`;
}

const SEAT_FOOTER = (club: string) =>
  `You're getting this because of a seat you hold at ${club}.`;

/**
 * Game invites. SEAT_FOOTER ("a seat you hold") is false for an invitee,
 * who holds nothing until they accept, and for a sender, who may not be
 * playing at all.
 */
const INVITE_FOOTER = (club: string) =>
  `You're getting this because a member of ${club} invited you to a game.`;

const SENDER_FOOTER = (club: string) =>
  `You're getting this because you invited someone to a game at ${club}.`;

/**
 * `need_a_fourth` is the one member-facing kind with a real, dedicated
 * off switch — app/notifications.tsx's "Mute need a 4th alerts" toggle —
 * so this is the one footer allowed to say settings change what reaches
 * you.
 */
const NEED_A_FOURTH_FOOTER = (club: string) =>
  `You're getting this because you're a member of ${club}. You can change what reaches you in your notification settings.`;

/**
 * `broadcast` used to share `NEED_A_FOURTH_FOOTER` (as `MEMBER_FOOTER`),
 * which promises the same settings-page control over broadcasts that
 * `need_a_fourth` actually has. It doesn't exist: app/notifications.tsx
 * offers exactly three controls — channel, quiet hours, and mute
 * need-a-4th — and none of them can silence a broadcast. A broadcast mute
 * is explicitly out of scope for this plan, so the fix here is a footer
 * that says something true instead of building the setting: quiet hours
 * (`outbox_quiet_class('broadcast') = 'suppressible'`, in
 * 20260826040000_notification_predicates.sql) genuinely holds a broadcast
 * until the window closes, which is the one lever that's real.
 */
const BROADCAST_FOOTER = (club: string) =>
  `You're getting this because you're a member of ${club}. Messages like this from your hosts can't be turned off, but quiet hours in your notification settings can hold them until morning.`;

/**
 * `season_recap` is in the never-held quiet class, so quiet hours don't hold
 * it, and there is no per-member control. The only real off switch is the
 * group's Recaps toggle in Group settings, which hosts control.
 */
const RECAP_FOOTER = (club: string) =>
  `You're getting this because you're a member of ${club}. Hosts can turn recaps off in Group settings.`;

const REMINDER_FOOTER =
  "You're getting this because you have a seat at this game. Reminders for games you've booked can't be switched off.";

/**
 * Reached only when `row.kind` isn't one of the twenty-two cases below. For a
 * genuine `RenderRow` that's impossible by type, which is the point: the
 * parameter type is `never`, so TypeScript narrows `row.kind` to `never`
 * in the `default:` branch below only when every member of `OutboxKind`
 * has its own `case`. Delete a case, or add a twenty-third kind without one,
 * and the call site fails to compile instead of silently falling through
 * — the same guarantee `tsc` gave for free before this function had a
 * `default:` at all, just recovered explicitly.
 *
 * It's reachable at runtime all the same, whenever the value crossing the
 * boundary from the database (or a test double) isn't actually restricted
 * to `OutboxKind` — a producer queued something no template handles. That
 * is a genuine bug, and it should fail with a message a human can act on
 * rather than a `TypeError` from `render.ts` reading `.subject` off
 * `undefined`.
 */
/** A string from the row's payload, trimmed; '' when absent. */
function payloadText(row: RenderRow, key: string): string {
  const value = row.payload[key];
  return typeof value === 'string' ? value.trim() : '';
}

function unhandledKind(kind: never): never {
  throw new Error(`bodyFor: unhandled notification kind: ${String(kind)}`);
}

/**
 * `extra` is data index.ts looked up beside the row, passed in so this stays
 * a pure function of its arguments: today only an event reminder's warm-up
 * puzzle (deliver-notifications/warm-up.ts).
 */
export function bodyFor(
  row: RenderRow,
  appUrl: string,
  extra: { warmUp?: EmailWarmUp | null } = {},
): Body {
  const url = eventUrl(row, appUrl);
  const seatFooter = SEAT_FOOTER(row.club_name);
  const needAFourthFooter = NEED_A_FOURTH_FOOTER(row.club_name);
  const broadcastFooter = BROADCAST_FOOTER(row.club_name);
  const inviteFooter = INVITE_FOOTER(row.club_name);
  const senderFooter = SENDER_FOOTER(row.club_name);

  switch (row.kind) {
    case 'booked_by_friend':
      return {
        subject: `${actor(row, 'Someone')} saved you a seat at ${row.club_name}`,
        headline: 'You have a seat',
        paragraphs: [
          `${actor(row, 'Someone')} booked you in for ${game(row)}${at(row)}.`,
          "If you can't make it, decline the seat and it goes back into the pool for somebody else.",
        ],
        cta: { label: 'See the game', url },
        footerNote: seatFooter,
      };

    case 'booking_declined':
      return {
        subject: `${actor(row, 'Someone')} can't make ${row.event_title ?? 'the game'}`,
        headline: 'Invite declined',
        paragraphs: [
          `${actor(row, 'The person you invited')} declined your invite to ${game(row)}.`,
          'Any seat held for them is back in the pool — you can invite someone else.',
        ],
        cta: { label: 'See the game', url },
        footerNote: senderFooter,
      };

    case 'booking_cancelled_by_host':
      return {
        subject: `Your seat at ${row.event_title ?? 'the game'} was cancelled`,
        headline: 'Your seat was cancelled',
        paragraphs: [
          `${actor(row, 'A host')} cancelled your seat at ${game(row)}.`,
          'If that looks wrong, the group is the place to sort it out.',
        ],
        cta: { label: 'See the game', url },
        footerNote: seatFooter,
      };

    case 'waitlist_promoted':
      return {
        subject: `You're in for ${row.event_title ?? 'the game'}`,
        headline: 'You have a seat',
        paragraphs: [
          `A seat opened up at ${game(row)} and you were next on the waitlist${at(row)}.`,
        ],
        cta: { label: 'See the game', url },
        footerNote: seatFooter,
      };

    case 'promotion_offer':
      return {
        subject: `A seat is being held for you at ${row.event_title ?? 'the game'}`,
        headline: 'A seat is yours if you want it',
        paragraphs: [
          `Room came free at ${game(row)}, and you were next.`,
          "It's held for you for the next two hours. After that it goes to whoever is behind you.",
        ],
        cta: { label: 'Take the seat', url },
        footerNote: seatFooter,
      };

    case 'promotion_offer_expired':
      return {
        subject: `The seat at ${row.event_title ?? 'the game'} has gone`,
        headline: 'That seat has gone',
        paragraphs: [
          `The seat held for you at ${game(row)} wasn't taken in time, so it went to the next group.`,
          "You're still on the waitlist.",
        ],
        cta: { label: 'See the game', url },
        footerNote: seatFooter,
      };

    case 'unseated':
      return {
        subject: `You no longer have a seat at ${row.event_title ?? 'the game'}`,
        headline: 'You lost your seat',
        paragraphs: [
          `Your seat at ${game(row)} is no longer yours.`,
          'If there is room left, you can take another.',
        ],
        cta: { label: 'See the game', url },
        footerNote: seatFooter,
      };

    case 'event_cancelled':
      return {
        subject: `${row.event_title ?? 'A game'} is cancelled`,
        headline: 'The game is off',
        paragraphs: [
          `${game(row)} has been cancelled. Your seat went with it.`,
        ],
        cta: { label: `See what else ${row.club_name} has on`, url: `${appUrl}/clubs/${row.club_id}` },
        footerNote: seatFooter,
      };

    case 'need_a_fourth':
      return {
        subject: `${row.club_name} needs a fourth`,
        headline: 'They need a fourth',
        paragraphs: [
          `${row.table_label ?? 'A table'} at ${game(row)} is three of four.`,
          'Take the seat and they have a game.',
        ],
        cta: { label: 'Take the seat', url },
        footerNote: needAFourthFooter,
      };

    case 'event_reminder': {
      // The two default offsets want different words. A day-ahead reminder
      // exists so you can cancel and free the seat; a two-hour one exists
      // so you leave the house.
      const minutes = Number(row.payload.offset_minutes ?? 0);
      const dayAhead = minutes >= 1440;
      return {
        subject: dayAhead
          ? `${row.event_title ?? 'Your game'} is tomorrow`
          : `${row.event_title ?? 'Your game'} starts soon`,
        headline: dayAhead ? 'Tomorrow' : 'Starting soon',
        paragraphs: [
          `You have a seat at ${game(row)}${at(row)}.`,
          dayAhead
            ? "If you can't make it, cancelling now gives the seat to somebody who can."
            : 'See you there.',
          ...(extra.warmUp ? warmUpParagraphs(extra.warmUp, dayAhead) : []),
        ],
        cta: { label: 'See the game', url },
        footerNote: REMINDER_FOOTER,
      };
    }

    case 'broadcast':
      return {
        subject: row.broadcast_subject ?? `A message from ${row.club_name}`,
        headline: row.broadcast_subject ?? `A message from ${row.club_name}`,
        paragraphs: (row.broadcast_body ?? '')
          .split(/\n{2,}/)
          .map((part) => part.trim())
          .filter((part) => part.length > 0),
        cta: { label: row.event_id ? 'See the game' : `See ${row.club_name}`, url },
        footerNote: broadcastFooter,
      };

    case 'attendance_declined':
      return {
        subject: `${actor(row, 'Someone')} can't make ${row.event_title ?? 'the game'}`,
        headline: 'Someone is not coming',
        paragraphs: [
          `${actor(row, 'A member')} says they can't make ${game(row)}.`,
          // Deliberately does NOT say the seat is free. It is not: every
          // booking mutation in this app refuses once a game has started,
          // so nothing has been released and nobody has been promoted.
          // Telling a host otherwise would send them looking for a
          // substitute the app gives them no way to seat.
          'Their seat is still theirs — nothing has been released.',
        ],
        // `url` is `eventUrl` — the event screen, not the door list (there
        // is no direct deep link to check-in.tsx from an email, and the
        // event screen is where the "Door list" button itself lives). The
        // label used to promise "Open the door list" while the link
        // actually opened the event screen — final-review fix: match the
        // label to where the link actually goes, the same "See the game"
        // wording every other event-linked cta in this file uses.
        cta: { label: 'See the game', url },
        footerNote: seatFooter,
      };

    case 'booking_invited': {
      // holds_seat is written by commit_booking: false means the game was
      // full when the invite went out, so accepting joins the waitlist.
      const holdsSeat = row.payload.holds_seat !== false;
      return {
        subject: `${actor(row, 'Someone')} invited you to ${row.event_title ?? 'a game'}`,
        headline: "You're invited",
        paragraphs: [
          `${actor(row, 'A member')} invited you to ${game(row)}${at(row)}.`,
          holdsSeat
            ? "A seat is held for you until you answer. Accept or decline from the game page — if you can't make it, declining frees the seat for somebody else."
            : "The game is full right now, so accepting puts you on the waitlist. You'll move up if a seat opens.",
        ],
        cta: { label: 'Accept or decline', url },
        footerNote: inviteFooter,
      };
    }

    case 'booking_invite_accepted': {
      // `waitlisted` is written by accept_booking_invite: true when the
      // invite held no seat, so accepting queued them.
      const waitlisted = row.payload.waitlisted === true;
      return {
        subject: `${actor(row, 'Someone')} is in for ${row.event_title ?? 'the game'}`,
        headline: 'Invite accepted',
        paragraphs: [
          `${actor(row, 'The person you invited')} accepted your invite to ${game(row)}${at(row)}.`,
          ...(waitlisted
            ? ["The game was full, so they're on the waitlist and will move up if a seat opens."]
            : []),
        ],
        cta: { label: 'See the game', url },
        footerNote: senderFooter,
      };
    }

    case 'booking_invite_withdrawn':
      return {
        subject: `Your invite to ${row.event_title ?? 'the game'} was withdrawn`,
        headline: 'Invite withdrawn',
        paragraphs: [
          `${actor(row, 'The host')} withdrew your invite to ${game(row)}.`,
          "There's nothing you need to do.",
        ],
        // The club, not the event: an invite-only game stops being visible
        // to someone whose invite was withdrawn, so the event link would
        // open "That game could not be loaded."
        cta: {
          label: `See what else ${row.club_name} has on`,
          url: `${appUrl}/clubs/${row.club_id}`,
        },
        footerNote: inviteFooter,
      };

    case 'booking_cancelled_by_member':
      return {
        subject: `${actor(row, 'Someone')} can't make ${row.event_title ?? 'the game'} anymore`,
        headline: 'A seat opened up',
        paragraphs: [
          `${actor(row, 'The person you invited')} can't make ${game(row)} anymore — their seat is open.`,
          'You can invite someone else to fill it.',
        ],
        cta: { label: 'See the game', url },
        footerNote: senderFooter,
      };

    case 'night_interest': {
      // Written by rsvp_wants_more (20261130100000): a guest tapped "Want a
      // regular game?" on the night's page.
      const guest = payloadText(row, 'guest_name') || 'A guest';
      const night = payloadText(row, 'night_title') || row.event_title || 'your Mahj Night';
      const token = payloadText(row, 'link_token');
      return {
        subject: `${guest} wants a regular game`,
        headline: `${guest} wants a regular game`,
        paragraphs: [
          `${guest} came to ${night} and would like to keep playing.`,
          'You can turn the night into a group from its page. Everyone who said yes comes along.',
        ],
        cta: {
          label: 'Keep playing',
          url: token ? `${appUrl}/e/${encodeURIComponent(token)}` : `${appUrl}/home`,
        },
        footerNote: `You're getting this because you hosted ${night}.`,
      };
    }

    case 'join_request': {
      // Written by join_group_by_link when the group asks the host to
      // approve new members.
      const who = payloadText(row, 'requester_name') || 'Someone';
      const group = payloadText(row, 'club_name') || row.club_name;
      return {
        subject: `${who} asked to join ${group}`,
        headline: 'Someone asked to join',
        paragraphs: [
          `${who} asked to join ${group} through its link.`,
          "Let them in or say no from the group's Members tab.",
        ],
        cta: { label: 'See the request', url: `${appUrl}/clubs/${row.club_id}/members` },
        footerNote: `You're getting this because you host ${group}.`,
      };
    }

    case 'host_turn': {
      // Written by the host-rotation refresh (20261205110000): it is this
      // person's turn to host the group's next unhosted game.
      const title = row.event_title ?? 'the game';
      const when = formatWhen(row);
      return {
        subject: `Your turn to host: ${title}`,
        headline: 'Your turn to host',
        paragraphs: [
          `Your turn to host ${title}${when ? ` on ${when}` : ''}. Can you have it at your place?`,
          "Say yes or pass from the game page. If you pass, we'll ask the next person.",
        ],
        cta: { label: 'See the game', url },
        footerNote: `You're getting this because you're in ${row.club_name}'s host rotation.`,
      };
    }

    case 'event_date_moved': {
      // Written by choose_event_date (20261206100000): the host moved the
      // game to another date. The payload carries the new starts_at; the
      // row's own event_starts_at is the same moment.
      const title = row.event_title ?? 'The game';
      const when = formatWhen({
        ...row,
        event_starts_at: payloadText(row, 'starts_at') || row.event_starts_at,
      });
      return {
        subject: `${title} has moved`,
        headline: `${title} has moved`,
        paragraphs: [
          `${when ? `Now ${when}.` : 'It has a new date.'} Your booking stands.`,
          "Can't make the new date? Open the game and tap Can't make it?",
        ],
        cta: { label: 'See the game', url },
        footerNote: seatFooter,
      };
    }

    case 'game_recap': {
      // Written by queue_game_recaps (20261207120000) already marked sent, so
      // it is never claimed for delivery. The template exists to keep this
      // switch exhaustive.
      return {
        subject: 'Your game recap',
        headline: 'Your game recap',
        paragraphs: [`${row.club_name}: who won and what's next.`],
        cta: { label: 'See the game', url },
        footerNote: seatFooter,
      };
    }

    case 'season_recap': {
      // Written by the season-recap job (20261208090000): a season or the
      // year has ended. Emailed to every active member of a group that has
      // its group-level Recaps switch on.
      const games = Number(row.payload.games) || 0;
      const winners = Number(row.payload.winners) || 0;
      const gamesText = `${games} ${games === 1 ? 'game' : 'games'}`;
      const winnersText =
        winners > 0 ? `, ${winners} different ${winners === 1 ? 'winner' : 'winners'}` : '';
      let headline = 'Your recap';
      const label = payloadText(row, 'label');
      if (row.payload.kind === 'year') {
        headline = 'Your year of mahj';
      } else if (label.startsWith('Your ')) {
        headline = label;
      } else {
        const season = label.split(/\s+/)[0]?.toLowerCase();
        if (season) headline = `Your ${season} recap`;
      }
      return {
        subject: headline,
        headline,
        paragraphs: [`${row.club_name}: ${gamesText}${winnersText}.`],
        cta: { label: 'See the recap', url: `${appUrl}/clubs/${row.club_id}/games` },
        footerNote: RECAP_FOOTER(row.club_name),
      };
    }

    default:
      return unhandledKind(row.kind);
  }
}
