import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Linking } from 'react-native';

const getMyCalendarFeedUrl = vi.fn();
vi.mock('../../lib/calendar-feed', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/calendar-feed')>();
  return { ...actual, getMyCalendarFeedUrl: () => getMyCalendarFeedUrl() };
});

import AddToCalendar from '../AddToCalendar';
import type { CalendarFacts } from '../../lib/mahj-nights';

const FACTS: CalendarFacts = {
  title: 'Strategy night',
  startsAt: '2026-12-03T23:00:00.000Z',
  endsAt: '2026-12-04T02:00:00.000Z',
  address: 'Sample Venue',
  details: 'Bring a card',
  url: 'https://app.example.com/clubs/c1/events/e1',
};

beforeEach(() => {
  vi.clearAllMocks();
  getMyCalendarFeedUrl.mockResolvedValue('https://proj.supabase.co/functions/v1/calendar-feed?token=abc');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AddToCalendar', () => {
  it('starts closed and reveals the three options when tapped', () => {
    render(<AddToCalendar facts={FACTS} uid="e1" />);
    const toggle = screen.getByRole('button', { name: 'Add to calendar' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Google Calendar' })).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: 'Google Calendar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Apple or Outlook (.ics)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Subscribe to all your games' })).toBeTruthy();

    fireEvent.click(toggle);
    expect(screen.queryByRole('button', { name: 'Google Calendar' })).toBeNull();
  });

  it('Google Calendar opens a calendar.google.com template for this game', () => {
    const open = vi.spyOn(Linking, 'openURL').mockResolvedValue(true);
    render(<AddToCalendar facts={FACTS} uid="e1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to calendar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Google Calendar' }));
    expect(open).toHaveBeenCalledTimes(1);
    const url = new URL(open.mock.calls[0][0]);
    expect(url.hostname).toBe('calendar.google.com');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe('Strategy night');
    expect(url.searchParams.get('location')).toBe('Sample Venue');
  });

  it('subscribes to all your games: the feed sheet on web', async () => {
    render(<AddToCalendar facts={FACTS} uid="e1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to calendar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe to all your games' }));
    expect(await screen.findByText(/calendar-feed\?token=abc/)).toBeTruthy();
    expect(getMyCalendarFeedUrl).toHaveBeenCalledTimes(1);
  });

  it('says so when the feed link cannot be fetched', async () => {
    getMyCalendarFeedUrl.mockResolvedValueOnce(null);
    render(<AddToCalendar facts={FACTS} uid="e1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to calendar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe to all your games' }));
    expect(await screen.findByText('Could not get your calendar link.')).toBeTruthy();
  });

  it('fetches the feed once for a double tap', async () => {
    let resolve: (v: string) => void = () => {};
    getMyCalendarFeedUrl.mockReturnValueOnce(new Promise<string>((r) => { resolve = r; }));
    render(<AddToCalendar facts={FACTS} uid="e1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to calendar' }));
    const sub = screen.getByRole('button', { name: 'Subscribe to all your games' });
    fireEvent.click(sub);
    fireEvent.click(sub);
    resolve('https://proj.supabase.co/functions/v1/calendar-feed?token=abc');
    expect(await screen.findByText(/calendar-feed\?token=abc/)).toBeTruthy();
    expect(getMyCalendarFeedUrl).toHaveBeenCalledTimes(1);
  });
});
