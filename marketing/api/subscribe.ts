/**
 * Handler shape: `export default { fetch(request) }` is the documented
 * Web Standard form for functions under /api in any framework (or none):
 * https://vercel.com/docs/functions/functions-api-reference#fetch-web-standard
 *
 * POST /api/subscribe: stores a hosting-tips sign-up in Resend.
 *
 * Resend contract (checked 2026-12-08):
 *   https://resend.com/docs/api-reference/contacts/create-contact
 *   POST https://api.resend.com/contacts, Bearer auth, JSON body
 *   { email, segments: [{ id }] }; success is a JSON
 *   { object: "contact", id }. Resend's former "audiences" are now
 *   "segments" (https://resend.com/docs/dashboard/segments/migrating-from-audiences-to-segments),
 *   so RESEND_AUDIENCE_ID is passed as a segment id. The older
 *   POST /audiences/{id}/contacts still works but is deprecated.
 *
 * Duplicates: the docs do not state how an existing email is reported.
 * Contacts are unique per email team-wide, so we treat 409, or a 4xx whose
 * message says the contact already exists, as success. Anything else non-2xx
 * is an upstream failure. Verify against the live API when the key is set.
 */

type Env = { RESEND_API_KEY?: string; RESEND_AUDIENCE_ID?: string };

const MAX_BODY_BYTES = 2048;
const MAX_EMAIL_LENGTH = 254;
const RESEND_URL = 'https://api.resend.com/contacts';
const FORM_OK = '/how-hosting-works/?joined=1#tips-joined';
const FORM_FAIL = '/how-hosting-works/?joined=0#tips-failed';

export function isValidEmail(s: string): boolean {
  return s.length <= MAX_EMAIL_LENGTH && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(s);
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function redirect(location: string): Response {
  return new Response(null, { status: 303, headers: { Location: location } });
}

async function alreadyExists(res: Response): Promise<boolean> {
  if (res.status === 409) return true;
  if (res.status < 400 || res.status >= 500) return false;
  try {
    const body = (await res.json()) as { message?: unknown };
    return typeof body.message === 'string' && /already exist/i.test(body.message);
  } catch {
    return false;
  }
}

export async function handle(
  req: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  if (req.method !== 'POST') {
    const res = json(405, { ok: false, error: 'method' });
    res.headers.set('Allow', 'POST');
    return res;
  }

  // Reply mode comes from the Content-Type alone, so every later failure
  // (including 413) answers a plain form post with a redirect, not JSON.
  const isForm = (req.headers.get('content-type') ?? '').includes('application/x-www-form-urlencoded');
  const done = (ok: boolean, status: number, error?: string): Response =>
    isForm ? redirect(ok ? FORM_OK : FORM_FAIL) : json(status, ok ? { ok: true } : { ok: false, error });

  const declared = Number(req.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return done(false, 413, 'too_large');

  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return done(false, 413, 'too_large');

  let fields: { email?: unknown; website?: unknown; src?: unknown } = {};
  try {
    fields = isForm ? Object.fromEntries(new URLSearchParams(raw)) : JSON.parse(raw);
  } catch {
    fields = {};
  }
  if (fields === null || typeof fields !== 'object' || Array.isArray(fields)) fields = {};

  // Honeypot first: bots fill the hidden field. Pretend success whatever the
  // email looks like, and store nothing.
  if (typeof fields.website === 'string' && fields.website !== '') return done(true, 200);

  const email = typeof fields.email === 'string' ? fields.email.trim().toLowerCase() : '';
  if (!isValidEmail(email)) return done(false, 400, 'email');

  const missing = (['RESEND_API_KEY', 'RESEND_AUDIENCE_ID'] as const).filter((k) => !env[k]);
  if (missing.length > 0) {
    console.error(`subscribe: missing env ${missing.join(', ')}`);
    return done(false, 502, 'upstream');
  }

  try {
    // No `unsubscribed` field: new contacts default to subscribed, and if
    // Resend upserts an existing contact we must not re-subscribe someone
    // who opted out.
    const res = await fetchImpl(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, segments: [{ id: env.RESEND_AUDIENCE_ID }] }),
    });
    if (res.ok || (await alreadyExists(res))) return done(true, 200);
    console.error(`subscribe: Resend answered ${res.status}`);
    return done(false, 502, 'upstream');
  } catch (err) {
    console.error('subscribe: Resend request failed', err instanceof Error ? err.name : 'error');
    return done(false, 502, 'upstream');
  }
}

export default {
  fetch(req: Request): Promise<Response> {
    return handle(req, process.env as Env);
  },
};
