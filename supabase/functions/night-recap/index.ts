import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.111.0';

// Untyped (no generated Database type here), as in the other functions.
// deno-lint-ignore no-explicit-any
type Admin = any;
import { corsHeaders } from '../_shared/cors.ts';
import {
  PHOTO_URL_TTL_SECONDS,
  parseGameKeyRequest,
  parseGameRecapQuery,
  parseKeyRequest,
  parseRecapQuery,
  parseSeasonKeyRequest,
  parseSeasonRecapQuery,
  photoRefs,
  seasonPhotoRefs,
  shapeGameRecap,
  shapeRecap,
  shapeSeasonRecap,
  type PhotoRef,
} from './logic.ts';

// Same local-stub reasoning as deliver-notifications/index.ts.
declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};

function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`missing secret: ${name}`);
  return value;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}

/**
 * The recap behind a Mahj Night's story image (pivot batch 3).
 * `verify_jwt = false`: a yes guest has no account, only their RSVP secret.
 * Everything goes through the service-role definer functions in
 * 20261130100000 (night_recap, issue_recap_key), which decide who was at
 * the night. Nothing is granted to anon.
 *
 *   GET  ?token=…&r=<rsvp secret>&k=<recap key>
 *        { recap } with photos as ~10-minute signed URLs, or 404
 *   POST { action: 'key', token }   (signed in)
 *        { key } -- a 1-hour recap key an <img> can carry, or 403
 *
 * And the same for a regular group game's recap (batch 4c-1), through
 * game_recap_image and issue_game_recap_key (20261207130000). A game key is
 * scoped to its game; a night's key never opens one.
 *
 *   GET  ?event=<uuid>&k=<game recap key>
 *        { recap } with its one photo as a signed URL, or 404
 *   POST { action: 'game_key', event }   (signed in)
 *        { key } or 403
 *
 * And for a group's season or year recap (batch 4c-2), through
 * season_recap_image and issue_season_recap_key (20261208110000). A season
 * key is scoped to its snapshot; night and game keys never open one.
 *
 *   GET  ?season=<uuid>&k=<season recap key>
 *        { recap } with up to four photos as signed URLs, or 404
 *   POST { action: 'season_key', season }   (signed in)
 *        { key } or 403
 *
 * Photos are private storage objects: they leave here only as short-lived
 * signed URLs, never as public URLs or storage paths.
 *
 * As in mahj-night, a caller's JWT is verified with auth.getUser before its
 * id is passed on as `viewer`; the anon key in that header means signed out.
 */
Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', {
      headers: { ...corsHeaders, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' },
    });
  }

  const admin: Admin = createClient(required('SUPABASE_URL'), required('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  });

  if (request.method === 'GET') {
    const params = new URL(request.url).searchParams;
    if (params.has('event')) return gameRecap(admin, request, params);
    if (params.has('season')) return seasonRecap(admin, request, params);
    const query = parseRecapQuery(params);
    if (!query) return json({ error: 'not_found' }, 404);
    const viewer = await verifiedViewer(admin, request.headers.get('Authorization'));
    const { data, error } = await admin.rpc('night_recap', {
      token: query.token,
      secret: query.secret,
      viewer,
      recap_key: query.key,
    });
    if (error) {
      console.error('night-recap: night_recap failed', error);
      return json({ error: 'failed' }, 500);
    }
    if (!data) return json({ error: 'not_found' }, 404);
    const raw = data as Record<string, unknown>;
    const urls = await signPhotos(admin, photoRefs(raw));
    return json({ recap: shapeRecap(raw, urls) }, 200);
  }

  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid JSON body' }, 400);
  }
  const gameEvent = parseGameKeyRequest(body);
  if (gameEvent) return gameKey(admin, request, gameEvent);
  const season = parseSeasonKeyRequest(body);
  if (season) return seasonKey(admin, request, season);
  const token = parseKeyRequest(body);
  if (!token) return json({ error: 'invalid_request' }, 400);

  const viewer = await verifiedViewer(admin, request.headers.get('Authorization'));
  if (!viewer) return json({ error: 'forbidden' }, 403);
  const { data, error } = await admin.rpc('issue_recap_key', { token, viewer });
  if (error) {
    console.error('night-recap: issue_recap_key failed', error);
    return json({ error: 'failed' }, 500);
  }
  if (!data) return json({ error: 'forbidden' }, 403);
  return json({ key: data as string }, 200);
});

/** GET ?event=…&k=…: a group game's recap for its share image. */
async function gameRecap(admin: Admin, request: Request, params: URLSearchParams): Promise<Response> {
  const query = parseGameRecapQuery(params);
  if (!query) return json({ error: 'not_found' }, 404);
  const viewer = await verifiedViewer(admin, request.headers.get('Authorization'));
  const { data, error } = await admin.rpc('game_recap_image', {
    target_event: query.event,
    viewer,
    recap_key: query.key,
  });
  if (error) {
    console.error('night-recap: game_recap_image failed', error);
    return json({ error: 'failed' }, 500);
  }
  if (!data) return json({ error: 'not_found' }, 404);
  const raw = data as Record<string, unknown>;
  const urls = await signPhotos(admin, photoRefs(raw).slice(0, 1));
  return json({ recap: shapeGameRecap(raw, urls) }, 200);
}

/** POST { action: 'game_key', event }: a 1-hour key for the game's image. */
async function gameKey(admin: Admin, request: Request, event: string): Promise<Response> {
  const viewer = await verifiedViewer(admin, request.headers.get('Authorization'));
  if (!viewer) return json({ error: 'forbidden' }, 403);
  const { data, error } = await admin.rpc('issue_game_recap_key', { target_event: event, viewer });
  if (error) {
    console.error('night-recap: issue_game_recap_key failed', error);
    return json({ error: 'failed' }, 500);
  }
  if (!data) return json({ error: 'forbidden' }, 403);
  return json({ key: data as string }, 200);
}

/** GET ?season=…&k=…: a group's season or year recap for its share image. */
async function seasonRecap(admin: Admin, request: Request, params: URLSearchParams): Promise<Response> {
  const query = parseSeasonRecapQuery(params);
  if (!query) return json({ error: 'not_found' }, 404);
  const viewer = await verifiedViewer(admin, request.headers.get('Authorization'));
  const { data, error } = await admin.rpc('season_recap_image', {
    target: query.season,
    viewer,
    recap_key: query.key,
  });
  if (error) {
    console.error('night-recap: season_recap_image failed', error);
    return json({ error: 'failed' }, 500);
  }
  if (!data) return json({ error: 'not_found' }, 404);
  const raw = data as Record<string, unknown>;
  const urls = await signPhotos(admin, seasonPhotoRefs(raw));
  return json({ recap: shapeSeasonRecap(raw, urls) }, 200);
}

/** POST { action: 'season_key', season }: a 1-hour key for the season's image. */
async function seasonKey(admin: Admin, request: Request, season: string): Promise<Response> {
  const viewer = await verifiedViewer(admin, request.headers.get('Authorization'));
  if (!viewer) return json({ error: 'forbidden' }, 403);
  const { data, error } = await admin.rpc('issue_season_recap_key', { target: season, viewer });
  if (error) {
    console.error('night-recap: issue_season_recap_key failed', error);
    return json({ error: 'failed' }, 500);
  }
  if (!data) return json({ error: 'forbidden' }, 403);
  return json({ key: data as string }, 200);
}

/** Signed URLs for the photos that sign; a photo that fails is left out. */
async function signPhotos(admin: Admin, refs: PhotoRef[]): Promise<string[]> {
  const signed = await Promise.all(
    refs.map(async (ref) => {
      try {
        const { data, error } = await admin.storage
          .from(ref.bucket)
          .createSignedUrl(ref.path, PHOTO_URL_TTL_SECONDS);
        if (error || !data?.signedUrl) return null;
        return data.signedUrl as string;
      } catch {
        return null;
      }
    }),
  );
  return signed.filter((u): u is string => !!u);
}

async function verifiedViewer(
  admin: Admin,
  authorization: string | null,
): Promise<string | null> {
  const jwt = authorization?.replace(/^Bearer\s+/i, '').trim();
  if (!jwt || jwt === Deno.env.get('SUPABASE_ANON_KEY')) return null;
  try {
    const { data, error } = await admin.auth.getUser(jwt);
    if (error || !data.user) return null;
    return data.user.id;
  } catch {
    return null;
  }
}
