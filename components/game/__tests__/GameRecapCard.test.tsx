import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameRecap } from '../../../lib/game-recap';

// The storage helpers pull in native pickers; recapPhotoUrl is mocked below.
vi.mock('../../../lib/attachments', () => ({ getSignedUrls: vi.fn() }));
vi.mock('../../../lib/club-media', () => ({ getMediaUrls: vi.fn() }));
const recapPhotoUrl = vi.fn();
vi.mock('../../../lib/game-recap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/game-recap')>()),
  recapPhotoUrl: (...args: unknown[]) => recapPhotoUrl(...args),
}));
const fetchDatePoll = vi.fn();
const voteEventDates = vi.fn();
vi.mock('../../../lib/date-poll', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/date-poll')>()),
  fetchDatePoll: (...args: unknown[]) => fetchDatePoll(...args),
  voteEventDates: (...args: unknown[]) => voteEventDates(...args),
}));
const fetchGameRecapKey = vi.fn();
const shareRecap = vi.fn();
vi.mock('../../../lib/recap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/recap')>()),
  fetchGameRecapKey: (...args: unknown[]) => fetchGameRecapKey(...args),
  shareRecap: (...args: unknown[]) => shareRecap(...args),
  canShareImage: () => true,
}));

import GameRecapCard from '../GameRecapCard';
import { gameRecapImageUrl } from '../../../lib/recap';

const TZ = 'America/New_York';
// Sat, Dec 12 7pm in New York.
const NEXT_AT = '2026-12-13T00:00:00Z';

const RECAP: GameRecap = {
  eventId: 'e1',
  clubId: 'c1',
  timezone: TZ,
  milestones: ["The group's 10th game!", 'First win for Priya!'],
  winners: [
    { name: 'Priya', wins: 1 },
    { name: 'Bea', wins: 3 },
  ],
  photo: { bucket: 'club-media', path: 'c1/p.jpg' },
  nextGame: { id: 'e2', startsAt: NEXT_AT, hostName: 'Bea' },
};

const POLL = {
  options: [
    { id: null, starts_at: NEXT_AT, count: 2, mine: false },
    { id: 'o1', starts_at: '2026-12-14T00:00:00Z', count: 1, mine: false },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  recapPhotoUrl.mockResolvedValue('https://signed/photo');
  fetchDatePoll.mockResolvedValue(null);
  voteEventDates.mockResolvedValue({ error: null });
  fetchGameRecapKey.mockResolvedValue('key123');
  shareRecap.mockResolvedValue('shared');
});

describe('GameRecapCard', () => {
  it('renders milestones winners and next game', async () => {
    render(<GameRecapCard recap={RECAP} />);
    expect(screen.getByText('Game recap')).toBeTruthy();
    expect(screen.getByText("The group's 10th game!")).toBeTruthy();
    expect(screen.getByText('First win for Priya!')).toBeTruthy();
    expect(screen.getByText('Who won')).toBeTruthy();
    expect(screen.getByText('Priya · 1 win')).toBeTruthy();
    expect(screen.getByText('Bea · 3 wins')).toBeTruthy();
    expect(screen.getByText('Next game')).toBeTruthy();
    expect(screen.getByText("Sat, Dec 12 · Bea's hosting")).toBeTruthy();

    // The photo is signed, never a public URL.
    await waitFor(() => expect(screen.getByTestId('game-recap-photo')).toBeTruthy());
    expect(recapPhotoUrl).toHaveBeenCalledWith(RECAP.photo);

    const share = await screen.findByRole('button', { name: 'Share recap' });
    fireEvent.click(share);
    await waitFor(() =>
      expect(shareRecap).toHaveBeenCalledWith(gameRecapImageUrl('e1', 'key123'), 'Game recap', 'game-recap.png'),
    );
  });

  it('hides_winners_section_when_none', async () => {
    render(<GameRecapCard recap={{ ...RECAP, winners: [], nextGame: null, photo: null }} />);
    expect(screen.getByText('Game recap')).toBeTruthy();
    expect(screen.queryByText('Who won')).toBeNull();
    expect(screen.queryByText('Next game')).toBeNull();
    await screen.findByRole('button', { name: 'Share recap' });
    expect(screen.queryByTestId('game-recap-photo')).toBeNull();
    expect(recapPhotoUrl).not.toHaveBeenCalled();
    expect(fetchDatePoll).not.toHaveBeenCalled();
  });

  it('hides the next game when there is none', async () => {
    render(<GameRecapCard recap={{ ...RECAP, nextGame: null }} />);
    await screen.findByRole('button', { name: 'Share recap' });
    expect(screen.getByText('Who won')).toBeTruthy();
    expect(screen.queryByText('Next game')).toBeNull();
    expect(screen.queryByText("Sat, Dec 12 · Bea's hosting")).toBeNull();
    expect(fetchDatePoll).not.toHaveBeenCalled();
  });

  it('titles the card in Figtree bold, not the display serif', async () => {
    render(<GameRecapCard recap={RECAP} />);
    await screen.findByRole('button', { name: 'Share recap' });
    const title = screen.getByText('Game recap');
    expect(getComputedStyle(title).fontFamily).toContain('Figtree_700Bold');
    expect(getComputedStyle(title).fontFamily).not.toContain('DMSerif');
  });

  it('hides the photo when signing fails', async () => {
    recapPhotoUrl.mockResolvedValue(null);
    render(<GameRecapCard recap={RECAP} />);
    await screen.findByRole('button', { name: 'Share recap' });
    await waitFor(() => expect(recapPhotoUrl).toHaveBeenCalled());
    expect(screen.queryByTestId('game-recap-photo')).toBeNull();
    expect(screen.getByText('Priya · 1 win')).toBeTruthy();
  });

  it('shows poll under next game when open', async () => {
    fetchDatePoll.mockResolvedValue(POLL);
    render(<GameRecapCard recap={RECAP} />);
    // Generous waits: this suite runs alongside ~180 others in `npm test`.
    expect(await screen.findByText('Which dates work for you?', {}, { timeout: 5000 })).toBeTruthy();
    expect(fetchDatePoll).toHaveBeenCalledWith('e2');
    // Voter mode for everyone: checkboxes, no Move / Keep.
    expect(screen.queryByText(/^Move to/)).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sat, Dec 12 · 7:00 pm' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save my dates' }));
    await waitFor(() => expect(voteEventDates).toHaveBeenCalledWith('e2', true, []), { timeout: 5000 });
    // A save re-reads the poll.
    await waitFor(() => expect(fetchDatePoll).toHaveBeenCalledTimes(2), { timeout: 5000 });
  });

  it('shows no poll when the next game has none or it fails to load', async () => {
    fetchDatePoll.mockResolvedValue('error');
    render(<GameRecapCard recap={RECAP} />);
    await screen.findByRole('button', { name: 'Share recap' });
    await waitFor(() => expect(fetchDatePoll).toHaveBeenCalled());
    expect(screen.queryByText('Which dates work for you?')).toBeNull();
  });

  it('share button hidden without key', async () => {
    fetchGameRecapKey.mockResolvedValue(null);
    render(<GameRecapCard recap={RECAP} />);
    await waitFor(() => expect(fetchGameRecapKey).toHaveBeenCalledWith('e1'));
    expect(screen.queryByRole('button', { name: 'Share recap' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save image' })).toBeNull();
  });
});
