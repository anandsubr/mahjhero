// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_THEMES,
  DEFAULT_THEME_ID,
  FALLBACK_THEME_ID,
  PICKER_THEMES,
  findTheme,
  nightTheme,
  themeArtUrl,
} from './themes';

const PUBLIC = join(__dirname, '..', 'public');

/** Width and height from a PNG's IHDR or a JPEG's SOF marker. */
function imageSize(bytes: Buffer): { width: number; height: number } {
  if (bytes.readUInt32BE(0) === 0x89504e47) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  let i = 2;
  while (i < bytes.length) {
    const marker = bytes[i + 1];
    const length = bytes.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: bytes.readUInt16BE(i + 5), width: bytes.readUInt16BE(i + 7) };
    }
    i += 2 + length;
  }
  throw new Error('no size');
}

describe('themes', () => {
  it('offers Dottie & the Sparrows first, then Jade Garden, all free', () => {
    expect(PICKER_THEMES.map((t) => t.name)).toEqual(['Dottie & the Sparrows', 'Jade Garden']);
    expect(PICKER_THEMES.every((t) => !t.isPremium)).toBe(true);
    expect(DEFAULT_THEME_ID).toBe('dottie');
  });

  it('still renders Peony for nights that chose it', () => {
    expect(PICKER_THEMES.some((t) => t.id === 'peony')).toBe(false);
    expect(nightTheme('peony').name).toBe('Peony');
  });

  it('draws Jade Garden for a night with no or an unknown theme', () => {
    expect(FALLBACK_THEME_ID).toBe('jade');
    expect(nightTheme(null).id).toBe('jade');
    expect(nightTheme('nope').id).toBe('jade');
    expect(findTheme('nope')).toBeNull();
  });

  it('has unique ids the clubs.theme_id check accepts', () => {
    const ids = ALL_THEMES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9_-]{1,40}$/);
  });

  it.each(ALL_THEMES.filter((t) => t.art).map((t) => [t.id, t] as const))(
    "%s's pictures are in public/ at the sizes it claims",
    (_id, theme) => {
      for (const pic of [theme.art!.wide, theme.art!.badge]) {
        const file = join(PUBLIC, pic.path);
        expect(existsSync(file)).toBe(true);
        expect(imageSize(readFileSync(file))).toEqual({ width: pic.width, height: pic.height });
      }
      expect(theme.art!.wide.path).toMatch(/\.(jpg|png)$/);
      expect(theme.art!.badge.path).toMatch(/\.png$/);
    },
  );

  it('builds absolute picture URLs from an origin', () => {
    expect(themeArtUrl('https://app.mahjhero.com/', '/themes/dottie/lineup.jpg')).toBe(
      'https://app.mahjhero.com/themes/dottie/lineup.jpg',
    );
  });
});
