// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ OS: 'web' as string }));
vi.mock('react-native', () => ({ Platform: platform }));

import { readSrc, recallSrc, rememberSrc } from './marketing-source';

const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  platform.OS = 'web';
  localStorage.clear();
});

describe('readSrc', () => {
  it('readSrc rejects junk', () => {
    for (const bad of ['<script>', '', 'x'.repeat(41), 'Home', undefined, 7, null]) {
      expect(readSrc(bad)).toBeNull();
    }
    expect(readSrc('home_hero')).toBe('home_hero');
    expect(readSrc(['a_b', 'c'])).toBe('a_b');
    expect(readSrc(['<x>', 'c'])).toBeNull();
  });
});

describe('rememberSrc / recallSrc', () => {
  it('recallSrc expires after 7 days', () => {
    rememberSrc('home_hero', 1000);
    expect(recallSrc(1000 + 6 * DAY)).toBe('home_hero');
    expect(recallSrc(1000 + 7 * DAY + 1)).toBeNull();
  });

  it('rememberSrc is a no-op off web', () => {
    platform.OS = 'ios';
    rememberSrc('home_hero', 1000);
    expect(localStorage.getItem('mahjhero.src')).toBeNull();
    expect(recallSrc(1000)).toBeNull();
  });

  it('ignores null and keeps an earlier value', () => {
    rememberSrc('home_hero', 1000);
    rememberSrc(null, 2000);
    expect(recallSrc(3000)).toBe('home_hero');
  });

  it('survives corrupt storage', () => {
    localStorage.setItem('mahjhero.src', '{nope');
    expect(recallSrc()).toBeNull();
  });
});
