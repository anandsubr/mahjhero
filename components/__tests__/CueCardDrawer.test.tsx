import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CueCardDrawer, { CueCardsRow } from '../CueCardDrawer';
import { CUE_CARDS } from '../../lib/cue-cards';

const cards = [
  { id: 'one', title: 'First card', bullets: ['Alpha point', 'Beta point'] },
  { id: 'two', title: 'Second card', bullets: ['Gamma point'] },
  { id: 'three', title: 'Third card', bullets: ['Delta point'] },
];

function isDisabled(el: HTMLElement) {
  return el.getAttribute('aria-disabled') === 'true';
}

describe('CueCardDrawer', () => {
  it('renders nothing when not visible', () => {
    render(<CueCardDrawer visible={false} onClose={() => {}} cards={cards} />);
    expect(screen.queryByTestId('cue-cards-sheet')).toBeNull();
  });

  it('opens on the first card with its bullets, under a heading', () => {
    render(<CueCardDrawer visible onClose={() => {}} cards={cards} />);
    expect(screen.getByRole('heading', { name: 'Cue cards' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'First card' })).toBeTruthy();
    expect(screen.getByText('Alpha point')).toBeTruthy();
    expect(screen.getByText('Beta point')).toBeTruthy();
    expect(screen.queryByText('Gamma point')).toBeNull();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['First card', 'Second card', 'Third card']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[1].getAttribute('aria-selected')).toBe('false');
  });

  it('switches card from a tab', () => {
    render(<CueCardDrawer visible onClose={() => {}} cards={cards} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Third card' }));
    expect(screen.getByText('Delta point')).toBeTruthy();
    expect(screen.queryByText('Alpha point')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Third card' }).getAttribute('aria-selected')).toBe('true');
  });

  it('steps through with Previous and Next, disabled at the ends', () => {
    render(<CueCardDrawer visible onClose={() => {}} cards={cards} />);
    const prev = screen.getByRole('button', { name: 'Previous card' });
    const next = screen.getByRole('button', { name: 'Next card' });
    expect(isDisabled(prev)).toBe(true);
    expect(isDisabled(next)).toBe(false);
    fireEvent.click(next);
    expect(screen.getByText('Gamma point')).toBeTruthy();
    fireEvent.click(next);
    expect(screen.getByText('Delta point')).toBeTruthy();
    expect(isDisabled(screen.getByRole('button', { name: 'Next card' }))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Previous card' }));
    expect(screen.getByText('Gamma point')).toBeTruthy();
  });

  it('closes from the Close button and the scrim', () => {
    const onClose = vi.fn();
    render(<CueCardDrawer visible onClose={onClose} cards={cards} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close cue cards' }));
    fireEvent.click(screen.getByTestId('cue-cards-scrim'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('starts again at the first card when reopened', () => {
    const { rerender } = render(<CueCardDrawer visible onClose={() => {}} cards={cards} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Second card' }));
    rerender(<CueCardDrawer visible={false} onClose={() => {}} cards={cards} />);
    rerender(<CueCardDrawer visible onClose={() => {}} cards={cards} />);
    expect(screen.getByText('Alpha point')).toBeTruthy();
  });

  it('shows the shipped deck by default, never the word draft', () => {
    render(<CueCardDrawer visible onClose={() => {}} />);
    expect(screen.getAllByRole('tab')).toHaveLength(CUE_CARDS.length);
    expect(screen.getByRole('heading', { name: CUE_CARDS[0].title })).toBeTruthy();
    expect(screen.getByTestId('cue-cards-sheet').textContent ?? '').not.toMatch(/draft/i);
  });
});

describe('CueCardsRow', () => {
  it('is a labelled text row', () => {
    const onPress = vi.fn();
    render(<CueCardsRow onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Open cue cards' });
    expect(button.textContent).toBe('Cue cards for the table');
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
