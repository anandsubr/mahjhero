import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(), setItem: vi.fn() },
}));
const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import { GENERIC_ERROR } from './constants';
import {
  chooseEventDate,
  datePollErrorMessage,
  fetchDatePoll,
  loadVoteSecret,
  saveVoteSecret,
  offerEventDates,
  optionDateLabel,
  optionLabel,
  voteEventDates,
} from './date-poll';

beforeEach(() => {
  rpc.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('fetchDatePoll', () => {
  it('calls event_date_poll and returns the poll', async () => {
    const poll = { options: [{ id: null, starts_at: '2026-12-12T00:00:00Z', count: 2, mine: true }] };
    rpc.mockResolvedValue({ data: poll, error: null });
    expect(await fetchDatePoll('e1')).toEqual(poll);
    expect(rpc).toHaveBeenCalledWith('event_date_poll', { target_event: 'e1' });
  });

  it('returns null when there is no open poll', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await fetchDatePoll('e1')).toBeNull();
  });

  it("returns 'error' when the read fails", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    expect(await fetchDatePoll('e1')).toBe('error');
    rpc.mockRejectedValue(new Error('offline'));
    expect(await fetchDatePoll('e1')).toBe('error');
  });
});

describe('offerEventDates', () => {
  it('sends the options as jsonb', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const options = [{ date: '2026-12-13', time: '19:00' }];
    expect(await offerEventDates('e1', options)).toEqual({ error: null });
    expect(rpc).toHaveBeenCalledWith('offer_event_dates', { target_event: 'e1', options });
  });

  it('maps poll_open and invalid_options', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'poll_open' } });
    expect(await offerEventDates('e1', [])).toEqual({ error: "There's already a date poll on this game." });
    rpc.mockResolvedValue({ data: null, error: { message: 'invalid_options' } });
    expect((await offerEventDates('e1', [])).error).toMatch(/in the future/);
  });
});

describe('voteEventDates', () => {
  it('sends current_works and option_ids', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await voteEventDates('e1', true, ['o1', 'o2'])).toEqual({ error: null });
    expect(rpc).toHaveBeenCalledWith('vote_event_dates', {
      target_event: 'e1',
      current_works: true,
      option_ids: ['o1', 'o2'],
    });
  });

  it('maps poll_closed', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'poll_closed' } });
    expect(await voteEventDates('e1', true, [])).toEqual({ error: 'This poll has closed.' });
  });
});

describe('chooseEventDate', () => {
  it('sends the option, or null to keep', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await chooseEventDate('e1', 'o1');
    expect(rpc).toHaveBeenLastCalledWith('choose_event_date', { target_event: 'e1', target_option: 'o1' });
    await chooseEventDate('e1', null);
    expect(rpc).toHaveBeenLastCalledWith('choose_event_date', { target_event: 'e1', target_option: null });
  });

  it('maps too_many_moves', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'too_many_moves' } });
    expect(await chooseEventDate('e1', 'o1')).toEqual({
      error: "You've moved this game 3 times today. Try again tomorrow.",
    });
  });

  it('never rejects', async () => {
    rpc.mockRejectedValue(new Error('offline'));
    expect(await chooseEventDate('e1', null)).toEqual({ error: GENERIC_ERROR });
  });
});

describe('datePollErrorMessage', () => {
  it.each([
    ['poll_open', "There's already a date poll on this game."],
    ['invalid_options', 'Pick dates in the future that differ from each other and from the current date.'],
    ['poll_closed', 'This poll has closed.'],
    ['no such option', "The dates changed. Here's the latest poll."],
    ['too_many_moves', "You've moved this game 3 times today. Try again tomorrow."],
    ['something else', GENERIC_ERROR],
  ])('%s', (code, message) => {
    expect(datePollErrorMessage(code)).toBe(message);
  });
});

describe('optionLabel', () => {
  it('reads in the group timezone', () => {
    // 2026-12-14T00:00Z is Sunday 7pm in New York, Monday 9:30am in Kolkata.
    expect(optionLabel('2026-12-14T00:00:00Z', 'America/New_York')).toBe('Sun, Dec 13 · 7:00 pm');
    expect(optionLabel('2026-12-14T00:00:00Z', 'Asia/Kolkata')).toBe('Mon, Dec 14 · 5:30 am');
  });

  it('has a date-only form', () => {
    expect(optionDateLabel('2026-12-14T00:00:00Z', 'America/New_York')).toBe('Sun, Dec 13');
  });
});

describe('the vote secret', () => {
  it('is stored under its own key, apart from the RSVP secret', async () => {
    await saveVoteSecret('tok', 'v'.repeat(32));
    expect(globalThis.localStorage.getItem('mahj-night-vote:tok')).toBe('v'.repeat(32));
    expect(globalThis.localStorage.getItem('mahj-night-rsvp:tok')).toBeNull();
    expect(await loadVoteSecret('tok')).toBe('v'.repeat(32));
    expect(await loadVoteSecret('other')).toBeNull();
  });
});
