import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SeasonRecap } from '../../../lib/season-recap';

vi.mock('../../../lib/attachments', () => ({ getSignedUrls: vi.fn() }));
vi.mock('../../../lib/club-media', () => ({ getMediaUrls: vi.fn() }));
const recapPhotoUrl = vi.fn();
vi.mock('../../../lib/game-recap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/game-recap')>()),
  recapPhotoUrl: (...args: unknown[]) => recapPhotoUrl(...args),
}));
const fetchSeasonRecapKey = vi.fn();
const shareRecap = vi.fn();
vi.mock('../../../lib/recap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/recap')>()),
  fetchSeasonRecapKey: (...args: unknown[]) => fetchSeasonRecapKey(...args),
  shareRecap: (...args: unknown[]) => shareRecap(...args),
  canShareImage: () => true,
}));

import SeasonRecapCard from '../SeasonRecapCard';
import { seasonRecapImageUrl } from '../../../lib/recap';

const RECAP: SeasonRecap = {
  id: 's1',
  clubId: 'c1',
  kind: 'season',
  label: 'Fall 2026',
  stats: {
    games: 12,
    winners: 4,
    newMembers: 0,
    mostHosted: { names: ['Ana'], count: 5 },
    photos: [
      { bucket: 'club-media', path: 'c1/a.jpg' },
      { bucket: 'club-media', path: 'c1/b.jpg' },
      { bucket: 'club-media', path: 'c1/c.jpg' },
    ],
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  recapPhotoUrl.mockImplementation(async (p: { path: string }) => `https://signed/${p.path}`);
  fetchSeasonRecapKey.mockResolvedValue('key123');
  shareRecap.mockResolvedValue('shared');
});

describe('SeasonRecapCard', () => {
  it('renders heading, lines and photos', async () => {
    render(<SeasonRecapCard recap={RECAP} />);
    expect(screen.getByText('Fall 2026 recap')).toBeTruthy();
    expect(screen.getByText('12 games played')).toBeTruthy();
    expect(screen.getByText('4 different winners')).toBeTruthy();
    expect(screen.getByText('Most hosted: Ana (5)')).toBeTruthy();
    await waitFor(() => expect(screen.getAllByTestId('season-recap-photo')).toHaveLength(3));
    expect(recapPhotoUrl).toHaveBeenCalledTimes(3);

    fireEvent.click(await screen.findByRole('button', { name: 'Share recap' }));
    await waitFor(() =>
      expect(shareRecap).toHaveBeenCalledWith(seasonRecapImageUrl('s1', 'key123'), 'Season recap', 'season-recap.png'),
    );
  });

  it('shows the year subline', () => {
    render(<SeasonRecapCard recap={{ ...RECAP, kind: 'year', label: 'Your year of mahj' }} />);
    expect(screen.getByText('Your year of mahj')).toBeTruthy();
    expect(screen.getByText('Before the new card comes out')).toBeTruthy();
  });

  it('hides_empty_stat_lines', () => {
    render(
      <SeasonRecapCard
        recap={{ ...RECAP, stats: { ...RECAP.stats, winners: 0, newMembers: 0, mostHosted: null, photos: [] } }}
      />,
    );
    expect(screen.getByText('12 games played')).toBeTruthy();
    expect(screen.queryByText(/winner/)).toBeNull();
    expect(screen.queryByText(/new member/)).toBeNull();
    expect(screen.queryByText(/Most hosted/)).toBeNull();
    expect(screen.queryByTestId('season-recap-photo')).toBeNull();
  });

  it('hides only a photo that fails to sign', async () => {
    recapPhotoUrl.mockImplementation(async (p: { path: string }) => (p.path === 'c1/b.jpg' ? null : `https://signed/${p.path}`));
    render(<SeasonRecapCard recap={RECAP} />);
    await waitFor(() => expect(screen.getAllByTestId('season-recap-photo')).toHaveLength(2));
  });

  it('share hidden without key', async () => {
    fetchSeasonRecapKey.mockResolvedValue(null);
    render(<SeasonRecapCard recap={RECAP} />);
    await waitFor(() => expect(fetchSeasonRecapKey).toHaveBeenCalledWith('s1'));
    await waitFor(() => expect(screen.getAllByTestId('season-recap-photo')).toHaveLength(3));
    expect(screen.queryByRole('button', { name: 'Share recap' })).toBeNull();
  });
});
