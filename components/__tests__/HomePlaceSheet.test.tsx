import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import HomePlaceSheet from '../hub/HomePlaceSheet';

function renderSheet(name = "Carol's place") {
  const onSave = vi.fn().mockResolvedValue(null);
  const onClose = vi.fn();
  render(
    <HomePlaceSheet initial={{ name, address: '', locality: '' }} onSave={onSave} onClose={onClose} />,
  );
  return { onSave, onClose };
}

describe('HomePlaceSheet', () => {
  it('shows the fields, the privacy helper and the default name', () => {
    renderSheet();
    expect((screen.getByLabelText('Name of your place') as HTMLInputElement).value).toBe("Carol's place");
    expect(screen.getByLabelText('Street address')).toBeTruthy();
    expect(screen.getByLabelText('Town')).toBeTruthy();
    expect(screen.getByText('Only people in this group see your address.')).toBeTruthy();
  });

  it('will not save with an empty name', () => {
    const { onSave } = renderSheet('');
    const save = screen.getByLabelText('Save my place');
    expect(save.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(save);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('saves trimmed values', async () => {
    const { onSave } = renderSheet();
    fireEvent.change(screen.getByLabelText('Name of your place'), { target: { value: '  Casa Carol ' } });
    fireEvent.change(screen.getByLabelText('Street address'), { target: { value: ' 1 Main St ' } });
    fireEvent.change(screen.getByLabelText('Town'), { target: { value: ' Suwanee ' } });
    fireEvent.click(screen.getByLabelText('Save my place'));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({ name: 'Casa Carol', address: '1 Main St', locality: 'Suwanee' }),
    );
  });

  it('closes on Never mind', () => {
    const { onClose } = renderSheet();
    fireEvent.click(screen.getByLabelText('Never mind'));
    expect(onClose).toHaveBeenCalled();
  });
});
