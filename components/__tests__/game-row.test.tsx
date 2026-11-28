import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { colors } from '../../lib/theme';
import GameRow, { seatsLabel, statusTag } from '../GameRow';
import type { MyGame } from '../../lib/my-games';

const GAME: MyGame = {
  eventId: 'e1', clubId: 'c1', clubName: 'Test Club', title: '', gameMode: 'open_play',
  seatingMode: 'open_seating', startsAt: '2026-09-29T15:30:00Z', timezone: 'America/New_York',
  venueName: 'Sample Venue', seatsTaken: 14, capacity: 24, myStatus: 'going',
  waitlistPosition: null, tableLabel: null, updated: false,
};

describe('statusTag', () => {
  it('shows Going, with the table when seated', () => {
    expect(statusTag(GAME)).toEqual({ label: 'Going', tone: 'jade' });
    expect(statusTag({ ...GAME, seatingMode: 'assigned_tables', tableLabel: 'Table 2' }))
      .toEqual({ label: 'Going · Table 2', tone: 'jade' });
  });
  it('shows Hosting in jade', () => {
    expect(statusTag({ ...GAME, myStatus: 'hosting' }))
      .toEqual({ label: 'Hosting', tone: 'jade' });
  });
  it('shows the waitlist position, muted', () => {
    expect(statusTag({ ...GAME, myStatus: 'waitlisted', waitlistPosition: 2 }))
      .toEqual({ label: 'Waitlist #2', tone: 'muted' });
    expect(statusTag({ ...GAME, myStatus: 'waitlisted' }))
      .toEqual({ label: 'Waitlist', tone: 'muted' });
  });
  it('shows Invited, Maybe and Not going, muted', () => {
    expect(statusTag({ ...GAME, myStatus: 'invited' }))
      .toEqual({ label: 'Invited', tone: 'muted' });
    expect(statusTag({ ...GAME, myStatus: 'maybe' }))
      .toEqual({ label: 'Maybe', tone: 'muted' });
    expect(statusTag({ ...GAME, myStatus: 'not' }))
      .toEqual({ label: 'Not going', tone: 'muted' });
  });
});

describe('seatsLabel', () => {
  it('shows "n of m seats", or a count when uncapped', () => {
    expect(seatsLabel(GAME)).toBe('14 of 24 seats');
    expect(seatsLabel({ ...GAME, capacity: null })).toBe('14 going');
  });
});

describe('GameRow', () => {
  it('renders the fallback headline, time · venue, club line and weekday over day', () => {
    render(<GameRow game={GAME} showClub onPress={() => {}} />);
    expect(screen.getByText('Open play')).toBeTruthy();
    expect(screen.getByText('11:30 am · Sample Venue')).toBeTruthy();
    expect(screen.getByText('Test Club')).toBeTruthy();
    const weekday = screen.getByText('Tue');
    expect(getComputedStyle(weekday).textTransform).toBe('uppercase');
    const day = screen.getByText('29');
    expect(weekday.nextElementSibling).toBe(day);
    // No month line in the date column.
    expect(screen.queryByText('SEP')).toBeNull();
  });

  it('shows the seat count and the role label in the meta row', () => {
    render(<GameRow game={GAME} onPress={() => {}} />);
    expect(screen.getByText('14 of 24 seats')).toBeTruthy();
    const role = screen.getByText('Going');
    expect(getComputedStyle(role).color).toBe(hexToRgb(colors.statusText));
  });

  it('sets a muted role label in the muted colour', () => {
    render(<GameRow game={{ ...GAME, myStatus: 'maybe' }} onPress={() => {}} />);
    expect(getComputedStyle(screen.getByText('Maybe')).color).toBe(hexToRgb(colors.textMuted));
  });

  it('shows the description when given', () => {
    render(<GameRow game={GAME} description="Bring a card" onPress={() => {}} />);
    expect(screen.getByText('Bring a card')).toBeTruthy();
  });

  it('hides the club line unless asked', () => {
    render(<GameRow game={GAME} onPress={() => {}} />);
    expect(screen.queryByText('Test Club')).toBeNull();
  });

  it('calls onPress with the game', () => {
    const onPress = vi.fn();
    render(<GameRow game={GAME} onPress={onPress} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalledWith(GAME);
  });

  it('shows Updated as plain text after the role label when the game changed', () => {
    render(<GameRow game={{ ...GAME, updated: true }} onPress={() => {}} />);
    const label = screen.getByText('Updated');
    expect(getComputedStyle(label).color).toBe(hexToRgb(colors.accent[700]));
    // Plain text in the meta row, not wrapped in a pill.
    const meta = label.parentElement!;
    expect(meta.lastElementChild).toBe(label);
    expect(meta.textContent).toBe('14 of 24 seatsGoingUpdated');
  });

  it('hides Updated when the game has not changed', () => {
    render(<GameRow game={GAME} onPress={() => {}} />);
    expect(screen.queryByText('Updated')).toBeNull();
  });

  it('never shows Updated on a past game', () => {
    render(<GameRow game={{ ...GAME, updated: true }} past onPress={() => {}} />);
    expect(screen.queryByText('Updated')).toBeNull();
  });
});

function hexToRgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}
