import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import MadeWithFooter from '../night/MadeWithFooter';

describe('MadeWithFooter', () => {
  it('has the exact copy and links to the marketing site with its source', () => {
    render(<MadeWithFooter />);
    const link = screen.getByText('Made with MahjHero · Host your own Mahj Night');
    expect(link.closest('a')?.getAttribute('href')).toBe('https://mahjhero.com/?src=event_footer');
    expect(link.closest('a')?.getAttribute('target')).toBeNull();
  });
});
