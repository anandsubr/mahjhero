import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import SeatSheet from './SeatSheet';
import { PlusIcon, TrophyIcon } from './icons';
import { seatsRemaining } from '../lib/bookings';
import { avatarColorsFor } from '../lib/friends';
import { firstName } from '../lib/game-page';
import { colors, invitedAvatar, radius, type, type AvatarPair } from '../lib/theme';

export type Seat = {
  bookingId: string;
  /** Needed for `onRecordRound` -- record_round takes a winner's profile
   *  id, not a booking id. */
  profileId: string;
  /** Null only for an invited seat the viewer may not see the name of
   *  (event_seating hides invite-only invitees from everyone but
   *  organizers, the sender and the invitee). */
  name: string | null;
  isYou: boolean;
  /** This seat's running point total at this table. `null`/omitted draws no
   *  points line at all (scoring not in play); 0 draws "0 pts". TableCard
   *  decides which. */
  points?: number | null;
  /** Won the table's most recent round: draws the trophy badge on the
   *  avatar. Optional, defaulting to false. */
  wonLastRound?: boolean;
  /** A pending game invite holding this seat ('invited' booking). Drawn
   *  dashed with an "Invited" tag; never offered Move / Remove / Leave /
   *  Record -- none of those apply until the invitee accepts, and
   *  place_booking refuses invited rows. */
  invited?: boolean;
  /** Invited seats only: this viewer may withdraw it (an organizer, or the
   *  sender). Computed by the caller (TableCard). */
  canWithdraw?: boolean;
};

/** Only what a "Move to {table}" action needs — not the full EventTable. */
type SeatableTable = { id: string; label: string };

type Props = {
  tableLabel: string;
  capacity: number;
  seats: Seat[];
  /** Omitted for a read-only render — a cancelled game, or somebody else's. */
  onTakeSeat?: () => void;
  busy?: boolean;
  needsFourth?: boolean;
  /**
   * Organizer-only seat management: Move-to-another-table plus Remove. These
   * three (plus the shared `openBookingId`/`onToggleManage` below) are
   * supplied together by an organizer caller and omitted together by a
   * member one — see `organizerManageable` below, which is the ONE gate an
   * organizer's occupied-seat tap passes through. There is deliberately no
   * separate `isOrganizer` boolean: a caller that forgot one of these three
   * would otherwise produce a half-wired control (a tappable seat with
   * nothing to move to, say) rather than cleanly falling back to the
   * read-only render.
   */
  otherTables?: SeatableTable[];
  onMove?: (bookingId: string, tableId: string) => void;
  onRemove?: (bookingId: string) => void;
  /**
   * The member's own give-up-this-seat action. A SINGLE prop guarding a
   * SINGLE action: either a caller supplies it (that seat's own occupant may
   * open the sheet and leave) or it doesn't (that action alone doesn't
   * render -- the sheet itself may still open via `canRecordRound`/
   * `onRecordRound`; see `selfManageable`).
   */
  onLeaveSeat?: (bookingId: string) => void;
  /**
   * Shared open/close plumbing for every kind of seat sheet. NOT local
   * state: only one person's sheet may be open across the WHOLE screen, and
   * a screen renders one SeatGrid per table, so that exclusivity is owned
   * one level up (the event screen) and handed down as a controlled value.
   */
  openBookingId?: string | null;
  onToggleManage?: (bookingId: string) => void;
  /** Eligibility to record a round -- computed once per table by the
   *  caller (`gameLive && (isOrganizer || iAmSeatedHere)`). `canBook`
   *  (which gates `onLeaveSeat`) and `gameLive` (which gates this) are
   *  mutually exclusive on the event screen, so the sheet has to open on
   *  either one alone. */
  canRecordRound?: boolean;
  onRecordRound?: (profileId: string, points: number) => void;
  /** The round a win recorded now would be -- "Winner of round 3". */
  nextRoundNumber?: number;
  /** Withdraw a held invite. An invited seat opens a sheet only when it
   *  has `canWithdraw`, this handler, and `onToggleManage`. */
  onWithdrawInvite?: (bookingId: string) => void;
  /** An open seat's tap when the viewer can't take it themselves (a host
   *  already seated here): open the invite sheet for this table. */
  onInviteToSeat?: () => void;
};

/**
 * One table's seats, as the game screen v3 draws them (design drift fixes
 * §2.4.5): a row of 56pt circles, each a filled seat (the person's soft
 * avatar pair, their first name under it, and a points line while scoring
 * is in play) or an open dashed one with "+" and "Open".
 *
 * Occupied seats are drawn in the order they are given, then the remainder
 * are drawn empty. Nothing here numbers a seat, and nothing may -- the 2a
 * design's "+ Seat 4" included: the schema COUNTS seats, and a UI that
 * implies Table 2 seat 3 is a durable place teaches members to expect
 * something the data cannot promise. Open seats keep their "Open" / "Last
 * seat" wording.
 *
 * Empty count floors at zero (via lib/bookings' `seatsRemaining`). A table
 * can hold more people than it seats after a host removes another table.
 *
 * ## Tapping a seat
 *
 * A filled seat is tappable only when there is something the viewer can do
 * to it; it then opens components/SeatSheet.tsx, a bottom sheet, carrying
 * THAT person's actions. Two kinds of "manageable":
 *
 * - `organizerManageable`: the full organizer bundle was supplied. Any seat
 *   opens the sheet with Move to … per other table, Remove from game, and --
 *   during a live game -- the win recorder.
 * - `selfManageable`: the viewer's own seat, when the organizer bundle was
 *   not supplied, and either `onLeaveSeat` or `canRecordRound`+
 *   `onRecordRound` was. Leaving is legal only before kickoff and recording
 *   only during a live game, so the sheet opens on either alone and each
 *   action renders independently inside it. "Leave this game", never "Leave
 *   the club" or "Cancel this game": `cancel_booking` ends one booking, for
 *   one game.
 *
 * An organizer looking at their OWN seat gets the organizer sheet (Remove,
 * not Leave), matching the standing decision that an organizer's seat
 * behaves like anybody else's from their seat
 * (.superpowers/sdd/seat-tap-host-controls.md, Decision 2).
 *
 * A seat with nothing on offer renders as a plain View -- no Pressable, no
 * aria-*, no chevron. A chevron on a seat that refuses the tap would be
 * worse than no hint at all.
 *
 * `aria-expanded`/`aria-disabled` are sent as flat props, not via
 * `accessibilityState` -- react-native-web's createDOMProps ignores the
 * latter (see Toggle.tsx). On the empty seat's Pressable it is the
 * `disabled` prop that is actually load-bearing for `aria-disabled`: RN
 * Web's Pressable overwrites a caller's own value from it.
 *
 * ## Held seats (game invites)
 *
 * A seat with `invited: true` is a pending invite holding it. Its only
 * possible action is Withdraw invite, so it never reaches Move / Remove /
 * Leave / Record.
 */
export default function SeatGrid({
  tableLabel,
  capacity,
  seats,
  onTakeSeat,
  busy = false,
  needsFourth = false,
  otherTables,
  onMove,
  onRemove,
  onLeaveSeat,
  openBookingId,
  onToggleManage,
  canRecordRound,
  onRecordRound,
  nextRoundNumber = 1,
  onWithdrawInvite,
  onInviteToSeat,
}: Props) {
  const empties = seatsRemaining(capacity, seats.length);
  const lastSeatCall = needsFourth && empties === 1;
  const organizerManageable = Boolean(
    onToggleManage && onMove && onRemove && otherTables,
  );

  let sheet: ReactNode = null;

  const tiles = seats.map((seat) => {
    // The person's own soft pair, the same tint they have on every other
    // screen -- not a colour for the seat's position.
    const avatar = avatarColorsFor(seat.profileId);
    const isOpen = seat.bookingId === openBookingId;
    const close = () => onToggleManage?.(seat.bookingId);

    if (seat.invited) {
      const manageable = Boolean(seat.canWithdraw && onWithdrawInvite && onToggleManage);
      if (manageable && isOpen) {
        sheet = (
          <SeatSheet
            name={seat.isYou ? seat.name ?? 'You' : seat.name}
            labelName={seat.name ?? 'this seat'}
            avatar={invitedAvatar}
            detail={`Invited · ${tableLabel}`}
            busy={busy}
            onClose={close}
            onWithdraw={() => onWithdrawInvite!(seat.bookingId)}
          />
        );
      }
      return (
        <InvitedSeat
          key={seat.bookingId}
          seat={seat}
          busy={busy}
          open={isOpen}
          onPress={manageable ? close : undefined}
        />
      );
    }

    const selfManageable = Boolean(
      !organizerManageable &&
        seat.isYou &&
        onToggleManage &&
        (onLeaveSeat || (canRecordRound && onRecordRound)),
    );
    const manageable = organizerManageable || selfManageable;

    if (manageable && isOpen) {
      const points = seat.points ?? null;
      sheet = (
        <SeatSheet
          name={seat.name}
          labelName={seat.name ?? 'this player'}
          avatar={avatar}
          detail={[points !== null ? `${points} pts` : null, tableLabel]
            .filter(Boolean)
            .join(' · ')}
          busy={busy}
          onClose={close}
          record={
            canRecordRound && onRecordRound
              ? {
                  roundNumber: nextRoundNumber,
                  onRecord: (value) => onRecordRound(seat.profileId, value),
                }
              : undefined
          }
          moves={
            organizerManageable
              ? otherTables!.map((t) => ({
                  id: t.id,
                  label: t.label,
                  onPress: () => onMove!(seat.bookingId, t.id),
                }))
              : undefined
          }
          onRemove={organizerManageable ? () => onRemove!(seat.bookingId) : undefined}
          onLeave={
            !organizerManageable && onLeaveSeat
              ? () => onLeaveSeat(seat.bookingId)
              : undefined
          }
        />
      );
    }

    const body = (
      <>
        <Avatar
          name={seat.name}
          pair={avatar}
          trophy={seat.wonLastRound}
          bookingId={seat.bookingId}
          selected={isOpen}
        />
        <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">
          {firstName(seat.name) ?? (seat.isYou ? 'You' : '')}
        </Text>
        <SecondaryLine seat={seat} />
      </>
    );

    if (!manageable) {
      return (
        <View
          key={seat.bookingId}
          style={styles.seat}
          accessible
          accessibilityLabel={`${seat.name ?? 'Someone'}${seat.isYou ? ' (you)' : ''}`}
        >
          {body}
        </View>
      );
    }

    return (
      <Pressable
        key={seat.bookingId}
        style={({ pressed }) => [styles.seat, pressed ? styles.pressed : null]}
        onPress={busy ? undefined : () => onToggleManage!(seat.bookingId)}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={`Manage ${seat.name}'s seat`}
        aria-expanded={isOpen}
      >
        {body}
      </Pressable>
    );
  });

  return (
    <View style={styles.grid}>
      {tiles}

      {Array.from({ length: empties }, (_, index) => {
        // Taking it yourself wins; a viewer who can't (a host already seated
        // here) invites someone to it instead.
        const onPress = onTakeSeat ?? onInviteToSeat;
        const inviting = !onTakeSeat && Boolean(onInviteToSeat);
        return (
          <Pressable
            key={`empty-${index}`}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              styles.seat,
              (hovered || pressed) && onPress && !busy ? styles.pressed : null,
            ]}
            onPress={busy ? undefined : onPress}
            disabled={busy || !onPress}
            accessibilityRole="button"
            accessibilityLabel={
              inviting
                ? `Invite someone to ${tableLabel}`
                : lastSeatCall
                  ? `Take the last seat at ${tableLabel}`
                  : `Take a seat at ${tableLabel}`
            }
            aria-disabled={busy || !onPress}
          >
            <View style={[styles.circle, styles.emptyCircle, lastSeatCall ? styles.calling : null]}>
              {onPress ? (
                <PlusIcon size={24} color={lastSeatCall ? colors.accent[700] : colors.textMuted} />
              ) : null}
            </View>
            {/*
             * Deliberately NOT the string "Needs a 4th" — TableCard already
             * shows that exact text once, as a label next to the table name.
             * Repeating it here would give `getByText('Needs a 4th')` two
             * matches, and a screen reader two identical elements.
             */}
            <Text style={[styles.emptyText, lastSeatCall && styles.callingText]} numberOfLines={1}>
              {lastSeatCall ? 'Last seat' : 'Open'}
            </Text>
          </Pressable>
        );
      })}

      {sheet}
    </View>
  );
}

function Avatar({
  name,
  pair,
  trophy,
  bookingId,
  selected = false,
}: {
  name: string | null;
  pair: AvatarPair;
  trophy?: boolean;
  bookingId: string;
  selected?: boolean;
}) {
  const initial = (name ?? '?').trim().charAt(0).toUpperCase() || '?';
  return (
    <View style={[styles.circle, { backgroundColor: pair.bg }, selected ? styles.selected : null]}>
      <Text style={[styles.avatarText, { color: pair.fg }]}>{initial}</Text>
      {trophy ? (
        <View
          style={styles.trophyBadge}
          testID={`badge-winner-${bookingId}`}
          accessibilityLabel="Won the last round"
        >
          <TrophyIcon size={10} color={colors.onDark} />
        </View>
      ) : null}
    </View>
  );
}

function SecondaryLine({ seat }: { seat: Seat }) {
  // Only the points while scoring is in play: under a 56pt circle there
  // is room for one short line, and "You" is already in the seat's label.
  const points = seat.points ?? null;
  if (points === null) return null;
  return (
    <Text style={styles.secondary} numberOfLines={1}>
      {`${points} pts`}
    </Text>
  );
}

/**
 * A seat held for a pending game invite: taken (it counts toward the grid's
 * filled seats), but not by someone who has said yes. Dashed, the invitee's
 * name plus an "Invited" tag -- or, when the viewer may not see who, the
 * single word "Invited".
 */
function InvitedSeat({
  seat,
  busy,
  open,
  onPress,
}: {
  seat: Seat;
  busy: boolean;
  open: boolean;
  onPress?: () => void;
}) {
  const shownName = seat.isYou ? 'You' : firstName(seat.name);
  const initial = (seat.name ?? '').trim().charAt(0).toUpperCase();
  const content = (
    <>
      <View style={[styles.circle, styles.invitedCircle, open ? styles.selected : null]}>
        {initial ? <Text style={[styles.avatarText, styles.invitedInitial]}>{initial}</Text> : null}
      </View>
      <Text style={[styles.name, styles.nameInvited]} numberOfLines={1} ellipsizeMode="tail">
        {shownName ?? 'Invited'}
      </Text>
      {/* A named held seat carries its own tag; an anonymous one already
          reads "Invited" as its name, so no second copy. */}
      {shownName !== null ? <Text style={styles.secondary}>Invited</Text> : null}
    </>
  );

  if (!onPress) {
    return <View style={styles.seat}>{content}</View>;
  }
  return (
    <Pressable
      style={({ pressed }) => [styles.seat, pressed ? styles.pressed : null]}
      onPress={busy ? undefined : onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={`Manage the invite for ${seat.name ?? 'this seat'}`}
      aria-expanded={open}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 14,
    rowGap: 12,
  },
  // One seat: the circle with its name under it, 64 wide so four sit in a
  // row on the narrowest phone.
  seat: {
    width: 64,
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.md,
  },
  pressed: { opacity: 0.7 },
  circle: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The seat whose sheet is open: an ink ring.
  selected: {
    borderWidth: 2,
    borderColor: colors.text,
  },
  avatarText: { fontFamily: type.bodyBold, fontSize: 20, lineHeight: 24 },
  trophyBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 20,
    height: 20,
    borderRadius: radius.pill,
    backgroundColor: colors.accent[500],
    borderWidth: 2,
    borderColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontFamily: type.bodySemiBold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.text,
  },
  nameInvited: { color: colors.textMuted, fontStyle: 'italic' },
  secondary: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontFamily: type.bodyRegular,
    fontSize: 16,
    lineHeight: 20,
    color: colors.textMuted,
  },
  invitedCircle: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.neutral[400],
    backgroundColor: invitedAvatar.bg,
  },
  invitedInitial: { color: invitedAvatar.fg },
  emptyCircle: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.neutral[400],
  },
  calling: { borderColor: colors.accent[500] },
  emptyText: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontFamily: type.bodyRegular,
    fontSize: 16,
    lineHeight: 20,
    color: colors.textMuted,
  },
  callingText: { fontFamily: type.bodySemiBold, color: colors.accent[700] },
});
