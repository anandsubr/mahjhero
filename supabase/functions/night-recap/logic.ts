/**
 * The pure half of the night-recap function: request parsing and the shape
 * of what goes back. index.ts does the I/O (the RPCs and the photo signing).
 */

/** Signed photo URLs live this long: enough to draw the image, no more. */
export const PHOTO_URL_TTL_SECONDS = 600;

/** The only buckets night_recap and game_recap_image may point at. Anything else is dropped. */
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

// ---------------------------------------------------------------------------
// The game recap (batch 4c-1): a regular group game's share image.
// ---------------------------------------------------------------------------

export type GameWinner = { name: string; wins: number };

/** The game recap as the image route receives it. One photo, as a signed URL. */
export type GameRecap = {
  group_name: string;
  starts_at: string;
  timezone: string;
  theme_id: string | null;
  milestones: string[];
  winners: GameWinner[];
  photos: string[];
  next_game: { starts_at: string; host_name: string | null } | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanUuid(value: unknown): string | null {
  return typeof value === 'string' && UUID.test(value) ? value : null;
}

export type GameRecapQuery = { event: string; key: string | null };

/** GET ?event=<uuid>&k=<recap key>. Null when the event isn't a uuid. */
export function parseGameRecapQuery(params: URLSearchParams): GameRecapQuery | null {
  const event = cleanUuid(params.get('event'));
  if (!event) return null;
  return { event, key: cleanCredential(params.get('k')) };
}

/** POST { action: 'game_key', event }. The event id, or null. */
export function parseGameKeyRequest(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (b.action !== 'game_key') return null;
  return cleanUuid(b.event);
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

/**
 * game_recap_image's row plus the signed URL for its photo, cut to the
 * fields the image needs: one photo, the top three winners by wins (never
 * points), the first three milestone lines and the next game. Storage paths
 * never leave this function.
 */
export function shapeGameRecap(raw: Record<string, unknown>, photoUrls: string[]): GameRecap {
  const winners = (Array.isArray(raw.winners) ? raw.winners : [])
    .filter((w): w is Record<string, unknown> => !!w && typeof w === 'object')
    .map((w) => ({ name: str(w.name), wins: num(w.wins) }))
    .filter((w) => w.name.length > 0 && w.wins > 0)
    .slice(0, 3);
  // The first three lines only: more would push the story image past 1920px.
  // The in-app card reads game_recap directly and shows them all.
  const milestones = (Array.isArray(raw.milestones) ? raw.milestones : [])
    .filter((m): m is string => typeof m === 'string' && m.length > 0)
    .slice(0, 3);
  const next = raw.next_game && typeof raw.next_game === 'object' ? (raw.next_game as Record<string, unknown>) : null;
  const nextStart = next ? str(next.starts_at) : '';
  return {
    group_name: str(raw.group_name),
    starts_at: str(raw.starts_at),
    timezone: str(raw.timezone, 'America/New_York'),
    theme_id: typeof raw.theme_id === 'string' ? raw.theme_id : null,
    milestones,
    winners,
    photos: photoUrls.filter((u) => typeof u === 'string' && /^https?:\/\//.test(u)).slice(0, 1),
    next_game: next && nextStart
      ? { starts_at: nextStart, host_name: typeof next.host_name === 'string' && next.host_name ? next.host_name : null }
      : null,
  };
}

// ---------------------------------------------------------------------------
// The season recap (batch 4c-2): a group's season or year share image.
// ---------------------------------------------------------------------------

/** The image shows at most this many photos, in a 2×2 grid. */
export const SEASON_PHOTO_LIMIT = 4;

export type SeasonStats = {
  games: number;
  winners: number;
  new_members: number;
  most_hosted: { names: string[]; count: number } | null;
};

/** The season recap as the image route receives it. Photos are signed URLs only. */
export type SeasonRecap = {
  kind: 'season' | 'year';
  label: string;
  group_name: string;
  theme_id: string | null;
  stats: SeasonStats;
  photos: string[];
};

export type SeasonRecapQuery = { season: string; key: string | null };

/** GET ?season=<uuid>&k=<recap key>. Null when the season isn't a uuid. */
export function parseSeasonRecapQuery(params: URLSearchParams): SeasonRecapQuery | null {
  const season = cleanUuid(params.get('season'));
  if (!season) return null;
  return { season, key: cleanCredential(params.get('k')) };
}

/** POST { action: 'season_key', season }. The season recap id, or null. */
export function parseSeasonKeyRequest(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (b.action !== 'season_key') return null;
  return cleanUuid(b.season);
}

/**
 * season_recap_image's photo references (in `stats.photos`), at most four.
 * Season photos are group photos only, so any other bucket is dropped.
 */
export function seasonPhotoRefs(raw: Record<string, unknown>): PhotoRef[] {
  const stats = raw.stats && typeof raw.stats === 'object' ? (raw.stats as Record<string, unknown>) : {};
  const list = Array.isArray(stats.photos) ? stats.photos : [];
  const out: PhotoRef[] = [];
  for (const p of list) {
    if (!p || typeof p !== 'object') continue;
    const { bucket, path } = p as Record<string, unknown>;
    if (bucket !== 'club-media') continue;
    if (typeof path !== 'string' || path.length === 0 || path.includes('..')) continue;
    out.push({ bucket, path });
    if (out.length === SEASON_PHOTO_LIMIT) break;
  }
  return out;
}

/**
 * season_recap_image's row plus the signed URLs for its photos, cut to the
 * fields the image needs. stats.photos (the storage paths) is never copied:
 * paths never leave this function. most_hosted keeps two names at most and
 * is null unless it names someone with a count.
 */
export function shapeSeasonRecap(raw: Record<string, unknown>, photoUrls: string[]): SeasonRecap {
  const stats = raw.stats && typeof raw.stats === 'object' ? (raw.stats as Record<string, unknown>) : {};
  const mh = stats.most_hosted && typeof stats.most_hosted === 'object'
    ? (stats.most_hosted as Record<string, unknown>)
    : null;
  const names = (mh && Array.isArray(mh.names) ? mh.names : [])
    .filter((n): n is string => typeof n === 'string' && n.length > 0)
    .slice(0, 2);
  const hostedCount = mh ? num(mh.count) : 0;
  return {
    kind: raw.kind === 'year' ? 'year' : 'season',
    label: str(raw.label),
    group_name: str(raw.group_name),
    theme_id: typeof raw.theme_id === 'string' ? raw.theme_id : null,
    stats: {
      games: num(stats.games),
      winners: num(stats.winners),
      new_members: num(stats.new_members),
      most_hosted: names.length > 0 && hostedCount > 0 ? { names, count: hostedCount } : null,
    },
    photos: photoUrls.filter((u) => typeof u === 'string' && /^https?:\/\//.test(u)).slice(0, SEASON_PHOTO_LIMIT),
  };
}
