import { describe, expect, it } from 'vitest';
import {
  buildDateMovedEmail,
  buildGuestEmail,
  buildHostEmail,
  nightLink,
  parseDueNights,
  planNightEmails,
  secretMatches,
  type DueNight,
} from '../logic';

const APP = 'https://app.mahjhero.com/';
const TOKEN = 'abcdefghijklmnopqrstuvwxyz012345';
const SECRET = 's'.repeat(32);

const NIGHT: DueNight = {
  club_id: 'c1',
  link_token: TOKEN,
  title: 'Friday Mahj',
  starts_at: '2026-12-05T00:00:00Z',
  timezone: 'America/New_York',
  converted: false,
  hosts: [{ email: 'priya@example.com', name: 'Priya' }],
  guests: [
    { email: 'gus@example.com', name: 'Gus', secret: SECRET },
    { email: 'yara@example.com', name: 'Yara', secret: 'y'.repeat(32) },
  ],
};

describe('the guest email', () => {
  it("thanks them and links to their own page, with the host's name", () => {
    const body = buildGuestEmail(NIGHT, NIGHT.guests[0], 'Priya', APP);
    expect(body.subject).toBe('Thanks for coming to Friday Mahj');
    expect(body.paragraphs[0]).toBe('Hi Gus,');
    expect(body.paragraphs.join(' ')).toContain('recap');
    expect(body.paragraphs.join(' ')).toContain('Want a regular game?');
    expect(body.paragraphs.join(' ')).toContain('Priya will know');
    expect(body.cta?.url).toBe(`https://app.mahjhero.com/e/${TOKEN}?r=${SECRET}`);
  });

  it('says "your host" with no host name', () => {
    expect(buildGuestEmail(NIGHT, NIGHT.guests[0], '', APP).paragraphs.join(' ')).toContain('your host will know');
  });
});

describe('the host email', () => {
  it('asks Keep playing? and links to the night without any secret', () => {
    const body = buildHostEmail(NIGHT, NIGHT.hosts[0], 2, APP);
    expect(body.headline).toBe('Keep playing?');
    expect(body.paragraphs[1]).toBe('Thanks for hosting Friday Mahj. 2 guests said yes.');
    expect(body.cta?.url).toBe(nightLink(APP, TOKEN));
    expect(body.cta?.url).toBe(`https://app.mahjhero.com/e/${TOKEN}`);
  });

  it('counts one guest in the singular', () => {
    expect(buildHostEmail(NIGHT, NIGHT.hosts[0], 1, APP).paragraphs[1]).toContain('1 guest said yes.');
  });
});

describe('planNightEmails', () => {
  it('thanks every yes guest and asks every host', () => {
    const out = planNightEmails(NIGHT, APP);
    expect(out.map((o) => o.to)).toEqual(['gus@example.com', 'yara@example.com', 'priya@example.com']);
    expect(out[0].from).toBe("Priya's Mahj Night");
    expect(out[2].body.headline).toBe('Keep playing?');
  });

  it('skips the host email once the night is a group', () => {
    const out = planNightEmails({ ...NIGHT, converted: true }, APP);
    expect(out.map((o) => o.to)).toEqual(['gus@example.com', 'yara@example.com']);
  });

  it('sends one email per address, and no thank-you to a host who RSVPd', () => {
    const out = planNightEmails(
      {
        ...NIGHT,
        guests: [
          ...NIGHT.guests,
          { email: 'GUS@example.com', name: 'Gus', secret: SECRET },
          { email: 'Priya@example.com', name: 'Priya', secret: 'p'.repeat(32) },
        ],
      },
      APP,
    );
    expect(out.map((o) => o.to.toLowerCase())).toEqual([
      'gus@example.com',
      'yara@example.com',
      'priya@example.com',
    ]);
    expect(out[2].body.headline).toBe('Keep playing?');
  });

  it('handles a night with no guests', () => {
    const out = planNightEmails({ ...NIGHT, guests: [] }, APP);
    expect(out).toHaveLength(1);
    expect(out[0].body.paragraphs[1]).toBe('Thanks for hosting Friday Mahj.');
  });
});

describe('parseDueNights', () => {
  it('keeps well-formed rows and drops the rest', () => {
    expect(parseDueNights([NIGHT, { club_id: 'x' }, null])).toEqual([NIGHT]);
    expect(parseDueNights(null)).toEqual([]);
  });
});

describe('secretMatches', () => {
  it('accepts the right secret and refuses a wrong or missing one', async () => {
    expect(await secretMatches('drain', 'drain')).toBe(true);
    expect(await secretMatches('drainx', 'drain')).toBe(false);
    expect(await secretMatches(null, 'drain')).toBe(false);
  });
});

describe('buildDateMovedEmail', () => {
  const facts = {
    name: 'Gus Ortiz',
    title: 'Friday Mahj',
    hostFirstName: 'Priya',
    startsAt: '2026-12-14T00:00:00Z',
    timezone: 'America/New_York',
    area: 'Park Slope',
    link: 'https://app.mahjhero.com/e/tok?r=sec',
  };

  it('says the new date, keeps the RSVP, and links the guest back', () => {
    const body = buildDateMovedEmail(facts);
    expect(body.subject).toBe('Friday Mahj has moved to Sunday, December 13 at 7:00 PM');
    expect(body.paragraphs).toEqual([
      'Hi Gus,',
      "Priya's Friday Mahj has a new date: Sunday, December 13 at 7:00 PM in Park Slope.",
      "Your RSVP still stands. If the new date doesn't work, use your link to change your answer.",
    ]);
    expect(body.cta).toEqual({ label: 'Open your invite', url: facts.link });
  });

  it('drops the area and the host name when there are none', () => {
    const body = buildDateMovedEmail({ ...facts, area: '', hostFirstName: '' });
    expect(body.paragraphs[1]).toBe('Friday Mahj has a new date: Sunday, December 13 at 7:00 PM.');
  });
});
