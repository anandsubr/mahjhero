import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import NewMahjNightScreen from '../nights/new';
import { rememberSrc } from '../../lib/marketing-source';

const push = vi.fn();
const replace = vi.fn();

const PARAMS: { src?: string | string[] } = {};
const track = vi.fn();
vi.mock('@vercel/analytics', () => ({ track: (...a: unknown[]) => track(...a) }));

vi.mock('expo-router', () => ({
  useLocalSearchParams: () => PARAMS,
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect" data-href={href} />,
  useRouter: () => ({ push, replace }),
}));

const SESSION: { session: { user: { id: string } } | null; loading: boolean } = {
  session: { user: { id: 'me' } },
  loading: false,
};
vi.mock('../../lib/session', () => ({ useSession: () => SESSION }));

const createMahjNight = vi.fn();
vi.mock('../../lib/mahj-nights', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/mahj-nights')>()),
  createMahjNight: (...a: unknown[]) => createMahjNight(...a),
}));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  delete PARAMS.src;
  SESSION.session = { user: { id: 'me' } };
  createMahjNight.mockResolvedValue({
    data: { clubId: 'c1', eventId: 'e1', linkToken: 'tok_abcdefghijklmnopqrstuvwx' },
    error: null,
  });
});

describe('Host a Mahj Night', () => {
  it('needs an address before it can be created', () => {
    render(<NewMahjNightScreen />);
    expect(screen.getByText('Host a Mahj Night')).toBeTruthy();
    const create = screen.getByRole('button', { name: 'Create the night' });
    expect(create.getAttribute('aria-disabled')).toBe('true');
  });

  it('creates the night and goes straight to its event page', async () => {
    render(<NewMahjNightScreen />);
    fireEvent.change(screen.getByLabelText('Name the night'), { target: { value: "Ellie's night" } });
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '12 Oak Lane' } });
    fireEvent.change(screen.getByLabelText('Area to show on the invite'), { target: { value: 'Suwanee' } });
    fireEvent.click(screen.getByRole('button', { name: '3 tables' }));
    fireEvent.click(screen.getByRole('button', { name: 'Jade Garden theme' }));
    fireEvent.click(screen.getByRole('button', { name: '2 sets' }));
    fireEvent.click(screen.getByRole('button', { name: "Host's choice" }));
    fireEvent.change(screen.getByLabelText('What are you playing for?'), { target: { value: 'A dollar a game' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create the night' }));
    await waitFor(() => expect(createMahjNight).toHaveBeenCalled());
    expect(createMahjNight.mock.calls[0][0]).toMatchObject({
      name: "Ellie's night",
      address: '12 Oak Lane',
      area: 'Suwanee',
      tables: 3,
      themeId: 'jade',
      beginnersWelcome: true,
      startTime: '19:00',
      durationMinutes: 180,
      sets: 2,
      money: 'host_choice',
      moneyNote: 'A dollar a game',
    });
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/e/tok_abcdefghijklmnopqrstuvwx?created=1'));
  });

  it('offers Dottie & the Sparrows first, preselected, and Jade Garden; not Peony', () => {
    render(<NewMahjNightScreen />);
    const dottie = screen.getByRole('button', { name: 'Dottie & the Sparrows theme' });
    expect(dottie.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('button', { name: 'Jade Garden theme' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Peony theme' })).toBeNull();
  });

  it('says how many more sets the tables need', () => {
    render(<NewMahjNightScreen />);
    fireEvent.click(screen.getByRole('button', { name: '3 tables' }));
    expect(screen.getByText(/2 more sets needed for 3 tables/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '3 sets' }));
    expect(screen.getByText(/Enough for every table/)).toBeTruthy();
  });

  it('shows the error when creating fails', async () => {
    createMahjNight.mockResolvedValueOnce({ data: null, error: 'That start time has already passed.' });
    render(<NewMahjNightScreen />);
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '12 Oak Lane' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create the night' }));
    expect(await screen.findByText('That start time has already passed.')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor to sign in', () => {
    SESSION.session = null;
    render(<NewMahjNightScreen />);
    expect(screen.getByTestId('redirect').getAttribute('data-href')).toBe(
      '/sign-in?next=%2Fnights%2Fnew',
    );
    expect(track).not.toHaveBeenCalled();
  });

  it('nights new redirects to sign-in with next', () => {
    SESSION.session = null;
    PARAMS.src = 'home_hero';
    render(<NewMahjNightScreen />);
    expect(screen.getByTestId('redirect').getAttribute('data-href')).toBe(
      '/sign-in?next=%2Fnights%2Fnew%3Fsrc%3Dhome_hero',
    );
  });

  it('keeps next=/nights/new when the source is junk', () => {
    SESSION.session = null;
    PARAMS.src = '<script>';
    render(<NewMahjNightScreen />);
    expect(screen.getByTestId('redirect').getAttribute('data-href')).toBe(
      '/sign-in?next=%2Fnights%2Fnew',
    );
  });

  it('re-resolves the source at submit time', async () => {
    render(<NewMahjNightScreen />);
    rememberSrc('late_tag');
    expect((await submit()).source).toBe('late_tag');
  });

  async function submit() {
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '12 Oak Lane' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create the night' }));
    await waitFor(() => expect(createMahjNight).toHaveBeenCalled());
    return createMahjNight.mock.calls[0][0];
  }

  it('create passes source from the query', async () => {
    PARAMS.src = 'home_hero';
    render(<NewMahjNightScreen />);
    expect((await submit()).source).toBe('home_hero');
  });

  it('create passes the remembered source when the query has none', async () => {
    rememberSrc('holiday_guide_top');
    render(<NewMahjNightScreen />);
    expect((await submit()).source).toBe('holiday_guide_top');
  });

  it('create passes null with no source at all, and drops junk', async () => {
    PARAMS.src = '<script>';
    render(<NewMahjNightScreen />);
    expect((await submit()).source).toBeNull();
  });

  it('create_started fires once with src', () => {
    PARAMS.src = 'home_hero';
    const { rerender } = render(<NewMahjNightScreen />);
    rerender(<NewMahjNightScreen />);
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith('create_started', { src: 'home_hero' });
  });

  it('create_started reports direct when there is no source', () => {
    render(<NewMahjNightScreen />);
    expect(track).toHaveBeenCalledWith('create_started', { src: 'direct' });
  });
});
