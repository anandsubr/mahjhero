import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import MadeWithFooter, { isAlbumSeason } from '../night/MadeWithFooter';

describe('MadeWithFooter', () => {
  it('has the exact copy and links to the marketing site with its source', () => {
    render(<MadeWithFooter now={new Date(2026, 6, 4)} />);
    const link = screen.getByText('Made with MahjHero · Host your own Mahj Night');
    expect(link.closest('a')?.getAttribute('href')).toBe('https://mahjhero.com/?src=event_footer');
    expect(link.closest('a')?.getAttribute('target')).toBeNull();
  });

  it('shows the album link in season, opening the playlist in a new tab', () => {
    render(<MadeWithFooter now={new Date(2026, 11, 8)} />);
    const link = screen.getByText('Play A Very Merry Mahjong on YouTube');
    const a = link.closest('a');
    expect(a?.getAttribute('href')).toBe('https://www.youtube.com/playlist?list=PLINbUyFbdxBc');
    expect(a?.getAttribute('target')).toBe('_blank');
    expect(a?.getAttribute('rel')).toContain('noopener');
  });

  it('hides the album link out of season', () => {
    render(<MadeWithFooter now={new Date(2026, 6, 4)} />);
    expect(screen.queryByText('Play A Very Merry Mahjong on YouTube')).toBeNull();
  });

  it('album season runs 1 November to 6 January', () => {
    expect(isAlbumSeason(new Date(2026, 9, 31))).toBe(false);
    expect(isAlbumSeason(new Date(2026, 10, 1))).toBe(true);
    expect(isAlbumSeason(new Date(2026, 11, 31))).toBe(true);
    expect(isAlbumSeason(new Date(2027, 0, 6))).toBe(true);
    expect(isAlbumSeason(new Date(2027, 0, 7))).toBe(false);
  });
});
