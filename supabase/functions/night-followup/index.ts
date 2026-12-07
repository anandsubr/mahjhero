import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.111.0';

// Untyped (no generated Database type here), as in the other functions.
// deno-lint-ignore no-explicit-any
type Admin = any;
import { SmtpSender } from '../_shared/smtp.ts';
import { renderShell } from '../_shared/email-shell.ts';
import { assertCleanAddress, renderText, sanitizeSubject } from '../_shared/email-text.ts';
import { eventLink } from '../mahj-night/logic.ts';
import {
  buildDateMovedEmail,
  parseDueDateMoves,
  parseDueNights,
  planNightEmails,
  secretMatches,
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
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * The morning-after email (pivot batch 3), run every 15 minutes by pg_cron
 * (20261130110000_night_followup_cron.sql). `verify_jwt = false`: pg_net
 * calls it with the x-drain-secret header, the whole of the
 * authentication, as for deliver-notifications.
 *
 * For each night whose 8am-the-morning-after has come (due_night_followups):
 * every yes guest gets "Thanks for coming" with their own link, every host
 * gets "Keep playing?" unless the night is already a group, then the night
 * is marked sent. Marked even if one address fails: a second round of
 * thank-yous to everyone else is worse than one missed email (failures are
 * logged).
 *
 * Then the date-move emails (see dateMoves below). The two loops are
 * independent: one failing does not stop the other.
 */
Deno.serve(async (request: Request): Promise<Response> => {
  let secret: string;
  try {
    secret = required('DRAIN_SECRET');
  } catch (cause) {
    // A misconfigured function must not silently accept every caller.
    return new Response(String(cause), { status: 500 });
  }
  if (!(await secretMatches(request.headers.get('x-drain-secret'), secret))) {
    return new Response('forbidden', { status: 403 });
  }

  const admin: Admin = createClient(required('SUPABASE_URL'), required('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const appUrl = required('PUBLIC_APP_URL');
  const settingsUrl = `${appUrl}/sign-in`;
  const sender = new SmtpSender({
    host: required('SMTP_HOST'),
    port: Number(required('SMTP_PORT')),
    // Empty is legitimate: the local Mailpit wants no credentials.
    user: Deno.env.get('SMTP_USER') ?? '',
    pass: Deno.env.get('SMTP_PASS') ?? '',
    from: required('SMTP_FROM'),
  });

  // Each loop is wrapped so one's failure cannot stop the other.
  let summary: Record<string, number> = { nights: 0, sent: 0, failed: 0 };
  let followupError: string | null = null;
  let moves = { moves: 0, moves_sent: 0, moves_failed: 0 };
  try {
    try {
      summary = await morningAfter(admin, sender, appUrl, settingsUrl);
    } catch (cause) {
      console.error('night-followup: morning-after loop failed', cause);
      followupError = cause instanceof Error ? cause.message : String(cause);
    }
    try {
      moves = await dateMoves(admin, sender, appUrl, settingsUrl);
    } catch (cause) {
      console.error('night-followup: date-move loop failed', cause);
    }
  } finally {
    await sender.close?.();
  }

  if (followupError) return json({ error: followupError, ...moves }, 500);
  return json({ ...summary, ...moves }, 200);
});

type Sender = InstanceType<typeof SmtpSender>;

async function morningAfter(
  admin: Admin,
  sender: Sender,
  appUrl: string,
  settingsUrl: string,
): Promise<{ nights: number; sent: number; failed: number }> {
  const { data, error } = await admin.rpc('due_night_followups');
  if (error) throw new Error(`due_night_followups failed: ${error.message}`);
  const nights = parseDueNights(data);

  let sent = 0;
  let failed = 0;
  for (const night of nights) {
    for (const email of planNightEmails(night, appUrl)) {
      try {
        await sender.send({
          to: assertCleanAddress(email.to),
          subject: sanitizeSubject(email.body.subject),
          html: renderShell(email.body, email.from, settingsUrl),
          text: renderText(email.body, email.from, settingsUrl),
        });
        sent++;
      } catch (cause) {
        failed++;
        console.error('night-followup: send failed', night.club_id, cause);
      }
    }
    const { error: markError } = await admin.rpc('mark_night_followup_sent', {
      target_club: night.club_id,
    });
    if (markError) console.error('night-followup: mark_night_followup_sent failed', markError);
  }
  return { nights: nights.length, sent, failed };
}

/**
 * "<Title> has moved" to each guest whose date the host moved
 * (due_date_move_emails, 20261206100000). Sent without claim_rsvp_email_slot:
 * each move row is its own allowance. Marked after every attempt, sent or
 * failed: a failure is logged, never retried into a second email.
 */
async function dateMoves(
  admin: Admin,
  sender: Sender,
  appUrl: string,
  settingsUrl: string,
): Promise<{ moves: number; moves_sent: number; moves_failed: number }> {
  const { data, error } = await admin.rpc('due_date_move_emails');
  if (error) throw new Error(`due_date_move_emails failed: ${error.message}`);
  const due = parseDueDateMoves(data);

  let sent = 0;
  let failed = 0;
  for (const move of due) {
    try {
      const body = buildDateMovedEmail({
        name: move.name,
        title: move.title,
        hostFirstName: move.host_first_name,
        startsAt: move.starts_at,
        timezone: move.timezone,
        area: move.area,
        link: eventLink(appUrl, move.token, move.secret),
      });
      const from = move.host_first_name ? `${move.host_first_name}'s Mahj Night` : 'a Mahj Night';
      await sender.send({
        to: assertCleanAddress(move.email),
        subject: sanitizeSubject(body.subject),
        html: renderShell(body, from, settingsUrl),
        text: renderText(body, from, settingsUrl),
      });
      sent++;
    } catch (cause) {
      failed++;
      console.error('night-followup: date-move send failed', move.id, cause);
    }
    const { error: markError } = await admin.rpc('mark_date_move_email_sent', {
      email_id: move.id,
    });
    if (markError) console.error('night-followup: mark_date_move_email_sent failed', markError);
  }
  return { moves: due.length, moves_sent: sent, moves_failed: failed };
}
