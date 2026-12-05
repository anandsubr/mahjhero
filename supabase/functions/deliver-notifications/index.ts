import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.111.0';
import { deliverBatch, type Report } from './batch.ts';
import { SmtpSender } from '../_shared/smtp.ts';
import type { RenderRow } from './types.ts';
import { asEmailWarmUp, type WarmUps } from './warm-up.ts';

/**
 * This file is the HTTP handler Deno Deploy runs — environment wiring plus
 * a `Deno.serve` call, unit-tested by nothing (see batch.ts's module
 * comment) but still type-checked by `tsc` like every other file under
 * supabase/functions/. `tsc` has no built-in knowledge of the `Deno`
 * global, so this stubs the two members actually called below —
 * `env.get` and `serve` — nothing more.
 *
 * Declared here, locally, rather than in a shared ambient .d.ts: a bare
 * `declare const Deno` at the top level of a *script* file (one with no
 * import/export of its own) is a genuine ambient global — visible to
 * every file in the program, not just this one, which is exactly what
 * used to happen here. That was a real bug, not a hypothetical: with the
 * old shared deno.d.ts in place, adding `export const leaked =
 * Deno.env.get('X')` to a file under lib/ passed `tsc --noEmit` clean and
 * would have crashed at runtime in Hermes or on web, where no `Deno`
 * global exists.
 *
 * Wrapping that same declaration in `export {}` plus `declare global`
 * does not fix this — `declare global` is explicitly, by design, a way to
 * add to the *global* scope from inside a module, so it leaks exactly as
 * far as the bare version did (verified directly: that combination still
 * let the lib/ file above type-check clean). What actually keeps a
 * `declare const` out of every other file's scope is not exporting it and
 * not wrapping it in `declare global` at all: an un-exported ambient
 * declaration at the top level of a module (this file already is one,
 * because of the imports above) is local to that module, the same as a
 * real `const` would be. So the fix is this being here, in the one file
 * that uses it, instead of in a shared .d.ts every other file in the
 * program also sees.
 */
declare const Deno: {
  env: {
    get(name: string): string | undefined;
  };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};

/**
 * Fifty per invocation, one invocation a minute.
 *
 * Deliberately not "drain until empty": a runaway producer would then turn
 * one invocation into an unbounded one, and Edge Functions have a wall
 * clock. A backlog drains at 3,000 an hour instead, oldest first.
 */
const BATCH_SIZE = 50;

function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`missing secret: ${name}`);
  return value;
}

/**
 * `!==` on the raw header would let the comparison bail out at the first
 * mismatching byte, which is exactly the signal an attacker needs to
 * recover `DRAIN_SECRET` one byte at a time from response-time
 * differences — the classic timing side channel that any `secret ===
 * provided` string compare opens. Practical exploitability here is low
 * (this is a cron trigger behind normal network jitter, not a
 * low-latency LAN target), but the fix costs nothing, and this header is
 * the *entire* authentication for a necessarily public endpoint (see the
 * comment on the handler below).
 *
 * Both operands are hashed with SHA-256 via `crypto.subtle` — the
 * standard Web Crypto API, not a Deno-specific extra: it's a required
 * part of the web platform surface every hosted-JS runtime implements,
 * so it needs no import and no ambient stub, unlike the `Deno` global
 * declared above. Hashing first buys two things a raw compare
 * can't: both digests come out the same fixed length regardless of how
 * long the real secret or the supplied header is, so length itself leaks
 * nothing; and the byte-comparison loop that follows always walks the
 * full 32 bytes and accumulates a running OR instead of returning on the
 * first difference, so *which* byte differed leaks nothing either.
 *
 * A missing header is folded to `''` rather than given an early `false` —
 * it still gets hashed and compared through the exact same path, so "no
 * header" costs precisely what "wrong header" costs. A faster path for a
 * missing header would hand an attacker a free way to confirm the
 * endpoint is guarded at all before spending any effort on the secret
 * itself.
 */
async function timingSafeSecretEquals(provided: string | null, expected: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [providedDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided ?? '')),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  const a = new Uint8Array(providedDigest);
  const b = new Uint8Array(expectedDigest);
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

Deno.serve(async (req: Request): Promise<Response> => {
  let secret: string;
  try {
    secret = required('DRAIN_SECRET');
  } catch (cause) {
    // A misconfigured function must not silently accept every caller.
    return new Response(String(cause), { status: 500 });
  }

  /*
   * The endpoint is public — `verify_jwt = false` in config.toml, because
   * pg_net calls it with a header and not a session. The shared secret is
   * the whole of the authentication.
   *
   * This matters more than it looks: anyone who could trigger the drain
   * could lease every pending message away five minutes at a time and burn
   * the attempt counter until real messages dead-lettered.
   */
  if (!(await timingSafeSecretEquals(req.headers.get('x-drain-secret'), secret))) {
    return new Response('forbidden', { status: 403 });
  }

  const supabase = createClient(
    required('SUPABASE_URL'),
    required('SUPABASE_SERVICE_ROLE_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const { data, error } = await supabase.rpc('claim_notification_batch', {
    p_limit: BATCH_SIZE,
  });

  if (error) {
    // Nothing was claimed, so nothing is lost — the next tick is a minute
    // away. 500 so the failure shows up in the function logs.
    console.error('claim_notification_batch failed', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const rows = (data ?? []) as RenderRow[];
  const warmUps = await loadWarmUps(supabase, rows);
  const themes = await loadClubThemes(supabase, rows);

  const sender = new SmtpSender({
    host: required('SMTP_HOST'),
    port: Number(required('SMTP_PORT')),
    // Empty is legitimate: the local Mailpit wants no credentials.
    user: Deno.env.get('SMTP_USER') ?? '',
    pass: Deno.env.get('SMTP_PASS') ?? '',
    from: required('SMTP_FROM'),
  });

  const report: Report = {
    markSent: async (ids) => {
      const { error: markError } = await supabase.rpc('mark_notifications_sent', { p_ids: ids });
      // Logged, not thrown. The messages went; failing to record that costs
      // a duplicate on the next tick, which is the at-least-once contract
      // working as designed, not an outage.
      if (markError) console.error('mark_notifications_sent failed', markError);
    },
    markFailed: async (id, message) => {
      const { error: markError } = await supabase.rpc('mark_notifications_failed', {
        p_id: id,
        p_error: message,
      });
      if (markError) console.error('mark_notifications_failed failed', markError);
    },
    // The other half of a break in batch.ts: `claim_notification_batch`
    // already burned an attempt on every row in this batch the moment it
    // claimed them, so a break that only stops calling `markFailed` is not
    // enough on its own to spare a row's budget — see
    // release_notification_claims (20260826110000) for what this actually
    // refunds, and its escape hatch for the row that keeps triggering it.
    release: async (spared, trigger) => {
      const { error: releaseError } = await supabase.rpc('release_notification_claims', {
        p_ids: spared,
        p_triggering_id: trigger.id,
        p_triggering_error: trigger.error,
      });
      if (releaseError) console.error('release_notification_claims failed', releaseError);
    },
  };

  const result = await deliverBatch(rows, sender, required('PUBLIC_APP_URL'), report, warmUps, themes);

  return new Response(JSON.stringify({ claimed: rows.length, ...result }), {
    headers: { 'Content-Type': 'application/json' },
  });
});

/**
 * The warm-up puzzle (event_warm_up, 20261201090000) for each game an
 * event_reminder row in this batch points at, once per game. A failed or
 * empty read just leaves that game out: the reminder goes without it.
 */
/**
 * Each group's theme id, for the email header band (batch 4a). One read per
 * batch; a failure only costs the band, never the email.
 */
async function loadClubThemes(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  rows: RenderRow[],
): Promise<Map<string, string | null>> {
  const themes = new Map<string, string | null>();
  const clubIds = [...new Set(rows.map((r) => r.club_id).filter((id): id is string => !!id))];
  if (clubIds.length === 0) return themes;
  try {
    const { data, error } = await supabase.from('clubs').select('id, theme_id').in('id', clubIds);
    if (error) throw error;
    for (const c of (data ?? []) as { id: string; theme_id: string | null }[]) themes.set(c.id, c.theme_id);
  } catch (cause) {
    console.error('deliver-notifications: club themes failed', cause);
  }
  return themes;
}

async function loadWarmUps(
  supabase: {
    rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
  },
  rows: RenderRow[],
): Promise<WarmUps> {
  const warmUps: WarmUps = new Map();
  const events = new Set(
    rows
      .filter((r) => r.kind === 'event_reminder' && r.event_id)
      .map((r) => r.event_id as string),
  );
  for (const eventId of events) {
    try {
      const { data, error } = await supabase.rpc('event_warm_up', { target_event: eventId });
      if (error) {
        console.error('event_warm_up failed', error);
        continue;
      }
      const warmUp = asEmailWarmUp(data);
      if (warmUp) warmUps.set(eventId, warmUp);
    } catch (cause) {
      console.error('event_warm_up failed', cause);
    }
  }
  return warmUps;
}
