import { needsAFourth, seatsFreeLabel } from './bookings';
import { GENERIC_ERROR } from './constants';
import type { GameMode } from './clubs';
import { supabase } from './supabase';
import { noteSeenSettled, noteSeenStarted } from './seen-events';

export type { GameMode } from './clubs';
export type EventStatus = 'draft' | 'published' | 'cancelled';
/**
 * How a night seats people — `public.seating_mode`
 * (supabase/migrations/20260906100000_seating_mode_and_capacity.sql).
 * `open_seating` is the 60-70 player event an organizer cannot pre-assign;
 * `assigned_tables` is everything the app did before it existed, and stays
 * the default for any event (or any client value) that does not say
 * otherwise.
 */
export type SeatingMode = 'assigned_tables' | 'open_seating';
export type SkillTier = 'beginner' | 'intermediate' | 'advanced' | 'mixed';
export type SeriesFrequency = 'weekly' | 'biweekly' | 'monthly_nth_weekday';

/** The field keys `events.overrides` may contain. Mirrors the check constraint. */
export type OverrideKey =
  | 'title'
  | 'venue_id'
  | 'notes'
  | 'starts_at'
  | 'check_in_required'
  | 'fee_cents'
  | 'min_spend_cents';

export type ClubEvent = {
  id: string;
  /**
   * Mahj Nights (pivot batch 2). Optional so callers that build a ClubEvent
   * by hand needn't care; absent reads as a regular game.
   */
  event_type?: 'regular' | 'mahj_night';
  public_area?: string;
  beginners_welcome?: boolean;
  host_sets?: number;
  /** Host rotation (batch 4b-1): who is being asked, and who accepted. */
  host_asked_id?: string | null;
  host_id?: string | null;
  money_norm?: 'none' | 'quarters' | 'host_choice';
  money_note?: string;
  club_id: string;
  series_id: string | null;
  /** NULL for an unnamed game -- show it with lib/home.ts gameHeadline. */
  title: string | null;
  venue_id: string;
  venue_name: string;
  notes: string;
  starts_at: string;
  ends_at: string;
  status: EventStatus;
  occurrence_date: string | null;
  overrides: OverrideKey[];
  table_count: number;
  /**
   * Raw enough for `eventStatusLine` to compute from directly — capacity per
   * table and the label a placed seat should show (Task 14). Carried
   * alongside the already-derived `table_count` rather than replacing it;
   * existing callers read `table_count`, only the club list's status line
   * needs the rest.
   */
  event_tables: { id: string; capacity: number; label: string }[];
  /** Every booking row for this event, live and dead. Filter before use. */
  bookings: EventBookingRow[];
  /**
   * Whether this occurrence asked for check-in — added for Task 12, which
   * gates the event screen's door-list link and the member's own
   * `CheckInControl` on it. `lib/bookings.ts`'s `MyBooking` already carried
   * this (Task 9's `my_upcoming_bookings`); `ClubEvent` did not, because
   * nothing read it through `fetchEvent`/`EVENT_COLUMNS` until now.
   */
  check_in_required: boolean;
  /** Integer cents. `0` means "no fee set" — see lib/events.ts's
   *  formatFeeCents/parseDollarsToCents for the display/parse boundary. */
  fee_cents: number;
  /** Integer cents. `0` means "no minimum spend set". */
  min_spend_cents: number;
  game_mode: GameMode;
  /**
   * Added for Task 8's door list, which renders status sections instead of
   * per-table groups for an `open_seating` night. The column has existed
   * since 20260906100000 with a `not null default 'assigned_tables'`; nothing
   * on the client read it until this screen needed to branch on it.
   */
  seating_mode: SeatingMode;
  /**
   * A cap on confirmed players, independent of table capacity. `null` means
   * uncapped. The column has existed since 20260906100000 alongside
   * `seating_mode`, but nothing selected it until this fix: EVENT_COLUMNS
   * carried `seating_mode` without it, so the edit screen (Task 9) could
   * show an already-capped event's seating mode but never its actual
   * capacity — every edit form read a real cap of, say, 60 as blank
   * ("uncapped"), because there was no fetched value to pre-fill from.
   */
  capacity: number | null;
};

export type EventTable = {
  id: string;
  label: string;
  skill_tier: SkillTier;
  capacity: number;
  position: number;
};

export type EventSeries = {
  id: string;
  club_id: string;
  /** NULL for an unnamed series. */
  title: string | null;
  venue_id: string;
  /**
   * Joined from `venues(name)`, the same embed EVENT_COLUMNS already uses
   * for occurrences (see `toClubEvent`) — added alongside Fix pass 1 on
   * Task 15's review so the edit screen's "The whole series" heading can
   * show the series' OWN venue rather than the occurrence's, which is a
   * different venue whenever `venue_id` is overridden on that occurrence.
   */
  venue_name: string;
  notes: string;
  frequency: SeriesFrequency;
  weekday: number;
  nth_week: number | null;
  start_time: string;
  duration_minutes: number;
  table_count: number;
  starts_on: string;
  ends_on: string | null;
  /**
   * The host STOPPED the series, at this instant — distinct from `ends_on`,
   * which is the host's PLAN ("stop repeating after this date"). A series is
   * over iff this is non-null; `ends_on` alone does not mean that yet (the
   * plan may still be in the future, or may never have been reached because
   * the host ended the series early). The edit screen (Task 15) needs both
   * facts, so both are carried here.
   */
  ended_at: string | null;
  /**
   * Whether this series' occurrences ask for check-in by default — Task 14,
   * the host-facing toggle. Lives on `event_series` as well as `events`
   * (supabase/migrations/20260827000000): a weekly host ticks the box once
   * on the series and every future occurrence inherits it via
   * `materialize_one_series`. The edit screen's "The whole series" scope
   * seeds its own toggle from this column, never from the occurrence being
   * viewed — the same rule Fix pass 1 already established for title/venue/
   * notes/start time (see app/clubs/[id]/events/[eventId]/edit.tsx's own
   * file-level comment for why).
   */
  check_in_required: boolean;
  /** Integer cents. `0` means "no fee set" — see lib/events.ts's
   *  formatFeeCents/parseDollarsToCents for the display/parse boundary. */
  fee_cents: number;
  /** Integer cents. `0` means "no minimum spend set". */
  min_spend_cents: number;
  game_mode: GameMode;
  /**
   * Whether this series' occurrences seat players at assigned tables or let
   * them roam — mirrors `ClubEvent.seating_mode`. SERIES_COLUMNS did not
   * select this until this fix: the edit screen's "The whole series" scope
   * had no series row to seed its seating-mode chip from, so it always
   * showed the default (`assigned_tables`) regardless of what the series
   * actually was.
   */
  seating_mode: SeatingMode;
  /**
   * A cap on confirmed players per occurrence, independent of table
   * capacity. `null` means uncapped — mirrors `ClubEvent.capacity`, added
   * to SERIES_COLUMNS for the same reason `seating_mode` above was: the
   * series-scope capacity field had no fetched value to pre-fill from.
   */
  capacity: number | null;
};

export type RecurrenceRule = {
  frequency: SeriesFrequency;
  /** 0-6, Sunday = 0. Matches `extract(dow ...)` and `Date#getUTCDay()`. */
  weekday: number;
  /** 1-5, or -1 for "last". Null for every frequency but monthly_nth_weekday. */
  nthWeek: number | null;
  /** 'YYYY-MM-DD', a club-local calendar date carrying no instant. */
  startsOn: string;
  /**
   * 'YYYY-MM-DD', inclusive, or null/undefined for "repeats indefinitely".
   * Mirrors `series_occurrence_dates`'s `upper_bound := least(window_end,
   * coalesce(ends_on, window_end))`: a date exactly on `endsOn` is still a
   * valid occurrence, one after it is not. Omitting this from the preview is
   * how the create screen used to promise games the database would never
   * materialize past the host's own stated end date.
   */
  endsOn?: string | null;
};

/**
 * The exact select lists the client relies on, named once so the schema
 * contract test (lib/schema-contract.test.ts) can import them directly
 * rather than retyping them — see lib/profile.ts's PROFILE_COLUMNS for the
 * pattern this follows. A column dropped here without the test noticing is
 * exactly the drift the contract suite exists to catch.
 *
 * `event_tables(id, capacity, label)` and the top-level `bookings(...)` embed
 * were added for Task 14's "where you stand" line on the club's list.
 * `bookings` is readable by any club member (`bookings_select_club_member`,
 * Task 1), so this is one PostgREST embed, not a second round trip. `label`
 * is not in Task 14's brief text — added anyway, because without it a placed
 * seat's line ("You're in · Table 2") can never actually render; the brief's
 * own `eventStatusLine` signature takes a `tables_labels` map that has to
 * come from somewhere, and `event_tables(id)` alone cannot supply it.
 *
 * The top-level `capacity` (distinct from `event_tables(...).capacity`
 * above — this one is `events.capacity`, the optional headcount cap) was
 * missing here even after `seating_mode` was added: the edit screen could
 * show an already-capped event's seating mode but not its actual cap, so an
 * organizer opening a game capped at 60 saw a blank field that read as
 * uncapped. Fixed alongside the same gap on `SERIES_COLUMNS` below.
 */
export const EVENT_COLUMNS =
  'id, club_id, series_id, title, venue_id, notes, starts_at, ends_at, ' +
  'status, occurrence_date, overrides, check_in_required, fee_cents, ' +
  'min_spend_cents, game_mode, seating_mode, capacity, event_type, public_area, ' +
  'beginners_welcome, host_sets, money_norm, money_note, host_asked_id, host_id, venues(name), ' +
  'event_tables(id, capacity, label), ' +
  'bookings(profile_id, status, event_table_id, group_id, invite_holds_seat)';

/**
 * Unlike `EVENT_COLUMNS`, this never carried `seating_mode` or `capacity` at
 * all — not even the half-fixed state `EVENT_COLUMNS` was in before this
 * task. Both are added together here for the same reason: the edit screen's
 * "The whole series" scope needs a real series row to seed its seating-mode
 * chip and capacity field from, exactly as it already does for
 * title/venue/notes/check_in_required below.
 */
export const SERIES_COLUMNS =
  'id, club_id, title, venue_id, notes, frequency, weekday, nth_week, start_time, duration_minutes, table_count, starts_on, ends_on, ended_at, check_in_required, fee_cents, min_spend_cents, game_mode, seating_mode, capacity, venues(name)';

export const EVENT_TABLE_COLUMNS = 'id, label, skill_tier, capacity, position';

const WEEKDAY_NAMES = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
];

const ORDINALS = ['', '1st', '2nd', '3rd', '4th', '5th'];

// ---------------------------------------------------------------------------
// Pure functions
// ---------------------------------------------------------------------------

/**
 * Dates are handled entirely in UTC, deliberately.
 *
 * A recurrence rule is a sequence of club-local *calendar dates* and carries
 * no instant at all — the instant is computed in Postgres, from the date plus
 * the club's wall-clock start time, resolved in the club's timezone. Doing
 * the date walk in local time would let the developer's own timezone bend the
 * sequence: `new Date('2027-03-14')` west of Greenwich is the 13th, and a
 * weekly series would silently shift a day for some users and not others.
 */
function parseDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 86_400_000);
}

/** The first `weekday` on or after `from`. */
function firstMatch(from: Date, weekday: number): Date {
  return addDays(from, (weekday - from.getUTCDay() + 7) % 7);
}

/** The nth (or last, for -1) `weekday` of the month containing `monthStart`. */
function nthWeekdayOfMonth(
  monthStart: Date,
  weekday: number,
  nthWeek: number,
): Date | null {
  const year = monthStart.getUTCFullYear();
  const month = monthStart.getUTCMonth();
  const monthEnd = new Date(Date.UTC(year, month + 1, 0));

  if (nthWeek === -1) {
    return addDays(monthEnd, -((monthEnd.getUTCDay() - weekday + 7) % 7));
  }

  const candidate = addDays(firstMatch(monthStart, weekday), 7 * (nthWeek - 1));
  // A month with no fifth Tuesday yields nothing that month, rather than
  // falling back to the fourth. Same rule as series_occurrence_dates.
  return candidate.getUTCMonth() === month ? candidate : null;
}

/**
 * The create screen's preview: the first `count` dates a rule produces.
 *
 * Must agree with `public.series_occurrence_dates` exactly — same weekday
 * encoding, same biweekly anchor, same missing-fifth-weekday rule. A preview
 * that disagrees with what the database will generate is worse than no
 * preview at all.
 */
export function nextOccurrences(rule: RecurrenceRule, count = 3): string[] {
  const start = parseDate(rule.startsOn);
  // `series_occurrence_dates` clamps with
  // `least(window_end, coalesce(ends_on, window_end))` — inclusive of
  // ends_on itself. This preview has no window_end (it just asks for the
  // next `count` dates), so the only clamp that applies here is: stop once a
  // candidate date is past endsOn. A candidate landing exactly on endsOn is
  // still included.
  const endsOn = rule.endsOn ? parseDate(rule.endsOn) : null;
  const out: string[] = [];

  if (rule.frequency === 'weekly' || rule.frequency === 'biweekly') {
    const step = rule.frequency === 'weekly' ? 7 : 14;
    let cursor = firstMatch(start, rule.weekday);
    while (out.length < count) {
      if (endsOn && cursor.getTime() > endsOn.getTime()) break;
      out.push(formatDate(cursor));
      cursor = addDays(cursor, step);
    }
    return out;
  }

  // monthly_nth_weekday. The month cap is a guard against a rule that can
  // never produce anything, not a product limit: a fifth weekday occurs four
  // or five times a year, so three results never need sixty months.
  let month = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1),
  );
  for (let i = 0; i < 60 && out.length < count; i += 1) {
    const candidate = nthWeekdayOfMonth(month, rule.weekday, rule.nthWeek ?? 1);
    if (candidate && candidate.getTime() >= start.getTime()) {
      // Months only increase, so once one candidate lands past endsOn every
      // later one will too — safe to stop rather than skip.
      if (endsOn && candidate.getTime() > endsOn.getTime()) break;
      out.push(formatDate(candidate));
    }
    month = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1));
  }
  return out;
}

/**
 * Renders an instant in the CLUB's timezone, never the device's.
 *
 * A member checking Tuesday's game from a hotel two states over must see the
 * time the game actually starts, in the club's terms. Every date and time
 * this app shows for an event goes through here.
 */
export function formatEventWhen(
  startsAt: string,
  timezone: string,
  locale?: string,
): string {
  const when = new Date(startsAt);
  // Intl.DateTimeFormat.format throws RangeError on an Invalid Date. Every
  // caller is rendering a list, so one malformed row used to blank the whole
  // list — and the dashboard, the club screen and the event screen all call
  // this. Degrading the one row is the proportionate failure.
  if (Number.isNaN(when.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat(locale ?? 'en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: timezone,
  }).format(when);
}

/**
 * The time-only half of formatEventWhen, for a context that already shows
 * the date another way (app/clubs/index.tsx's own DateTile badge) — showing
 * both was a literal repeat of the same date on the same row.
 */
export function formatEventTime(
  startsAt: string,
  timezone: string,
  locale?: string,
): string {
  const when = new Date(startsAt);
  if (Number.isNaN(when.getTime())) return 'Time unavailable';
  return new Intl.DateTimeFormat(locale ?? 'en-GB', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: timezone,
  }).format(when);
}

/**
 * The date-only half of formatEventWhen -- "Sun 29 Nov" -- for the game
 * screen's facts card, which puts the time on its own line under it.
 */
export function formatEventDate(
  startsAt: string,
  timezone: string,
  locale?: string,
): string {
  const when = new Date(startsAt);
  if (Number.isNaN(when.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat(locale ?? 'en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: timezone,
  }).format(when);
}

/**
 * Cents to a display string — `$15` for a whole dollar amount, `$15.50`
 * once cents are involved. Stored/compared as integer cents everywhere
 * above this function specifically so nothing does float arithmetic on
 * money; this is the one place that turns cents back into a dollar string.
 */
export function formatFeeCents(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

/**
 * A host's typed dollar string to integer cents. Blank or unparseable text
 * is `0` ("not set"), and a negative amount is clamped to `0` — the
 * database's own `check (... >= 0)` is the real backstop; this only avoids
 * a round-trip error for an obviously-bad client value.
 */
export function parseDollarsToCents(value: string): number {
  const parsed = Number.parseFloat(value.trim());
  if (Number.isNaN(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}

/** The rhythm, in words a host would use rather than enum values. */
export function frequencyLabel(
  frequency: SeriesFrequency,
  weekday: number,
  nthWeek: number | null,
): string {
  const day = WEEKDAY_NAMES[weekday] ?? '';
  if (frequency === 'weekly') return `Every ${day}`;
  if (frequency === 'biweekly') return `Every other ${day}`;
  if (nthWeek === -1) return `The last ${day} of the month`;
  return `The ${ORDINALS[nthWeek ?? 1]} ${day} of the month`;
}

/**
 * The wall-clock "HH:MM" an instant reads as in the club's timezone — a
 * READ, not a conversion. The edit screen (Task 15) needs a value to open
 * its TimeField on, and reading one via Intl carries none of the risk the
 * "no client-side timezone conversion" rule guards against, because nothing
 * here builds an instant back out of the parts — calendar values only ever
 * flow INTO the database (see updateEvent/updateEventSeries below); this
 * flows the other way, for display only, exactly like formatEventWhen.
 *
 * `hourCycle: 'h23'` rather than `hour12: false` deliberately — some ICU
 * builds render midnight as "24:00" under `hour12: false`, which
 * TimeField/TIME_PATTERN's 00-23 range would then reject outright.
 */
export function eventStartTimeInZone(startsAt: string, timezone: string): string {
  const when = new Date(startsAt);
  // Same RangeError guard as formatEventWhen. Empty rather than a
  // plausible-looking "00:00": this fills a TimeField on the edit screen,
  // and a midnight the member never chose is a wrong answer they might save
  // over the real one. An empty field says "unknown" honestly.
  if (Number.isNaN(when.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: timezone,
  }).formatToParts(when);
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hour}:${minute}`;
}

/**
 * The club-local calendar date ("YYYY-MM-DD") an instant falls on -- the
 * date half of `eventStartTimeInZone`, for seeding the edit screen's date
 * chip. Empty for an unparseable instant, for the same reason.
 */
export function eventDateInZone(startsAt: string, timezone: string): string {
  const when = new Date(startsAt);
  if (Number.isNaN(when.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: timezone,
  }).formatToParts(when);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** One booking row as `EVENT_COLUMNS`'s `bookings(...)` embed returns it. */
export type EventBookingRow = {
  profile_id: string;
  status: 'confirmed' | 'waitlisted' | 'invited' | 'cancelled' | 'declined';
  event_table_id: string | null;
  /**
   * The booking group this seat was booked as part of (`bookings.group_id`,
   * `not null` — a solo booking is a group of one). Added for Task 8's door
   * list: an organizer assigning tables on the day of an open-seating night
   * needs to see who arrived together, and this embed is already fetched
   * with the event, so the badge costs no extra round trip.
   */
  group_id: string;
  /** Game invites: see SeatOccupant.invite_holds_seat in lib/bookings.ts.
   *  On an invite-only game RLS hides other people's pending invites from
   *  a non-organizer, which is harmless here: only an organizer can
   *  invite anyone onto one. */
  invite_holds_seat?: boolean | null;
};

/**
 * One line per game on the club's list — Task 14.
 *
 * Precedence is deliberate and is NOT alphabetical: YOUR state wins over the
 * club's, because a member already in the game does not need recruiting to
 * it. So: your placed seat, then your "any table" seat, then your waitlist
 * place, then the call for a fourth, then the plain seat count.
 *
 * A waitlisted member's *position* is not in this row's data — `bookings`
 * carries no group, unlike `event_seating`'s RPC. Render `Waiting` here and
 * the position on the event screen, which has the group. Faking a position
 * from this embed, or adding a second round trip just to get one, is
 * exactly what this function must not do.
 *
 * The "one short, within 48 hours" rule is `needsAFourth`'s (lib/bookings.ts)
 * and `need_a_fourth_stage`'s (SQL) alone. This calls `needsAFourth`
 * directly rather than re-deriving the rule inline — Task 12's review already
 * caught a THIRD copy on the event screen that had drifted (it dropped the
 * `capacity < 2` guard the other two carry); a fourth copy here would be the
 * same mistake again.
 *
 * Pure and exported so the branching is testable without rendering — the
 * same reason `resolveIndexRedirect` is (app/index.tsx): the branching IS
 * the behaviour, and a render test hides which branch ran.
 */
export function eventStatusLine(
  event: {
    starts_at: string;
    event_tables: { id: string; capacity: number }[];
    /**
     * Only the three fields this line actually reads, not a whole
     * `EventBookingRow` — a caller (or a test) that has who/what-status/
     * which-table has everything this computation needs, and demanding the
     * embed's other columns would be asking for facts to be carried past
     * the point they are used.
     */
    bookings: Pick<
      EventBookingRow,
      'profile_id' | 'status' | 'event_table_id'
    >[];
    /** Table id -> label, for a placed seat's "· Table 2". */
    tables_labels?: Record<string, string>;
    /**
     * Optional, and defaulted to `'assigned_tables'` below, so every caller
     * (and every existing test fixture in app/__tests__/clubs.test.tsx) that
     * predates this fix keeps compiling and keeps its old behaviour without
     * having to name the column. Same fallback convention as `isOpenSeating`
     * on the event detail screen and `check-in.tsx`'s own `seatingMode`
     * read.
     */
    seating_mode?: SeatingMode;
    /** Optional headcount cap for an `open_seating` night; `null` (or
     *  omitted) means uncapped. Mirrors `ClubEvent.capacity`. */
    capacity?: number | null;
  },
  youId: string,
  now: Date = new Date(),
): string {
  const live = event.bookings.filter(
    (b) => b.status === 'confirmed' || b.status === 'waitlisted',
  );
  const mine = live.find((b) => b.profile_id === youId);

  if (mine?.status === 'confirmed') {
    const label = mine.event_table_id
      ? event.tables_labels?.[mine.event_table_id]
      : null;
    return label ? `You're in · ${label}` : "You're in";
  }
  if (mine?.status === 'waitlisted') return 'Waiting';

  const confirmed = live.filter((b) => b.status === 'confirmed');
  const startsAt = new Date(event.starts_at);
  const oneShortAndSoon = event.event_tables.some((t) =>
    needsAFourth(
      t.capacity,
      confirmed.filter((b) => b.event_table_id === t.id).length,
      startsAt,
      now,
    ),
  );
  if (oneShortAndSoon) return 'Needs a 4th';

  // The bug this fix closes: an open_seating night has zero event_tables
  // rows, so the assigned_tables sum below is always zero and this used to
  // read "Full" for every open-seating game, capped or uncapped, empty or
  // full. Branches the same way `hasFreeSeat` (lib/dashboard.ts) and the SQL
  // side's `event_capacity`/`event_is_capped`
  // (20260906110000_capacity_resolution.sql) do.
  const seatingMode = event.seating_mode ?? 'assigned_tables';
  if (seatingMode === 'open_seating') {
    // `null` is a standing invitation with no number to count down from —
    // mirrors `event_is_capped`'s own reading of the column. There is no
    // "N seats free"/"Full" to report for an uncapped night, so this does
    // not run those through `seatsFreeLabel`, which has no uncapped case.
    if (event.capacity == null) return 'Open seating';
    const free = Math.max(0, event.capacity - confirmed.length);
    return seatsFreeLabel(free);
  }

  const capacity = event.event_tables.reduce((sum, t) => sum + t.capacity, 0);
  const free = Math.max(0, capacity - confirmed.length);
  // seatsFreeLabel (lib/bookings.ts) owns the "0 seats free" → "Full" rule
  // — shared with TableCard so it cannot drift between the two again.
  return seatsFreeLabel(free);
}

// ---------------------------------------------------------------------------
// Data functions
//
// Every function below never rejects. They catch internally, log the original
// cause for diagnosis, and report failure through `{ error }` or a null
// return — the screens await them directly and an escaping rejection would
// strand the member with a spinner and no message.
// ---------------------------------------------------------------------------

/**
 * The shape of a PostgREST error, loosely — enough to read a code and a
 * message off it without importing supabase-js's own type into every call
 * site, and without asserting a `code` that a thrown non-PostgREST error
 * would not have.
 */
type RpcError = { code?: string | null; message?: string | null } | null | undefined;

/**
 * Rejections the database makes on purpose, and what to tell the host.
 *
 * GENERIC_ERROR says "Could not reach MahjHero. Check your connection and try
 * again." That is a FALSE STATEMENT about a request that reached MahjHero
 * fine and was refused for a reason the host can act on — naming an end date before the start, choosing a date that has already gone
 * past, removing an event's last table. Every one of those used to be
 * reported as a broken internet connection, and the create screen and the
 * edit screen disagreed about the very same rule (create already said "Give
 * the game a name.").
 *
 * Keyed on MESSAGE TEXT ONLY, for the same reason lib/bookings.ts's
 * BOOKING_REFUSALS is: 23514 is the SQLSTATE for every deliberate `raise` in
 * the event functions as well as for a table CHECK violation, so it cannot
 * discriminate an empty title from a past date — and worse, 'no such event'
 * and 'no such table' are raised as P0002 from most of these functions but
 * 42501 from a couple of others (reset_event_to_series, update_event). A
 * vocabulary keyed on code AND message misses every one of those second
 * codes. `codes` below is kept purely as a reader's note of where a message
 * is actually raised from; it is never compared. The strings are the ones
 * the functions raise (supabase/migrations/20260823*, 20260824*, 20260825*)
 * or the constraint name Postgres puts in the message for a CHECK violation
 * (`event_series_ends_after_start`, from 20260822194000). Both are pinned
 * end-to-end against the real database in lib/schema-contract.test.ts, so a
 * renamed constraint or a reworded `raise` turns that suite red rather than
 * silently falling back to the lie.
 *
 * Anything unrecognised still gets GENERIC_ERROR. A vague statement is worse
 * than a precise one and better than a false one.
 */
const RPC_ERROR_MESSAGES: { contains: string; message: string; codes: string[] }[] = [
  {
    contains: 'event_series_ends_after_start',
    message: 'That end date is before the series starts.',
    codes: ['23514'],
  },
  {
    contains: 'that start time has already passed',
    message: 'That start time has already passed. Pick a later one.',
    codes: ['23514'],
  },
  {
    contains: 'no games before that end date',
    // Matches the create screen's own preview copy for the same situation.
    message: 'No games would be created before that end date.',
    codes: ['23514'],
  },
  {
    contains: 'an event must have a date and a start time',
    message: 'Give the game a date and a start time.',
    codes: ['23514'],
  },
  {
    contains: 'duration out of range',
    message: 'Choose a duration between 15 minutes and 24 hours.',
    codes: ['23514'],
  },
  {
    contains: 'table count out of range',
    message: 'Choose between 1 and 20 tables.',
    codes: ['23514'],
  },
  {
    // create_event/create_event_series/update_event/update_event_series
    // (supabase/migrations/20260906120000, 20260906130000) -- Task 3's
    // capacity_limit/new_capacity argument. Only reachable once the client
    // actually sends a capacity, which this task is the first to do.
    contains: 'capacity must be at least one',
    message: 'Capacity must be at least one player.',
    codes: ['23514'],
  },
  {
    contains: 'an event must end after it starts',
    message: 'The game must end after it starts.',
    codes: ['23514'],
  },
  {
    // Order before 'a cancelled event' -- no, these two strings never
    // collide (see the note below), so order does not matter here.
    contains: "a cancelled event's tables cannot be edited",
    message: 'This game was cancelled and its tables can no longer be edited.',
    codes: ['42501'],
  },
  {
    // Distinct from the entry above -- "…event cannot be edited" is not a
    // substring of "…event's tables cannot be edited", so the two never
    // collide regardless of which is checked first.
    contains: 'a cancelled event cannot be edited',
    message: 'This game was cancelled and can no longer be edited.',
    codes: ['42501'],
  },
  {
    contains: 'this event is not part of a series',
    message: 'This game is not part of a series.',
    codes: ['42501'],
  },
  {
    contains: 'a past occurrence is history and cannot be reset',
    message: 'That date has already passed and cannot be reset.',
    codes: ['42501'],
  },
  {
    contains: 'too many tables',
    message: 'This game already has the maximum of 20 tables.',
    codes: ['23514'],
  },
  {
    contains: 'an event must keep at least one table',
    message: 'A game must keep at least one table.',
    codes: ['23514'],
  },
  {
    contains: 'no such event',
    // Raised as P0002 from cancel_event/add_event_table/reset_event_to_series
    // and 42501 from update_event -- one more reason the code cannot be part
    // of the match.
    message: 'This game is no longer listed.',
    codes: ['P0002', '42501'],
  },
  {
    contains: 'no such table',
    message: 'That table is no longer part of this game.',
    codes: ['P0002'],
  },
  {
    contains: 'no such series',
    message: 'This series is no longer listed.',
    codes: ['P0002'],
  },
  {
    contains: 'venue not available to this club',
    // assert_venue_available, called by create_event/update_event/
    // update_event_series whenever a venue changes.
    message: 'That venue is not available to this group.',
    codes: ['42501'],
  },
  {
    // assert_club_organizer, called first by every one of these functions.
    // A member without the organizer role hitting Cancel, Remove table, or
    // End series used to be told the connection was down.
    contains: 'not an organizer of this club',
    message: 'Only a host can do that.',
    codes: ['42501'],
  },
  {
    contains: 'fee cannot be negative',
    message: 'The cost to play cannot be negative.',
    codes: ['23514'],
  },
  {
    contains: 'minimum spend cannot be negative',
    message: 'The minimum spend cannot be negative.',
    codes: ['23514'],
  },
];

function rpcErrorMessage(error: RpcError): string {
  if (!error) return GENERIC_ERROR;
  const text = error.message ?? '';
  const match = RPC_ERROR_MESSAGES.find((candidate) => text.includes(candidate.contains));
  return match ? match.message : GENERIC_ERROR;
}

type EventRow = Omit<
  ClubEvent,
  'venue_name' | 'table_count' | 'event_tables' | 'bookings'
> & {
  venues: { name: string } | null;
  event_tables: { id: string; capacity: number; label: string }[] | null;
  bookings: EventBookingRow[] | null;
};

function toClubEvent(row: EventRow): ClubEvent {
  const { venues, event_tables, bookings, ...rest } = row;
  return {
    ...rest,
    venue_name: venues?.name ?? '',
    table_count: event_tables?.length ?? 0,
    event_tables: event_tables ?? [],
    bookings: bookings ?? [],
  };
}

/**
 * Every event still relevant to this club: not yet ended. No longer gated
 * on `starts_at` the way it used to be — matches the same "relevant until
 * it ends" rule `my_upcoming_bookings`
 * (20260827070000_my_upcoming_bookings_check_in.sql) already uses.
 * Dropping an event the instant it started used to hide it from
 * Home's need-a-fourth alerts (lib/use-needs-you.ts) for exactly the games
 * that most need to stay reachable: an organizer's own in-progress game
 * they never booked a seat at.
 *
 * `needAFourthAlerts` (lib/dashboard.ts) is the OTHER consumer of this
 * function's output and is unaffected by the widened window: `needsAFourth`
 * (lib/bookings.ts) already refuses to fire once `startsAt <= now` (its own
 * `until > 0` guard), so an in-progress event newly included here can never
 * produce a spurious "needs a 4th" alert.
 */
export async function fetchUpcomingEvents(
  clubId: string,
): Promise<ClubEvent[] | null> {
  try {
    const { data, error } = await supabase
      .from('events')
      .select(EVENT_COLUMNS)
      .eq('club_id', clubId)
      .gte('ends_at', new Date().toISOString())
      .order('starts_at');

    if (error) {
      console.error('fetchUpcomingEvents failed', error);
      return null;
    }
    return (data as unknown as EventRow[]).map(toClubEvent);
  } catch (cause) {
    console.error('fetchUpcomingEvents failed', cause);
    return null;
  }
}

export async function fetchEvent(eventId: string): Promise<ClubEvent | null> {
  try {
    const { data, error } = await supabase
      .from('events')
      .select(EVENT_COLUMNS)
      .eq('id', eventId)
      .single();

    if (error || !data) {
      console.error('fetchEvent failed', error);
      return null;
    }
    return toClubEvent(data as unknown as EventRow);
  } catch (cause) {
    console.error('fetchEvent failed', cause);
    return null;
  }
}

export async function fetchEventTables(
  eventId: string,
): Promise<EventTable[] | null> {
  try {
    const { data, error } = await supabase
      .from('event_tables')
      .select(EVENT_TABLE_COLUMNS)
      .eq('event_id', eventId)
      .order('position');

    if (error) {
      console.error('fetchEventTables failed', error);
      return null;
    }
    return data as EventTable[];
  } catch (cause) {
    console.error('fetchEventTables failed', cause);
    return null;
  }
}

type SeriesRow = Omit<EventSeries, 'venue_name'> & {
  venues: { name: string } | null;
};

function toEventSeries(row: SeriesRow): EventSeries {
  const { venues, ...rest } = row;
  return {
    ...rest,
    venue_name: venues?.name ?? '',
  };
}

export async function fetchSeries(
  seriesId: string,
): Promise<EventSeries | null> {
  try {
    const { data, error } = await supabase
      .from('event_series')
      .select(SERIES_COLUMNS)
      .eq('id', seriesId)
      .single();

    if (error || !data) {
      console.error('fetchSeries failed', error);
      return null;
    }
    return toEventSeries(data as unknown as SeriesRow);
  } catch (cause) {
    console.error('fetchSeries failed', cause);
    return null;
  }
}

/**
 * The occurrences a host has customised, so the series edit screen can name
 * them in its toggle rather than showing a bare count. Future and live only —
 * cancelled weeks are never touched by a series edit, with or without the
 * toggle, so listing them would misdescribe what the toggle does.
 */
export async function fetchOverriddenOccurrences(
  seriesId: string,
): Promise<ClubEvent[] | null> {
  try {
    const { data, error } = await supabase
      .from('events')
      .select(EVENT_COLUMNS)
      .eq('series_id', seriesId)
      .neq('status', 'cancelled')
      .gte('starts_at', new Date().toISOString())
      .order('starts_at');

    if (error) {
      console.error('fetchOverriddenOccurrences failed', error);
      return null;
    }
    return (data as unknown as EventRow[])
      .map(toClubEvent)
      .filter((e) => e.overrides.length > 0);
  } catch (cause) {
    console.error('fetchOverriddenOccurrences failed', cause);
    return null;
  }
}

/**
 * How many future, non-cancelled occurrences a series still has — the exact
 * set `end_event_series(cancel_future => true)` is about to cancel. The edit
 * screen's "Change the schedule" control (Task 15) uses this so ending a
 * series is a number a host can weigh, not just a warning: "cancels every
 * future game" says nothing about whether that is one game or forty.
 */
export async function fetchFutureOccurrenceCount(
  seriesId: string,
): Promise<number | null> {
  try {
    const { count, error } = await supabase
      .from('events')
      .select('id', { count: 'exact', head: true })
      .eq('series_id', seriesId)
      .neq('status', 'cancelled')
      .gte('starts_at', new Date().toISOString());

    if (error) {
      console.error('fetchFutureOccurrenceCount failed', error);
      return null;
    }
    return count ?? 0;
  } catch (cause) {
    console.error('fetchFutureOccurrenceCount failed', cause);
    return null;
  }
}

/**
 * Club-local calendar values in, an instant computed in Postgres out.
 *
 * `date` and `startTime` are exactly the digits the host picked — a calendar
 * date and a wall-clock time, carrying no instant between them. `create_event`
 * resolves them against `clubs.timezone` with the same
 * `(date + time) at time zone club_tz` expression that materializes a series,
 * so a one-off game and the first week of a series at 7pm land on the same
 * instant. Nothing on this path converts a timezone in JavaScript; that is
 * the point (see supabase/migrations/20260823070000).
 */
export async function createEvent(input: {
  clubId: string;
  /** Optional: blank or null creates an unnamed game (sent as null). */
  title: string | null;
  venueId: string;
  notes: string;
  /** 'YYYY-MM-DD', club-local. */
  date: string;
  /** 'HH:MM' wall-clock, club-local. */
  startTime: string;
  durationMinutes: number;
  tableCount: number;
  /**
   * Whether this game asks for check-in at the door — Task 14. Maps onto
   * `create_event`'s `check_in` argument (positional last, defaulted to
   * `false` server-side — supabase/migrations/20260827010000), required here
   * rather than optional because both callers (the create screen's one-off
   * and series paths) always have an explicit answer from the form's own
   * `Toggle`, which itself defaults to off.
   */
  checkInRequired: boolean;
  /** Integer cents. `0` for "no fee". */
  feeCents: number;
  /** Integer cents. `0` for "no minimum spend". */
  minSpendCents: number;
  /** Which visibility this game uses. Seeded from the club's
   *  default_game_mode by the caller; the RPC itself also falls back to
   *  the club's default if this is somehow omitted. */
  gameMode: GameMode;
  /**
   * Whether this game seats players at assigned tables or lets them roam --
   * Task 3. Maps onto `create_event`'s `event_seating_mode` argument
   * (supabase/migrations/20260906120000), which itself defaults to
   * 'assigned_tables' server-side, so omitting this keeps today's behaviour.
   */
  seatingMode?: 'assigned_tables' | 'open_seating';
  /**
   * A cap on confirmed players, independent of table capacity. `null` or
   * omitted means uncapped. Maps onto `create_event`'s `capacity_limit`
   * argument -- named differently from the column it seeds
   * (`events.capacity`) because a parameter named `capacity` would shadow
   * the `event_tables.capacity` column the function also references.
   */
  capacity?: number | null;
}): Promise<{ eventId: string | null; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc('create_event', {
      target_club: input.clubId,
      event_title: input.title?.trim() || null,
      target_venue: input.venueId,
      event_notes: input.notes.trim(),
      event_date: input.date,
      start_time: input.startTime,
      duration_minutes: input.durationMinutes,
      table_count: input.tableCount,
      check_in: input.checkInRequired,
      fee_cents: input.feeCents,
      min_spend_cents: input.minSpendCents,
      event_game_mode: input.gameMode,
      event_seating_mode: input.seatingMode ?? 'assigned_tables',
      capacity_limit: input.capacity ?? null,
    });

    if (error || !data) {
      console.error('createEvent failed', error);
      return { eventId: null, error: rpcErrorMessage(error) };
    }
    return { eventId: data as string, error: null };
  } catch (cause) {
    console.error('createEvent failed', cause);
    return { eventId: null, error: GENERIC_ERROR };
  }
}

/**
 * A null field means "leave this alone", matching the RPC exactly. The one
 * exception is clearing the (optional) name: `title: ''` (or whitespace)
 * clears it to NULL, since null already means "leave it alone".
 *
 * Calendar values, not instants, for the same reason as `createEvent`: the
 * edit screen must not reintroduce a second client-side implementation of the
 * date-plus-wall-time-in-a-timezone conversion. Passing `date` alone moves the
 * occurrence to another day and keeps its wall-clock time; passing
 * `startTime` or `durationMinutes` alone keeps its day. Leaving all three out
 * leaves the stored instants untouched, exactly as they are.
 */
export async function updateEvent(
  eventId: string,
  input: {
    title?: string | null;
    venueId?: string | null;
    notes?: string | null;
    /** 'YYYY-MM-DD', club-local. */
    date?: string | null;
    /** 'HH:MM' wall-clock, club-local. */
    startTime?: string | null;
    durationMinutes?: number | null;
    /**
     * Null/omitted means "leave this alone", matching every other field
     * here — Task 14. Maps onto `update_event`'s `new_check_in_required`
     * argument (supabase/migrations/20260827010000) — named differently from
     * `create_event`'s `check_in`, which follows that function's own
     * `new_*`-prefixed naming for every optional "leave alone" argument.
     * supabase-js sends exactly the keys it is given, with no compile-time
     * check against the RPC's real parameter names — get this one wrong and
     * PostgREST reports no matching function overload at call time.
     */
    checkInRequired?: boolean | null;
    /** Null/omitted means "leave this alone". Integer cents. */
    feeCents?: number | null;
    /** Null/omitted means "leave this alone". Integer cents. */
    minSpendCents?: number | null;
    /** Null/omitted means "leave this alone". */
    gameMode?: GameMode | null;
    /** Null/omitted means "leave this alone". */
    seatingMode?: 'assigned_tables' | 'open_seating' | null;
    /**
     * Null/omitted means "leave this alone" -- matching every other field
     * here. This cannot also express "make it uncapped": `capacity`'s own
     * null already means uncapped, so a null here is ambiguous between "no
     * change" and "clear it". `clearCapacity` below is the distinct signal
     * for the latter, the same shape `clearEndsOn` already uses opposite
     * `endsOn` on `updateEventSeries`.
     */
    capacity?: number | null;
    /**
     * Un-sets an already-set capacity, so the event goes uncapped again.
     * `capacity: null` cannot express this -- see `capacity` above. Takes
     * precedence over `capacity` if a caller somehow sends both (see
     * supabase/migrations/20260906130000's `eff_capacity` resolution).
     */
    clearCapacity?: boolean;
  },
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('update_event', {
      target_event: eventId,
      // null = leave the name alone; '' = clear it (20261021100000).
      new_title: input.title == null ? null : input.title.trim(),
      new_venue_id: input.venueId ?? null,
      new_notes: input.notes ?? null,
      new_date: input.date ?? null,
      new_start_time: input.startTime ?? null,
      new_duration_minutes: input.durationMinutes ?? null,
      new_check_in_required: input.checkInRequired ?? null,
      new_fee_cents: input.feeCents ?? null,
      new_min_spend_cents: input.minSpendCents ?? null,
      new_game_mode: input.gameMode ?? null,
      new_seating_mode: input.seatingMode ?? null,
      new_capacity: input.capacity ?? null,
      clear_capacity: input.clearCapacity ?? false,
    });

    if (error) {
      console.error('updateEvent failed', error);
      return { error: rpcErrorMessage(error) };
    }
    return { error: null };
  } catch (cause) {
    console.error('updateEvent failed', cause);
    return { error: GENERIC_ERROR };
  }
}

export async function cancelEvent(
  eventId: string,
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('cancel_event', {
      target_event: eventId,
    });
    if (error) {
      console.error('cancelEvent failed', error);
      return { error: rpcErrorMessage(error) };
    }
    return { error: null };
  } catch (cause) {
    console.error('cancelEvent failed', cause);
    return { error: GENERIC_ERROR };
  }
}

/**
 * Resets one occurrence back to whatever its series currently says — title,
 * venue, notes, and instant recomputed from `occurrence_date` plus the
 * series' start time, in the club's timezone, with `overrides` cleared.
 * `reset_event_to_series` itself refuses a cancelled or past occurrence (a
 * host typing values for one specific event is a different act from "give me
 * back whatever the series says today", so update_event carries no such
 * guard, but a reset does).
 */
export async function resetEventToSeries(
  eventId: string,
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('reset_event_to_series', {
      target_event: eventId,
    });
    if (error) {
      console.error('resetEventToSeries failed', error);
      return { error: rpcErrorMessage(error) };
    }
    return { error: null };
  } catch (cause) {
    console.error('resetEventToSeries failed', cause);
    return { error: GENERIC_ERROR };
  }
}

/**
 * Records that the caller has opened this game, which clears its "Updated"
 * pill on every device (and, via lib/seen-events, at once on this one). Best-effort: a failure is logged and swallowed — it
 * only means the pill stays until the next successful open.
 */
export async function markEventSeen(eventId: string): Promise<void> {
  // Recorded before the await, so a list that reloads while the RPC is in
  // flight already drops the pill (lib/seen-events.ts).
  noteSeenStarted(eventId);
  try {
    const { error } = await supabase.rpc('mark_event_seen', { target_event: eventId });
    if (error) console.error('markEventSeen failed', error);
    noteSeenSettled(eventId, !error);
  } catch (cause) {
    console.error('markEventSeen failed', cause);
    noteSeenSettled(eventId, false);
  }
}

/**
 * The number of times `addEventTable` retries after losing the
 * `(event_id, position)` race before giving up.
 */
const ADD_TABLE_MAX_ATTEMPTS = 3;

/**
 * Two concurrent adds can both read the same `max(position)` and then both
 * insert at `next_pos` — the loser hits the `unique (event_id, position)`
 * constraint (`23505`), which is the database catching a genuine race, not a
 * fault to surface to the host as-is. Retried a couple of times (the second
 * attempt reads the position the first attempt's insert left behind, so it
 * essentially always succeeds); only after every attempt collides does this
 * fall back to the generic message. A raw `23505` never reaches the caller.
 */
export async function addEventTable(
  eventId: string,
): Promise<{ error: string | null }> {
  for (let attempt = 1; attempt <= ADD_TABLE_MAX_ATTEMPTS; attempt += 1) {
    try {
      const { error } = await supabase.rpc('add_event_table', {
        target_event: eventId,
      });
      if (!error) return { error: null };

      if (error.code === '23505' && attempt < ADD_TABLE_MAX_ATTEMPTS) {
        continue;
      }
      console.error('addEventTable failed', error);
      // The table cap (20), a cancelled event, or a since-deleted event are
      // all real answers a host can act on — not a system fault — so they go
      // through the same vocabulary every other event mutation uses rather
      // than a one-off special case. A raw 23505 (the race above, exhausted)
      // matches nothing in RPC_ERROR_MESSAGES and still falls back here.
      return { error: rpcErrorMessage(error) };
    } catch (cause) {
      console.error('addEventTable failed', cause);
      return { error: GENERIC_ERROR };
    }
  }
  return { error: GENERIC_ERROR };
}

export async function updateEventTable(
  tableId: string,
  input: { label?: string | null; tier?: SkillTier | null },
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('update_event_table', {
      target_table: tableId,
      new_label: input.label ?? null,
      new_tier: input.tier ?? null,
    });
    if (error) {
      console.error('updateEventTable failed', error);
      return { error: rpcErrorMessage(error) };
    }
    return { error: null };
  } catch (cause) {
    console.error('updateEventTable failed', cause);
    return { error: GENERIC_ERROR };
  }
}

export async function removeEventTable(
  tableId: string,
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('remove_event_table', {
      target_table: tableId,
    });
    if (error) {
      console.error('removeEventTable failed', error);
      return { error: rpcErrorMessage(error) };
    }
    return { error: null };
  } catch (cause) {
    console.error('removeEventTable failed', cause);
    return { error: GENERIC_ERROR };
  }
}

export async function createEventSeries(input: {
  clubId: string;
  /** Optional: blank or null creates an unnamed series (sent as null). */
  title: string | null;
  venueId: string;
  notes: string;
  frequency: SeriesFrequency;
  weekday: number;
  nthWeek: number | null;
  startTime: string;
  durationMinutes: number;
  tableCount: number;
  startsOn: string;
  endsOn: string | null;
  /**
   * Whether every occurrence this series materializes asks for check-in —
   * Task 14. Maps onto `create_event_series`'s `check_in` argument
   * (supabase/migrations/20260827010000), required for the same reason
   * `createEvent`'s is: the create screen's `Toggle` always has an explicit
   * value (defaulting to off) by the time either save path runs.
   */
  checkInRequired: boolean;
  feeCents: number;
  minSpendCents: number;
  gameMode: GameMode;
  /**
   * Whether every occurrence this series materializes seats players at
   * assigned tables or lets them roam -- Task 3. Maps onto
   * `create_event_series`'s `series_seating_mode` argument (supabase/
   * migrations/20260906120000), which defaults to 'assigned_tables'
   * server-side, same as `createEvent`'s `seatingMode`.
   */
  seatingMode?: 'assigned_tables' | 'open_seating';
  /**
   * A cap on confirmed players per occurrence, independent of table
   * capacity. `null` or omitted means uncapped. Maps onto
   * `create_event_series`'s `capacity_limit` argument -- see `createEvent`'s
   * `capacity` for why it is not named `capacity` server-side.
   */
  capacity?: number | null;
}): Promise<{ seriesId: string | null; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc('create_event_series', {
      target_club: input.clubId,
      series_title: input.title?.trim() || null,
      target_venue: input.venueId,
      series_notes: input.notes.trim(),
      freq: input.frequency,
      weekday: input.weekday,
      nth_week: input.nthWeek,
      start_time: input.startTime,
      duration_minutes: input.durationMinutes,
      table_count: input.tableCount,
      starts_on: input.startsOn,
      ends_on: input.endsOn,
      check_in: input.checkInRequired,
      fee_cents: input.feeCents,
      min_spend_cents: input.minSpendCents,
      series_game_mode: input.gameMode,
      series_seating_mode: input.seatingMode ?? 'assigned_tables',
      capacity_limit: input.capacity ?? null,
    });

    if (error || !data) {
      console.error('createEventSeries failed', error);
      return { seriesId: null, error: rpcErrorMessage(error) };
    }
    return { seriesId: data as string, error: null };
  } catch (cause) {
    console.error('createEventSeries failed', cause);
    return { seriesId: null, error: GENERIC_ERROR };
  }
}

export async function updateEventSeries(
  seriesId: string,
  input: {
    title?: string | null;
    venueId?: string | null;
    notes?: string | null;
    startTime?: string | null;
    durationMinutes?: number | null;
    tableCount?: number | null;
    /** A club-local calendar date, or null/omitted to leave it alone. */
    endsOn?: string | null;
    /**
     * Un-sets an already-set `ends_on`, so the series runs indefinitely
     * again. `endsOn: null` cannot express this — every other field here
     * follows the same convention, where null means "leave this alone", not
     * "clear it" — so this is a distinct signal. Takes precedence over
     * `endsOn` if a caller somehow sends both (see
     * supabase/migrations/20260823080000).
     */
    clearEndsOn?: boolean;
    includeOverridden?: boolean;
    /**
     * Null/omitted means "leave this alone". Unlike `updateEvent`'s
     * `checkInRequired`, the edit screen's "whole series" scope sends this
     * unconditionally (like `title`/`venueId`/`notes`/`startTime` above) —
     * see this file's `EventSeries.check_in_required` doc for why that is
     * safe: the form field is seeded from the SERIES row, never the
     * occurrence, so an untouched toggle round-trips as a no-op through the
     * RPC's own `eff_check_in := coalesce(new_check_in_required,
     * se.check_in_required)` gate (supabase/migrations/20260827010000).
     */
    checkInRequired?: boolean | null;
    feeCents?: number | null;
    minSpendCents?: number | null;
    gameMode?: GameMode | null;
    /** Null/omitted means "leave this alone". */
    seatingMode?: 'assigned_tables' | 'open_seating' | null;
    /**
     * Null/omitted means "leave this alone" -- cannot also mean "make it
     * uncapped", the same reason `updateEvent`'s `capacity` cannot: the
     * column's own null already means uncapped. `clearCapacity` below is the
     * distinct signal, mirroring `clearEndsOn`/`endsOn` above.
     */
    capacity?: number | null;
    /**
     * Un-sets an already-set capacity, so the series (and its future,
     * unoverridden occurrences) goes uncapped again. Takes precedence over
     * `capacity` if a caller somehow sends both, the same as `clearEndsOn`
     * over `endsOn`.
     */
    clearCapacity?: boolean;
  },
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('update_event_series', {
      target_series: seriesId,
      // null = leave the name alone; '' = clear it (20261021100000).
      new_title: input.title == null ? null : input.title.trim(),
      new_venue_id: input.venueId ?? null,
      new_notes: input.notes ?? null,
      new_start_time: input.startTime ?? null,
      new_duration: input.durationMinutes ?? null,
      new_table_count: input.tableCount ?? null,
      new_ends_on: input.endsOn ?? null,
      include_overridden: input.includeOverridden ?? false,
      clear_ends_on: input.clearEndsOn ?? false,
      new_check_in_required: input.checkInRequired ?? null,
      new_fee_cents: input.feeCents ?? null,
      new_min_spend_cents: input.minSpendCents ?? null,
      new_game_mode: input.gameMode ?? null,
      new_seating_mode: input.seatingMode ?? null,
      new_capacity: input.capacity ?? null,
      clear_capacity: input.clearCapacity ?? false,
    });

    if (error) {
      console.error('updateEventSeries failed', error);
      return { error: rpcErrorMessage(error) };
    }
    return { error: null };
  } catch (cause) {
    console.error('updateEventSeries failed', cause);
    return { error: GENERIC_ERROR };
  }
}

export async function endEventSeries(
  seriesId: string,
  cancelFuture = true,
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('end_event_series', {
      target_series: seriesId,
      cancel_future: cancelFuture,
    });
    if (error) {
      console.error('endEventSeries failed', error);
      return { error: rpcErrorMessage(error) };
    }
    return { error: null };
  } catch (cause) {
    console.error('endEventSeries failed', cause);
    return { error: GENERIC_ERROR };
  }
}
