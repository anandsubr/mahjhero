/**
 * A night's recap, from the `night-recap` edge function, for the recap
 * image. The viewer's own credential (an RSVP secret `r` or a short-lived
 * recap key `k`) is forwarded as given; the function and night_recap decide
 * whether this viewer was at the night. Null when not allowed or on any
 * failure. Underscore-prefixed, so Vercel bundles it but never serves it.
 *
 * Photos arrive as short-lived signed URLs (never storage paths).
 */
export type RecapWinner = { name: string; wins: number; points: number };

export type NightRecap = {
  title: string;
  starts_at: string;
  timezone: string;
  theme_id: string | null;
  host_first_name: string;
  group_name: string | null;
  winners: RecapWinner[];
  photos: string[];
};

const TOKEN = /^[A-Za-z0-9_-]{20,100}$/;
const CREDENTIAL = /^[A-Za-z0-9_-]{20,128}$/;

export async function fetchRecap(
  token: string,
  creds: { secret?: string | null; key?: string | null },
): Promise<NightRecap | null> {
  const base = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const apikey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !apikey || !TOKEN.test(token)) return null;
  const query = new URLSearchParams({ token });
  if (creds.secret && CREDENTIAL.test(creds.secret)) query.set('r', creds.secret);
  if (creds.key && CREDENTIAL.test(creds.key)) query.set('k', creds.key);
  if (!query.has('r') && !query.has('k')) return null;
  try {
    const res = await fetch(`${base}/functions/v1/night-recap?${query.toString()}`, {
      headers: { apikey },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { recap?: NightRecap };
    return body.recap ?? null;
  } catch {
    return null;
  }
}

/**
 * A regular group game's recap (batch 4c-1), for its share image. The
 * client always gets a key for the one game first (fetchGameRecapKey in
 * lib/recap.ts), so the key is the only credential forwarded; the edge
 * function and game_recap_image decide. Null when not allowed or on any
 * failure. One photo at most, as a short-lived signed URL.
 */
export type GameRecap = {
  group_name: string;
  starts_at: string;
  timezone: string;
  theme_id: string | null;
  milestones: string[];
  winners: { name: string; wins: number }[];
  photos: string[];
  next_game: { starts_at: string; host_name: string | null } | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchGameRecap(eventId: string, key: string): Promise<GameRecap | null> {
  const base = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const apikey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !apikey || !UUID.test(eventId) || !CREDENTIAL.test(key)) return null;
  const query = new URLSearchParams({ event: eventId, k: key });
  try {
    const res = await fetch(`${base}/functions/v1/night-recap?${query.toString()}`, {
      headers: { apikey },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { recap?: GameRecap };
    return body.recap ?? null;
  } catch {
    return null;
  }
}

/**
 * A group's season or year recap (batch 4c-2), for its share image. As with
 * a game, the client always gets a key for the one snapshot first
 * (fetchSeasonRecapKey in lib/recap.ts), so the key is the only credential
 * forwarded; the edge function and season_recap_image decide. Null when not
 * allowed or on any failure. Up to four photos, as short-lived signed URLs.
 */
export type SeasonRecap = {
  kind: 'season' | 'year';
  label: string;
  group_name: string;
  theme_id: string | null;
  stats: {
    games: number;
    winners: number;
    new_members: number;
    most_hosted: { names: string[]; count: number } | null;
  };
  photos: string[];
};

export async function fetchSeasonRecap(id: string, key: string): Promise<SeasonRecap | null> {
  const base = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const apikey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !apikey || !UUID.test(id) || !CREDENTIAL.test(key)) return null;
  const query = new URLSearchParams({ season: id, k: key });
  try {
    const res = await fetch(`${base}/functions/v1/night-recap?${query.toString()}`, {
      headers: { apikey },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { recap?: SeasonRecap };
    return body.recap ?? null;
  } catch {
    return null;
  }
}
