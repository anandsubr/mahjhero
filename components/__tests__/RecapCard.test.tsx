import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const fetchRecapKey = vi.fn();
const shareRecap = vi.fn();
const canShareImage = vi.fn(() => true);
vi.mock('../../lib/recap', () => ({
  recapImageUrl: (token: string, c: { secret?: string; key?: string }) =>
    `https://app.test/api/recap/${token}?${c.secret ? `r=${c.secret}` : `k=${c.key}`}`,
  fetchRecapKey: (...a: unknown[]) => fetchRecapKey(...a),
  shareRecap: (...a: unknown[]) => shareRecap(...a),
  canShareImage: () => canShareImage(),
}));

import RecapCard from '../night/RecapCard';

const TOKEN = 'abcdefghijklmnopqrstuvwxyz012345';
const SECRET = 's'.repeat(32);

function previewSrc(): string | null {
  const el = screen.getByTestId('recap-preview');
  const img = el.tagName === 'IMG' ? el : el.querySelector('img');
  return img?.getAttribute('src') ?? null;
}

beforeEach(() => {
  vi.clearAllMocks();
  canShareImage.mockReturnValue(true);
});

describe('RecapCard', () => {
  it('uses a guest secret directly', async () => {
    render(<RecapCard token={TOKEN} secret={SECRET} signedIn={false} title="Friday Mahj" />);
    expect(screen.getByText('Your night, in one picture')).toBeTruthy();
    await waitFor(() => expect(previewSrc()).toBe(`https://app.test/api/recap/${TOKEN}?r=${SECRET}`));
    expect(fetchRecapKey).not.toHaveBeenCalled();
  });

  it('fetches a recap key when signed in without a secret', async () => {
    fetchRecapKey.mockResolvedValue('k'.repeat(32));
    render(<RecapCard token={TOKEN} signedIn title="Friday Mahj" />);
    await waitFor(() =>
      expect(previewSrc()).toBe(`https://app.test/api/recap/${TOKEN}?k=${'k'.repeat(32)}`),
    );
    expect(fetchRecapKey).toHaveBeenCalledWith(TOKEN);
  });

  it('hides when the key is refused', async () => {
    fetchRecapKey.mockResolvedValue(null);
    render(<RecapCard token={TOKEN} signedIn title="T" />);
    await act(async () => {});
    expect(screen.queryByTestId('recap-card')).toBeNull();
  });

  it('renders nothing for a signed-out viewer with no secret', () => {
    render(<RecapCard token={TOKEN} signedIn={false} title="T" />);
    expect(screen.queryByTestId('recap-card')).toBeNull();
  });

  it('hides itself when the image fails to load (404)', async () => {
    // react-native-web's Image loads through `new window.Image()`; make that
    // load fail the way a 404 does.
    class FailingImage {
      onerror: ((e: unknown) => void) | null = null;
      onload: (() => void) | null = null;
      set src(_: string) {
        setTimeout(() => this.onerror?.({ type: 'error' }), 0);
      }
    }
    vi.stubGlobal('Image', FailingImage);
    try {
      render(<RecapCard token={TOKEN} secret={SECRET} signedIn={false} title="T" />);
      await waitFor(() => expect(screen.queryByTestId('recap-card')).toBeNull());
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shares the image from "Share recap"', async () => {
    shareRecap.mockResolvedValue('shared');
    render(<RecapCard token={TOKEN} secret={SECRET} signedIn={false} title="Friday Mahj" />);
    fireEvent.click(screen.getByRole('button', { name: 'Share recap' }));
    await waitFor(() =>
      expect(shareRecap).toHaveBeenCalledWith(`https://app.test/api/recap/${TOKEN}?r=${SECRET}`, 'Friday Mahj'),
    );
  });

  it('offers "Save image" where files cannot be shared, and says when it saved', async () => {
    canShareImage.mockReturnValue(false);
    shareRecap.mockResolvedValue('saved');
    render(<RecapCard token={TOKEN} secret={SECRET} signedIn={false} title="T" />);
    fireEvent.click(screen.getByRole('button', { name: 'Save image' }));
    expect(await screen.findByText('Saved to your downloads.')).toBeTruthy();
  });
});
