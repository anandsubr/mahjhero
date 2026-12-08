import { describe, expect, it } from 'vitest';
import {
  cleanCredential,
  parseGameKeyRequest,
  parseGameRecapQuery,
  parseKeyRequest,
  parseRecapQuery,
  photoRefs,
  shapeGameRecap,
  shapeRecap,
} from '../logic';

const TOKEN = 'abcdefghijklmnopqrstuvwxyz012345';
const SECRET = 's'.repeat(32);

describe('parseRecapQuery', () => {
  it('reads the token, secret and key', () => {
    const q = parseRecapQuery(new URLSearchParams({ token: TOKEN, r: SECRET, k: 'k'.repeat(32) }));
    expect(q).toEqual({ token: TOKEN, secret: SECRET, key: 'k'.repeat(32) });
  });

  it('drops a short or odd secret and key', () => {
    const q = parseRecapQuery(new URLSearchParams({ token: TOKEN, r: 'x', k: 'a b'.repeat(10) }));
    expect(q).toEqual({ token: TOKEN, secret: null, key: null });
  });

  it('refuses a junk token', () => {
    expect(parseRecapQuery(new URLSearchParams({ token: 'short' }))).toBeNull();
    expect(parseRecapQuery(new URLSearchParams({ token: `${TOKEN}/../x` }))).toBeNull();
    expect(parseRecapQuery(new URLSearchParams())).toBeNull();
  });

  it('accepts a recap key as gen_random_bytes(24) base64url makes it', () => {
    expect(cleanCredential('AbC-_dEf0123456789xyzABCdefGHI12')).toBe('AbC-_dEf0123456789xyzABCdefGHI12');
  });
});

describe('parseKeyRequest', () => {
  it('takes { action: key, token }', () => {
    expect(parseKeyRequest({ action: 'key', token: TOKEN })).toBe(TOKEN);
  });
  it('refuses anything else', () => {
    expect(parseKeyRequest({ action: 'other', token: TOKEN })).toBeNull();
    expect(parseKeyRequest({ action: 'key', token: 'short' })).toBeNull();
    expect(parseKeyRequest(null)).toBeNull();
    expect(parseKeyRequest('key')).toBeNull();
  });
});

describe('photoRefs', () => {
  it('keeps up to three photos from the two known buckets', () => {
    const refs = photoRefs({
      photos: [
        { bucket: 'club-media', path: 'c1/a.jpg' },
        { bucket: 'avatars', path: 'u/me.jpg' },
        { bucket: 'message-images', path: 't1/b.jpg' },
        { bucket: 'club-media', path: '' },
        { bucket: 'club-media', path: '../secret' },
        { bucket: 'club-media', path: 'c1/c.jpg' },
        { bucket: 'club-media', path: 'c1/d.jpg' },
      ],
    });
    expect(refs).toEqual([
      { bucket: 'club-media', path: 'c1/a.jpg' },
      { bucket: 'message-images', path: 't1/b.jpg' },
      { bucket: 'club-media', path: 'c1/c.jpg' },
    ]);
  });

  it('copes with no photos', () => {
    expect(photoRefs({})).toEqual([]);
    expect(photoRefs({ photos: null })).toEqual([]);
  });
});

describe('shapeRecap', () => {
  const raw = {
    title: 'Friday Mahj',
    starts_at: '2026-12-05T00:00:00Z',
    timezone: 'America/New_York',
    theme_id: 'peony',
    host_first_name: 'Priya',
    group_name: null,
    winners: [
      { name: 'Ana', wins: 3, points: '75' },
      { name: 'Bea', wins: 1, points: 25 },
      { name: '', wins: 2, points: 10 },
    ],
    photos: [{ bucket: 'club-media', path: 'c1/a.jpg' }],
  };

  it('keeps the fields the image needs and coerces numbers', () => {
    const r = shapeRecap(raw, ['https://x.supabase.co/storage/v1/object/sign/club-media/c1/a.jpg?token=t']);
    expect(r).toEqual({
      title: 'Friday Mahj',
      starts_at: '2026-12-05T00:00:00Z',
      timezone: 'America/New_York',
      theme_id: 'peony',
      host_first_name: 'Priya',
      group_name: null,
      winners: [
        { name: 'Ana', wins: 3, points: 75 },
        { name: 'Bea', wins: 1, points: 25 },
      ],
      photos: ['https://x.supabase.co/storage/v1/object/sign/club-media/c1/a.jpg?token=t'],
    });
  });

  it('never passes on a storage path', () => {
    const r = shapeRecap(raw, ['c1/a.jpg']);
    expect(r.photos).toEqual([]);
    expect(JSON.stringify(r)).not.toContain('"bucket"');
  });

  it('fills safe defaults', () => {
    const r = shapeRecap({}, []);
    expect(r.title).toBe('A Mahj Night');
    expect(r.winners).toEqual([]);
    expect(r.group_name).toBeNull();
    expect(r.theme_id).toBeNull();
  });
});

const EVENT = '9e000000-0000-0000-0000-0000000004a1';

describe('parseGameRecapQuery', () => {
  it('reads the event and key', () => {
    expect(parseGameRecapQuery(new URLSearchParams({ event: EVENT, k: 'k'.repeat(32) }))).toEqual({
      event: EVENT,
      key: 'k'.repeat(32),
    });
  });

  it('keeps the event without a usable key', () => {
    expect(parseGameRecapQuery(new URLSearchParams({ event: EVENT, k: 'x' }))).toEqual({ event: EVENT, key: null });
    expect(parseGameRecapQuery(new URLSearchParams({ event: EVENT.toUpperCase() }))).toEqual({
      event: EVENT.toUpperCase(),
      key: null,
    });
  });

  it('rejects non-uuid', () => {
    expect(parseGameRecapQuery(new URLSearchParams({ event: 'not-a-uuid', k: 'k'.repeat(32) }))).toBeNull();
    expect(parseGameRecapQuery(new URLSearchParams({ event: `${EVENT}x` }))).toBeNull();
    expect(parseGameRecapQuery(new URLSearchParams({ event: TOKEN }))).toBeNull();
    expect(parseGameRecapQuery(new URLSearchParams())).toBeNull();
  });
});

describe('parseGameKeyRequest', () => {
  it('takes { action: game_key, event }', () => {
    expect(parseGameKeyRequest({ action: 'game_key', event: EVENT })).toBe(EVENT);
  });

  it('requires action game_key', () => {
    expect(parseGameKeyRequest({ action: 'key', event: EVENT })).toBeNull();
    expect(parseGameKeyRequest({ event: EVENT })).toBeNull();
    expect(parseGameKeyRequest({ action: 'game_key', event: 'junk' })).toBeNull();
    expect(parseGameKeyRequest({ action: 'game_key', token: TOKEN })).toBeNull();
    expect(parseGameKeyRequest(null)).toBeNull();
  });

  it('is not mistaken for a night key request', () => {
    expect(parseKeyRequest({ action: 'game_key', event: EVENT })).toBeNull();
  });
});

describe('shapeGameRecap', () => {
  const raw = {
    group_name: 'Image Group',
    starts_at: '2026-12-05T00:00:00Z',
    timezone: 'America/Chicago',
    theme_id: 'jade',
    milestones: ["The group's 10th game!", 7, 'First win for Mia!'],
    winners: [
      { name: 'Ana', wins: 3 },
      { name: 'Bea', wins: '2' },
      { name: '', wins: 2 },
      { name: 'Cy', wins: 1 },
      { name: 'Di', wins: 1 },
      { name: 'Ed', wins: 0 },
    ],
    photos: [{ bucket: 'club-media', path: 'c1/a.jpg' }],
    next_game: { starts_at: '2026-12-12T00:00:00Z', host_name: 'Mia' },
  };
  const urls = [
    'https://x.supabase.co/storage/v1/object/sign/club-media/c1/a.jpg?token=t',
    'https://x.supabase.co/storage/v1/object/sign/club-media/c1/b.jpg?token=t',
  ];

  it('keeps one photo and three winners', () => {
    expect(shapeGameRecap(raw, urls)).toEqual({
      group_name: 'Image Group',
      starts_at: '2026-12-05T00:00:00Z',
      timezone: 'America/Chicago',
      theme_id: 'jade',
      milestones: ["The group's 10th game!", 'First win for Mia!'],
      winners: [
        { name: 'Ana', wins: 3 },
        { name: 'Bea', wins: 2 },
        { name: 'Cy', wins: 1 },
      ],
      photos: [urls[0]],
      next_game: { starts_at: '2026-12-12T00:00:00Z', host_name: 'Mia' },
    });
  });

  it('keeps the first three milestone lines so the image stays within 1920px', () => {
    const lines = ['One', 'Two', 'Three', 'Four', 'Five'];
    expect(shapeGameRecap({ ...raw, milestones: lines }, []).milestones).toEqual(['One', 'Two', 'Three']);
  });

  it('never passes on a storage path', () => {
    const r = shapeGameRecap(raw, ['c1/a.jpg']);
    expect(r.photos).toEqual([]);
    expect(JSON.stringify(r)).not.toContain('"bucket"');
  });

  it('has no next game without a start, and no host name when blank', () => {
    expect(shapeGameRecap({ ...raw, next_game: null }, []).next_game).toBeNull();
    expect(shapeGameRecap({ ...raw, next_game: { host_name: 'Mia' } }, []).next_game).toBeNull();
    expect(shapeGameRecap({ ...raw, next_game: { starts_at: 'x', host_name: null } }, []).next_game).toEqual({
      starts_at: 'x',
      host_name: null,
    });
  });

  it('fills safe defaults', () => {
    expect(shapeGameRecap({}, [])).toEqual({
      group_name: '',
      starts_at: '',
      timezone: 'America/New_York',
      theme_id: null,
      milestones: [],
      winners: [],
      photos: [],
      next_game: null,
    });
  });
});
