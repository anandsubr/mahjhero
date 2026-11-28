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
