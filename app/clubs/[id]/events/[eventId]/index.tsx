import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Text, TextInput } from '../../../../../components/Text';
import BringSomeoneSheet from '../../../../../components/BringSomeoneSheet';
import Button from '../../../../../components/Button';
import Card from '../../../../../components/Card';
import CheckInControl from '../../../../../components/CheckInControl';
import ErrorBanner from '../../../../../components/ErrorBanner';
import RoundTimer from '../../../../../components/RoundTimer';
import CueCardDrawer, { CueCardsRow } from '../../../../../components/CueCardDrawer';
import GameFacts from '../../../../../components/game/GameFacts';
import GameHeader from '../../../../../components/game/GameHeader';
import HostTurnCard from '../../../../../components/game/HostTurnCard';
import DatePollCard from '../../../../../components/game/DatePollCard';
import GameRecapCard from '../../../../../components/game/GameRecapCard';
import MixTablesSheet from '../../../../../components/game/MixTablesSheet';
import OfferDatesSheet from '../../../../../components/game/OfferDatesSheet';
import StandingSeatRow from '../../../../../components/game/StandingSeatRow';
import { ActionBar } from '../../../../../components/GameForm';
import WarmUpCard from '../../../../../components/WarmUpCard';
import ThemeBand from '../../../../../components/hub/ThemeBand';
import type { ReseatPlan, ReseatPlayer, ReseatTable } from '../../../../../lib/reseat';
import { fetchWarmUp, type WarmUp } from '../../../../../lib/puzzles';
import { loadCueCardsAutoOpened, markCueCardsAutoOpened, shouldAutoOpen } from '../../../../../lib/cue-cards';
import { appOrigin } from '../../../../../lib/mahj-nights';
import {
  directionsUrl,
  fetchVenuePlace,
  firstName,
  placeDetail,
  shareGame,
  type VenuePlace,
} from '../../../../../lib/game-page';
import { avatarColorsFor } from '../../../../../lib/friends';
import Screen from '../../../../../components/Screen';
import TableCard from '../../../../../components/TableCard';
import TipCard, { TipText } from '../../../../../components/TipCard';
import WaitlistPanel from '../../../../../components/WaitlistPanel';
import {
  CalendarIcon,
  ClipboardListIcon,
  MessageCircleIcon,
  PencilIcon,
  PeopleIcon,
  PlusIcon,
} from '../../../../../components/icons';
import {
  checkInOpen,
  clearAttendance,
  fetchMyCheckIn,
  recordAttendance,
  type AttendanceState,
} from '../../../../../lib/attendance';
import {
  canInvite,
  createInvite,
  fetchClub,
  fetchRoster,
  sendClubInviteEmail,
} from '../../../../../lib/clubs';
import type { Club, ClubMember } from '../../../../../lib/clubs';
import { isValidEmail } from '../../../../../lib/auth';
import { GENERIC_ERROR } from '../../../../../lib/constants';
import {
  acceptBookingInvite,
  acceptPromotionOffer,
  applyTablePlan,
  callForAFourth,
  cancelBooking,
  commitBooking,
  declineBooking,
  declinePromotionOffer,
  fetchEventAcceptedCount,
  fetchEventSeating,
  fetchOpenOffer,
  needsAFourth,
  placeBooking,
  proposeBooking,
  seatsRemaining,
  takesSeat,
  tierWarning,
  waitlistLabel,
  withdrawBookingInvite,
  type SeatOccupant,
  type SkillLevel,
} from '../../../../../lib/bookings';
import {
  addEventTable,
  fetchEvent,
  fetchEventTables,
  fetchSeries,
  formatEventDate,
  formatEventTime,
  formatFeeCents,
  frequencyLabel,
  markEventSeen,
  removeEventTable,
  resetEventToSeries,
  type ClubEvent,
  type EventSeries,
  type EventTable,
} from '../../../../../lib/events';
import { gameHeadline } from '../../../../../lib/home';
import { actorName } from '../../../../../lib/members';
import {
  answerHostTurn,
  assignHostAsk,
  fetchHostAskTarget,
  fetchHostRotation,
  type RotationEntry,
} from '../../../../../lib/host-rotation';
import {
  chooseEventDate,
  datePollErrorMessage,
  fetchDatePoll,
  offerEventDates,
  voteEventDates,
  type DatePoll,
} from '../../../../../lib/date-poll';
import { fetchGameRecap, type GameRecap } from '../../../../../lib/game-recap';
import {
  claimStandingSeat,
  fetchStandingSeats,
  releaseStandingSeat,
  standingSeatLabel,
  type StandingSeats,
} from '../../../../../lib/standing-seats';
import { openThreadForEvent } from '../../../../../lib/messages';
import {
  deleteRound,
  fetchTableRounds,
  recordRound,
  type TableRound,
} from '../../../../../lib/rounds';
import { useGuides } from '../../../../../lib/use-guides';
import { goBack } from '../../../../../lib/navigation';
import { useSession } from '../../../../../lib/session';
import { supabase } from '../../../../../lib/supabase';
import { addHours } from '../../../../../lib/time';
import { colors, radius, space, type } from '../../../../../lib/theme';
import { findTheme } from '../../../../../lib/themes';

/**
 * The member-facing view of one game. What a member sees: the time and
 * venue (in the club's own timezone, never the device's), any notes, every
 * table with its tier and who is seated at it, and — for a game that is
 * still `published` and in the future — a tap-to-book empty seat at each
 * table, plus a waitlist panel once the game is full. A cancelled or
 * already-started game gets no `onTakeSeat` at all (see `canBook` below):
 * no disabled control that errors when pressed, just nothing to press.
 * A member holding a CONFIRMED seat can also give it up directly, the same
 * way: tapping their own seat (via `SeatGrid`'s `onLeaveSeat`, gated on the
 * same `canBook`) opens a panel with one action, "Leave this game", which
 * calls `cancelBooking` on their own booking id — see `leaveSeat` below.
 * `cancel_booking` has always accepted the seat's own occupant
 * (supabase/migrations/20260825030000_booking_cancellation.sql); this
 * screen simply never called it that way for anyone but the waitlisted
 * case (`leaveWaitlist`) until now — see
 * .superpowers/sdd/member-leave-seat.md.
 *
 * Organizers (host or co-organizer — `canInvite`, the same test the SQL
 * functions below enforce) additionally get table management and seating
 * controls: Remove table rendered into `TableCard`'s `children` slot
 * (tier editing itself moved to the edit screen — Task 8; this screen keeps
 * only the read-only `SkillTierPips` + word on each table's heading line),
 * "Call for a 4th now" (also in `children`, computed by
 * `canCallForAFourth` below), and — inside `TableCard`'s own `SeatGrid` —
 * tapping an occupied seat reveals THAT person's actions (move to another
 * table, or remove them from the game entirely) instead of everyone's at
 * once. `openBookingId` below is what keeps only one such panel open across
 * the whole screen, since every table renders its own SeatGrid instance.
 * This replaces the old `HostSeating` component, which listed every
 * occupant of a table with a "Move to …" button per OTHER table plus
 * "Remove from game" attached to each row — the seat grid directly above it
 * already named everyone, so that list was a second copy of the same
 * people with buttons attached (see
 * .superpowers/sdd/seat-tap-host-controls.md). One level down, in
 * `WaitlistPanel`'s "Coming, not yet seated" section, a host still gets a
 * "Seat at …" option per table for anyone confirmed but not yet placed — a
 * seat tap can't reach somebody who has no seat. There is deliberately no
 * "Unseat" control: a host who wants somebody off a table moves them
 * elsewhere or removes them from the game, never parks them in limbo on
 * purpose. Also: an edit link (Task 15), a cancel action, and — only on a
 * series occurrence they have personally customised — a "Reset to the
 * series" control. When an event asks for check-in (Task 12), an organizer
 * additionally gets a "Door list" link to the door screen (Task 11), and a
 * member holding a confirmed seat gets their own `CheckInControl`, gated on
 * `memberCheckInOpen` (`checkInOpen`, lib/attendance.ts) below. The "Door
 * list" link is deliberately NOT window-gated: it is a read, not a write,
 * and event_attendance's reads are not window-bound — an organizer must be
 * able to open last Tuesday's game and still see who turned up. Only the
 * door screen's own controls (its "Here" / "Not coming" taps) are gated on
 * the organizer's window, with its 24-hour tail for a retroactive
 * correction; that screen disables itself once the window closes. Do not
 * add a `disabled={!organizerCheckInOpen}` (or similar) to this link — that
 * would silently make past games' attendance unreadable again.
 */
export default function EventScreen() {
  const { id: clubId, eventId } = useLocalSearchParams<{
    id: string;
    eventId: string;
  }>();
  const { session, loading } = useSession();
  const guides = useGuides();
  const router = useRouter();
  // Pushed from the hub's Games section (and from Home), so popping returns
  // to wherever the caller came from; a cold open (deep link, web reload)
  // has nothing to pop, so it falls back to the hub's Games section rather
  // than assuming Home.
  const onBack = () => goBack(router, `/clubs/${clubId}/games`);

  const [club, setClub] = useState<Club | null>(null);
  const [event, setEvent] = useState<ClubEvent | null>(null);
  const [tables, setTables] = useState<EventTable[]>([]);
  // Separate from the "essential data missing" case below, on purpose. The
  // club detail screen (Task 12) originally conflated "the tables fetch
  // failed" with "this game has zero tables" by defaulting straight to `[]`
  // — a member would read a failed load as an empty, table-less game rather
  // than a screen that could not load. Club and event ARE essential (there
  // is nothing to show without them); the table list is a section that can
  // fail on its own while the rest of the screen still renders correctly.
  const [tablesFailed, setTablesFailed] = useState(false);
  const [series, setSeries] = useState<EventSeries | null>(null);
  const [isOrganizer, setIsOrganizer] = useState(false);
  const [mySkillLevel, setMySkillLevel] = useState<SkillLevel | null>(null);
  const [ready, setReady] = useState(false);
  // Cue cards (batch 4a): open by themselves once per game, on this device,
  // for a new player -- "I'm new" on their Mahj Night RSVP, or a Beginner
  // skill level.
  const [cueCardsOpen, setCueCardsOpen] = useState(false);
  const [rsvpIsBeginner, setRsvpIsBeginner] = useState<boolean | null>(null);
  const cueCardsTried = useRef(false);
  // Tonight's warm-up (batch 4a): the weekly puzzle, answer from the start.
  const [warmUp, setWarmUp] = useState<WarmUp | null>(null);
  // The venue's address and town, for the facts card (v3). Null until loaded
  // or on failure: the card then shows just the venue's name.
  const [venuePlace, setVenuePlace] = useState<VenuePlace | null>(null);
  // "Link copied." in the header for a moment after sharing on web.
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Written synchronously and cleared on every exit path -- `busy` state
  // alone is read from the render closure, so a guard written as `if (busy)
  // return` is blind to a second tap landing before React has re-rendered
  // with the disabled button. See app/clubs/index.tsx's busyRef.
  const messageBusyRef = useRef(false);

  // Who is coming: every live (confirmed or waitlisted) booking, plus
  // whether the fetch itself failed. Kept separate from `tablesFailed` for
  // the same reason that one is separate from the essential-data guard
  // below: the tables can load fine while the guest list fails, or vice
  // versa, and each failure should only blank its own section.
  const [seating, setSeating] = useState<SeatOccupant[]>([]);
  const [seatingFailed, setSeatingFailed] = useState(false);

  // The headcount a not-yet-placed invitee sees instead of the full table
  // view on an `invite_only` game (see `canSeeFullRoster` below) --
  // `fetchEventAcceptedCount` (Task 9), via `event_accepted_count`. `null`
  // covers both "not loaded yet" and a failed fetch; there is no separate
  // failed-vs-empty distinction to preserve here the way there is for
  // `seating`, since the headcount note's own copy already reads sensibly
  // for a null count ("This is an invite-only game.").
  const [acceptedCount, setAcceptedCount] = useState<number | null>(null);

  // Every round across every table of this event, newest first, plus
  // whether the fetch itself failed -- kept separate from `tablesFailed`
  // for the same reason `seatingFailed` is: a failed rounds fetch must not
  // read as "no rounds have been played."
  const [rounds, setRounds] = useState<TableRound[]>([]);
  const [roundsFailed, setRoundsFailed] = useState(false);

  // The roster BringSomeoneSheet's picker offers, kept separate from the
  // organizer-only `isOrganizer`/`mySkillLevel` derivation the roster fetch
  // already fed below. `rosterFailed` matters for the same reason
  // `tablesFailed`/`seatingFailed` do: a failed fetch and a genuinely empty
  // roster must not read the same way. Reading a failure as "you have nobody
  // to bring" would be a false statement, not just a missing feature — so the
  // sheet's entry points are hidden on failure rather than opened onto an
  // empty picker.
  const [roster, setRoster] = useState<ClubMember[]>([]);
  const [rotation, setRotation] = useState<RotationEntry[]>([]);
  // The one game of the group that can carry a host ask (host_ask_target).
  const [hostAskTarget, setHostAskTarget] = useState<string | null>(null);
  // Standing seats on a repeating game (batch 4b-1), and how many games the
  // member's last claim could only waitlist them for.
  const [standingSeats, setStandingSeats] = useState<StandingSeats | null>(null);
  const [standingWaitlisted, setStandingWaitlisted] = useState(0);
  const [rosterFailed, setRosterFailed] = useState(false);
  // The game's open date poll (batch 4b-2); null when none or unreadable.
  const [datePoll, setDatePoll] = useState<DatePoll | null>(null);
  // A finished group game's recap (batch 4c-1); null when none or unreadable.
  const [gameRecap, setGameRecap] = useState<GameRecap | null>(null);
  const [offerDatesOpen, setOfferDatesOpen] = useState(false);
  const [offerDatesError, setOfferDatesError] = useState<string | null>(null);
  const [mixOpen, setMixOpen] = useState(false);
  const [mixError, setMixError] = useState<string | null>(null);

  // Whether BringSomeoneSheet is open. There used to be a per-table entry
  // point too (see the git history around this file, and TableCard's own
  // docstring), which meant this tracked *which* table the sheet was open
  // for. The human decided to keep only this screen-level "Bring someone" —
  // the sheet already asks "Where?" with every table plus "Any table", so a
  // per-table button only pre-selected a chip the member could change in
  // the next breath, and those buttons vanished one by one as tables filled
  // with no explanation. A plain boolean is what is left once there is only
  // one place this can be opened from.
  const [isBringingSomeone, setIsBringingSomeone] = useState(false);
  // The table an open seat's tap invites to (a host tapping an Open seat);
  // null for the footer's "Invite players", which offers every table.
  const [inviteTableId, setInviteTableId] = useState<string | null>(null);

  // The organizer's guest-invite form: an email address, a busy flag for the
  // create-then-send round trip, and whether the most recent submission went
  // through -- mirrors `inviteEmail`/`inviting` on app/clubs/[id]/index.tsx
  // exactly, just scoped to this one event rather than the whole club (see
  // `onInviteGuest` below, which passes `eventId` as `createInvite`'s fourth
  // argument). There is no more link to hold: the invite goes out by email,
  // not as a clicked URL (see `onInviteGuest`'s own doc comment on the
  // resulting UX change).
  const [guestEmail, setGuestEmail] = useState('');
  const [invitingGuest, setInvitingGuest] = useState(false);
  const [guestInviteSent, setGuestInviteSent] = useState(false);

  // A promotion offer currently held open for this member's group, read via
  // `fetchOpenOffer`. RLS (`promotion_offers_select_group`) already scopes
  // the fetch to a group this member actually belongs to, so no client-side
  // filtering on `youId`/`group_id` is needed here. Reshaped from
  // `PromotionOffer` (`offered_seat_count`) to `WaitlistPanel`'s prop shape
  // (`seats`) below, in `load()`.
  const [offer, setOffer] = useState<{
    id: string;
    seats: number;
    expires_at: string;
  } | null>(null);

  // The soft tier warning, held pending a "Book anyway?" confirm. This is
  // the entire enforcement of skill tiers in this product — the database
  // does not check, and the host can move people afterwards.
  const [pendingTier, setPendingTier] = useState<{
    tableId: string;
    message: string;
  } | null>(null);

  // Immediate feedback from the member's own most recent booking attempt,
  // shown alongside (not instead of) the reloaded seating/WaitlistPanel
  // state — the reload is what stays correct as other people book, but a
  // member who just tapped a seat and landed on the waitlist should not
  // have to find their own position in a list to learn where they stand.
  const [waitlistNote, setWaitlistNote] = useState<string | null>(null);

  // Which seated booking's seat-tap panel (Move / Remove) is open. Deliberately
  // NOT owned by TableCard or SeatGrid: this screen renders one SeatGrid
  // instance per table, and "only one person's panel open at a time" is a
  // whole-screen rule, not a per-table one — so the one piece of state that
  // enforces it has to live above every table, the same reason `busy` does.
  const [openBookingId, setOpenBookingId] = useState<string | null>(null);

  // The signed-in member's own check-in state, read through the self-only
  // `check_ins` RLS policy (`fetchMyCheckIn`, lib/attendance.ts) rather than
  // `event_attendance` — that RPC refuses anyone but an organizer. `null`
  // covers both "not determined" and a failed read, same as `offer` below.
  const [myCheckIn, setMyCheckIn] = useState<AttendanceState | null>(null);
  const [checkInBusy, setCheckInBusy] = useState(false);

  const me = session?.user.id ?? '';

  // The game this screen last marked seen (clears its "Updated" pill). Kept
  // in a ref so the reloads after every action, and a session refresh that
  // re-runs the load effect, don't call the RPC again for the same game.
  const markedSeenFor = useRef<string | null>(null);
  // The game on screen now, so a recap read that lands after a switch to
  // another game is dropped.
  const currentEventId = useRef(eventId);
  currentEventId.current = eventId;

  async function load() {
    const [
      loadedClub,
      loadedEvent,
      loadedTables,
      rosterRows,
      seatingRows,
      openOffer,
      myCheckInState,
      loadedRounds,
      headcount,
    ] = await Promise.all([
      fetchClub(clubId),
      fetchEvent(eventId),
      fetchEventTables(eventId),
      fetchRoster(clubId),
      fetchEventSeating(eventId),
      fetchOpenOffer(eventId),
      fetchMyCheckIn(eventId),
      fetchTableRounds(eventId),
      fetchEventAcceptedCount(eventId),
    ]);

    setClub(loadedClub);
    setEvent(loadedEvent);
    setTablesFailed(loadedTables === null);
    setTables(loadedTables ?? []);

    // A failed fetch is not an empty game: `fetchEventSeating` returns
    // `null` on failure and `[]` when nobody has booked yet. Reading the
    // first as the second is exactly the bug `venuesFailed` exists to
    // avoid on the venues screen (todo.md still records that screen
    // getting it wrong) — this game's guest list gets the same treatment.
    setSeatingFailed(seatingRows === null);
    setSeating(seatingRows ?? []);

    setRoundsFailed(loadedRounds === null);
    setRounds(loadedRounds ?? []);

    // `fetchOpenOffer` returns null both on failure and on "no open offer" —
    // unlike seating there is no third failed-vs-empty state to preserve
    // here: an offer that failed to load is indistinguishable from one that
    // doesn't exist, and in both cases the banner should simply not render.
    setOffer(
      openOffer
        ? {
            id: openOffer.id,
            seats: openOffer.offered_seat_count,
            expires_at: openOffer.expires_at,
          }
        : null,
    );

    setMyCheckIn(myCheckInState);

    // A roster fetch failure fails closed to "not an organizer" rather than
    // blanking the screen — the member-facing content above is unaffected,
    // and the worst case is a host who temporarily loses their controls
    // rather than a page that cannot render at all.
    const myRole = (rosterRows ?? []).find(
      (m) => m.profile_id === session?.user.id,
    );
    setIsOrganizer(myRole ? canInvite(myRole.role) : false);
    setMySkillLevel(myRole?.skill_level ?? null);

    setRosterFailed(rosterRows === null);
    setRoster(rosterRows ?? []);

    setAcceptedCount(headcount);

    // Host rotation (batch 4b-1): only a group whose hosts rotate needs it.
    const [loadedRotation, loadedAskTarget] = loadedClub?.hosts_rotate
      ? await Promise.all([fetchHostRotation(clubId), fetchHostAskTarget(clubId)])
      : [null, null];
    setRotation(loadedRotation ?? []);
    setHostAskTarget(loadedAskTarget);

    // A failed read shows nothing rather than an error banner.
    const loadedPoll = loadedEvent ? await fetchDatePoll(loadedEvent.id) : null;
    setDatePoll(loadedPoll === 'error' ? null : loadedPoll);

    const loadedSeries = loadedEvent?.series_id ? await fetchSeries(loadedEvent.series_id) : null;
    setSeries(loadedSeries);
    setStandingSeats(
      loadedEvent?.series_id &&
        loadedSeries &&
        !loadedSeries.ended_at &&
        loadedEvent.game_mode !== 'invite_only'
        ? await fetchStandingSeats(loadedEvent.series_id, clubId)
        : null,
    );
    setReady(true);

    // Only a successful load counts as opening the game: without the club
    // and the event the screen shows "could not be loaded". Fire-and-forget;
    // markEventSeen swallows its own failures, and the catch is a backstop.
    if (loadedClub && loadedEvent && markedSeenFor.current !== eventId) {
      markedSeenFor.current = eventId;
      markEventSeen(eventId).catch(() => {});
    }

    // The recap on a finished group game (batch 4c-1). Read after the rest of
    // the screen and never awaited, so it can't hold the game up; the RPC
    // says null until the morning after. A failed read on a first load shows
    // nothing; on a reload it keeps the recap already showing for this game.
    if (
      loadedEvent &&
      loadedEvent.event_type !== 'mahj_night' &&
      loadedEvent.status !== 'cancelled' &&
      new Date(loadedEvent.ends_at) <= new Date()
    ) {
      const recapFor = loadedEvent.id;
      fetchGameRecap(recapFor)
        .then((loaded) => {
          if (currentEventId.current !== recapFor) return;
          setGameRecap((prev) =>
            loaded !== 'error' ? loaded : prev && prev.eventId === recapFor ? prev : null,
          );
        })
        .catch(() => {});
    } else {
      setGameRecap(null);
    }
  }

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    load().catch(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clubId, eventId, session]);

  // The <Redirect> branch below is the deliberate exception among these
  // early returns -- it renders nothing, and a signed-out visitor belongs at
  // sign-in.
  // Loading and error states keep the back control (phase 6): drawn in
  // Screen's `header` slot, like the loaded header below, so the chevron
  // never moves when the game arrives.
  const stubHeader = <GameHeader onBack={onBack} clubId={null} clubName="" />;

  // The venue's address and town (v3 facts card). Loaded on its own, after
  // the game: the page never waits on it, and without it the card still
  // names the venue (Directions then searches by name).
  const venueId = event?.venue_id ?? null;
  useEffect(() => {
    if (!venueId) return;
    let cancelled = false;
    void fetchVenuePlace(venueId).then((place) => {
      if (!cancelled) setVenuePlace(place);
    });
    return () => {
      cancelled = true;
    };
  }, [venueId]);

  useEffect(() => {
    if (!eventId || !session) return;
    let cancelled = false;
    supabase.rpc('my_event_rsvp_is_beginner', { target_event: eventId }).then(({ data }) => {
      if (!cancelled) setRsvpIsBeginner(data === true);
    });
    return () => {
      cancelled = true;
    };
  }, [eventId, session?.user.id]);

  useEffect(() => {
    if (!eventId || !session) return;
    let cancelled = false;
    const load = () => fetchWarmUp(eventId).then((w) => {
      if (!cancelled) setWarmUp(w);
    });
    void load();
    return () => {
      cancelled = true;
    };
  }, [eventId, session?.user.id]);

  // Fetch again at the start time, so the answer appears without a reload.
  useEffect(() => {
    if (!warmUp || warmUp.revealed || !event) return;
    const wait = Date.parse(event.starts_at) - Date.now();
    if (wait > 24 * 60 * 60 * 1000) return;
    const timer = setTimeout(() => {
      void fetchWarmUp(eventId).then(setWarmUp);
    }, Math.max(wait, 0) + 1000);
    return () => clearTimeout(timer);
  }, [warmUp, event?.starts_at, eventId]);

  useEffect(() => {
    if (!ready || !eventId || cueCardsTried.current) return;
    if (!shouldAutoOpen({ skillLevel: mySkillLevel, rsvpIsBeginner, alreadyOpened: false })) return;
    cueCardsTried.current = true;
    loadCueCardsAutoOpened(eventId).then((already) => {
      if (already) return;
      setCueCardsOpen(true);
      markCueCardsAutoOpened(eventId);
    });
  }, [ready, eventId, mySkillLevel, rsvpIsBeginner]);

  if (loading) {
    return (
      <Screen header={stubHeader} contentStyle={[styles.container, styles.loadingScreen]}>
        <View style={styles.loadingBody}>
          <ActivityIndicator color={colors.accentColor} />
        </View>
      </Screen>
    );
  }

  // Checked before the `!ready` guard below, deliberately: `ready` is only
  // ever set inside the effect above, which returns immediately when there
  // is no session. A signed-out visitor can never make `ready` true, so
  // checking `!ready` first would spin forever instead of sending them to
  // sign in — the same guard-ordering defect already fixed on the club
  // detail screen and the create-game screen (and present in this task's
  // own brief's sample code, which put this check after the `!ready` one).
  if (!session) return <Redirect href="/sign-in" />;

  if (!ready) {
    return (
      <Screen header={stubHeader} contentStyle={[styles.container, styles.loadingScreen]}>
        <View style={styles.loadingBody}>
          <ActivityIndicator color={colors.accentColor} />
        </View>
      </Screen>
    );
  }

  if (!club || !event) {
    return (
      <Screen header={stubHeader} contentStyle={styles.container}>
        <ErrorBanner message="That game could not be loaded." />
      </Screen>
    );
  }

  const overridden = (key: string) => event.overrides.includes(key as never);

  // `reset_event_to_series` refuses a cancelled occurrence and one whose
  // `starts_at` is already in the past (see
  // supabase/migrations/20260823050000_reset_event_to_series_past_guard.sql)
  // — history is not rewritten, and a cancelled week has nothing left to
  // reset onto. The control is hidden rather than shown-and-erroring for
  // either case, so an organizer never taps a button the database is only
  // going to refuse. Comparing `starts_at` (an instant) against `Date.now()`
  // (also an instant) is not a timezone conversion — both sides are UTC
  // epoch milliseconds regardless of the runtime's local zone, so this stays
  // correct under any TZ the app happens to run in.
  const canReset =
    isOrganizer &&
    // Belt-and-suspenders alongside the length check below: nothing in the
    // schema forbids a one-off event's `overrides` from being non-empty (the
    // check constraint only restricts which keys may appear, not that they
    // require a series), and only a series occurrence has anything to reset
    // "back" to. The brief is explicit that a one-off event must never show
    // this control.
    event.series_id !== null &&
    event.overrides.length > 0 &&
    event.status !== 'cancelled' &&
    new Date(event.starts_at).getTime() > Date.now();

  async function run(action: () => Promise<{ error: string | null }>) {
    setBusy(true);
    setError(null);
    const result = await action();
    setBusy(false);
    if (result.error) {
      setError(result.error);
      // A vote or choice on a poll that has since closed: drop the stale card.
      if (result.error === datePollErrorMessage('poll_closed')) await load();
      return;
    }
    await load();
  }

  async function onMessageEveryoneBooked() {
    if (!eventId || messageBusyRef.current) return;
    messageBusyRef.current = true;
    setError(null);
    const { id: threadId, error: threadError } = await openThreadForEvent(eventId);
    messageBusyRef.current = false;
    if (threadError || !threadId) {
      setError(threadError ?? GENERIC_ERROR);
      return;
    }
    router.push(`/messages/${threadId}`);
  }

  // One instant, shared by `canBook` and every table's `needsAFourth` call
  // below, so a table's "needs a 4th" state and the screen's own bookable
  // gate never disagree about what "now" means within a single render.
  const now = new Date();

  const canBook = event.status === 'published' && new Date(event.starts_at) > now;

  // A name for the host turn: the rotation, else the roster (a host who has
  // since left the rotation is still a member).
  function memberName(profileId: string | null | undefined): string | null {
    if (!profileId) return null;
    return (
      rotation.find((r) => r.profileId === profileId)?.name ??
      roster.find((m) => m.profile_id === profileId)?.display_name ??
      null
    );
  }
  const hostingName = firstName(memberName(event.host_id));
  // Only the game the group's ask is on gets the card: one carrying an ask,
  // or (for an organizer's "Nobody's hosting yet") the group's soonest
  // unhosted game. Later games wait their turn and show nothing; an
  // organizer's pick there would be refused anyway.
  const showHostTurn =
    club.hosts_rotate === true &&
    canBook &&
    !event.host_id &&
    (!!event.host_asked_id || event.id === hostAskTarget);

  async function onAnswerHostTurn(accept: boolean) {
    await run(() => answerHostTurn(event!.id, accept));
  }

  async function onOfferDates(options: { date: string; time: string }[]) {
    setBusy(true);
    setError(null);
    setOfferDatesError(null);
    const result = await offerEventDates(event!.id, options);
    setBusy(false);
    if (result.error) {
      // Keep the sheet open; the error shows inside it.
      setOfferDatesError(result.error);
      return;
    }
    setOfferDatesOpen(false);
    await load();
  }

  // Mix tables: every confirmed booking that has a table is a player, and a
  // pending invite that holds a seat counts against its table's room.
  const mixPlayers: ReseatPlayer[] = seating
    .filter((o) => o.status === 'confirmed' && o.event_table_id !== null)
    .map((o) => ({
      bookingId: o.booking_id,
      groupId: o.group_id,
      name: o.display_name ?? 'Former member',
      skill: o.skill_level,
      tableId: o.event_table_id as string,
    }));
  const mixTables: ReseatTable[] = tables.map((t) => ({
    id: t.id,
    label: t.label,
    capacity: t.capacity,
    held: seating.filter(
      (o) => o.status === 'invited' && o.invite_holds_seat === true && o.event_table_id === t.id,
    ).length,
  }));

  async function onApplyMix(plan: ReseatPlan) {
    // The server needs every seated booking, so unmoved ones go too (from === to).
    const fromTable = new Map(mixPlayers.map((p) => [p.bookingId, p.tableId]));
    const moves = plan.tables.flatMap((table) =>
      table.bookingIds.map((booking) => ({
        booking,
        from: fromTable.get(booking) ?? table.tableId,
        to: table.tableId,
      })),
    );
    setBusy(true);
    setMixError(null);
    const result = await applyTablePlan(event!.id, moves);
    setBusy(false);
    if (result.changed) {
      // Someone moved first: pull the new seating (the open sheet re-suggests
      // from it) and say so.
      await load();
      setMixError("Seating changed while you were looking. Here's a fresh suggestion.");
      return;
    }
    if (result.error) {
      setMixError(result.error);
      return;
    }
    setMixOpen(false);
    await load();
  }

  async function onAssignHostAsk(profileId: string) {
    await run(() => assignHostAsk(event!.id, profileId));
  }

  async function onClaimStandingSeat() {
    await run(async () => {
      const result = await claimStandingSeat(event!.series_id!);
      setStandingWaitlisted(result.error ? 0 : result.waitlisted);
      return result;
    });
  }

  async function onReleaseStandingSeat(profileId?: string) {
    setStandingWaitlisted(0);
    await run(() => releaseStandingSeat(event!.series_id!, profileId));
  }

  // A member's own already-confirmed booking can be placed or moved
  // through the whole live game, not just before kickoff --
  // place_booking's own guard now only refuses once the game has ended
  // (20260903060000_place_booking_ends_at.sql). Deliberately separate
  // from `canBook`, which still gates a BRAND NEW booking: creating a
  // fresh seat is untouched by this fix and stays frozen at kickoff.
  const canManageOwnSeat =
    event.status === 'published' && new Date(event.ends_at) > now;

  // Every table full, counting only bookings actually placed at one —
  // confirmed, or held for a pending invite — a booking still awaiting placement (`event_table_id === null`) occupies a
  // seat somewhere but isn't blocking any *specific* table from showing an
  // empty one, so it is deliberately excluded from this per-table count.
  const gameFull =
    !tablesFailed &&
    tables.length > 0 &&
    tables.every((t) => {
      const takenHere = seating.filter(
        (o) => takesSeat(o) && o.event_table_id === t.id,
      ).length;
      return seatsRemaining(t.capacity, takenHere) === 0;
    });

  // The opposite window from `canBook`: rounds can only be recorded once
  // the game has actually started and before it ends, matching the guard
  // ladder `assert_round_writable` enforces server-side
  // (20260902070000_table_rounds_mutations.sql). `canBook` alone would let
  // this render before the game starts; its own gate is "not yet started",
  // exactly the case a round must refuse.
  const gameLive =
    event.status === 'published' &&
    new Date(event.starts_at) <= now &&
    new Date(event.ends_at) > now;

  // This member's own live booking, if any — the thing a seat tap now needs
  // to route on. `myHoldsSeat` below is just this narrowed to a boolean;
  // kept as a separate name because most call sites only ever care whether
  // one exists, not which table it's at or what status it's in.
  const myBooking = seating.find(
    (o) => o.profile_id === me && (o.status === 'confirmed' || o.status === 'waitlisted'),
  );
  const myHoldsSeat = myBooking !== undefined;

  // This member's own pending game invite, if any. `myBooking` above stays
  // confirmed/waitlisted only -- an invite is not a seat yet, so it must
  // not unlock the roster or the leave controls. It drives the Accept /
  // Decline banner and blocks every "book myself" control below:
  // commit_booking would refuse (the invite is the one active row per
  // person per game).
  const myInvite = seating.find(
    (o) => o.profile_id === me && o.status === 'invited',
  );
  const invitedRows = seating.filter((o) => o.status === 'invited');
  // withdraw_booking_invite's own gate: any organizer, or the sender.
  const canWithdraw = (o: SeatOccupant) =>
    canBook && o.status === 'invited' && (isOrganizer || o.booked_by === me);

  // The privacy gate this task adds: on an `invite_only` game, an accepted
  // member who is not yet placed at a table can see only the headcount
  // note below, never the tables/roster themselves -- the database layer
  // (Tasks 2/3) already restricts what such a viewer's own `seating` fetch
  // can return (just their own row), so this is purely about which JSX
  // renders, not an additional access check. `open_play` and an organizer
  // always see the full roster; a confirmed booking, placed or not (P1,
  // 2026-09-24: "accepted and holding a seat"), means the member is in the
  // game, so there is nothing left to hide from them either.
  const canSeeFullRoster =
    event.game_mode === 'open_play' ||
    isOrganizer ||
    myBooking?.status === 'confirmed';

  // The member's own check-in window: starts_at - 1h to ends_at, no
  // organizer tail — once the game ends, self-check-in is done. The
  // organizer's equivalent window (with its 24h tail for a retroactive
  // correction after the fact) is NOT computed here: the "Door list" link
  // below is deliberately not window-gated (event_attendance's reads are
  // not window-bound; only the door screen's own controls are), and no
  // other UI on this screen depends on the organizer window, so this
  // screen has no remaining use for it. The door screen itself
  // (app/clubs/[id]/events/[eventId]/check-in.tsx) still computes and
  // enforces that window on its own controls.
  const memberCheckInOpen = checkInOpen(addHours(event.starts_at, -1), event.ends_at);

  // Open-seating roster support (Task 10): an `open_seating` night has no
  // tables to assign, so the per-table seat grid below never renders for
  // one (see the `isOpenSeating` branch in the JSX) -- this derives the
  // plain roster and per-group badge counts it shows instead. `??
  // 'assigned_tables'` mirrors the column's own `not null default`, the
  // same fallback check-in.tsx already uses for an event read by an older
  // client contract (app/clubs/[id]/events/[eventId]/check-in.tsx).
  const isOpenSeating = (event.seating_mode ?? 'assigned_tables') === 'open_seating';
  const confirmedRoster = seating.filter((o) => o.status === 'confirmed');
  const rosterGroupSizes: Record<string, number> = {};
  for (const person of confirmedRoster) {
    rosterGroupSizes[person.group_id] =
      (rosterGroupSizes[person.group_id] ?? 0) + 1;
  }

  // The section title below must not read `confirmedRoster.length` when the
  // full roster is hidden (`!canSeeFullRoster`): on an `invite_only` open-
  // seating night a non-organizer without a confirmed booking (waitlisted,
  // or a pending invitee) gets back from `event_seating` exactly one row --
  // their own. Rendering
  // that count as the headcount used to show "1 signed up" directly above
  // the privacy card's own, honest `acceptedCount` a few lines down -- two
  // numbers, on the same screen, contradicting each other. `acceptedCount`
  // (already fetched for exactly this privacy card) is the correct number
  // for this viewer; `null` means it has not landed yet (or failed), and the
  // title falls back to naming just the cap, the same way the privacy card
  // below falls back to "This is an invite-only game." for the same value.
  const openSeatingSignedUpCount = canSeeFullRoster
    ? confirmedRoster.length
    : acceptedCount;

  // Confirmed but not placed at any table — "any table" bookings, and
  // whatever `placeBooking(id, null)` produces (the data-layer capability
  // behind the seating rule still stands; there is just no UI button left
  // that calls it with `null` — see `hostPlace`'s own comment below).
  // Rendered exactly ONCE, in WaitlistPanel's "Coming, not yet seated"
  // section — not per table card. This used to be handed to every table's
  // own HostSeating too, so a single unplaced member showed up under Table
  // 1 AND Table 2 AND Table 3, reading as "unseated and still at the
  // table" everywhere a host could place them. HostSeating is gone
  // entirely now (folded into SeatGrid's own seat-tap panel, which can only
  // ever reach a booking that already has a seat) — this list is still the
  // one and only place an unplaced booking is ever offered a table.
  //
  // Task 10: empty for `open_seating` on purpose. There, EVERY confirmed
  // booking has a null `event_table_id` (there are no tables to place
  // anyone at), so this list would otherwise contain the entire roster —
  // duplicating the roster card above and, worse, showing WaitlistPanel's
  // "The host will place them at a table" copy for a mode with no table to
  // place anyone at. The roster block already covers "who is confirmed"
  // for this mode; WaitlistPanel is left with only its "waiting for a
  // seat" section, which still means something for a capped open-seating
  // event's waitlist.
  const unseatedBookings = isOpenSeating
    ? []
    : seating.filter(
        (o) => o.status === 'confirmed' && o.event_table_id === null,
      );

  // Gates both BringSomeoneSheet entry points (TableCard's per-table one and
  // the screen-level "any table" one below). `canBook` matches `onTakeSeat`'s
  // own guard (no booking action on a cancelled/started game). `!rosterFailed`
  // is this sheet's own: a roster that failed to load would open the sheet
  // onto a picker with nobody in it, reading as "you have no one to bring"
  // rather than as the fetch failure it actually is.
  //
  // This used to also require `!myHoldsSeat` -- on the theory that
  // BringSomeoneSheet always seats the opener as its first player, so an
  // already-seated member would meet a guaranteed "already booked" refusal.
  // That was true, but the fix belonged in the sheet, not here: an
  // already-seated member bringing a friend ("I'm in, and Jane wants to
  // come too") is plausibly the commonest use of this feature, and hiding
  // the entry point for it entirely -- with no error explaining why the
  // button just isn't there -- was the wrong remedy for a shape problem in
  // BringSomeoneSheet's player list. The sheet now omits "You" and seeds no
  // seat for an opener already in `booked`, so this gate no longer needs
  // `myHoldsSeat` at all.
  //
  // Task 14 adds one more condition on top of the above: for an
  // `invite_only` game, only the organizer may bring/invite anyone at all --
  // a plain member on a private game gets no "Invite" entry point, matching
  // the whole point of invite-only (the host controls who's in). `open_play`
  // is unchanged: any attendee can still bring someone.
  const canBringSomeone =
    canBook &&
    !rosterFailed &&
    (event.game_mode === 'open_play' || isOrganizer);

  // The gap this fix closes: an `open_seating` night has no seat grid at
  // all (there are no tables — see `isOpenSeating`'s own comment above), so
  // before this the only booking-shaped control on the whole screen was
  // "Invite", which reads as bringing OTHER people, not saying "I'm in"
  // myself. The dashboard already has the right affordance for this exact
  // case (app/clubs/index.tsx's per-row "Join" button, `joinGame`) — this is
  // its event-detail equivalent, routed through this screen's own
  // `bookSeat(null)` (below) rather than a new call. Gated the same way
  // `canBringSomeone` is on `canBook` (published, not yet started) plus
  // `!myHoldsSeat`: a member who already holds a confirmed OR waitlisted
  // booking has nothing left to REJOIN here (a waitlisted one still has
  // "Leave the waitlist" below). Deliberately NOT also gated on `gameFull`
  // the way "Join the waitlist" below is: `gameFull` is computed from
  // `tables`, which is always empty for `open_seating` (no tables exist to
  // fill), so it would never be true here — a capped, full open-seating
  // night still needs this button to book AND land on the waitlist, which
  // `commitBooking`/`bookSeat` already handle without any special-casing.
  const canJoinOpenSeating = isOpenSeating && canBook && !myHoldsSeat && !myInvite;

  // The other half of the same gap: a CONFIRMED open-seating booking had no
  // way to give it up at all, on this screen or the dashboard. Assigned
  // tables gets this for free by tapping your own occupied seat (SeatGrid's
  // panel, `onLeaveSeat={canBook ? leaveSeat : undefined}` below) — but
  // open-seating has no seat grid to tap. `leaveSeat` itself (below) already
  // does exactly what this needs; it just had no button to call it from
  // here. Gated on `canBook` for the same reason `onLeaveSeat` is: cancelling
  // a seat mid-game is the genuinely risky case (a seat freed with nobody
  // present to claim it), not something to make easier once the game has
  // already started.
  const canLeaveOpenSeating =
    isOpenSeating && canBook && myBooking?.status === 'confirmed';

  async function bookSeat(tableId: string | null) {
    setPendingTier(null);
    setBusy(true);
    setError(null);
    const { result, error: bookingError } = await commitBooking({
      eventId,
      players: [me],
      preferredTableId: tableId,
      allowSplit: true,
    });
    setBusy(false);
    if (bookingError) {
      setError(bookingError);
      return;
    }
    // Told directly from this attempt's own result, not read back off the
    // reload below: a real reload would eventually show the same thing via
    // `WaitlistPanel`, but a member who just tapped a seat should not have
    // to go find themselves in a list to learn where they landed.
    setWaitlistNote(
      result && result.outcome === 'waitlisted' && result.waitlist_position !== null
        ? waitlistLabel(result.waitlist_position)
        : null,
    );
    await load();
  }

  // Moves an already-confirmed booking onto a different table via
  // `place_booking` — the RPC that already permits a member to move their
  // own booking, and already refuses a full table, a non-confirmed booking,
  // and a started game. Mirrors `bookSeat`'s own shape (clear any pending
  // warning, go busy, reload on success) but through `placeBooking` rather
  // than `commitBooking`, and with no waitlist outcome to report: a move can
  // only land you at a table, never on the waitlist, so any note left over
  // from an earlier booking attempt is stale and cleared here.
  async function moveSeat(bookingId: string, tableId: string) {
    setPendingTier(null);
    setBusy(true);
    setError(null);
    const { error: moveError } = await placeBooking(bookingId, tableId);
    setBusy(false);
    if (moveError) {
      setError(moveError);
      return;
    }
    setWaitlistNote(null);
    await load();
  }

  // The single place a seat tap's outcome is decided: a fresh booking via
  // `commitBooking` when this member holds nothing yet, or — when they
  // already hold a CONFIRMED booking somewhere (a specific table, or "any
  // table" with a null event_table_id) — a move of that same booking via
  // `placeBooking` instead. `onTakeSeat` below never offers a tap at all
  // for a seat at the table the member already occupies, or for any seat
  // when their booking is only waitlisted (`place_booking` refuses a
  // non-confirmed booking), so by the time this runs the only two live
  // cases are "book" and "move".
  function commitSeat(tableId: string) {
    if (myBooking && myBooking.status === 'confirmed') {
      void moveSeat(myBooking.booking_id, tableId);
      return;
    }
    void bookSeat(tableId);
  }

  function takeSeat(table: EventTable) {
    const warning = tierWarning(table.skill_tier, mySkillLevel, table.label);
    // The soft warning, and the entire enforcement of skill tiers in this
    // product. The database does not check; the host can move people. Applies
    // equally to a move onto a mismatched table — `commitSeat` (called from
    // here directly, and again from the confirm below) is what decides
    // book-vs-move, so the warning gate does not need to know which one is
    // coming.
    if (warning) {
      setPendingTier({ tableId: table.id, message: warning });
      return;
    }
    commitSeat(table.id);
  }

  function joinWaitlist() {
    void bookSeat(null);
  }

  // The `canJoinOpenSeating` button's own handler — same `bookSeat(null)`
  // call as `joinWaitlist` above (there is no table to prefer either way),
  // kept as its own named function rather than reusing `joinWaitlist`
  // directly: that name describes what the DASHBOARD's "Join" button and
  // this screen's own "Join the waitlist" button do (landing on a
  // waitlist), which is only sometimes what this one does — most of the
  // time it seats the member outright, exactly as `bookSeat`'s own outcome
  // handling below already decides.
  function joinOpenSeating() {
    void bookSeat(null);
  }

  // The member's own check-in write: optimistic, with rollback on refusal.
  // Simpler than the door screen's own version of this (setState in
  // check-in.tsx) because there is exactly one person's state in flight
  // here, not a whole list of concurrent writes to reconcile against a
  // refetch.
  async function setMyCheckInState(next: AttendanceState | null) {
    const previous = myCheckIn;
    setMyCheckIn(next);
    setCheckInBusy(true);
    const { error: writeError } =
      next === null
        ? await clearAttendance({ eventId, profileId: me })
        : await recordAttendance({ eventId, profileId: me, state: next });
    setCheckInBusy(false);
    if (writeError) {
      setMyCheckIn(previous); // roll back; the server is authoritative
      setError(writeError);
    }
  }

  async function leaveWaitlist() {
    const mine = seating.find(
      (o) => o.profile_id === me && o.status === 'waitlisted',
    );
    if (!mine) return;
    await run(() => cancelBooking(mine.booking_id));
  }

  async function acceptOffer() {
    if (!offer) return;
    await run(() => acceptPromotionOffer(offer.id));
  }

  async function declineOffer() {
    if (!offer) return;
    await run(() => declinePromotionOffer(offer.id));
  }

  // The host's own seating controls: SeatGrid's "Move to …" (an occupied
  // seat's own tap panel) and WaitlistPanel's "Seat at …" (for a
  // confirmed-but-unplaced booking) both call this with a real table id.
  // `placeBooking(id, null)` — an Unseat, not a removal; the booking stays
  // confirmed, just without a table — is still what the data layer supports
  // (see placeBooking's own contract), but there is deliberately no button
  // left that calls it: a host who wants somebody off a table moves them
  // elsewhere or removes them from the game via `hostRemove`, which takes
  // somebody out of the game entirely and is not undoable. Parking a member
  // in limbo on purpose was never the goal.
  //
  // Both this and `hostRemove` close whatever seat panel is open first —
  // the action they perform is the reason a panel was open, so leaving it
  // open through the reload would either point at stale data (a moved
  // booking's panel would still be sitting on the table it just left) or,
  // for a remove, at a booking that no longer exists at all.
  async function hostPlace(bookingId: string, tableId: string | null) {
    setOpenBookingId(null);
    await run(() => placeBooking(bookingId, tableId));
  }

  async function hostRemove(bookingId: string) {
    setOpenBookingId(null);
    await run(() => cancelBooking(bookingId));
  }

  // A member giving up a seat THEY hold — the gap this fix closes. Before
  // this, a confirmed booking had no UI path to `cancel_booking` at all
  // except a host removing it: `leaveWaitlist` above only ever reaches a
  // WAITLISTED booking (`cancelBooking(mine.booking_id)` there is found via
  // `status === 'waitlisted'`), and there was no button anywhere for a
  // seated member to walk away on their own. `cancel_booking` itself has
  // accepted the booking's own `profile_id` since Task 4
  // (supabase/migrations/20260825030000_booking_cancellation.sql) — only
  // the UI never called it that way.
  //
  // Same shape as `hostRemove` (close the open panel, then cancel and
  // reload) and deliberately calls the same `cancelBooking` RPC, not a
  // different one: SeatGrid only ever invokes this with `seat.bookingId`
  // for a seat where `seat.isYou` is true (see that component's own
  // docstring), so `bookingId` here is always the caller's own booking,
  // never anybody else's, regardless of who originally booked it.
  async function leaveSeat(bookingId: string) {
    setOpenBookingId(null);
    await run(() => cancelBooking(bookingId));
  }

  // The invitee's answers. Accept reloads like any seat change.
  async function acceptInvite() {
    if (!myInvite) return;
    await run(() => acceptBookingInvite(myInvite.booking_id));
  }

  // Declining an invite-only game's invite also removes the caller's only
  // reason to see it (events_select_member), so a reload would land on
  // "That game could not be loaded." -- go back to the dashboard instead
  // (P6). An organizer can always see their own game, so they stay.
  async function declineInvite() {
    if (!myInvite) return;
    setBusy(true);
    setError(null);
    const { error: declineError } = await declineBooking(myInvite.booking_id);
    setBusy(false);
    if (declineError) {
      setError(declineError);
      return;
    }
    if (event?.game_mode === 'invite_only' && !isOrganizer) {
      router.replace(`/clubs/${clubId}/games`);
      return;
    }
    await load();
  }

  // The sender's or an organizer's Withdraw invite, from a held seat's
  // panel or the waitlist area's "Invited" card.
  async function withdrawInvite(bookingId: string) {
    setOpenBookingId(null);
    await run(() => withdrawBookingInvite(bookingId));
  }

  // The seat grid's own toggle: tapping an occupied seat opens that
  // person's panel, tapping it again (or tapping any OTHER occupied seat —
  // see `openBookingId` above) closes/replaces it. A plain toggle rather
  // than an always-open would leave no way to collapse a panel without
  // acting on it or opening a different one.
  function toggleManageSeat(bookingId: string) {
    setOpenBookingId((current) => (current === bookingId ? null : bookingId));
  }

  async function hostCallForAFourth(tableId: string) {
    await run(() => callForAFourth(tableId));
  }

  async function recordTableRound(
    tableId: string,
    winnerProfileId: string,
    points: number,
  ) {
    await run(() => recordRound({ tableId, winnerProfileId, points }));
  }

  async function removeTableRound(roundId: string) {
    await run(() => deleteRound(roundId));
  }

  function openBringSomeone() {
    setIsBringingSomeone(true);
  }

  // Organizer-only guest invite: mirrors app/clubs/[id]/index.tsx's own
  // `onInvite` exactly (create the invite via the RPC, then send the actual
  // email, in that order -- sending the email is pointless, and would
  // reference a nonexistent invite, if the create fails), except this one
  // passes `eventId` as `createInvite`'s fourth argument -- the invite is
  // scoped to THIS game, not the whole club, so accepting it seats the new
  // guest at this event specifically (the RPC's existing best-effort seating
  // logic, unchanged) rather than just joining the club roster.
  //
  // There is no more clicked link: the guest gets an email, signs in
  // normally, and sees the invite as a banner on their own dashboard (Task
  // 13) rather than landing on this event directly the way the old
  // `/join/<token>` link did. That is a deliberate, accepted consequence of
  // every invite now being email-targeted (Decision 1 of the redesign), not
  // something to design around here -- see `guestInviteSent`'s own copy
  // below, which describes the dashboard-banner flow rather than implying a
  // direct landing.
  async function onInviteGuest() {
    if (!isValidEmail(guestEmail)) {
      setError('Please check that email address.');
      return;
    }
    setError(null);
    setInvitingGuest(true);
    const { id: inviteId, error: inviteError } = await createInvite(
      clubId,
      guestEmail.trim(),
      undefined,
      eventId,
    );
    if (inviteError || !inviteId) {
      setInvitingGuest(false);
      // A stale "Invited..." confirmation from an earlier successful send
      // must not sit next to this new error -- reset it before returning.
      setGuestInviteSent(false);
      setError(inviteError ?? GENERIC_ERROR);
      return;
    }
    const { error: sendError } = await sendClubInviteEmail(inviteId);
    setInvitingGuest(false);
    setGuestInviteSent(!sendError);
    if (sendError) {
      setError('Invite created, but the email could not be sent.');
    }
    setGuestEmail('');
  }

  // Reloads even when the sheet is dismissed via "Never mind" rather than a
  // real commit — the reload is a no-op then (nothing changed), and this
  // keeps the seating/table lists correct in the one case that matters
  // (a successful group booking) without the sheet needing to tell its
  // caller which kind of close just happened.
  function closeBringSomeone() {
    setIsBringingSomeone(false);
    setInviteTableId(null);
    void load();
  }

  // The 2a round bar: one per screen, while the game is live -- it used to
  // be a row of timer buttons on every table card, so it shows under the
  // same conditions those did (a live game with tables this viewer can
  // see). Its "round N" is the viewer's own table's next round, or the only
  // table's; a viewer at none of several tables gets the plain
  // "Start round".
  const showRoundBar =
    gameLive && canSeeFullRoster && !isOpenSeating && !tablesFailed && tables.length > 0;
  const myTableId =
    myBooking?.status === 'confirmed' ? myBooking.event_table_id : null;
  const barTableId =
    myTableId ?? (tables.length === 1 ? tables[0].id : null);
  const barRoundNumber =
    barTableId !== null && !roundsFailed
      ? rounds.filter((r) => r.event_table_id === barTableId).length + 1
      : undefined;

  const headline = gameHeadline(event.title, event.game_mode);
  const gameUrl = `${appOrigin()}/clubs/${clubId}/events/${eventId}`;

  async function onShare() {
    const outcome = await shareGame(headline, gameUrl);
    if (outcome === 'copied') {
      setShareNote('Link copied.');
      setTimeout(() => setShareNote(null), 2500);
    }
  }

  // The facts card's one-liners under when and where: everything the old
  // meta lines said beyond the date and place.
  const factNotes = [
    overridden('starts_at') ? 'Moved from the usual time' : null,
    overridden('venue_id') ? 'Moved from the usual venue' : null,
    event.fee_cents > 0 || event.min_spend_cents > 0
      ? [
          event.fee_cents > 0 ? `${formatFeeCents(event.fee_cents)} to play` : null,
          event.min_spend_cents > 0 ? `${formatFeeCents(event.min_spend_cents)} min spend` : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : null,
    series
      ? `Part of a series — ${frequencyLabel(series.frequency, series.weekday, series.nth_week)}`
      : null,
  ].filter((note): note is string => note !== null);

  // The first table with a free seat, for the footer's "Book my seat".
  const openTable = tables.find(
    (t) =>
      seatsRemaining(
        t.capacity,
        seating.filter((o) => takesSeat(o) && o.event_table_id === t.id).length,
      ) > 0,
  );

  // The one primary action, pinned in the footer (design drift fixes §2.4.7):
  // a host invites; a member not yet in books (or joins the waitlist once
  // every seat is taken); a member with a seat gets none. During a live
  // game the round bar has the footer instead.
  const primary: { label: string; onPress: () => void } | null = (() => {
    if (isOrganizer) {
      return canBringSomeone ? { label: 'Invite players', onPress: openBringSomeone } : null;
    }
    if (!canBook || myHoldsSeat || myInvite) return null;
    if (isOpenSeating) return { label: 'Book my seat', onPress: joinOpenSeating };
    if (tablesFailed) return null;
    if (gameFull || !openTable) return { label: 'Join the waitlist', onPress: joinWaitlist };
    return { label: 'Book my seat', onPress: () => takeSeat(openTable) };
  })();

  const seatsTaken = tables.reduce(
    (sum, t) =>
      sum + seating.filter((o) => takesSeat(o) && o.event_table_id === t.id).length,
    0,
  );
  const seatsTotal = tables.reduce((sum, t) => sum + t.capacity, 0);

  return (
    <Screen
      scroll
      header={
        <GameHeader
          onBack={onBack}
          clubId={clubId}
          clubName={club.name}
          onShare={event.status !== 'cancelled' ? () => void onShare() : undefined}
          shareNote={shareNote}
        />
      }
      contentStyle={styles.container}
      footer={
        showRoundBar ? (
          <RoundTimer
            roundNumber={barRoundNumber}
            showRecordHint={isOrganizer || myTableId !== null}
            practice={event?.event_type === 'mahj_night' && event?.beginners_welcome === true}
          />
        ) : primary ? (
          <ActionBar
            primaryLabel={primary.label}
            primaryAccessibilityLabel={primary.label}
            onPrimary={primary.onPress}
            busy={busy}
          />
        ) : null
      }
    >
      {/*
        The group's theme (batch 4a), as the same band the group's hub
        header shows, so a game reads as part of its group. No theme, or one
        this build doesn't know, draws nothing.
      */}
      {(() => {
        const theme = findTheme(club.theme_id);
        return theme ? <ThemeBand theme={theme} /> : null;
      })()}
      <View style={styles.titleBlock}>
        <View style={styles.row}>
          <View style={styles.titleRow}>
            <Text style={styles.heading} accessibilityRole="header" aria-level={1}>
              {headline}
            </Text>
            {isOrganizer && event.status !== 'cancelled' ? (
              <Pressable
                onPress={() => router.push(`/clubs/${clubId}/events/${eventId}/edit`)}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${headline}`}
                style={({ pressed }) => [styles.editButton, pressed ? styles.editPressed : null]}
              >
                <PencilIcon size={22} color={colors.accent[700]} />
              </Pressable>
            ) : null}
          </View>
          {event.status === 'cancelled' ? <StatusLabel>Cancelled</StatusLabel> : null}
        </View>
        {isOrganizer && event.status !== 'cancelled' ? (
          <View style={styles.hosting}>
            <View aria-hidden style={styles.hostingDot} />
            <Text style={styles.hostingText}>You're hosting</Text>
          </View>
        ) : null}
        {overridden('title') ? (
          <Text style={styles.help}>Renamed for this week</Text>
        ) : null}
      </View>

      <GameFacts
        date={formatEventDate(event.starts_at, club.timezone)}
        time={formatEventTime(event.starts_at, club.timezone).toLowerCase()}
        place={event.venue_name}
        placeDetail={
          hostingName
            ? [`${hostingName}'s hosting`, placeDetail(venuePlace, event.public_area)]
                .filter(Boolean)
                .join(' \u00b7 ')
            : placeDetail(venuePlace, event.public_area)
        }
        calendar={
          event.status !== 'cancelled' && Date.parse(event.ends_at) > Date.now()
            ? {
                uid: event.id,
                facts: {
                  title: headline,
                  startsAt: event.starts_at,
                  endsAt: event.ends_at,
                  address: venuePlace?.address
                    ? [venuePlace.address, venuePlace.locality].filter(Boolean).join(', ')
                    : event.venue_name,
                  details: event.notes ?? '',
                  url: gameUrl,
                },
              }
            : undefined
        }
        directionsUrl={event.status !== 'cancelled' ? directionsUrl(event.venue_name, venuePlace) : null}
        notes={factNotes}
        onLeave={
          canBook && myBooking?.status === 'confirmed'
            ? () => void leaveSeat(myBooking.booking_id)
            : undefined
        }
        busy={busy}
      />

      {gameRecap && gameRecap.eventId === event.id ? (
        <GameRecapCard key={gameRecap.eventId} recap={gameRecap} />
      ) : null}

      {showHostTurn ? (
        <HostTurnCard
          askedName={memberName(event.host_asked_id)}
          isMe={event.host_asked_id === me}
          isOrganizer={isOrganizer}
          rotation={rotation}
          onAnswer={(accept) => void onAnswerHostTurn(accept)}
          onAssign={(profileId) => void onAssignHostAsk(profileId)}
          busy={busy}
        />
      ) : null}

      {isOrganizer && canBook && !datePoll ? (
        <View style={styles.chips}>
          <Button
            variant="ghost"
            big={false}
            disabled={busy}
            onPress={() => {
              setOfferDatesError(null);
              setOfferDatesOpen(true);
            }}
            accessibilityLabel="Offer other dates"
          >
            Offer other dates
          </Button>
        </View>
      ) : null}

      {datePoll && canBook ? (
        <DatePollCard
          poll={datePoll}
          timezone={club.timezone}
          mode={isOrganizer ? 'host' : 'voter'}
          onSave={(currentWorks, optionIds) =>
            void run(() => voteEventDates(event.id, currentWorks, optionIds))
          }
          onChoose={(optionId) => void run(() => chooseEventDate(event.id, optionId))}
          busy={busy}
        />
      ) : null}

      {isOrganizer ? (
        <OfferDatesSheet
          visible={offerDatesOpen}
          timezone={club.timezone}
          currentStartsAt={event.starts_at}
          onSubmit={(options) => void onOfferDates(options)}
          onClose={() => setOfferDatesOpen(false)}
          busy={busy}
          error={offerDatesError}
        />
      ) : null}

      {error ? <ErrorBanner message={error} /> : null}
      {myInvite && canBook ? (
        <Card>
          <Text style={styles.inviteBanner}>
            {`${actorName(myInvite.booked_by_name)} invited you to this game${
              myInvite.event_table_id
                ? ` — ${tables.find((t) => t.id === myInvite.event_table_id)?.label ?? 'a table'}`
                : myInvite.invite_holds_seat === false
                  ? " — you'd join the waitlist"
                  : ''
            }`}
          </Text>
          <View style={styles.chips}>
            <Button
              big={false}
              disabled={busy}
              onPress={() => void acceptInvite()}
              accessibilityLabel="Accept the invite"
            >
              Accept
            </Button>
            <Button
              variant="ghost"
              big={false}
              disabled={busy}
              onPress={() => void declineInvite()}
              accessibilityLabel="Decline the invite"
            >
              Decline
            </Button>
          </View>
        </Card>
      ) : null}

      {/*
        Also gated on `canBook`: once a game has started (or isn't
        published), Join has nothing left to point at, so the tip would be
        advice about a control that's no longer there.
      */}
      {!isOrganizer && !myInvite && event.status !== 'cancelled' && canBook && guides.isVisible('tip:event') ? (
        <TipCard tag="Tip" title="Getting a seat" onDismiss={() => guides.dismiss('tip:event')}>
          <TipText>Tap Book my seat, or an Open seat at a table, to take a spot.</TipText>
          {canBringSomeone ? <TipText>Tap Invite to bring someone along.</TipText> : null}
          <TipText>Game full? Tap Join the waitlist and you'll move up if a seat opens.</TipText>
        </TipCard>
      ) : null}

      {/*
        A host who cleared this week's notes has customised them just as
        much as one who added some — `event.notes.length > 0` alone would
        hide the card entirely for that host and never explain why there is
        nothing here, so `overridden('notes')` keeps the card (and its
        explanation) visible even when the text itself is empty.
      */}
      {event.notes.length > 0 || overridden('notes') ? (
        <Card>
          {event.notes.length > 0 ? (
            <Text style={styles.notes}>{event.notes}</Text>
          ) : null}
          {overridden('notes') ? (
            <Text style={styles.help}>Different notes for this week</Text>
          ) : null}
        </Card>
      ) : null}

      {/*
        The v3 seats heading (design drift fixes §2.4.5): "The table" for a
        one-table game, "Tables" for more, "Who's going" for open seating,
        in DM Serif 28 with the seat count right-aligned in muted 16.
      */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle} accessibilityRole="header" aria-level={2}>
          {isOpenSeating && !tablesFailed
            ? "Who's going"
            : tables.length === 1
              ? 'The table'
              : 'Tables'}
        </Text>
        {tablesFailed ? null : (
          <Text style={styles.sectionMeta} numberOfLines={1}>
            {isOpenSeating
              ? (() => {
                  const cap =
                    event.capacity !== null && event.capacity !== undefined
                      ? `${event.capacity} spots`
                      : null;
                  return openSeatingSignedUpCount !== null
                    ? [`${openSeatingSignedUpCount} signed up`, cap].filter(Boolean).join(' · ')
                    : (cap ?? 'Open seating');
                })()
              : canSeeFullRoster
                ? `${seatsTaken} of ${seatsTotal} ${seatsTotal === 1 ? 'seat' : 'seats'}`
                : `${seatsTotal} ${seatsTotal === 1 ? 'seat' : 'seats'}`}
          </Text>
        )}
      </View>
      {isOrganizer &&
      (event.event_type ?? 'regular') === 'regular' &&
      !isOpenSeating &&
      !tablesFailed &&
      tables.length >= 2 &&
      mixPlayers.length >= 2 &&
      event.status !== 'cancelled' &&
      new Date(event.ends_at) > now ? (
        <View style={styles.chips}>
          <Button
            variant="secondary"
            big={false}
            disabled={busy}
            onPress={() => {
              setMixError(null);
              setMixOpen(true);
            }}
            accessibilityLabel="Mix tables"
          >
            Mix tables
          </Button>
        </View>
      ) : null}
      {isOrganizer ? (
        <MixTablesSheet
          visible={mixOpen}
          tables={mixTables}
          players={mixPlayers}
          onApply={(plan) => void onApplyMix(plan)}
          onClose={() => setMixOpen(false)}
          onShuffle={() => setMixError(null)}
          busy={busy}
          error={mixError}
        />
      ) : null}
      {canSeeFullRoster && invitedRows.length > 0 ? (
        <Text style={styles.help}>
          {`${seating.filter((o) => o.status === 'confirmed').length} playing · ${invitedRows.length} invited`}
        </Text>
      ) : null}

      {canSeeFullRoster ? (
        <>
          {isOpenSeating ? (
            // No tables exist for an open_seating night, so there is
            // nothing for a per-table seat grid to render -- a plain
            // roster of who is confirmed instead, with a group badge for
            // anyone who booked as part of a party of 2+ (mirrors
            // check-in.tsx's own group-size badge, keyed off the
            // already-fetched `seating` here rather than a separate
            // `event.bookings` embed).
            seatingFailed ? (
              <Text style={styles.help}>
                Could not load who is coming to this game.
              </Text>
            ) : (
              confirmedRoster.length === 0 ? (
                <Text style={styles.help}>Nobody has signed up yet.</Text>
              ) : (
                <View style={styles.people}>
                  {confirmedRoster.map((person) => {
                    const pair = avatarColorsFor(person.profile_id ?? person.booking_id);
                    const name = person.display_name ?? '';
                    const groupSize = rosterGroupSizes[person.group_id] ?? 1;
                    return (
                      <View
                        key={person.booking_id}
                        style={styles.person}
                        accessible
                        accessibilityLabel={`${person.profile_id === me ? 'You' : name}${
                          groupSize > 1 ? `, group of ${groupSize}` : ''
                        }`}
                      >
                        <View style={[styles.personCircle, { backgroundColor: pair.bg }]}>
                          <Text style={[styles.personInitial, { color: pair.fg }]}>
                            {(name.trim().charAt(0) || '?').toUpperCase()}
                          </Text>
                        </View>
                        <Text style={styles.personName} numberOfLines={1}>
                          {person.profile_id === me ? 'You' : (firstName(name) ?? '')}
                        </Text>
                        {groupSize > 1 ? (
                          <Text style={styles.personNote} numberOfLines={1}>
                            {`Group of ${groupSize}`}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              )
            )
          ) : tablesFailed ? (
            <Text style={styles.help}>Could not load the tables for this game.</Text>
          ) : (
            tables.map((table) => {
                  const tableOccupants = seating.filter(
                    (o) => o.event_table_id === table.id,
                  );
                  // Seats actually taken here: confirmed plus held invites.
                  // A held seat is not a missing fourth.
                  const takenHere = tableOccupants.filter(takesSeat).length;
                  const displayRounds = rounds
                    .filter((r) => r.event_table_id === table.id)
                    .map((r) => ({
                      id: r.id,
                      winner_profile_id: r.winner_profile_id,
                      winner_name: actorName(
                        r.winner_profile_id === null
                          ? null
                          : roster.find((m) => m.profile_id === r.winner_profile_id)
                              ?.display_name,
                      ),
                      points: r.points,
                    }));
                  const iAmSeatedHere = seating.some(
                    (o) =>
                      o.profile_id === me &&
                      o.status === 'confirmed' &&
                      o.event_table_id === table.id,
                  );
                  return (
                    <TableCard
                      key={table.id}
                      table={table}
                      occupants={tableOccupants}
                      youId={me}
                      // Omitted entirely — not a disabled control — for a cancelled
                      // or already-started game (see `canBook`'s own comment), for
                      // every seat once this member's own booking is only
                      // waitlisted (`place_booking` refuses a non-confirmed
                      // booking, so there is nothing a tap here could do), and for
                      // this specific table once a confirmed booking is already
                      // seated at it — tapping a seat you already hold has nothing
                      // to do. Any other seat — a fresh booking, or a confirmed
                      // booking elsewhere (a different table, or "any table")
                      // wanting to move — still offers a tap; `takeSeat` (via
                      // `commitSeat`) is what decides book vs. move. Note that
                      // "already-started" above only rules out the fresh-booking
                      // branch (`canBook`); moving an existing confirmed booking is
                      // instead gated on `canManageOwnSeat`, allowed through the
                      // whole live game (see its own comment above, "A member's own
                      // already-confirmed booking...", for why).
                      onTakeSeat={
                        !myInvite &&
                        (myBooking && myBooking.status === 'confirmed'
                          ? canManageOwnSeat
                          : canBook) &&
                        (!myBooking ||
                          (myBooking.status === 'confirmed' &&
                            myBooking.event_table_id !== table.id))
                          ? () => takeSeat(table)
                          : undefined
                      }
                      busy={busy}
                      needsFourth={needsAFourth(
                        table.capacity,
                        takenHere,
                        new Date(event.starts_at),
                        now,
                      )}
                      // Seat-tap management, forwarded to SeatGrid via TableCard.
                      // `otherTables`/`onMove`/`onRemove` are the organizer bundle —
                      // all three supplied together for an organizer and omitted
                      // together for a member, so the seat grid falls back to its
                      // plain read-only render for that seat (see SeatGrid's own
                      // docstring) rather than a half-wired tappable seat with
                      // nothing to move to. `onLeaveSeat` is the separate,
                      // single-prop member capability (give up YOUR OWN seat) —
                      // gated on `canBook` alone, not on `isOrganizer`: an
                      // organizer is also a member and gets this
                      // too, it just never wins the branch for their own seat
                      // (SeatGrid's `organizerManageable || selfManageable` always
                      // picks the organizer panel first — see its docstring). Note
                      // `onTakeSeat` above no longer uses `canBook` alone for every
                      // case — only for its fresh-booking branch, moving to
                      // `canManageOwnSeat` for an existing confirmed booking —
                      // while `onLeaveSeat` here stays on `canBook` unconditionally:
                      // giving up a seat is deliberately out of scope for this fix
                      // and remains frozen at kickoff.
                      // `openBookingId`/`onToggleManage` are the shared open/close
                      // plumbing BOTH features need, so — unlike the organizer
                      // bundle — they are no longer gated on `isOrganizer`: a
                      // member with nothing else must still be able to open their
                      // own seat's panel.
                      otherTables={
                        isOrganizer
                          ? tables
                              .filter((t) => t.id !== table.id)
                              .map((t) => ({ id: t.id, label: t.label }))
                          : undefined
                      }
                      onMove={isOrganizer ? hostPlace : undefined}
                      onRemove={isOrganizer ? hostRemove : undefined}
                      onLeaveSeat={canBook ? leaveSeat : undefined}
                      openBookingId={openBookingId}
                      onToggleManage={toggleManageSeat}
                      isOrganizer={isOrganizer}
                      onWithdrawInvite={canBook ? withdrawInvite : undefined}
                      rounds={roundsFailed ? undefined : displayRounds}
                      canRecordRound={gameLive && (isOrganizer || iAmSeatedHere)}
                      canDeleteRound={isOrganizer}
                      gameLive={gameLive}
                      onRecordRound={(winnerId, points) => {
                        setOpenBookingId(null);
                        void recordTableRound(table.id, winnerId, points);
                      }}
                      onDeleteRound={(roundId) => void removeTableRound(roundId)}
                      only={tables.length === 1}
                      onInviteToSeat={
                        isOrganizer && canBringSomeone
                          ? () => {
                              setInviteTableId(table.id);
                              openBringSomeone();
                            }
                          : undefined
                      }
                    >
                      {isOrganizer ? (
                        <>
                          {tables.length > 1 ? (
                            <GhostPill
                              label="Remove this table"
                              accessibilityLabel={`Remove ${table.label}`}
                              disabled={busy}
                              onPress={() => run(() => removeEventTable(table.id))}
                            />
                          ) : null}

                          {/*
                            canCallForAFourth mirrors need_a_fourth_stage's own
                            occupancy check (20260825050000) minus the 48-hour
                            window — "a host calling early is asking to skip
                            exactly that window", per that migration's own comment.
                            `canBook` already carries the "published and not yet
                            started" half of that rule.

                            `table.capacity >= 2` mirrors `needsAFourth`'s own
                            `capacity < 2` guard (and need_a_fourth_stage's identical
                            `when t.capacity < 2 then null`), which the expression
                            below would otherwise drop: on a capacity-1 table with
                            zero confirmed, `0 === 1 - 1` is true even though such a
                            table can never need a fourth. Not delegated to
                            `needsAFourth` itself, since that function also applies
                            the 48-hour window this gate deliberately skips.

                            Inlined here directly rather than through a component —
                            this used to be HostSeating's one non-per-person control;
                            now that the per-person list it sat below is gone (moved
                            into SeatGrid's own seat-tap panel), a single button
                            doesn't need its own wrapper component.

                            `event.game_mode === 'open_play'` is a UI nicety on top
                            of the DB-level fix (announce_table_fourth now refuses
                            to fan out for an invite_only event's table regardless);
                            hiding the button here just means the organizer of a
                            private game never sees an affordance whose whole point
                            — broadcasting to the club at large — contradicts the
                            reason they chose invite_only in the first place.
                          */}
                          {table.capacity >= 2 &&
                          takenHere === table.capacity - 1 &&
                          canBook &&
                          event.game_mode === 'open_play' ? (
                            <Button
                              variant="secondary"
                              big={false}
                              disabled={busy}
                              onPress={() => hostCallForAFourth(table.id)}
                              accessibilityLabel={`Call for a fourth at ${table.label}`}
                            >
                              Call for a 4th now
                            </Button>
                          ) : null}
                        </>
                      ) : null}
                    </TableCard>
                  );
                })
          )}

          {!isOpenSeating && !tablesFailed && isOrganizer && event.status !== 'cancelled' ? (
            <GhostPill
              label="Add table"
              accessibilityLabel="Add a table"
              icon={<PlusIcon size={16} color={colors.accent[700]} />}
              disabled={busy}
              onPress={() => run(() => addEventTable(event.id))}
              style={styles.addTable}
            />
          ) : null}

          {!isOpenSeating ? (
            seatingFailed ? (
              <Text style={styles.help}>
                Could not load who is coming to this game.
              </Text>
            ) : !tablesFailed &&
              seating.filter((o) => o.status === 'confirmed').length === 0 ? (
              <Text style={styles.help}>Nobody has booked yet.</Text>
            ) : null
          ) : null}
        </>
      ) : (
        // The privacy note replacing the full tables/roster view for an
        // viewer without a confirmed booking — waitlisted, or a pending
        // invitee — on an `invite_only` game --
        // `acceptedCount` is the total headcount, with no identities
        // attached (see `fetchEventAcceptedCount`'s own doc comment).
        // `null` covers both "still loading" and a failed fetch, so the
        // copy falls back to a plain statement of the game's mode rather
        // than a stray "null people have accepted."
        <Card>
          <Text style={styles.help}>
            {acceptedCount === null
              ? 'This is an invite-only game.'
              : `${acceptedCount} ${acceptedCount === 1 ? 'person has' : 'people have'} accepted.`}
            {' '}
            {myInvite
              ? "You'll see who else is playing once you accept."
              : "You won't see who else is playing until you have a seat."}
          </Text>
        </Card>
      )}

      {series && standingSeats && event.status !== 'cancelled' ? (
        <StandingSeatRow
          label={standingSeatLabel(series.frequency)}
          holders={standingSeats.holders}
          limit={standingSeats.limit}
          mine={standingSeats.holders.some((h) => h.profileId === me)}
          isOrganizer={isOrganizer}
          onClaim={() => void onClaimStandingSeat()}
          onRelease={(profileId) => void onReleaseStandingSeat(profileId)}
          busy={busy}
          waitlistedNote={standingWaitlisted}
        />
      ) : null}

      {roundsFailed ? (
        <Text style={styles.help}>Could not load rounds for this game.</Text>
      ) : null}

      {pendingTier ? (
        <Card>
          <Text style={styles.help}>{pendingTier.message}</Text>
          <View style={styles.chips}>
            <Button
              big={false}
              disabled={busy}
              onPress={() => {
                const tableId = pendingTier.tableId;
                setPendingTier(null);
                commitSeat(tableId);
              }}
              accessibilityLabel="Yes, book me"
            >
              Yes, book me
            </Button>
            <Button
              variant="ghost"
              big={false}
              disabled={busy}
              onPress={() => setPendingTier(null)}
              accessibilityLabel="Never mind"
            >
              Never mind
            </Button>
          </View>
        </Card>
      ) : null}

      {/*
        Booking yourself in -- "Book my seat" / "Join the waitlist" -- is the
        footer's primary action now (see `primary`), and giving up an
        open-seating spot is the facts card's "Can't make it?". A host's
        footer invites instead, so a host without a seat books themselves
        here, as a secondary button: on open seating (no seat to tap), or
        on a full game's waitlist. Otherwise they tap an Open seat.
      */}
      {isOrganizer && canBook && !myHoldsSeat && !myInvite && (isOpenSeating || gameFull) ? (
        <Button
          variant="secondary"
          disabled={busy}
          onPress={isOpenSeating ? joinOpenSeating : joinWaitlist}
          accessibilityLabel={isOpenSeating ? 'Book my seat' : 'Join the waitlist'}
        >
          {isOpenSeating ? 'Book my seat' : 'Join the waitlist'}
        </Button>
      ) : null}
      {waitlistNote ? <Text style={styles.help}>{waitlistNote}</Text> : null}

      {/*
        The member's own check-in control -- Task 12. Needs a CONFIRMED
        booking (a waitlisted member has no seat, and `record_attendance`
        refuses them -- see `setMyCheckInState`'s own doc comment), the
        event to actually require check-in, and the member window
        (`memberCheckInOpen`, no organizer tail) to be open. `label="you"`:
        the person this control is about is the signed-in member
        themselves, so "Here: you" is what a screen reader announces.
      */}
      {event.check_in_required && myBooking?.status === 'confirmed' && memberCheckInOpen ? (
        <CheckInControl
          state={myCheckIn}
          label="you"
          busy={checkInBusy}
          onChange={(next) => void setMyCheckInState(next)}
        />
      ) : null}

      {/*
        `tables`/`onSeat` are the one place a host can seat someone who is
        confirmed but unplaced — omitted entirely for a plain member (not
        just disabled), since only a host may place anyone. This is also
        the fix for the duplicate-rendering bug: `unseatedBookings` used to
        be handed to every table's own HostSeating, so one unplaced member
        showed up once per table card. Listing them here, once, with a
        "Seat at …" option per table, is the natural single home —
        WaitlistPanel already had the "Coming, not yet seated" section for
        the member-facing read of the same list.
      */}
      <WaitlistPanel
        unseated={unseatedBookings}
        waiting={seating.filter((o) => o.status === 'waitlisted')}
        invited={invitedRows.filter((o) => o.event_table_id === null)}
        canWithdraw={canWithdraw}
        onWithdrawInvite={withdrawInvite}
        youId={me}
        // Never to a pending invitee: fetchOpenOffer reads
        // promotion_offers through is_booking_group_member, which has no
        // status filter, so an invitee in the sender's group would
        // otherwise see the sender's offer -- one only the group's
        // creator can take.
        offer={myInvite ? null : offer}
        now={now}
        busy={busy}
        onAcceptOffer={acceptOffer}
        onDeclineOffer={declineOffer}
        onLeaveWaitlist={leaveWaitlist}
        tables={isOrganizer ? tables : undefined}
        onSeat={isOrganizer ? hostPlace : undefined}
      />

      {event.status !== 'cancelled' ? (
        warmUp ? (
          <WarmUpCard
            warmUp={warmUp}
            footer={<CueCardsRow onPress={() => setCueCardsOpen(true)} />}
          />
        ) : (
          <CueCardsRow standalone onPress={() => setCueCardsOpen(true)} />
        )
      ) : null}

      {/*
        The 2a options grid: the screen's secondary actions as compact
        tiles, two to a row, instead of a stack of full-width buttons. Each
        tile keeps its old gate and its old accessible name:
        - "Game thread" / "Door list": organizer only, not on a cancelled
          game; Door list additionally only when the event asks for
          check-in. The door list is deliberately NOT window-gated -- it is a
          read, and an organizer must be able to open last Tuesday's game and
          still see who turned up (only the door screen's own controls are
          gated). Do not add a window check here.
        - "Invite": `canBringSomeone`, the only entry point to
          BringSomeoneSheet (there used to be one per table; the human kept
          only this one, since the sheet already asks "Where?").
        - "Reset to the series": `canReset`, on its own -- see that
          constant's comment for why it is not folded into the organizer
          gate.
        The guest-invite email field used to sit behind a tile here too; it
        is one compact row now, so it renders directly below this grid.
        An odd tile out stretches across the row.
      */}
      {(() => {
        const organizerOpen = isOrganizer && event.status !== 'cancelled';
        const tiles: {
          key: string;
          label: string;
          accessibilityLabel: string;
          icon: ReactNode;
          onPress: () => void;
          disabled?: boolean;
        }[] = [];
        if (organizerOpen) {
          // "Message everyone booked" was this action's label back when it
          // emailed the confirmed bookings; ordinary messages never email
          // now, so the tile names the destination instead of the old verb.
          tiles.push({
            key: 'thread',
            label: 'Game thread',
            accessibilityLabel: 'Open the game thread',
            icon: <MessageCircleIcon size={18} color={colors.accent[700]} />,
            onPress: onMessageEveryoneBooked,
          });
          if (event.check_in_required) {
            tiles.push({
              key: 'door',
              label: 'Door list',
              accessibilityLabel: 'Door list',
              icon: <ClipboardListIcon size={18} color={colors.accent[700]} />,
              onPress: () => router.push(`/clubs/${clubId}/events/${eventId}/check-in`),
            });
          }
        }
        // A host invites from the footer's "Invite players"; anyone else who
        // may bring someone keeps this tile.
        if (canBringSomeone && !isOrganizer) {
          tiles.push({
            key: 'invite',
            label: 'Invite',
            accessibilityLabel: 'Invite',
            icon: <PeopleIcon size={18} color={colors.accent[700]} />,
            onPress: openBringSomeone,
            disabled: busy,
          });
        }
        if (canReset) {
          tiles.push({
            key: 'reset',
            label: 'Reset to the series',
            accessibilityLabel: 'Reset to the series',
            icon: <CalendarIcon size={18} color={colors.accent[700]} />,
            onPress: () => void run(() => resetEventToSeries(event.id)),
            disabled: busy,
          });
        }
        if (tiles.length === 0) return null;
        return (
          <View style={styles.optionsGrid}>
            {tiles.map((tile) => (
              <Pressable
                key={tile.key}
                onPress={tile.onPress}
                disabled={tile.disabled}
                accessibilityRole="button"
                accessibilityLabel={tile.accessibilityLabel}
                style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                  styles.optionTile,
                  pressed || hovered ? styles.optionTilePressed : null,
                  tile.disabled ? styles.optionTileDisabled : null,
                ]}
              >
                {tile.icon}
                <Text style={styles.optionTileText} numberOfLines={2}>
                  {tile.label}
                </Text>
              </Pressable>
            ))}
          </View>
        );
      })()}

      <CueCardDrawer visible={cueCardsOpen} onClose={() => setCueCardsOpen(false)} />

      {isBringingSomeone ? (
        <BringSomeoneSheet
          roster={roster}
          booked={seating
            .map((o) => o.profile_id)
            .filter((id): id is string => id !== null)}
          youId={me}
          tables={tables}
          initialTableId={inviteTableId}
          onPropose={(input) => proposeBooking({ eventId, ...input })}
          onCommit={(input) => commitBooking({ eventId, ...input })}
          onClose={closeBringSomeone}
        />
      ) : null}

      {/*
        The organizer's own guest-invite form, always shown to them --
        always available to them regardless of game mode (unlike "Invite",
        which an invite-only game hides from everyone else). Scoped to this
        event via `onInviteGuest`'s `createInvite(clubId, guestEmail,
        undefined, eventId)` call.
      */}
      {isOrganizer ? (
        // One pill: the email field with a compact "Invite" button inside
        // its right end (the Messages composer's shape). The placeholder
        // doubles as its label.
        <View style={styles.guestForm}>
          <TextInput
            style={styles.guestInput}
            value={guestEmail}
            onChangeText={setGuestEmail}
            onSubmitEditing={onInviteGuest}
            placeholder="Invite a guest by email"
            placeholderTextColor={colors.neutral[600]}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            returnKeyType="send"
            accessibilityLabel="Guest's email address"
          />
          <Pressable
            onPress={onInviteGuest}
            disabled={busy || invitingGuest}
            accessibilityRole="button"
            accessibilityLabel="Invite a guest"
            style={({ pressed }) => [
              styles.guestSend,
              pressed ? styles.guestSendPressed : null,
              busy || invitingGuest ? styles.guestSendBusy : null,
            ]}
          >
            {invitingGuest ? (
              <ActivityIndicator size="small" color={colors.onDark} />
            ) : (
              <Text style={styles.guestSendText}>Invite</Text>
            )}
          </Pressable>
        </View>
      ) : null}
      {isOrganizer && guestInviteSent ? (
        <Text style={styles.help}>
          Invited. They'll see it on their Home screen once they sign in, and it'll seat them at this game.
        </Text>
      ) : null}


      {/* "Cancel this game" lives on the Edit screen now (game form
          handoff), behind a confirmation. */}
    </Screen>
  );
}

/**
 * A plain status label (docs/design/RULES.md §4), not a chip: an 8px muted
 * dot and a Figtree 600 16px word -- "Cancelled" beside the title, "Group of
 * 2" on an open-seating roster row. Neither is the viewer's own commitment,
 * so both are muted.
 */
function StatusLabel({ children }: { children: string }) {
  return (
    <View style={styles.status}>
      <View aria-hidden style={styles.statusDot} />
      <Text style={styles.statusText}>{children}</Text>
    </View>
  );
}

/**
 * The 2a handoff's ghost pill: accent-700 Figtree text on no fill, tinted on
 * press -- "Add table", "Remove this table", "Cancel this game". Kept
 * separate from the shared ghost Button, whose label is also accent-700
 * but which has no accent-100 pressed tint of its own.
 */
function GhostPill({
  label,
  accessibilityLabel,
  onPress,
  disabled = false,
  icon,
  large = false,
  style,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: ReactNode;
  large?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.ghostPill,
        pressed && !disabled ? styles.ghostPillPressed : null,
        disabled ? styles.ghostPillDisabled : null,
        style,
      ]}
    >
      {icon}
      <Text style={[styles.ghostPillText, large ? styles.ghostPillTextLarge : null]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The 2a scroll body: 20 at the sides, 22 between sections. The header
  // sits outside this padding (Screen's `header` slot), so the top is the
  // same 22 that used to separate it from the title.
  container: {
    paddingTop: 22,
    paddingHorizontal: 20,
    paddingBottom: 28,
    gap: 22,
  },
  // The header at the top, the spinner centred in what is left below it.
  loadingScreen: { flex: 1 },
  loadingBody: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  titleBlock: { gap: 6, marginBottom: -4 },
  // DM Serif Display 400, never bolded (design drift fixes §1.5).
  heading: {
    fontFamily: type.heading,
    fontSize: type.size.h1,
    lineHeight: 44,
    color: colors.text,
    flexShrink: 1,
  },
  // §1.4: an 8px accent-2-600 dot and the words in accent-2-700.
  hosting: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hostingDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.statusDot },
  hostingText: {
    fontFamily: type.bodySemiBold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.statusText,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[2],
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  editButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editPressed: { backgroundColor: colors.accent[100] },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.neutral[500] },
  statusText: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.helper,
    lineHeight: 20,
    color: colors.textMuted,
  },
  notes: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.body,
    color: colors.text,
    lineHeight: 26,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
    marginBottom: -8,
  },
  sectionTitle: {
    fontFamily: type.heading,
    fontSize: type.size.h3,
    lineHeight: 34,
    color: colors.text,
    flexShrink: 1,
  },
  sectionMeta: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.helper,
    color: colors.textMuted,
    flexShrink: 1,
  },
  ghostPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
  },
  ghostPillPressed: { backgroundColor: colors.accent[100] },
  ghostPillDisabled: { opacity: 0.5 },
  ghostPillText: {
    fontFamily: type.bodyBold,
    fontSize: 16,
    color: colors.accent[700],
  },
  ghostPillTextLarge: { fontSize: type.size.body },
  // The pill's own side padding would push "Add table" in from the column
  // edge the heading aligns to.
  // Under the tables, its text lined up with the column edge.
  addTable: { marginLeft: -12, marginTop: -8 },
  optionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionTile: {
    flexGrow: 1,
    flexBasis: '45%',
    minWidth: 0,
    minHeight: 60,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  optionTilePressed: { backgroundColor: colors.neutral[300] },
  optionTileDisabled: { opacity: 0.5 },
  optionTileText: {
    fontFamily: type.bodySemiBold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.text,
    flexShrink: 1,
  },
  guestForm: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    padding: 4,
  },
  guestInput: {
    flex: 1,
    minWidth: 0,
    alignSelf: 'stretch',
    paddingHorizontal: 16,
    fontFamily: type.bodyRegular,
    fontSize: 16,
    color: colors.text,
    backgroundColor: 'transparent',
    outlineStyle: 'none' as never,
  },
  guestSend: {
    height: 44,
    paddingHorizontal: 20,
    borderRadius: radius.pill,
    backgroundColor: colors.neutral[900],
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestSendPressed: { backgroundColor: colors.neutral[800] },
  guestSendBusy: { opacity: 0.6 },
  guestSendText: { fontFamily: type.bodyBold, fontSize: 16, color: colors.onDark },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[2],
    marginTop: space[3],
  },
  inviteBanner: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.bodyLarge,
    color: colors.text,
  },
  help: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.helper,
    color: colors.textMuted,
    lineHeight: 24,
  },
  // Open seating's "Who's going": the same 56pt circles as a table's seats.
  people: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 12 },
  person: { width: 64, alignItems: 'center', gap: 6 },
  personCircle: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  personInitial: { fontFamily: type.bodyBold, fontSize: 20, lineHeight: 24 },
  personName: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontFamily: type.bodySemiBold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.text,
  },
  personNote: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontFamily: type.bodyRegular,
    fontSize: 16,
    lineHeight: 20,
    color: colors.textMuted,
  },
});
