import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
// Matches this repo's own convention (lib/bookings.test.ts, lib/messages.test.ts):
// a top-level rpc mock closed over by the factory, not `vi.mocked(supabase.rpc)`
// -- vi.mock factories can't reference out-of-scope vars directly under vitest's
// hoisting, but a closure that calls out to a module-level fn works fine.
vi.mock('./supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import { describeNotification } from './notifications';
import type { NotificationRow } from './notifications';
import { fetchMyNotifications, markNotificationsRead, fetchNotificationUnreadCount } from './notifications';

beforeEach(() => rpc.mockReset());

function row(over: Partial<NotificationRow> = {}): NotificationRow {
  return {
    id: 'n1',
    kind: 'booked_by_friend',
    payload: {},
    club_id: 'club-1',
    club_name: 'Riverside Mah Jongg',
    event_id: 'event-1',
    event_title: 'Thursday Mahjong',
    event_starts_at: '2026-09-03T23:00:00.000Z',
    club_timezone: 'America/New_York',
    table_label: null,
    actor_name: null,
    broadcast_subject: null,
    broadcast_body: null,
    created_at: '2026-09-01T12:00:00.000Z',
    ...over,
  };
}

describe('describeNotification', () => {
  it('booked_by_friend: names who booked you in, and where', () => {
    const result = describeNotification(row({ kind: 'booked_by_friend', actor_name: 'Ada' }));
    expect(result.headline).toBe('You have a seat');
    expect(result.detail).toContain('Ada booked you in for');
    expect(result.href).toBe('/clubs/club-1/events/event-1');
  });

  it('booked_by_friend: falls back to "Someone" with no actor name', () => {
    const result = describeNotification(row({ kind: 'booked_by_friend', actor_name: null }));
    expect(result.detail).toContain('Someone booked you in for');
  });

  it('booking_declined', () => {
    const result = describeNotification(row({ kind: 'booking_declined', actor_name: 'Ben' }));
    expect(result.headline).toBe('Invite declined');
    expect(result.detail).toContain('Ben declined your invite');
  });

  it('booking_cancelled_by_host', () => {
    const result = describeNotification(row({ kind: 'booking_cancelled_by_host', actor_name: 'Cara' }));
    expect(result.headline).toBe('Your seat was cancelled');
    expect(result.detail).toContain('Cara cancelled your seat');
  });

  it('waitlist_promoted: includes the table when there is one', () => {
    const result = describeNotification(
      row({ kind: 'waitlist_promoted', table_label: 'Table 2' }),
    );
    expect(result.headline).toBe('You have a seat');
    expect(result.detail).toContain('at Table 2');
  });

  it('promotion_offer', () => {
    const result = describeNotification(row({ kind: 'promotion_offer' }));
    expect(result.headline).toBe('A seat is yours if you want it');
    expect(result.detail).toContain('Held for two hours');
  });

  it('promotion_offer_expired', () => {
    const result = describeNotification(row({ kind: 'promotion_offer_expired' }));
    expect(result.headline).toBe('That seat has gone');
  });

  it('unseated', () => {
    const result = describeNotification(row({ kind: 'unseated' }));
    expect(result.headline).toBe('You lost your seat');
  });

  it('event_cancelled: links to the club, not the (gone) event', () => {
    const result = describeNotification(
      row({ kind: 'event_cancelled', event_id: null }),
    );
    expect(result.headline).toBe('The game is off');
    expect(result.href).toBe('/clubs/club-1/games');
  });

  it('need_a_fourth: falls back to "A table" with none named', () => {
    const result = describeNotification(
      row({ kind: 'need_a_fourth', table_label: null }),
    );
    expect(result.headline).toBe('They need a fourth');
    expect(result.detail).toContain('A table at');
  });

  it('event_reminder: says "Tomorrow" for a day-ahead offset', () => {
    const result = describeNotification(
      row({ kind: 'event_reminder', payload: { offset_minutes: 1440 } }),
    );
    expect(result.headline).toBe('Tomorrow');
  });

  it('event_reminder: says "Starting soon" for a same-day offset', () => {
    const result = describeNotification(
      row({ kind: 'event_reminder', payload: { offset_minutes: 120 } }),
    );
    expect(result.headline).toBe('Starting soon');
  });

  it('broadcast: uses the subject as the headline', () => {
    const result = describeNotification(
      row({
        kind: 'broadcast',
        broadcast_subject: 'Court closed Saturday',
        broadcast_body: 'The usual room is unavailable this weekend.\n\nSee you Sunday instead.',
      }),
    );
    expect(result.headline).toBe('Court closed Saturday');
    expect(result.detail).toBe('The usual room is unavailable this weekend.');
  });

  it('broadcast: falls back to a club-named headline with no subject', () => {
    const result = describeNotification(
      row({ kind: 'broadcast', broadcast_subject: null, broadcast_body: null }),
    );
    expect(result.headline).toBe('A message from Riverside Mah Jongg');
  });

  it('attendance_declined', () => {
    const result = describeNotification(
      row({ kind: 'attendance_declined', actor_name: 'Dev' }),
    );
    expect(result.headline).toBe('Someone is not coming');
    expect(result.detail).toContain("Dev says they can't make");
  });

  it('booking_invited: names the sender and says the seat is held', () => {
    const result = describeNotification(
      row({ kind: 'booking_invited', actor_name: 'Ada', table_label: 'Table 2', payload: { holds_seat: true } }),
    );
    expect(result.headline).toBe("You're invited");
    expect(result.detail).toContain('Ada invited you to');
    expect(result.detail).toContain('at Table 2');
    expect(result.detail).toContain('Your seat is held');
    expect(result.href).toBe('/clubs/club-1/events/event-1');
  });

  it('booking_invited: into a full game, says accepting joins the waitlist', () => {
    const result = describeNotification(
      row({ kind: 'booking_invited', actor_name: 'Ada', payload: { holds_seat: false } }),
    );
    expect(result.detail).toContain('accepting puts you on the waitlist');
  });

  it('booking_invite_accepted', () => {
    const result = describeNotification(row({ kind: 'booking_invite_accepted', actor_name: 'Ben' }));
    expect(result.headline).toBe('Invite accepted');
    expect(result.detail).toContain('Ben is in for');
  });

  it('booking_invite_withdrawn: links to the club, not the game', () => {
    const result = describeNotification(row({ kind: 'booking_invite_withdrawn', actor_name: 'Cara' }));
    expect(result.headline).toBe('Invite withdrawn');
    expect(result.detail).toContain('Cara withdrew your invite');
    expect(result.href).toBe('/clubs/club-1/games');
  });

  it('host_turn: asks them to host, with the date, and links to the game', () => {
    const result = describeNotification(
      row({
        kind: 'host_turn',
        event_title: 'Thursday Mahjong',
        event_starts_at: '2026-09-09T00:00:00.000Z',
        payload: { event_id: 'event-1', starts_at: '2026-09-09T00:00:00.000Z' },
      }),
    );
    expect(result.headline).toBe('Your turn to host');
    expect(result.detail).toMatch(
      /^Your turn to host Thursday Mahjong on Tue 8 Sept?\. Can you have it at your place\?$/,
    );
    expect(result.href).toBe('/clubs/club-1/events/event-1');
  });

  it('event_date_moved: says the new date, keeps the seat, and links to the game', () => {
    const result = describeNotification(
      row({
        kind: 'event_date_moved',
        event_title: 'Thursday Mahjong',
        event_starts_at: '2026-12-14T00:00:00.000Z',
        payload: {
          event_id: 'event-1',
          starts_at: '2026-12-14T00:00:00.000Z',
          from_starts_at: '2026-12-07T00:00:00.000Z',
        },
      }),
    );
    expect(result.headline).toBe('Thursday Mahjong has moved');
    expect(result.detail).toMatch(/^Now Sun 13 Dec, 7:00 pm\. Your booking stands\.$/);
    expect(result.href).toBe('/clubs/club-1/events/event-1');
  });

  it("game_recap: points at the game, names the group, and says nothing about ranks", () => {
    const result = describeNotification(
      row({ kind: 'game_recap', club_name: 'Thursday Group', payload: {} }),
    );
    expect(result).toEqual({
      headline: 'Your game recap',
      detail: "Thursday Group: who won and what's next.",
      href: '/clubs/club-1/events/event-1',
    });
  });

  it('describeNotification season_recap fall', () => {
    const result = describeNotification(
      row({
        kind: 'season_recap',
        club_name: 'Thursday Group',
        payload: { season_recap_id: 's1', kind: 'season', label: 'Fall 2026', games: 12, winners: 4 },
      }),
    );
    expect(result).toEqual({
      headline: 'Your fall recap',
      detail: 'Thursday Group: 12 games, 4 different winners.',
      href: '/clubs/club-1/games',
    });
  });

  it('describeNotification season_recap year', () => {
    const result = describeNotification(
      row({
        kind: 'season_recap',
        club_name: 'Thursday Group',
        payload: { season_recap_id: 's2', kind: 'year', label: 'Your year of mahj', games: 40, winners: 6 },
      }),
    );
    expect(result.headline).toBe('Your year of mahj');
    expect(result.detail).toBe('Thursday Group: 40 games, 6 different winners.');
  });

  it('describeNotification season_recap singulars and no winners', () => {
    const one = describeNotification(
      row({
        kind: 'season_recap',
        club_name: 'Thursday Group',
        payload: { season_recap_id: 's3', kind: 'season', label: 'Winter 2027', games: 1, winners: 1 },
      }),
    );
    expect(one.headline).toBe('Your winter recap');
    expect(one.detail).toBe('Thursday Group: 1 game, 1 different winner.');
    const none = describeNotification(
      row({
        kind: 'season_recap',
        club_name: 'Thursday Group',
        payload: { season_recap_id: 's4', kind: 'season', label: 'Spring 2027', games: 3, winners: 0 },
      }),
    );
    expect(none.detail).toBe('Thursday Group: 3 games.');
  });

  it('booking_cancelled_by_member', () => {
    const result = describeNotification(row({ kind: 'booking_cancelled_by_member', actor_name: 'Ben' }));
    expect(result.headline).toBe('A seat opened up');
    expect(result.detail).toContain("Ben can't make");
    expect(result.detail).toContain('their seat is open');
  });

  it("night_interest: names the guest and links to the night's page", () => {
    const result = describeNotification(
      row({
        kind: 'night_interest',
        payload: { guest_name: 'Gus Ortiz', night_title: 'Friday Mahj', link_token: 'tok_night' },
      }),
    );
    expect(result.headline).toBe('Gus Ortiz wants a regular game');
    expect(result.detail).toContain('came to Friday Mahj');
    expect(result.href).toBe('/e/tok_night');
  });

  it('join_request: names who asked and links to the Members tab', () => {
    const result = describeNotification(
      row({ kind: 'join_request', event_id: null, payload: { requester_name: 'Yara', club_name: 'Thursday Tiles' } }),
    );
    expect(result.headline).toBe('Someone asked to join');
    expect(result.detail).toBe('Yara asked to join Thursday Tiles through its link.');
    expect(result.href).toBe('/clubs/club-1/members');
  });
});

describe('fetchMyNotifications', () => {
  it('returns the rows on success', async () => {
    rpc.mockResolvedValueOnce({ data: [row()], error: null });
    expect(await fetchMyNotifications()).toEqual([row()]);
  });

  it('resolves to null on failure rather than throwing', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'nope' } });
    expect(await fetchMyNotifications()).toBeNull();
  });
});

describe('fetchNotificationUnreadCount', () => {
  it('returns the count on success', async () => {
    rpc.mockResolvedValueOnce({ data: 3, error: null });
    expect(await fetchNotificationUnreadCount()).toBe(3);
  });

  it('resolves to 0 on failure', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'nope' } });
    expect(await fetchNotificationUnreadCount()).toBe(0);
  });
});

describe('markNotificationsRead', () => {
  it('reports no error on success', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await markNotificationsRead()).toEqual({ error: null });
  });

  it('relays the refusal on failure', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'nope' } });
    const { error } = await markNotificationsRead();
    expect(error).toBeTruthy();
  });
});

describe('describeNotification: kinds this build does not know', () => {
  // Shipped iOS builds can't be updated over the air, so the server sends kinds
  // (season_recap, ...) added after the build. They must not throw.
  it('falls back to a generic card instead of throwing', () => {
    const unknown = row({ kind: 'season_recap' as unknown as NotificationRow['kind'] });
    expect(() => describeNotification(unknown)).not.toThrow();
    expect(describeNotification(unknown)).toEqual({
      headline: 'Update',
      detail: 'Riverside Mah Jongg',
      href: '/alerts',
    });
  });

  it('uses an empty detail when the row has no group name', () => {
    const unknown = row({
      kind: 'some_future_kind' as unknown as NotificationRow['kind'],
      club_name: null as unknown as string,
    });
    expect(describeNotification(unknown).detail).toBe('');
  });
});
