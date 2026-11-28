import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.111.0';
import { corsHeaders } from '../_shared/cors.ts';
import { parseToken, shapePreview } from './logic.ts';

// Untyped (no generated Database type here), as in the other functions.
// deno-lint-ignore no-explicit-any
type Admin = any;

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
 * The preview behind a group's join link, /j/<token> (pivot batch 3).
 * `verify_jwt = false`: someone opening the link may not have an account
 * yet. The token is the whole of the authorization, the same model as
 * mahj-night; group_link_preview (20261130100000) is service-role only and
 * returns null for an unknown or switched-off link, or a night.
 *
 *   GET ?token=…   { group: { name, host_first_name, rhythm, area,
 *                              member_count, requires_approval } } or 404
 *
 * Joining is not here: it needs an account, so the app calls
 * join_group_by_link directly once signed in.
 */
Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', {
      headers: { ...corsHeaders, 'Access-Control-Allow-Methods': 'GET, OPTIONS' },
    });
  }
  if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405);

  const token = parseToken(new URL(request.url).searchParams.get('token'));
  if (!token) return json({ error: 'not_found' }, 404);

  const admin: Admin = createClient(required('SUPABASE_URL'), required('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  });
  const { data, error } = await admin.rpc('group_link_preview', { token });
  if (error) {
    console.error('group-link: group_link_preview failed', error);
    return json({ error: 'failed' }, 500);
  }
  if (!data) return json({ error: 'not_found' }, 404);
  return json({ group: shapePreview(data as Record<string, unknown>) }, 200);
});
