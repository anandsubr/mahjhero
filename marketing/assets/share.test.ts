// @vitest-environment jsdom
// marketing/assets/share.js against the real share button markup from
// /new-to-mahjong/: the share sheet when there is one, a copied link when not.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const SCRIPT = readFileSync(join(__dirname, 'share.js'), 'utf8');
const PAGE = readFileSync(join(__dirname, '..', 'new-to-mahjong', 'index.html'), 'utf8');
const SHARE = PAGE.match(/<div class="share"[\s\S]*?<p class="share-status"[^>]*><\/p>/)![0];
const LINK = 'https://mahjhero.com/?src=new_to_mahjong_share';

const flush = () => new Promise((r) => setTimeout(r, 80));
const button = () => document.querySelector<HTMLButtonElement>('[data-share]')!;
const status = () => document.getElementById('share-status')!;

function setUp(nav: Record<string, unknown>) {
  document.body.innerHTML = SHARE;
  for (const k of ['share', 'clipboard']) Object.defineProperty(navigator, k, { value: nav[k], configurable: true });
  new Function(SCRIPT)();
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('share.js', () => {
  it('opens the share sheet with the link when navigator.share exists', async () => {
    const share = vi.fn(async () => {});
    const writeText = vi.fn(async () => {});
    setUp({ share, clipboard: { writeText } });
    button().click();
    await flush();
    expect(share).toHaveBeenCalledTimes(1);
    expect((share.mock.calls[0] as unknown[])[0]).toMatchObject({ url: LINK });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies the link and says so in the status line when there is no share sheet', async () => {
    const writeText = vi.fn(async () => {});
    setUp({ share: undefined, clipboard: { writeText } });
    button().click();
    await flush();
    expect(writeText).toHaveBeenCalledWith(LINK);
    expect(status().textContent).toBe('Link copied. Paste it into a message to your friend.');
  });

  it('shows the link to copy by hand when the clipboard is refused', async () => {
    setUp({ share: undefined, clipboard: { writeText: vi.fn(async () => { throw new Error('denied'); }) } });
    button().click();
    await flush();
    expect(status().textContent).toBe(`Copy this link: ${LINK}`);
  });

  it('falls back to copying when the share sheet fails for a reason other than closing it', async () => {
    const writeText = vi.fn(async () => {});
    setUp({ share: vi.fn(async () => { throw new DOMException('no', 'NotAllowedError'); }), clipboard: { writeText } });
    button().click();
    await flush();
    expect(writeText).toHaveBeenCalledWith(LINK);
    expect(status().textContent).toBe('Link copied. Paste it into a message to your friend.');
  });

  it('says nothing when the share sheet is just closed (AbortError)', async () => {
    const writeText = vi.fn(async () => {});
    setUp({ share: vi.fn(async () => { throw new DOMException('closed', 'AbortError'); }), clipboard: { writeText } });
    button().click();
    await flush();
    expect(writeText).not.toHaveBeenCalled();
    expect(status().textContent).toBe('');
  });

  it('shows the button only once the script has run', () => {
    document.body.innerHTML = SHARE;
    expect(button().hidden).toBe(true);
    setUp({ share: undefined, clipboard: undefined });
    expect(button().hidden).toBe(false);
  });

  it('uses a role="status" element', () => {
    setUp({ share: undefined, clipboard: undefined });
    expect(status().getAttribute('role')).toBe('status');
  });
});
