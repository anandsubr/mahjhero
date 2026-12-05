import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SeatGrid from '../SeatGrid';
import { avatarColorsFor } from '../../lib/friends';

/** '#ffe0d4' -> 'rgb(255, 224, 212)', the form getComputedStyle reports. */
function rgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

const seats = [
  { bookingId: 'b1', profileId: 'p1', name: 'Jane P.', isYou: false },
  { bookingId: 'b2', profileId: 'p2', name: 'Mei L.', isYou: false },
  { bookingId: 'b3', profileId: 'p3', name: 'You', isYou: true },
];

describe('SeatGrid', () => {
  // Linen & Jade: a seat's avatar is that PERSON's soft pair -- the same tint
  // they get on Members, Board and Friends -- not a colour for the seat's
  // position, and not a white initial on a dark fill.
  it('draws each seated avatar in the person\'s own soft pair', () => {
    render(<SeatGrid tableLabel="Table 1" capacity={4} seats={seats} />);
    for (const [initial, profileId] of [['J', 'p1'], ['M', 'p2']] as const) {
      const pair = avatarColorsFor(profileId);
      const text = screen.getByText(initial);
      expect(getComputedStyle(text).color).toBe(rgb(pair.fg));
      expect(getComputedStyle(text.parentElement!).backgroundColor).toBe(rgb(pair.bg));
    }
  });

  it('draws every seat the table has, filled and empty', () => {
    render(<SeatGrid tableLabel="Table 1" capacity={4} seats={seats} />);
    expect(screen.getByText('Jane')).toBeTruthy();
    expect(screen.getByText('Mei')).toBeTruthy();
    expect(screen.getAllByLabelText('Take a seat at Table 1')).toHaveLength(1);
  });

  it('offers no empty seat when the table is full', () => {
    render(
      <SeatGrid
        tableLabel="Table 1"
        capacity={3}
        seats={seats}
        onTakeSeat={vi.fn()}
      />,
    );
    expect(screen.queryByLabelText('Take a seat at Table 1')).toBeNull();
  });

  // Removing a table lowers capacity without ejecting anybody, so a table
  // can legitimately hold more people than it seats. Rendering -1 empty
  // seats, or crashing, are both worse than rendering none.
  it('survives a table holding more people than it seats', () => {
    render(<SeatGrid tableLabel="Table 1" capacity={2} seats={seats} />);
    expect(screen.queryByLabelText('Take a seat at Table 1')).toBeNull();
    expect(screen.getByText('Jane')).toBeTruthy();
  });

  it('calls back when an empty seat is taken', () => {
    const onTakeSeat = vi.fn();
    render(
      <SeatGrid
        tableLabel="Table 1"
        capacity={4}
        seats={seats}
        onTakeSeat={onTakeSeat}
      />,
    );
    fireEvent.click(screen.getByLabelText('Take a seat at Table 1'));
    expect(onTakeSeat).toHaveBeenCalledTimes(1);
  });

  it('offers nothing to press while a booking is in flight', () => {
    const onTakeSeat = vi.fn();
    render(
      <SeatGrid
        tableLabel="Table 1"
        capacity={4}
        seats={seats}
        onTakeSeat={onTakeSeat}
        busy
      />,
    );
    fireEvent.click(screen.getByLabelText('Take a seat at Table 1'));
    expect(onTakeSeat).not.toHaveBeenCalled();
  });

  it('marks the last empty seat as the one being called for', () => {
    render(
      <SeatGrid
        tableLabel="Table 3"
        capacity={4}
        seats={seats}
        needsFourth
        onTakeSeat={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Take the last seat at Table 3')).toBeTruthy();
  });

  // See SeatGrid.tsx's docstring for the full mechanics. Short version:
  // `accessibilityState` never reaches the DOM on any platform (RNW's
  // createDOMProps doesn't read it), and the `disabled` prop below is what
  // actually drives `Pressable`'s own `aria-disabled` output — an explicit
  // `aria-disabled` prop is overridden by Pressable regardless of its value.
  // Asserted as the rendered attribute (getAttribute), not just the absence
  // of a click, because a passing "callback didn't fire" test is not
  // evidence the attribute exists.
  //
  // react-native-web only emits `aria-disabled` when it is true (unlike
  // `aria-checked`, which it emits for both states) — so the not-disabled
  // case is legitimately no attribute at all, not the string "false".
  it('renders no aria-disabled on a pressable empty seat', () => {
    render(
      <SeatGrid
        tableLabel="Table 1"
        capacity={4}
        seats={seats}
        onTakeSeat={vi.fn()}
      />,
    );
    const seat = screen.getByLabelText('Take a seat at Table 1');
    expect(seat.getAttribute('aria-disabled')).toBeNull();
  });

  it('renders aria-disabled="true" on the empty seat while busy', () => {
    render(
      <SeatGrid
        tableLabel="Table 1"
        capacity={4}
        seats={seats}
        onTakeSeat={vi.fn()}
        busy
      />,
    );
    const seat = screen.getByLabelText('Take a seat at Table 1');
    expect(seat.getAttribute('aria-disabled')).toBe('true');
  });
});

// Formerly HostSeating's job: a per-person list under the grid, one row per
// occupant with a "Move to {table}" button per OTHER table plus "Remove
// from game" — visible for EVERY occupant at once. That component is gone
// (.superpowers/sdd/seat-tap-host-controls.md); the same two actions now
// live here, revealed one person at a time by tapping their own seat.
describe('SeatGrid: organizer seat management', () => {
  const otherTables = [{ id: 't2', label: 'Table 2' }];

  // A small stateful harness, standing in for the event screen: SeatGrid
  // itself is fully controlled (`openBookingId` is a prop, not local state —
  // see the component's own docstring for why: exclusivity has to be owned
  // ABOVE every table, not inside any one of them), so exercising the
  // toggle-open/toggle-closed/switch-to-another-seat behaviour needs
  // something playing that role in the test.
  function Harness({
    onMove,
    onRemove,
  }: {
    onMove: (bookingId: string, tableId: string) => void;
    onRemove: (bookingId: string) => void;
  }) {
    const [openBookingId, setOpenBookingId] = useState<string | null>(null);
    return (
      <SeatGrid
        tableLabel="Table 1"
        capacity={4}
        seats={seats}
        otherTables={otherTables}
        openBookingId={openBookingId}
        onToggleManage={(id) =>
          setOpenBookingId((current) => (current === id ? null : id))
        }
        onMove={onMove}
        onRemove={onRemove}
      />
    );
  }

  it('reveals a tapped occupant\'s actions, and closes them when a different seat is tapped', () => {
    render(<Harness onMove={vi.fn()} onRemove={vi.fn()} />);

    expect(screen.queryByLabelText('Move Jane P. to Table 2')).toBeNull();
    expect(
      screen.getByLabelText("Manage Jane P.'s seat").getAttribute('aria-expanded'),
    ).toBe('false');

    fireEvent.click(screen.getByLabelText("Manage Jane P.'s seat"));
    expect(screen.getByLabelText('Move Jane P. to Table 2')).toBeTruthy();
    expect(screen.getByLabelText('Remove Jane P. from this game')).toBeTruthy();
    expect(
      screen.getByLabelText("Manage Jane P.'s seat").getAttribute('aria-expanded'),
    ).toBe('true');

    // Tapping Mei L.'s seat, not Jane's again -- Jane's panel must close.
    fireEvent.click(screen.getByLabelText("Manage Mei L.'s seat"));
    expect(screen.queryByLabelText('Move Jane P. to Table 2')).toBeNull();
    expect(
      screen.getByLabelText("Manage Jane P.'s seat").getAttribute('aria-expanded'),
    ).toBe('false');
    expect(screen.getByLabelText('Move Mei L. to Table 2')).toBeTruthy();
  });

  it('tapping the same seat again closes its own panel', () => {
    render(<Harness onMove={vi.fn()} onRemove={vi.fn()} />);
    const manage = () => screen.getByLabelText("Manage Jane P.'s seat");

    fireEvent.click(manage());
    expect(screen.getByLabelText('Move Jane P. to Table 2')).toBeTruthy();

    fireEvent.click(manage());
    expect(screen.queryByLabelText('Move Jane P. to Table 2')).toBeNull();
    expect(manage().getAttribute('aria-expanded')).toBe('false');
  });

  it('calls onMove with the tapped occupant\'s booking id and the chosen table', () => {
    const onMove = vi.fn();
    render(<Harness onMove={onMove} onRemove={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Manage Jane P.'s seat"));
    fireEvent.click(screen.getByLabelText('Move Jane P. to Table 2'));
    expect(onMove).toHaveBeenCalledWith('b1', 't2');
  });

  it('calls onRemove with the tapped occupant\'s booking id', () => {
    const onRemove = vi.fn();
    render(<Harness onMove={vi.fn()} onRemove={onRemove} />);
    fireEvent.click(screen.getByLabelText("Manage Jane P.'s seat"));
    fireEvent.click(screen.getByLabelText('Remove Jane P. from this game'));
    expect(onRemove).toHaveBeenCalledWith('b1');
  });

  // The member-facing fallback: without all four host props, an occupied
  // seat is exactly what it always was — a plain, non-interactive `<View>`.
  // No accessibilityRole, no aria-expanded, no label, nothing to click.
  //
  // MUTATION-TESTED: removing the `manageable` gate in SeatGrid.tsx (so an
  // occupied seat is always a manageable Pressable) turns this red —
  // `queryByLabelText` finds "Manage Jane P.'s seat" where it should find
  // nothing. Confirmed by hand while building this component, then reverted.
  it('offers no seat management when the host props are not supplied', () => {
    render(<SeatGrid tableLabel="Table 1" capacity={4} seats={seats} />);
    expect(screen.getByText('Jane')).toBeTruthy();
    expect(screen.queryByLabelText("Manage Jane P.'s seat")).toBeNull();
    expect(screen.queryByText('Move to Table 2')).toBeNull();
  });

  // An organizer's OWN occupied seat still gets the organizer panel, never
  // the member self-service one below, even when a caller supplies both
  // bundles on the same render (exactly what the event screen now does —
  // `onLeaveSeat` is gated only on `canBook`, not on `!isOrganizer`). See
  // SeatGrid.tsx's "A member's own seat" docstring section for why
  // `organizerManageable || selfManageable` checks in that order.
  it('offers the seven fixed point values in the seat sheet, and records the picked one on confirm', () => {
    const onRecordRound = vi.fn();
    function RecordingHarness() {
      const [openBookingId, setOpenBookingId] = useState<string | null>(null);
      return (
        <SeatGrid
          tableLabel="Table 1"
          capacity={4}
          seats={seats}
          otherTables={otherTables}
          openBookingId={openBookingId}
          onToggleManage={(id) =>
            setOpenBookingId((current) => (current === id ? null : id))
          }
          onMove={vi.fn()}
          onRemove={vi.fn()}
          canRecordRound
          onRecordRound={onRecordRound}
        />
      );
    }
    render(<RecordingHarness />);

    fireEvent.click(screen.getByLabelText("Manage Jane P.'s seat"));
    expect(screen.getByText('Winner of round 1')).toBeTruthy();

    for (const value of [25, 30, 35, 40, 45, 50, 75]) {
      expect(screen.getByLabelText(`${value} points`)).toBeTruthy();
    }

    // Nothing is recorded until a value is picked and confirmed: the
    // primary button reads "Choose points" and is disabled until then.
    const choose = screen.getByRole('button', { name: 'Choose points' });
    expect(choose.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(choose);
    expect(onRecordRound).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('40 points'));
    expect(screen.getByLabelText('40 points').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('Record 40 pts for round 1')).toBeTruthy();
    expect(onRecordRound).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("Record Jane P.'s win for 40 points"));
    expect(onRecordRound).toHaveBeenCalledWith('p1', 40);
  });

  it('offers no win recorder when canRecordRound is false', () => {
    function Harness2() {
      const [openBookingId, setOpenBookingId] = useState<string | null>(null);
      return (
        <SeatGrid
          tableLabel="Table 1"
          capacity={4}
          seats={seats}
          otherTables={otherTables}
          openBookingId={openBookingId}
          onToggleManage={(id) =>
            setOpenBookingId((current) => (current === id ? null : id))
          }
          onMove={vi.fn()}
          onRemove={vi.fn()}
        />
      );
    }
    render(<Harness2 />);
    fireEvent.click(screen.getByLabelText("Manage Jane P.'s seat"));
    expect(screen.getByLabelText('Remove Jane P. from this game')).toBeTruthy();
    expect(screen.queryByText('Choose points')).toBeNull();
    expect(screen.queryByLabelText('40 points')).toBeNull();
  });

  it("keeps the organizer's own seat on the organizer panel even when onLeaveSeat is also supplied", () => {
    const onRemove = vi.fn();
    const onLeaveSeat = vi.fn();
    function Harness() {
      const [openBookingId, setOpenBookingId] = useState<string | null>(null);
      return (
        <SeatGrid
          tableLabel="Table 1"
          capacity={4}
          seats={seats}
          otherTables={otherTables}
          openBookingId={openBookingId}
          onToggleManage={(id) =>
            setOpenBookingId((current) => (current === id ? null : id))
          }
          onMove={vi.fn()}
          onRemove={onRemove}
          onLeaveSeat={onLeaveSeat}
        />
      );
    }
    render(<Harness />);
    // seats[2] is the organizer's own seat (`isYou: true`, name "You").
    fireEvent.click(screen.getByLabelText("Manage You's seat"));
    expect(screen.getByLabelText('Move You to Table 2')).toBeTruthy();
    expect(screen.getByLabelText('Remove You from this game')).toBeTruthy();
    expect(screen.queryByLabelText('Leave this game')).toBeNull();

    fireEvent.click(screen.getByLabelText('Remove You from this game'));
    expect(onRemove).toHaveBeenCalledWith('b3');
    expect(onLeaveSeat).not.toHaveBeenCalled();
  });
});

// The other half of the gap this task closes: a member who holds a
// confirmed seat has to be able to give it up themselves, not only via a
// host's Remove. `cancel_booking` has accepted the booking's own occupant
// since Task 4; only the UI never offered it. See
// .superpowers/sdd/member-leave-seat.md.
describe('SeatGrid: member self-service (leave own seat)', () => {
  // Deliberately real names, not the top-level fixture's own-seat entry
  // (whose `name` field is literally the string "You", an artifact of that
  // describe block never rendering its own label off `seat.name`). The
  // accessibility label here is built from `seat.name`, exactly like the
  // organizer panel's, so a realistic name keeps the assertions readable.
  const selfSeats = [
    { bookingId: 'b1', profileId: 'p1', name: 'Jane P.', isYou: false },
    { bookingId: 'b3', profileId: 'p3', name: 'Ada', isYou: true },
  ];

  function Harness({
    onLeaveSeat,
  }: {
    onLeaveSeat: (bookingId: string) => void;
  }) {
    const [openBookingId, setOpenBookingId] = useState<string | null>(null);
    return (
      <SeatGrid
        tableLabel="Table 1"
        capacity={4}
        seats={selfSeats}
        openBookingId={openBookingId}
        onToggleManage={(id) =>
          setOpenBookingId((current) => (current === id ? null : id))
        }
        onLeaveSeat={onLeaveSeat}
      />
    );
  }

  it('opens a panel with the give-up action when you tap your own seat', () => {
    render(<Harness onLeaveSeat={vi.fn()} />);
    expect(
      screen.getByLabelText("Manage Ada's seat").getAttribute('aria-expanded'),
    ).toBe('false');

    fireEvent.click(screen.getByLabelText("Manage Ada's seat"));
    expect(screen.getByLabelText('Leave this game')).toBeTruthy();
    expect(
      screen.getByLabelText("Manage Ada's seat").getAttribute('aria-expanded'),
    ).toBe('true');
  });

  // MUTATION-TESTED (member/leave-seat pass): changed the self-panel
  // Button's onPress from `onLeaveSeat!(seat.bookingId)` to
  // `onLeaveSeat!(seat.bookingId + '-wrong')`. This test went red
  // (`toHaveBeenCalledWith('b3')` failed, actual call was
  // `'b3-wrong'`). Reverted; suite green again.
  it("calls onLeaveSeat with your own booking id", () => {
    const onLeaveSeat = vi.fn();
    render(<Harness onLeaveSeat={onLeaveSeat} />);
    fireEvent.click(screen.getByLabelText("Manage Ada's seat"));
    fireEvent.click(screen.getByLabelText('Leave this game'));
    expect(onLeaveSeat).toHaveBeenCalledWith('b3');
  });

  it('offers no Move or Remove-someone-else in the self-service panel', () => {
    render(<Harness onLeaveSeat={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Manage Ada's seat"));
    expect(screen.queryByText(/^Move to /)).toBeNull();
    expect(screen.queryByLabelText('Remove Ada from this game')).toBeNull();
  });

  // MUTATION-TESTED (member/leave-seat pass): removed the `seat.isYou`
  // conjunct from `selfManageable`'s derivation in SeatGrid.tsx (so any
  // occupied seat became self-manageable once `onLeaveSeat` was supplied,
  // not just your own). This test went red —
  // `queryByLabelText("Manage Jane P.'s seat")` found a button where it
  // should find none. Reverted; suite green again.
  it("does not let you manage somebody else's seat", () => {
    render(<Harness onLeaveSeat={vi.fn()} />);
    expect(screen.getByText('Jane')).toBeTruthy();
    expect(screen.queryByLabelText("Manage Jane P.'s seat")).toBeNull();
  });

  it('offers no self-service panel at all without onLeaveSeat supplied', () => {
    render(
      <SeatGrid
        tableLabel="Table 1"
        capacity={4}
        seats={selfSeats}
        openBookingId={null}
        onToggleManage={vi.fn()}
      />,
    );
    expect(screen.queryByLabelText("Manage Ada's seat")).toBeNull();
  });

  // The bug this covers: `canBook` (which gates `onLeaveSeat`) and
  // `gameLive` (which gates `canRecordRound`) are mutually exclusive by
  // construction on the event screen -- before vs. after kickoff. Gating the
  // panel's own open/close on `onLeaveSeat` alone meant a plain seated
  // member's own seat was UNREACHABLE for the entire window recording a
  // round is legal, because `onLeaveSeat` is never supplied then. The panel
  // must open off EITHER of the seat's own actions.
  it('opens your own seat panel to record a win even when onLeaveSeat is not supplied (a live game)', () => {
    const onRecordRound = vi.fn();
    function LiveGameHarness() {
      const [openBookingId, setOpenBookingId] = useState<string | null>(null);
      return (
        <SeatGrid
          tableLabel="Table 1"
          capacity={4}
          seats={selfSeats}
          openBookingId={openBookingId}
          onToggleManage={(id) =>
            setOpenBookingId((current) => (current === id ? null : id))
          }
          canRecordRound
          onRecordRound={onRecordRound}
        />
      );
    }
    render(<LiveGameHarness />);

    // Without the fix, this seat is a plain read-only <View> and this label
    // does not exist at all.
    fireEvent.click(screen.getByLabelText("Manage Ada's seat"));
    expect(screen.getByText('Choose points')).toBeTruthy();
    expect(screen.queryByLabelText('Leave this game')).toBeNull();

    fireEvent.click(screen.getByLabelText('50 points'));
    fireEvent.click(screen.getByLabelText("Record Ada's win for 50 points"));
    expect(onRecordRound).toHaveBeenCalledWith('p3', 50);
  });

  // The inverse: before kickoff, only leaving is offered, never recording.
  it('shows only "Leave this game" -- no record control -- when canRecordRound is false', () => {
    render(<Harness onLeaveSeat={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Manage Ada's seat"));
    expect(screen.getByLabelText('Leave this game')).toBeTruthy();
    expect(screen.queryByText('Choose points')).toBeNull();
  });
});

// Each occupied seat's own running point total, on the seat's second line,
// plus the trophy badge on whoever won the table's last round. Display-only
// -- see TableCard's own tests for how both are computed from rounds.
describe('SeatGrid: points and the last-round winner', () => {
  const jane = { bookingId: 'b1', profileId: 'p1', name: 'Jane P.', isYou: false };

  it('draws no points line when scoring is not in play', () => {
    render(<SeatGrid tableLabel="Table 1" capacity={4} seats={[{ ...jane, points: null }]} />);
    expect(screen.queryByText(/pts$/)).toBeNull();
  });

  it("draws the seat's point total, including zero", () => {
    const { rerender } = render(
      <SeatGrid tableLabel="Table 1" capacity={4} seats={[{ ...jane, points: 30 }]} />,
    );
    expect(screen.getByText('30 pts')).toBeTruthy();
    rerender(<SeatGrid tableLabel="Table 1" capacity={4} seats={[{ ...jane, points: 0 }]} />);
    expect(screen.getByText('0 pts')).toBeTruthy();
  });

  it('names your own seat as yours to a screen reader, with the points under it', () => {
    const { rerender } = render(
      <SeatGrid
        tableLabel="Table 1"
        capacity={4}
        seats={[{ ...jane, name: 'Ada', isYou: true, points: 25 }]}
      />,
    );
    expect(screen.getByText('Ada')).toBeTruthy();
    expect(screen.getByText('25 pts')).toBeTruthy();
    expect(screen.getByLabelText('Ada (you)')).toBeTruthy();
    rerender(
      <SeatGrid
        tableLabel="Table 1"
        capacity={4}
        seats={[{ ...jane, name: 'Ada', isYou: true, points: null }]}
      />,
    );
    expect(screen.queryByText('25 pts')).toBeNull();
    expect(screen.getByLabelText('Ada (you)')).toBeTruthy();
  });

  it('badges only the last-round winner', () => {
    render(
      <SeatGrid
        tableLabel="Table 1"
        capacity={4}
        seats={[
          { ...jane, points: 75, wonLastRound: true },
          { bookingId: 'b2', profileId: 'p2', name: 'Mei L.', isYou: false, points: 30 },
        ]}
      />,
    );
    expect(screen.getByTestId('badge-winner-b1')).toBeTruthy();
    expect(screen.queryByTestId('badge-winner-b2')).toBeNull();
  });
});

describe('SeatGrid: held seats (game invites)', () => {
  const held = {
    bookingId: 'b9',
    profileId: 'p9',
    name: 'Jane P.',
    isYou: false,
    invited: true,
  };

  it('draws a named held seat with an Invited tag, and counts it as taken', () => {
    render(
      <SeatGrid
        tableLabel="Table 1"
        capacity={2}
        seats={[seats[1], held]}
        onTakeSeat={vi.fn()}
      />,
    );
    expect(screen.getByText('Jane')).toBeTruthy();
    expect(screen.getByText('Invited')).toBeTruthy();
    expect(screen.queryByLabelText('Take a seat at Table 1')).toBeNull();
  });

  it('draws an anonymous held seat as a single "Invited"', () => {
    render(
      <SeatGrid
        tableLabel="Table 1"
        capacity={4}
        seats={[{ ...held, profileId: '', name: null }]}
      />,
    );
    expect(screen.getAllByText('Invited')).toHaveLength(1);
  });

  it('offers only Withdraw invite on a held seat, even to an organizer', () => {
    const onWithdrawInvite = vi.fn();
    function Harness() {
      const [open, setOpen] = useState<string | null>(null);
      return (
        <SeatGrid
          tableLabel="Table 1"
          capacity={4}
          seats={[{ ...held, canWithdraw: true }]}
          otherTables={[{ id: 't2', label: 'Table 2' }]}
          onMove={vi.fn()}
          onRemove={vi.fn()}
          openBookingId={open}
          onToggleManage={(id) => setOpen((cur) => (cur === id ? null : id))}
          onWithdrawInvite={onWithdrawInvite}
        />
      );
    }
    render(<Harness />);
    fireEvent.click(screen.getByLabelText('Manage the invite for Jane P.'));
    expect(screen.queryByText('Move to Table 2')).toBeNull();
    expect(screen.queryByText('Remove from game')).toBeNull();
    fireEvent.click(screen.getByLabelText('Withdraw the invite to Jane P.'));
    expect(onWithdrawInvite).toHaveBeenCalledWith('b9');
  });

  it('is not tappable for a viewer who may not withdraw it', () => {
    render(
      <SeatGrid
        tableLabel="Table 1"
        capacity={4}
        seats={[{ ...held, canWithdraw: false }]}
        openBookingId={null}
        onToggleManage={vi.fn()}
        onWithdrawInvite={vi.fn()}
      />,
    );
    expect(screen.queryByLabelText('Manage the invite for Jane P.')).toBeNull();
    expect(screen.getByText('Jane')).toBeTruthy();
  });
});
