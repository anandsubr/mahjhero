import { Platform } from 'react-native';

/**
 * Where a "Host a Mahj Night" visit came from: the site's links carry
 * `?src=<page>_<slot>` (for example `home_hero`). It rides through sign-in
 * and ends up on the created night. Never trusted: only a short tag of
 * lowercase letters, digits and underscores is kept.
 */

const SRC = /^[a-z0-9_]{1,40}$/;
const KEY = 'mahjhero.src';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** A valid source tag from a query value (first one if repeated), else null. */
export function readSrc(value: unknown): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === 'string' && SRC.test(v) ? v : null;
}

function store(): Storage | null {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return null;
  return localStorage;
}

/**
 * Web only: keeps the tag for a week so a sign-in round trip that loses the
 * query string (OAuth) can still recover it. A no-op elsewhere.
 */
export function rememberSrc(src: string | null, now: number = Date.now()): void {
  const s = store();
  if (!s || !src || !SRC.test(src)) return;
  try {
    s.setItem(KEY, JSON.stringify({ src, at: now }));
  } catch {
    // Storage full or blocked: the tag is a nicety.
  }
}

export function recallSrc(now: number = Date.now()): string | null {
  const s = store();
  if (!s) return null;
  try {
    const raw = s.getItem(KEY);
    if (!raw) return null;
    const { src, at } = JSON.parse(raw) as { src?: unknown; at?: unknown };
    if (typeof at !== 'number' || now - at > MAX_AGE_MS) return null;
    return readSrc(src);
  } catch {
    return null;
  }
}
