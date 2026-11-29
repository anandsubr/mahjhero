import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Share: { share: vi.fn() },
}));
vi.mock('./supabase', () => ({ supabase: {} }));

import { Share } from 'react-native';
import { directionsUrl, firstName, placeDetail, shareGame } from './game-page';

describe('directionsUrl', () => {
  it('searches the address and town when there is an address', () => {
    expect(directionsUrl("Sona's house", { address: '12 Elm St', locality: 'Suwanee' })).toBe(
      'https://www.google.com/maps/search/?api=1&query=12%20Elm%20St%2C%20Suwanee',
    );
  });

  it('falls back to the venue name and town', () => {
    expect(directionsUrl('Newton Community Centre', { address: null, locality: 'Newton' })).toBe(
      'https://www.google.com/maps/search/?api=1&query=Newton%20Community%20Centre%2C%20Newton',
    );
  });

  it('uses the name alone when the place failed to load', () => {
    expect(directionsUrl('The Hall', null)).toContain('query=The%20Hall');
  });

  it('is null with nothing to search for', () => {
    expect(directionsUrl('  ', null)).toBeNull();
  });
});

describe('placeDetail', () => {
  it('prefers the town, then the night area', () => {
    expect(placeDetail({ address: null, locality: 'Newton' }, 'Suwanee')).toBe('Newton');
    expect(placeDetail(null, ' Suwanee ')).toBe('Suwanee');
    expect(placeDetail(null, '')).toBeNull();
  });
});

describe('firstName', () => {
  it('takes the first word', () => {
    expect(firstName('Anand Subramanian')).toBe('Anand');
    expect(firstName('  Sona ')).toBe('Sona');
    expect(firstName('')).toBeNull();
    expect(firstName(null)).toBeNull();
  });
});

describe('shareGame', () => {
  it('opens the share sheet with the name and link', async () => {
    vi.mocked(Share.share).mockResolvedValueOnce({ action: 'sharedAction' } as never);
    await expect(shareGame('Open play', 'https://app.mahjhero.com/clubs/c/events/e')).resolves.toBe('shared');
    expect(Share.share).toHaveBeenCalledWith({
      message: 'Open play on MahjHero: https://app.mahjhero.com/clubs/c/events/e',
    });
  });

  it('reports a failure instead of throwing', async () => {
    vi.mocked(Share.share).mockRejectedValueOnce(new Error('no'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(shareGame('Open play', 'u')).resolves.toBe('failed');
  });
});
