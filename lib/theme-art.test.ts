// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadWideArt } from '../api/_theme-art';
import { nightTheme } from './themes';

afterEach(() => vi.unstubAllGlobals());

describe('loadWideArt (api/_theme-art.ts)', () => {
  it("fetches an illustrated theme's picture from the request's origin as a data URL", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await loadWideArt(nightTheme('dottie'), 'https://app.example')).toBe('data:image/jpeg;base64,AQID');
    expect((fetchMock.mock.calls[0] as unknown[])[0]).toBe('https://app.example/themes/dottie/lineup.jpg');
  });

  it('is null for a tile theme, without fetching', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await loadWideArt(nightTheme('jade'), 'https://app.example')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is null (so the tiles are drawn) when the picture cannot be had', async () => {
    // A preview deployment behind Vercel's login answers with an HTML page.
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 401, headers: { 'content-type': 'text/html' } })));
    expect(await loadWideArt(nightTheme('dottie'), 'https://app.example')).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { headers: { 'content-type': 'text/html' } })));
    expect(await loadWideArt(nightTheme('dottie'), 'https://app.example')).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await loadWideArt(nightTheme('dottie'), 'https://app.example')).toBeNull();
  });
});
