import type { Body } from '../_shared/email-types.ts';
import { eventLink, formatWhen } from '../mahj-night/logic.ts';

/**
 * The pure half of the night-followup function (pivot batch 3): who gets
 * which morning-after email. index.ts does the I/O.
 */

export type Person = { email: string; name: string };
export type Guest = Person & { secret: string };

/** One row of due_night_followups() (20261130100000). */
export type DueNight = {
  club_id: string;
  link_token: string;
  title: string;
  starts_at: string;
  timezone: string;
  converted: boolean;
  hosts: Person[];
  guests: Guest[];
};

export type Outgoing = { to: string; from: string; body: Body };

export function nightLink(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/+$/, '')}/e/${encodeURIComponent(token)}`;
}

/** "Thanks for coming": each yes guest, with their own link back. */
export function buildGuestEmail(
  night: Pick<DueNight, 'title' | 'link_token'>,
  guest: Guest,
  hostFirstName: string,
  appUrl: string,
): Body {
  const host = hostFirstName || 'your host';
  const hosted = hostFirstName ? `${hostFirstName}'s ` : '';
  const first = guest.name.trim().split(' ')[0] || 'there';
  return {
    subject: `Thanks for coming to ${night.title}`,
    headline: `Thanks for coming to ${night.title}`,
    paragraphs: [
      `Hi ${first},`,
      `Thanks for playing at ${hosted}${night.title}. Your recap of the night is on your invite page.`,
      `Want a regular game? Tap "I'd play again" on the page and ${host} will know.`,
    ],
    cta: { label: 'See the recap', url: eventLink(appUrl, night.link_token, guest.secret) },
    footerNote: `You're getting this because you said yes to ${night.title}.`,
  };
}

/** "Keep playing?": each host, while the night is still a night. */
export function buildHostEmail(
  night: Pick<DueNight, 'title' | 'link_token'>,
  host: Person,
  wentCount: number,
  appUrl: string,
): Body {
  const first = host.name.trim().split(' ')[0] || 'there';
  const came =
    wentCount === 1 ? '1 guest said yes.' : wentCount > 1 ? `${wentCount} guests said yes.` : '';
  return {
    subject: `Keep playing? ${night.title}`,
    headline: 'Keep playing?',
    paragraphs: [
      `Hi ${first},`,
      `Thanks for hosting ${night.title}.${came ? ` ${came}` : ''}`,
      'If it was fun, turn the night into a group. Everyone who said yes comes along, and you can plan the next game together.',
    ],
    cta: { label: 'Keep playing', url: nightLink(appUrl, night.link_token) },
    footerNote: `You're getting this because you hosted ${night.title}.`,
  };
}

/**
 * Every email for one night: a thank-you to each yes guest (not to a host
 * who also RSVP'd), and Keep playing? to each host unless the night is
 * already a group. One email per address.
 */
export function planNightEmails(night: DueNight, appUrl: string): Outgoing[] {
  const hostName = night.hosts[0]?.name ?? '';
  const from = hostName ? `${hostName}'s Mahj Night` : 'a Mahj Night';
  const hostEmails = new Set(night.hosts.map((h) => h.email.toLowerCase()));
  const seen = new Set<string>();
  const out: Outgoing[] = [];

  for (const guest of night.guests) {
    const key = guest.email.toLowerCase();
    if (!guest.email || !guest.secret || hostEmails.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({ to: guest.email, from, body: buildGuestEmail(night, guest, hostName, appUrl) });
  }

  if (!night.converted) {
    for (const host of night.hosts) {
      const key = host.email?.toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({ to: host.email, from: 'MahjHero', body: buildHostEmail(night, host, night.guests.length, appUrl) });
    }
  }
  return out;
}

/** One row of due_date_move_emails() (20261206100000). */
export type DueDateMove = {
  id: number;
  name: string;
  email: string;
  secret: string;
  token: string;
  title: string;
  host_first_name: string;
  starts_at: string;
  timezone: string;
  area: string;
};

/** "<Title> has moved": a guest's yes/maybe still stands on the new date. */
export function buildDateMovedEmail(f: {
  name: string;
  title: string;
  hostFirstName: string;
  startsAt: string;
  timezone: string;
  area: string;
  link: string;
}): Body {
  const when = formatWhen(f.startsAt, f.timezone);
  const where = f.area ? ` in ${f.area}` : '';
  const host = f.hostFirstName ? `${f.hostFirstName}'s ` : '';
  const first = f.name.trim().split(' ')[0] || 'there';
  return {
    subject: `${f.title} has moved to ${when}`,
    headline: `${f.title} has moved`,
    paragraphs: [
      `Hi ${first},`,
      `${host}${f.title} has a new date: ${when}${where}.`,
      "Your RSVP still stands. If the new date doesn't work, use your link to change your answer.",
    ],
    cta: { label: 'Open your invite', url: f.link },
    footerNote: 'Keep this email: the link is how you get back to your invite.',
  };
}

/** due_date_move_emails() as it comes back: a jsonb array, or nothing. */
export function parseDueDateMoves(data: unknown): DueDateMove[] {
  if (!Array.isArray(data)) return [];
  return data.filter(
    (m): m is DueDateMove =>
      !!m && typeof m === 'object' &&
      (typeof (m as DueDateMove).id === 'number' || typeof (m as DueDateMove).id === 'string') &&
      typeof (m as DueDateMove).email === 'string' &&
      typeof (m as DueDateMove).secret === 'string' &&
      typeof (m as DueDateMove).token === 'string' &&
      typeof (m as DueDateMove).starts_at === 'string',
  );
}

/** due_night_followups() as it comes back: a jsonb array, or nothing. */
export function parseDueNights(data: unknown): DueNight[] {
  if (!Array.isArray(data)) return [];
  return data.filter(
    (n): n is DueNight =>
      !!n && typeof n === 'object' &&
      typeof (n as DueNight).club_id === 'string' &&
      typeof (n as DueNight).link_token === 'string' &&
      Array.isArray((n as DueNight).hosts) &&
      Array.isArray((n as DueNight).guests),
  );
}

/**
 * The x-drain-secret check, the same as deliver-notifications: both sides
 * hashed to a fixed length and compared without an early exit, so neither
 * the length nor the first wrong byte leaks through timing. A missing
 * header goes through the same path as a wrong one.
 */
export async function secretMatches(provided: string | null, expected: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(provided ?? '')),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
