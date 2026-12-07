import { describe, expect, it } from 'vitest';
import {
  buildRsvpEmail,
  clientIp,
  eventLink,
  formatWhen,
  parseRsvpRequest,
  parseVoteDatesRequest,
  parseWantsMoreRequest,
  rsvpError,
  shapePage,
  viewerHash,
} from '../logic';

const TOKEN = 'abcdefghijklmnopqrstuvwxyz012345';

describe('parseRsvpRequest', () => {
  const ok = { token: TOKEN, name: ' Ana ', email: ' ana@example.com ', status: 'going' };

  it('accepts a complete RSVP and trims it', () => {
    expect(parseRsvpRequest({ ...ok, isBeginner: true })).toEqual({
      token: TOKEN, name: 'Ana', email: 'ana@example.com', status: 'going',
      isBeginner: true, isTeacher: false, bringsSet: false, hasCard: false, secret: null,
    });
  });

  it('refuses a missing name, unknown status, or short token', () => {
    expect(parseRsvpRequest({ ...ok, name: '  ' })).toBeNull();
    expect(parseRsvpRequest({ ...ok, status: 'yes' })).toBeNull();
    expect(parseRsvpRequest({ ...ok, token: 'short' })).toBeNull();
    expect(parseRsvpRequest(null)).toBeNull();
  });

  it('keeps a plausible secret and drops a junk one', () => {
    expect(parseRsvpRequest({ ...ok, secret: 'x'.repeat(32) })?.secret).toBe('x'.repeat(32));
    expect(parseRsvpRequest({ ...ok, secret: 'x' })?.secret).toBeNull();
  });
});

describe('parseWantsMoreRequest', () => {
  it('accepts the wants_more action, with or without a secret', () => {
    expect(parseWantsMoreRequest({ action: 'wants_more', token: TOKEN })).toEqual({ token: TOKEN, secret: null });
    expect(parseWantsMoreRequest({ action: 'wants_more', token: TOKEN, secret: 'x'.repeat(32) })).toEqual({
      token: TOKEN,
      secret: 'x'.repeat(32),
    });
  });

  it('drops a junk secret and refuses a bad token or another action', () => {
    expect(parseWantsMoreRequest({ action: 'wants_more', token: TOKEN, secret: 'x' })?.secret).toBeNull();
    expect(parseWantsMoreRequest({ action: 'wants_more', token: 'short' })).toBeNull();
    expect(parseWantsMoreRequest({ action: 'rsvp', token: TOKEN })).toBeNull();
    expect(parseWantsMoreRequest({ token: TOKEN, name: 'Ana', email: 'a@b.co', status: 'going' })).toBeNull();
    expect(parseWantsMoreRequest(null)).toBeNull();
  });
});

describe('viewerHash', () => {
  const day = new Date('2026-12-05T15:00:00Z');

  it('is a 64-character hex digest that never contains the address', async () => {
    const hash = await viewerHash('203.0.113.7', 'Safari', day, 'salt');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('203');
  });

  it('is the same for one viewer on one day, and changes with the day, the browser or the salt', async () => {
    const a = await viewerHash('203.0.113.7', 'Safari', day, 'salt');
    expect(await viewerHash('203.0.113.7', 'Safari', new Date('2026-12-05T23:59:00Z'), 'salt')).toBe(a);
    expect(await viewerHash('203.0.113.7', 'Safari', new Date('2026-12-06T00:01:00Z'), 'salt')).not.toBe(a);
    expect(await viewerHash('203.0.113.7', 'Chrome', day, 'salt')).not.toBe(a);
    expect(await viewerHash('203.0.113.7', 'Safari', day, 'other')).not.toBe(a);
  });
});

describe('clientIp', () => {
  it('takes the first forwarded address', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '1.2.3.4, 10.0.0.1' }))).toBe('1.2.3.4');
  });
  it('falls back to unknown', () => {
    expect(clientIp(new Headers())).toBe('unknown');
  });
});

describe('rsvpError', () => {
  it('maps the SQL raises', () => {
    expect(rsvpError('full')).toEqual({ status: 409, error: 'full' });
    expect(rsvpError('rate_limited')).toEqual({ status: 429, error: 'rate_limited' });
    expect(rsvpError('not_found')).toEqual({ status: 404, error: 'not_found' });
    expect(rsvpError('poll_closed')).toEqual({ status: 409, error: 'poll_closed' });
    expect(rsvpError('no such option')).toEqual({ status: 400, error: 'invalid_request' });
    expect(rsvpError('boom').status).toBe(500);
  });
});

describe('parseVoteDatesRequest', () => {
  const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
  const ok = { action: 'vote_dates', token: TOKEN, currentWorks: true, optionIds: ids, name: 'Ana' };

  it('accepts a complete vote, with or without a secret', () => {
    expect(parseVoteDatesRequest(ok)).toEqual({
      token: TOKEN, currentWorks: true, optionIds: ids, name: 'Ana', secret: null,
    });
    expect(parseVoteDatesRequest({ ...ok, secret: 'x'.repeat(32) })?.secret).toBe('x'.repeat(32));
    expect(parseVoteDatesRequest({ ...ok, secret: 'x' })?.secret).toBeNull();
  });

  it('lets the name be empty (the database decides) and trims it', () => {
    expect(parseVoteDatesRequest({ ...ok, name: '' })?.name).toBe('');
    expect(parseVoteDatesRequest({ ...ok, name: ' Ana ' })?.name).toBe('Ana');
    expect(parseVoteDatesRequest({ ...ok, optionIds: [] })?.optionIds).toEqual([]);
  });

  it('refuses a short token, too many or malformed options, a non-boolean, a long name', () => {
    expect(parseVoteDatesRequest({ ...ok, token: 'short' })).toBeNull();
    expect(parseVoteDatesRequest({ ...ok, optionIds: [...ids, ids[0], ids[1]] })).toBeNull();
    expect(parseVoteDatesRequest({ ...ok, optionIds: ['nope'] })).toBeNull();
    expect(parseVoteDatesRequest({ ...ok, optionIds: 'x' })).toBeNull();
    expect(parseVoteDatesRequest({ ...ok, currentWorks: 'yes' })).toBeNull();
    expect(parseVoteDatesRequest({ ...ok, name: 'x'.repeat(81) })).toBeNull();
    expect(parseVoteDatesRequest({ ...ok, name: 7 })).toBeNull();
    expect(parseVoteDatesRequest({ ...ok, action: 'rsvp' })).toBeNull();
    expect(parseVoteDatesRequest(null)).toBeNull();
  });
});

describe('the RSVP email', () => {
  const facts = {
    name: 'Ana Lopez', status: 'going' as const, title: 'Friday Mahj', hostFirstName: 'Priya',
    startsAt: '2026-12-05T01:00:00Z', timezone: 'America/New_York', area: 'Suwanee',
    link: eventLink('https://app.mahjhero.com/', TOKEN, 's'.repeat(32)),
  };

  it('formats the time in the night\'s timezone', () => {
    expect(formatWhen(facts.startsAt, facts.timezone)).toBe('Friday, December 4 at 8:00 PM');
  });

  it('confirms a yes with the guest\'s own link', () => {
    const body = buildRsvpEmail({ ...facts, kind: 'confirm' });
    expect(body.subject).toBe("You're going: Friday Mahj");
    expect(body.paragraphs[0]).toBe('Hi Ana,');
    expect(body.cta?.url).toBe(`https://app.mahjhero.com/e/${TOKEN}?r=${'s'.repeat(32)}`);
  });

  it('says nothing changed when it is a resend', () => {
    const body = buildRsvpEmail({ ...facts, kind: 'resend' });
    expect(body.paragraphs[1]).toContain("Your answer hasn't changed");
  });

  it('never puts the address in the email', () => {
    const body = buildRsvpEmail({ ...facts, kind: 'confirm' });
    expect(JSON.stringify(body)).not.toMatch(/Oak Lane/);
  });
});

describe('shapePage', () => {
  const raw = {
    tier: 'public',
    title: 'Friday Mahj',
    my_rsvp: { status: 'going' },
    _my_rsvp_id: 'r2',
    _seating: {
      capacities: [4, 4],
      guests: [
        { id: 'r1', level: 'played', pinned: null },
        { id: 'r2', level: 'new', pinned: 2 },
      ],
    },
  };

  it('adds the table line and strips the private inputs', () => {
    const page = shapePage(raw);
    expect(page.table_counts).toEqual([2, 1]);
    expect(page.table_capacities).toEqual([4, 4]);
    expect(Object.keys(page).some((k) => k.startsWith('_'))).toBe(false);
    expect(JSON.stringify(page)).not.toContain('r1');
  });

  it("tells a guest who said yes their table", () => {
    expect(shapePage(raw).my_table).toBe(2);
    expect(shapePage({ ...raw, my_rsvp: { status: 'maybe' } }).my_table).toBeUndefined();
  });

  it('gives the host each guest\'s table', () => {
    const page = shapePage({ ...raw, tier: 'host', rsvps: [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }] });
    expect(page.rsvps).toEqual([
      { id: 'r1', table: 1, table_pinned: false },
      { id: 'r2', table: 2, table_pinned: true },
      { id: 'r3', table: null, table_pinned: false },
    ]);
  });
});
