/**
 * The pure half of the night-recap function: request parsing and the shape
 * of what goes back. index.ts does the I/O (the RPCs and the photo signing).
 */

/** Signed photo URLs live this long: enough to draw the image, no more. */
export const PHOTO_URL_TTL_SECONDS = 600;

/** The only buckets night_recap may point at. Anything else is dropped. */
const PHOTO_BUCKETS = ['club-media', 'message-images'] as const;
export type PhotoBucket = (typeof PHOTO_BUCKETS)[number];
export type PhotoRef = { bucket: PhotoBucket; path: string };

export type Winner = { name: string; wins: number; points: number };

/** The recap as the image route receives it. Photos are signed URLs only. */
export type Recap = {
  title: string;
  starts_at: string;
  timezone: string;
  theme_id: string | null;
  host_first_name: string;
  group_name: string | null;
  winners: Winner[];
  photos: string[];
};

const TOKEN = /^[A-Za-z0-9_-]{20,100}$/;
const CREDENTIAL = /^[A-Za-z0-9_-]{20,128}$/;

/** A plausible link token, or null. */
export function cleanToken(value: unknown): string | null {
  return typeof value === 'string' && TOKEN.test(value) ? value : null;
}

/** An RSVP secret or recap key that is worth sending to SQL, or null. */
export function cleanCredential(value: unknown): string | null {
  return typeof value === 'string' && CREDENTIAL.test(value) ? value : null;
}

export type RecapQuery = { token: string; secret: string | null; key: string | null };

/** GET ?token=…&r=<rsvp secret>&k=<recap key>. Null when the token is junk. */
export function parseRecapQuery(params: URLSearchParams): RecapQuery | null {
  const token = cleanToken(params.get('token'));
  if (!token) return null;
  return {
    token,
    secret: cleanCredential(params.get('r')),
    key: cleanCredential(params.get('k')),
  };
}

/** POST { action: 'key', token }. The token, or null. */
export function parseKeyRequest(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (b.action !== 'key') return null;
  return cleanToken(b.token);
}

/** The storage references night_recap returned, at most 3, known buckets only. */
export function photoRefs(raw: Record<string, unknown>): PhotoRef[] {
  const list = Array.isArray(raw.photos) ? raw.photos : [];
  const out: PhotoRef[] = [];
  for (const p of list) {
    if (!p || typeof p !== 'object') continue;
    const { bucket, path } = p as Record<string, unknown>;
    if (typeof bucket !== 'string' || !PHOTO_BUCKETS.includes(bucket as PhotoBucket)) continue;
    if (typeof path !== 'string' || path.length === 0 || path.includes('..')) continue;
    out.push({ bucket: bucket as PhotoBucket, path });
    if (out.length === 3) break;
  }
  return out;
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : 0;
}

/**
 * night_recap's row plus the signed URLs for its photos, cut to the fields
 * the image needs. Storage paths never leave this function.
 */
export function shapeRecap(raw: Record<string, unknown>, photoUrls: string[]): Recap {
  const winners = (Array.isArray(raw.winners) ? raw.winners : [])
    .filter((w): w is Record<string, unknown> => !!w && typeof w === 'object')
    .map((w) => ({ name: str(w.name), wins: num(w.wins), points: num(w.points) }))
    .filter((w) => w.name.length > 0 && w.wins > 0)
    .slice(0, 3);
  return {
    title: str(raw.title, 'A Mahj Night'),
    starts_at: str(raw.starts_at),
    timezone: str(raw.timezone, 'America/New_York'),
    theme_id: typeof raw.theme_id === 'string' ? raw.theme_id : null,
    host_first_name: str(raw.host_first_name),
    group_name: typeof raw.group_name === 'string' && raw.group_name ? raw.group_name : null,
    winners,
    photos: photoUrls.filter((u) => typeof u === 'string' && /^https?:\/\//.test(u)).slice(0, 3),
  };
}
