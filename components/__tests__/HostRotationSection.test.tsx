import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchHostRotation = vi.fn();
const moveInHostRotation = vi.fn();
const removeFromHostRotation = vi.fn();
vi.mock('../../lib/host-rotation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/host-rotation')>();
  return {
    ...actual,
    fetchHostRotation: (...a: unknown[]) => fetchHostRotation(...a),
    moveInHostRotation: (...a: unknown[]) => moveInHostRotation(...a),
    removeFromHostRotation: (...a: unknown[]) => removeFromHostRotation(...a),
    joinHostRotation: vi.fn().mockResolvedValue({ error: null }),
    updateMyHomePlace: vi.fn().mockResolvedValue({ error: null }),
    leaveHostRotation: vi.fn().mockResolvedValue({ error: null }),
  };
});
vi.mock('../../lib/profile', () => ({
  fetchProfile: vi.fn().mockResolvedValue({ display_name: 'Erin Lee' }),
}));

import HostRotationSection from '../hub/HostRotationSection';

const entry = (id: string, name: string, position: number, locality: string | null) => ({
  profileId: id,
  name,
  position,
  venueId: `v${position}`,
  placeName: `${name}'s place`,
  locality,
  addressLine: null,
});
const ENTRIES = [entry('p1', 'Carol', 1, 'Suwanee'), entry('p2', 'Dan', 2, null)];

beforeEach(() => {
  vi.clearAllMocks();
  fetchHostRotation.mockResolvedValue(ENTRIES);
  moveInHostRotation.mockResolvedValue({ error: null });
  removeFromHostRotation.mockResolvedValue({ error: null });
});

describe('HostRotationSection', () => {
  it('lists the rotation in order under its heading', async () => {
    render(<HostRotationSection clubId="c1" isOrganizer={false} myId="p9" />);
    expect(await screen.findByText('1. Carol · Suwanee')).toBeTruthy();
    expect(screen.getByText('2. Dan')).toBeTruthy();
    expect(screen.getByText('Host rotation')).toBeTruthy();
  });

  it('offers a member who is not in it "Add me to the rotation", with a default place name', async () => {
    render(<HostRotationSection clubId="c1" isOrganizer={false} myId="p9" />);
    fireEvent.click(await screen.findByLabelText('Add me to the rotation'));
    const field = (await screen.findByLabelText('Name of your place')) as HTMLInputElement;
    expect(field.value).toBe("Erin's place");
  });

  it('gives me Edit and Leave on my own row', async () => {
    render(<HostRotationSection clubId="c1" isOrganizer={false} myId="p1" />);
    expect(await screen.findByLabelText('Edit my place')).toBeTruthy();
    expect(screen.getByLabelText('Leave the rotation')).toBeTruthy();
    expect(screen.queryByLabelText('Add me to the rotation')).toBeNull();
  });

  it('lets an organizer move and remove', async () => {
    render(<HostRotationSection clubId="c1" isOrganizer myId="p9" />);
    fireEvent.click(await screen.findByLabelText('Move Dan up'));
    await waitFor(() => expect(moveInHostRotation).toHaveBeenCalledWith('c1', 'p2', 1));
    fireEvent.click(screen.getByLabelText('Remove Dan from the rotation'));
    await waitFor(() => expect(removeFromHostRotation).toHaveBeenCalledWith('c1', 'p2'));
  });

  it('shows a non-organizer no Move or Remove', async () => {
    render(<HostRotationSection clubId="c1" isOrganizer={false} myId="p9" />);
    await screen.findByText('1. Carol · Suwanee');
    expect(screen.queryByLabelText('Move Dan up')).toBeNull();
    expect(screen.queryByLabelText('Remove Dan from the rotation')).toBeNull();
  });
});
