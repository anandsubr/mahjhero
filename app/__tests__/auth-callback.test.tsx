import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect" data-href={href} />,
}));
let sessionResult: { session: unknown; loading: boolean } = { session: { user: { id: 'u' } }, loading: false };
vi.mock('../../lib/session', () => ({ useSession: () => sessionResult }));

import AuthCallback from '../auth/callback';

beforeEach(() => {
  sessionStorage.clear();
  sessionResult = { session: { user: { id: 'u' } }, loading: false };
});

describe('auth callback', () => {
  it('goes home when nothing was parked', () => {
    render(<AuthCallback />);
    expect(screen.getByTestId('redirect').getAttribute('data-href')).toBe('/');
  });

  it('honours a valid parked destination and clears it', () => {
    sessionStorage.setItem('mahjhero.next', '/nights/new?src=home_hero');
    render(<AuthCallback />);
    expect(screen.getByTestId('redirect').getAttribute('data-href')).toBe('/nights/new?src=home_hero');
    expect(sessionStorage.getItem('mahjhero.next')).toBeNull();
  });

  it('ignores an invalid parked destination and still clears it', () => {
    sessionStorage.setItem('mahjhero.next', 'https://evil.example');
    render(<AuthCallback />);
    expect(screen.getByTestId('redirect').getAttribute('data-href')).toBe('/');
    expect(sessionStorage.getItem('mahjhero.next')).toBeNull();
  });
});
