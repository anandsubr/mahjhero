import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import GroupJoinScreen from '../j/[token]';
import type { GroupLinkPreview } from '../../lib/group-link';

const push = vi.fn();
const replace = vi.fn();
const TOKEN = 'tok_abcdefghijklmnopqrstuvwx';

vi.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ token: TOKEN }),
  useRouter: () => ({ push, replace }),
}));
vi.mock('expo-router/head', () => ({ default: () => null }));

const SESSION: { session: unknown; loading: boolean } = { session: null, loading: false };
vi.mock('../../lib/session', () => ({ useSession: () => SESSION }));

const fetchGroupLinkPreview = vi.fn();
const joinGroupByLink = vi.fn();
vi.mock('../../lib/group-link', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/group-link')>()),
  fetchGroupLinkPreview: (...a: unknown[]) => fetchGroupLinkPreview(...a),
  joinGroupByLink: (...a: unknown[]) => joinGroupByLink(...a),
}));

const GROUP: GroupLinkPreview = {
  name: 'Tuesday Tiles',
  host_first_name: 'Priya',
  rhythm: 'Tuesday evenings',
  area: 'Suwanee',
  member_count: 7,
  requires_approval: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  SESSION.session = null;
  fetchGroupLinkPreview.mockResolvedValue({ group: GROUP, error: null });
});

describe('the group join page', () => {
  it('shows who the group is', async () => {
    render(<GroupJoinScreen />);
    expect(await screen.findByText('Tuesday Tiles')).toBeTruthy();
    expect(screen.getByText('Hosted by Priya')).toBeTruthy();
    expect(screen.getByText('Tuesday evenings')).toBeTruthy();
    expect(screen.getByText('Suwanee')).toBeTruthy();
    expect(screen.getByText('7 members')).toBeTruthy();
    expect(fetchGroupLinkPreview).toHaveBeenCalledWith(TOKEN);
  });

  it('sends a signed-out visitor to sign in and back here', async () => {
    render(<GroupJoinScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in to join' }));
    expect(push).toHaveBeenCalledWith(`/sign-in?next=${encodeURIComponent(`/j/${TOKEN}`)}`);
    expect(screen.queryByRole('button', { name: 'Join group' })).toBeNull();
  });

  it('joins and opens the group', async () => {
    SESSION.session = { user: { id: 'me' } };
    joinGroupByLink.mockResolvedValue({ status: 'active', clubId: 'c1', already: false });
    render(<GroupJoinScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Join group' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/clubs/c1'));
    expect(joinGroupByLink).toHaveBeenCalledWith(TOKEN);
  });

  it('goes straight to the group for someone already in it', async () => {
    SESSION.session = { user: { id: 'me' } };
    joinGroupByLink.mockResolvedValue({ status: 'active', clubId: 'c1', already: true });
    render(<GroupJoinScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Join group' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/clubs/c1'));
  });

  it('says the request was sent when the host approves people', async () => {
    SESSION.session = { user: { id: 'me' } };
    fetchGroupLinkPreview.mockResolvedValue({ group: { ...GROUP, requires_approval: true }, error: null });
    joinGroupByLink.mockResolvedValue({ status: 'pending', clubId: 'c1', already: false });
    render(<GroupJoinScreen />);
    expect(
      await screen.findByText('Priya approves new members. Tap Join group to send a request.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Join group' }));
    expect(await screen.findByText('Request sent')).toBeTruthy();
    expect(screen.getByText('Priya will let you in.')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Join group' })).toBeNull();
  });

  it('explains a removed member cannot rejoin', async () => {
    SESSION.session = { user: { id: 'me' } };
    joinGroupByLink.mockResolvedValue({ status: 'error', error: 'removed_member' });
    render(<GroupJoinScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Join group' }));
    expect(await screen.findByText(/You can't join this group from this link/)).toBeTruthy();
  });

  it('shows a friendly message for a link that is off or unknown', async () => {
    fetchGroupLinkPreview.mockResolvedValue({ group: null, error: 'not_found' });
    render(<GroupJoinScreen />);
    expect(await screen.findByText("This link isn't open")).toBeTruthy();
    expect(screen.getByText(/Ask the host for a new one/)).toBeTruthy();
  });

  it('offers Try again when the preview fails to load', async () => {
    fetchGroupLinkPreview.mockResolvedValueOnce({ group: null, error: 'failed' });
    render(<GroupJoinScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Tuesday Tiles')).toBeTruthy();
  });
});
