import { describe, expect, it } from 'vitest';
import {
  cleanCredential,
  parseKeyRequest,
  parseRecapQuery,
  photoRefs,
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
